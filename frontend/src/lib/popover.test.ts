import { afterEach, expect, test, vi } from "vitest";

import { placeBox } from "./popover";

// A button 30px tall, its top at `top`, on a screen 800px tall.
const at = (top: number) => new DOMRect(100, top, 80, 30);

afterEach(() => vi.unstubAllGlobals());

test("a box that fits below opens below", () => {
  vi.stubGlobal("innerHeight", 800);
  expect(placeBox(at(100), 320)).toEqual({ top: 134, maxHeight: 658 });
});

test("near the bottom of the screen, it opens above", () => {
  vi.stubGlobal("innerHeight", 800);
  expect(placeBox(at(700), 320)).toEqual({ bottom: 104, maxHeight: 688 });
});

test("fitting neither side, it takes the roomier one and is held to it", () => {
  vi.stubGlobal("innerHeight", 430); // a phone with its keyboard up
  expect(placeBox(at(150), 320)).toEqual({ top: 184, maxHeight: 238 });
  expect(placeBox(at(260), 320)).toEqual({ bottom: 174, maxHeight: 248 });
});
