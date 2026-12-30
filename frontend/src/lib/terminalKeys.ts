// What a terminal key does about the clipboard: copy the selection, let the browser paste
// (xterm then sends it as one bracketed paste, so a pasted line isn't run before you see
// it), or nothing — the key goes to the shell.
export function clipboardAction(
  e: Pick<KeyboardEvent, "type" | "key" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey">,
  hasSelection: boolean,
): "copy" | "paste" | null {
  if (e.type !== "keydown" || !e.ctrlKey || e.altKey || e.metaKey) return null;
  const key = e.key.toLowerCase();
  if (key === "c" && (e.shiftKey || hasSelection)) return "copy";
  if (key === "v") return "paste";
  return null;
}

// The keys a phone's keyboard lacks, as the terminal's buttons name them.
export type TouchKey = "left" | "down" | "up" | "right" | "esc" | "tab" | "ctrl";

const ARROWS = { up: "A", down: "B", right: "C", left: "D" };

// What such a key sends. An arrow has two forms, and a program that asked for the second
// (vim, tmux: `application`, xterm's applicationCursorKeysMode) may not know the first.
export function touchKeyData(key: Exclude<TouchKey, "ctrl">, ctrl: boolean, application: boolean): string {
  if (key === "esc") return "\x1b";
  if (key === "tab") return "\t";
  if (ctrl) return `\x1b[1;5${ARROWS[key]}`;
  return `\x1b${application ? "O" : "["}${ARROWS[key]}`;
}

// What is typed after the Ctrl button: a letter as its control character, a capital too — a
// phone's keyboard starts with one. Null for what isn't typing, which leaves Ctrl waiting:
// xterm answers a program's questions (where the cursor is) the same way, from an escape.
export function withCtrl(typed: string): string | null {
  if (typed.startsWith("\x1b")) return null;
  return /^[a-z@[\\\]^_]$/i.test(typed) ? String.fromCharCode(typed.charCodeAt(0) & 0x1f) : typed;
}

// The most an app may put on the clipboard in one go, as base64 — 1 MiB, far past any URL.
const OSC52_MAX = 1 << 20;

// OSC 52 — `ESC ] 52 ; <where> ; <base64> BEL` — is how a program in the terminal puts text
// on the clipboard: tmux does it when something is copied in it (`load-buffer -w`, copy
// mode), and so do Claude Code and editors over SSH. This decodes what xterm hands the
// handler (`<where>;<base64>`) to the text, or null: `?` asks to *read* the clipboard,
// which a remote machine never gets to do, and too much or not base64 is dropped.
export function decodeOsc52(data: string): string | null {
  const at = data.indexOf(";");
  if (at < 0) return null;
  const payload = data.slice(at + 1);
  if (payload === "?" || payload.length > OSC52_MAX) return null;
  try {
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
