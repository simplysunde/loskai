import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { copyText } from "../../lib/clipboard";
import { useEscape } from "../../lib/useEscape";
import { XtermSession } from "./XtermSession";

vi.mock("../../lib/clipboard", () => ({ copyText: vi.fn(async () => true) }));

// xterm needs a real canvas; a terminal that does nothing will do, keeping its key handler.
let keys: ((e: KeyboardEvent) => boolean) | null = null;
// Typing in it: what a phone's keyboard, or a key's button, hands on.
let type: (data: string) => void = () => {};
vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    cols = 80;
    rows = 24;
    parser = { registerOscHandler: () => ({ dispose() {} }) };
    loadAddon() {}
    open() {}
    attachCustomKeyEventHandler(handler: (e: KeyboardEvent) => boolean) {
      keys = handler;
    }
    modes = { applicationCursorKeysMode: false };
    onData(handler: (data: string) => void) {
      type = handler;
      return { dispose() {} };
    }
    input(data: string) {
      type(data);
    }
    onResize = () => ({ dispose() {} });
    hasSelection = () => false;
    // What it shows: a long line wrapped onto a second row, then blank rows.
    buffer = {
      active: {
        length: 5,
        getLine: (i: number) => [
          { isWrapped: false, translateToString: () => "error: failed to push some refs to 'ssh://host" },
          { isWrapped: true, translateToString: () => "/repo.git'" },
          { isWrapped: false, translateToString: () => "[failed, exit 1] Enter or Esc closes this." },
          { isWrapped: false, translateToString: () => "" },
          { isWrapped: false, translateToString: () => "" },
        ][i],
      },
    };
    write() {}
    focus() {}
    dispose() {}
  },
}));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { fit() {} } }));

test("a terminal mounted twice at once, as StrictMode does, opens one socket", async () => {
  const opened: string[] = [];
  vi.stubGlobal(
    "WebSocket",
    Object.assign(
      class {
        readyState = 0;
        constructor(url: string) {
          opened.push(url);
        }
        close() {}
        send() {}
      },
      { OPEN: 1 },
    ),
  );

  render(
    <StrictMode>
      <XtermSession url="/api/ssh/machines/nas/terminal?tool=system&action=update" />
    </StrictMode>,
  );

  await vi.waitFor(() => expect(opened).toHaveLength(1));
  await new Promise((r) => setTimeout(r, 20));
  expect(opened).toEqual(["ws://localhost:3000/api/ssh/machines/nas/terminal?tool=system&action=update&cols=80&rows=24"]);
});

test("a first message goes out before anything else once the socket opens", async () => {
  const sent: unknown[] = [];
  const sockets: { onopen?: () => void; readyState: number }[] = [];
  vi.stubGlobal(
    "WebSocket",
    Object.assign(
      class {
        readyState = 0;
        onopen?: () => void;
        constructor() {
          sockets.push(this);
        }
        close() {}
        send(data: unknown) {
          sent.push(data);
        }
      },
      { OPEN: 1 },
    ),
  );

  render(<XtermSession url="/api/ssh/machines/nas/terminal?tool=system&action=update&sudo_password=true" first="TICKET" />);

  await vi.waitFor(() => expect(sockets).toHaveLength(1));
  sockets[0].readyState = 1;
  sockets[0].onopen?.();
  expect(sent[0]).toBe("TICKET");
  expect(JSON.parse(String(sent[1]))).toMatchObject({ type: "resize" });
});

test("once the session has ended, Escape is passed on to close the dialog", async () => {
  const sockets: { onclose?: (e: { code: number; reason: string }) => void }[] = [];
  vi.stubGlobal(
    "WebSocket",
    Object.assign(
      class {
        readyState = 1;
        onclose?: (e: { code: number; reason: string }) => void;
        constructor() {
          sockets.push(this);
        }
        close() {}
        send() {}
      },
      { OPEN: 1 },
    ),
  );
  render(<XtermSession url="/api/ssh/machines/nas/terminal" />);
  await vi.waitFor(() => expect(sockets).toHaveLength(1));
  const escape = new KeyboardEvent("keydown", { key: "Escape" });

  // While the session runs, the program there gets it — vim, a menu, Claude.
  expect(keys?.(escape)).toBe(true);
  sockets[0].onclose?.({ code: 1000, reason: "" });
  expect(keys?.(escape)).toBe(false);
});

function Overlay({ onClose, waiting }: { onClose: () => void; waiting?: () => boolean }) {
  useEscape(true, onClose);
  return <XtermSession url="/api/ssh/machines/nas/terminal" waiting={waiting} />;
}

test("once the session has ended, Enter closes the dialog as Escape does", async () => {
  const sockets: { onclose?: (e: { code: number; reason: string }) => void }[] = [];
  vi.stubGlobal(
    "WebSocket",
    Object.assign(
      class {
        readyState = 1;
        onclose?: (e: { code: number; reason: string }) => void;
        constructor() {
          sockets.push(this);
        }
        close() {}
        send() {}
      },
      { OPEN: 1 },
    ),
  );
  const onClose = vi.fn();
  render(<Overlay onClose={onClose} />);
  await vi.waitFor(() => expect(sockets).toHaveLength(1));
  const enter = new KeyboardEvent("keydown", { key: "Enter" });

  // While the session runs it is the shell's.
  expect(keys?.(enter)).toBe(true);
  sockets[0].onclose?.({ code: 1000, reason: "" });
  // Still held from the command that ended it: not yet.
  expect(keys?.(new KeyboardEvent("keydown", { key: "Enter", repeat: true }))).toBe(false);
  expect(onClose).not.toHaveBeenCalled();
  expect(keys?.(enter)).toBe(false);
  expect(onClose).toHaveBeenCalledOnce();
});

