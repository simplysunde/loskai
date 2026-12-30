import { expect, test } from "vitest";

import { clipboardAction, decodeOsc52, touchKeyData, withCtrl } from "./terminalKeys";

const key = (k: string, mods: Partial<KeyboardEvent> = {}) => ({
  type: "keydown", key: k, ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, ...mods,
});

test("Ctrl+Shift+C always copies; Ctrl+C copies only while text is selected", () => {
  expect(clipboardAction(key("C", { shiftKey: true }), false)).toBe("copy");
  expect(clipboardAction(key("c"), true)).toBe("copy");
  // Nothing selected: Ctrl+C is the shell's interrupt, as in any terminal.
  expect(clipboardAction(key("c"), false)).toBeNull();
});

test("Ctrl+V and Ctrl+Shift+V paste", () => {
  expect(clipboardAction(key("v"), false)).toBe("paste");
  expect(clipboardAction(key("V", { shiftKey: true }), false)).toBe("paste");
});

test("everything else goes to the shell — Tab included, so it completes there", () => {
  expect(clipboardAction(key("Tab", { ctrlKey: false }), false)).toBeNull();
  expect(clipboardAction(key("d"), false)).toBeNull(); // Ctrl+D: end of input
  expect(clipboardAction(key("c", { altKey: true }), true)).toBeNull();
  expect(clipboardAction({ ...key("v"), type: "keyup" }, false)).toBeNull();
});

const b64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

test("OSC 52 from tmux or an app decodes to the text, unbroken", () => {
  const url = "https://claude.ai/oauth/authorize?" + "x".repeat(440);
  // tmux sends no selection letter; apps send `c`.
  expect(decodeOsc52(`;${b64(url)}`)).toBe(url);
  expect(decodeOsc52(`c;${b64("héllo ✓")}`)).toBe("héllo ✓");
});

test("OSC 52 never reads the clipboard, and drops what isn't text", () => {
  expect(decodeOsc52("c;?")).toBeNull();
  expect(decodeOsc52("c;not base64!")).toBeNull();
  expect(decodeOsc52(`c;${btoa("\xff\xfe")}`)).toBeNull(); // not UTF-8
  expect(decodeOsc52("no separator")).toBeNull();
  expect(decodeOsc52(`c;${"A".repeat((1 << 20) + 4)}`)).toBeNull();
});

test("an arrow button sends the form the program asked for, and Ctrl's with Ctrl", () => {
  expect(touchKeyData("up", false, false)).toBe("\x1b[A");
  expect(touchKeyData("left", false, true)).toBe("\x1bOD"); // vim, tmux
  expect(touchKeyData("right", true, true)).toBe("\x1b[1;5C"); // a word on, in a shell
  expect(touchKeyData("esc", false, false)).toBe("\x1b");
  expect(touchKeyData("tab", false, false)).toBe("\t");
});

test("a letter after the Ctrl button is its control character, a phone's capital too", () => {
  expect(withCtrl("c")).toBe("\x03");
  expect(withCtrl("C")).toBe("\x03");
  expect(withCtrl("[")).toBe("\x1b");
  expect(withCtrl("\\")).toBe("\x1c");
  expect(withCtrl("]")).toBe("\x1d");
  // Not one it changes: typed as it is.
  expect(withCtrl("1")).toBe("1");
  expect(withCtrl("pasted")).toBe("pasted");
});

test("what xterm answers a program isn't the key Ctrl waits for", () => {
  expect(withCtrl("\x1b[12;40R")).toBeNull();
});
