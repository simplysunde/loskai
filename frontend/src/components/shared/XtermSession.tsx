import { useEffect, useRef, useState, type ReactNode } from "react";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal as XTerm } from "@xterm/xterm";
import { Check, Copy, Keyboard } from "lucide-react";
import "@xterm/xterm/css/xterm.css";

import { copyText } from "../../lib/clipboard";
import { clipboardAction, decodeOsc52, touchKeyData, withCtrl, type TouchKey } from "../../lib/terminalKeys";
import { closeTop } from "../../lib/useEscape";
import { Hint } from "./Hint";
import { TerminalKeys } from "./TerminalKeys";

const KEYS_HINT =
  "Tab completes on the remote shell. Ctrl+Shift+C copies the selection (Ctrl+C too, while " +
  "text is selected — otherwise it interrupts). Ctrl+V or Ctrl+Shift+V pastes. Shift+drag " +
  "selects even where a program uses the mouse (tmux, Claude Code). What a program copies — " +
  "tmux, Claude Code's c — reaches your clipboard.";

// What a program in the terminal copied (OSC 52), and whether the browser let it through.
interface Copied {
  text: string;
  ok: boolean;
}

// What the terminal holds, as text: its rows, a row wrapped from the one above joined to it,
// and the blank ones at the end left out. Inside tmux that is tmux's screen — its own
// scrollback stays on the machine.
function terminalText(term: XTerm): string {
  const buffer = term.buffer.active;
  const lines: string[] = [];
  for (let i = 0; i < buffer.length; i++) {
    const line = buffer.getLine(i);
    if (!line) continue;
    const text = line.translateToString(true);
    if (line.isWrapped && lines.length) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  return lines.join("\n").trimEnd();
}

// An interactive shell over a WebSocket: keystrokes and pastes go out as bytes (stdin), a
// resize as a JSON control frame, output comes back as bytes. The container terminal and a
// machine's SSH terminal are both this; `toolbar` gets a function that types a command.
export function XtermSession({
  url,
  first,
  onClosed,
  onOutput,
  waiting,
  toolbar,
  height = "h-[55vh]",
  keys = true,
}: {
  url: string;
  // Sent before anything else once the socket opens — a run's ticket for sudo's password,
  // which never goes in the URL (the server's access log keeps it).
  first?: string;
  // How the server closed it — a machine's terminal reopens after the key is unlocked.
  onClosed?: (code: number, reason: string) => void;
  // What the session prints, as text — read by the quick terminal for how a run ended.
  onOutput?: (text: string) => void;
  // Whether what runs there has ended and waits for Enter to close — Escape sends it then.
  waiting?: () => boolean;
  toolbar?: (run: (command: string) => void) => ReactNode;
  height?: string;
  // The keyboard icon listing the terminal's keys — on a touch screen, buttons for those its
  // keyboard lacks; the quick terminal leaves both out.
  keys?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const termRef = useRef<XTerm | null>(null);
  const clearCopied = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  const onOutputRef = useRef(onOutput);
  onOutputRef.current = onOutput;
  const waitingRef = useRef(waiting);
  waitingRef.current = waiting;
  const endedRef = useRef(false);
  // The Ctrl button, waiting for its key: read as it is typed, and lit.
  const ctrlRef = useRef(false);
  const [ctrl, setCtrl] = useState(false);
  const armCtrl = (on: boolean) => {
    ctrlRef.current = on;
    setCtrl(on);
  };
  const [copied, setCopied] = useState<Copied | null>(null);
  // Said beside the buttons; a copy that went through goes after a moment.
  const showCopied = (text: string, ok: boolean) => {
    setCopied({ text, ok });
    clearTimeout(clearCopied.current);
    if (ok) clearCopied.current = setTimeout(() => setCopied(null), 4000);
  };

  useEffect(() => {
    const term = new XTerm({
      fontSize: 13,
      fontFamily: "ui-monospace, monospace",
      theme: { background: "#020617", foreground: "#e2e8f0" },
      cursorBlink: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(hostRef.current!);
    termRef.current = term;
    fit.fit();

    // A terminal with nothing left to type into closes on Enter or Escape alike. Once the
    // session has ended there is no program left to read either: Escape is passed on, so the
    // dialog the terminal is in closes as it would anywhere else, and Enter closes it too. A
    // run that has ended and waits reads a line on the machine, so Escape is sent as the
    // Enter it reads — and kept from the dialog, which closes when the session has ended.
    // A key held down counts once: the Enter that ended a session doesn't also close it.
    endedRef.current = false;
    term.attachCustomKeyEventHandler((e) => {
      if (endedRef.current && e.key === "Escape") return false;
      if (endedRef.current && e.key === "Enter") {
        if (e.type === "keydown" && !e.repeat) closeTop();
        return false;
      }
      const socket = wsRef.current;
      if (e.key === "Escape" && socket?.readyState === WebSocket.OPEN && waitingRef.current?.()) {
        e.preventDefault();
        if (e.type === "keydown" && !e.repeat) socket.send(new TextEncoder().encode("\r"));
        return false;
      }
      const action = clipboardAction(e, term.hasSelection());
      if (action === "copy") {
        e.preventDefault();
        const text = term.getSelection();
        if (!e.shiftKey) term.clearSelection();
        // Nothing selected — a highlight drawn by the program isn't xterm's selection —
        // leaves the clipboard as it was rather than emptying it.
        if (text) void copyText(text).then(() => term.focus());
        return false;
      }
      // Not handled by xterm (which would send ^V) and not prevented, so the browser pastes
      // into xterm's own textarea, and xterm sends it on.
      return action !== "paste";
    });

    // A program copying: tmux passes on what is copied in it, Claude Code and editors send
    // their own. Without this xterm drops it, and the text never leaves the terminal. The
    // keypress that copied is usually still a user gesture, so the browser allows it; when
    // it doesn't (plain HTTP, Firefox), a button copies it on the next click.
    const oscSub = term.parser.registerOscHandler(52, (data) => {
      const text = decodeOsc52(data);
      if (text) {
        void copyText(text).then((ok) => {
          term.focus();
          showCopied(text, ok);
        });
      }
      return true;
    });

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let ws: WebSocket | null = null;
    const sendResize = () => {
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "resize", rows: term.rows, cols: term.cols }));
      }
    };

    // Opened a tick later, so a mount undone at once — StrictMode's, in the dev build — opens
    // nothing. Opening is what starts the session on the server: a machine's action runs, and
    // the ticket holding its sudo password is spent, by a socket closed straight away.
    const connecting = setTimeout(() => {
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const sep = url.includes("?") ? "&" : "?";
      const socket = new WebSocket(
        `${proto}://${location.host}${url}${sep}cols=${term.cols}&rows=${term.rows}`,
      );
      socket.binaryType = "arraybuffer";
      socket.onopen = () => {
        if (first) socket.send(first);
        sendResize();
        term.focus();
      };
      socket.onmessage = (e) => {
        const data = typeof e.data === "string" ? e.data : new Uint8Array(e.data);
        term.write(data);
        if (onOutputRef.current) {
          onOutputRef.current(typeof data === "string" ? data : decoder.decode(data, { stream: true }));
        }
      };
      socket.onclose = (e) => {
        const why = e.reason ? `: ${e.reason}` : "";
        endedRef.current = true;
        term.write(`\r\n\x1b[90m[session closed${why}] Enter or Esc closes this.\x1b[0m\r\n`);
        onClosedRef.current?.(e.code, e.reason);
      };
      ws = wsRef.current = socket;
    });

    const dataSub = term.onData((typed) => {
      const held = ctrlRef.current ? withCtrl(typed) : null;
      if (held !== null) armCtrl(false);
      if (ws?.readyState === WebSocket.OPEN) ws.send(encoder.encode(held ?? typed));
    });
    const resizeSub = term.onResize(sendResize);
    const onWinResize = () => fit.fit();
    window.addEventListener("resize", onWinResize);

    return () => {
      window.removeEventListener("resize", onWinResize);
      dataSub.dispose();
      resizeSub.dispose();
      oscSub.dispose();
      clearTimeout(clearCopied.current);
      clearTimeout(connecting);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
      term.dispose();
      termRef.current = null;
    };
  }, [url, first]);

  const run = (command: string) => {
    wsRef.current?.send(new TextEncoder().encode(command + "\n"));
  };

  // A key's button, as if it were typed. Esc does all that the Escape key does here.
  const press = (key: TouchKey) => {
    const term = termRef.current;
    if (!term) return;
    const held = ctrlRef.current;
    armCtrl(key === "ctrl" && !held);
    if (key === "ctrl") return;
    if (key === "esc" && endedRef.current) return closeTop();
    const enter = key === "esc" && waitingRef.current?.();
    term.input(enter ? "\r" : touchKeyData(key, held, term.modes.applicationCursorKeysMode));
  };
  const touchKeys = keys && <TerminalKeys ctrl={ctrl} onKey={press} />;

  const copyOutput = () => {
    const text = termRef.current ? terminalText(termRef.current) : "";
    if (text) void copyText(text).then((ok) => showCopied(text, ok));
  };

  return (
    <>
      <div className="mb-2 flex flex-wrap items-start gap-2">
        {/* The touch keys keep their width: the blocked copy's button goes on a line below. */}
        <div className={`flex-1 ${toolbar ? "min-w-0" : "min-w-fit"}`}>{toolbar ? toolbar(run) : touchKeys}</div>
        {copied?.ok && (
          <span className="flex shrink-0 items-center gap-1 text-xs text-emerald-300 pointer-coarse:hidden">
            <Check className="h-3.5 w-3.5" /> Copied {copied.text.length} characters
          </span>
        )}
        {copied && !copied.ok && (
          <button
            title="The browser didn't let the terminal copy by itself — this copies it"
            onClick={() => void copyText(copied.text).then((ok) => ok && setCopied(null))}
            className="flex shrink-0 items-center gap-1 rounded-md border border-amber-500/40 px-1.5 py-0.5 text-xs text-amber-300 hover:bg-amber-500/10 pointer-coarse:order-last"
          >
            <Copy className="h-3.5 w-3.5" /> Copy {copied.text.length} characters
          </button>
        )}
        <button
          onClick={copyOutput}
          aria-label="Copy the output"
          title="Copy the output"
          className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-slate-300 pointer-coarse:py-2.5"
        >
          {/* Beside the touch keys there is no room to say it was copied: a check does. */}
          {copied?.ok && <Check className="hidden h-4 w-4 text-emerald-300 pointer-coarse:block" />}
          <Copy className={`h-4 w-4 ${copied?.ok ? "pointer-coarse:hidden" : ""}`} />
        </button>
        {keys && (
          <Hint text={KEYS_HINT} className="shrink-0 text-slate-500 pointer-coarse:hidden">
            <Keyboard aria-label="Keyboard shortcuts" className="h-4 w-4" />
          </Hint>
        )}
      </div>
      {toolbar && touchKeys && <div className="mb-2 hidden pointer-coarse:block">{touchKeys}</div>}
      <div ref={hostRef} className={`${height} rounded-lg bg-slate-950 p-2`} />
    </>
  );
}