test("while a run waits for Enter, Escape sends it — and is kept from the dialog", async () => {
  const sent: Uint8Array[] = [];
  const sockets: unknown[] = [];
  vi.stubGlobal(
    "WebSocket",
    Object.assign(
      class {
        readyState = 1;
        constructor() {
          sockets.push(this);
        }
        close() {}
        send(data: Uint8Array) {
          sent.push(data);
        }
      },
      { OPEN: 1 },
    ),
  );
  let waits = false;
  const onClose = vi.fn();
  render(<Overlay onClose={onClose} waiting={() => waits} />);
  await vi.waitFor(() => expect(sockets).toHaveLength(1));
  const press = () => {
    const escape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    return { handled: keys?.(escape), escape };
  };

  // Still running: the program there reads it.
  expect(press().handled).toBe(true);
  expect(sent).toHaveLength(0);

  waits = true;
  const { handled, escape } = press();
  expect(handled).toBe(false);
  expect([...sent[0]]).toEqual([13]);
  // The dialog's own Escape leaves it alone: it closes when the session has ended.
  window.dispatchEvent(escape);
  expect(escape.defaultPrevented).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
});

test.each([true, false])("Copy takes what the terminal shows, a wrapped line whole (keys: %s)", async (keys) => {
  vi.stubGlobal("WebSocket", Object.assign(class { readyState = 0; close() {} send() {} }, { OPEN: 1 }));
  render(<XtermSession url="/api/ssh/machines/nas/terminal" keys={keys} />);

  fireEvent.click(screen.getByRole("button", { name: "Copy the output" }));

  expect(copyText).toHaveBeenLastCalledWith(
    "error: failed to push some refs to 'ssh://host/repo.git'\n[failed, exit 1] Enter or Esc closes this.",
  );
  expect(await screen.findByText(/Copied 99 characters/)).toBeTruthy();
});

// Every open socket, and what was sent on them, as text.
function stubSocket() {
  const sent: string[] = [];
  const sockets: { onclose?: (e: { code: number; reason: string }) => void }[] = [];
  vi.stubGlobal(
    "WebSocket",
    Object.assign(
      class {
        readyState = 1;
        onclose?: (e: { code: number; reason: string }) => void;
        constructor() {
          sockets.push(this);
        }
        close() {}
        send(data: Uint8Array) {
          sent.push(new TextDecoder().decode(data));
        }
      },
      { OPEN: 1 },
    ),
  );
  return { sent, sockets };
}

test("the keys a phone lacks are buttons: arrows, Esc and Tab, and Ctrl for the next key", async () => {
  const { sent, sockets } = stubSocket();
  render(<XtermSession url="/api/ssh/machines/nas/terminal" />);
  await vi.waitFor(() => expect(sockets).toHaveLength(1));
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  press("Up");
  press("Esc");
  press("Tab");
  expect(sent.splice(0)).toEqual(["\x1b[A", "\x1b", "\t"]);

  const ctrl = screen.getByRole("button", { name: "Ctrl" });
  press("Ctrl");
  expect(ctrl).toHaveAttribute("aria-pressed", "true");
  act(() => type("\x1b[1;1R")); // xterm answering a program: Ctrl still waits
  act(() => type("c"));
  act(() => type("c"));
  expect(sent.splice(0)).toEqual(["\x1b[1;1R", "\x03", "c"]);
  expect(ctrl).toHaveAttribute("aria-pressed", "false");

  // Pressed twice, it is off again.
  press("Ctrl");
  press("Ctrl");
  act(() => type("c"));
  expect(sent).toEqual(["c"]);
});

test("an arrow held down repeats, and letting go isn't one press more", async () => {
  const { sent, sockets } = stubSocket();
  render(<XtermSession url="/api/ssh/machines/nas/terminal" />);
  await vi.waitFor(() => expect(sockets).toHaveLength(1));
  const down = screen.getByRole("button", { name: "Down" });

  vi.useFakeTimers();
  try {
    fireEvent.pointerDown(down);
    vi.advanceTimersByTime(600);
    const held = sent.length;
    expect(held).toBeGreaterThan(1);
    fireEvent.pointerUp(down);
    fireEvent.click(down);
    vi.advanceTimersByTime(600);
    expect(sent).toHaveLength(held);
  } finally {
    vi.useRealTimers();
  }
  fireEvent.pointerDown(down);
  fireEvent.pointerUp(down);
  fireEvent.click(down);
  expect(sent.at(-1)).toBe("\x1b[B");
});

test("the Esc button does what the Escape key does: Enter for a run that waits, then closes", async () => {
  const { sent, sockets } = stubSocket();
  const onClose = vi.fn();
  render(<Overlay onClose={onClose} waiting={() => true} />);
  await vi.waitFor(() => expect(sockets).toHaveLength(1));

  fireEvent.click(screen.getByRole("button", { name: "Esc" }));
  expect(sent).toEqual(["\r"]);
  expect(onClose).not.toHaveBeenCalled();
  sockets[0].onclose?.({ code: 1000, reason: "" });
  fireEvent.click(screen.getByRole("button", { name: "Esc" }));
  expect(onClose).toHaveBeenCalledOnce();
});

test("the quick terminal has no keys to press", () => {
  stubSocket();
  render(<XtermSession url="/api/ssh/machines/nas/terminal" keys={false} />);
  expect(screen.queryByRole("button", { name: "Up" })).toBeNull();
});
