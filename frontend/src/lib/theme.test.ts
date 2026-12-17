/// <reference types="node" />
import { readFileSync } from "node:fs";
import { afterEach, expect, test } from "vitest";

import { applyLook, applyTheme, getLook, getTheme } from "./theme";

// index.html paints the saved theme and look before any module loads, with its own copy of
// this file's keys and defaults: both must reach the same page, in the same colours.

// Read from disk: Vitest hands a test every CSS file empty, `?raw` too.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const indexHtml = read("../../index.html");
const indexCss = read("../index.css");
const brandCss = read("../../vendor/simplysunde-ui/simplysunde.css");

const root = document.documentElement;

function reset() {
  root.className = "";
  delete root.dataset.theme;
}

function state() {
  return { classes: [...root.classList].sort(), theme: root.dataset.theme };
}

const firstPaint = indexHtml.match(/<script>([\s\S]*?)<\/script>/)![1];

afterEach(() => {
  reset();
  localStorage.clear();
});

test.each([
  [null, null],
  ["light", null],
  ["dark", "legacy"],
  ["light", "legacy"],
  ["dark", "simplysunde"],
])("index.html paints what theme.ts applies (theme %s, look %s)", (theme, look) => {
  if (theme) localStorage.setItem("loskai-theme", theme);
  if (look) localStorage.setItem("loskai-look", look);

  reset();
  new Function(firstPaint)();
  const painted = state();

  reset();
  applyTheme(getTheme());
  applyLook(getLook());
  expect(painted).toEqual(state());
});

test("index.html's backgrounds are the ones the page's CSS sets", () => {
  const style = indexHtml.match(/<style>([\s\S]*?)<\/style>/)![1];
  const background = (selector: string) =>
    style.match(new RegExp(`^\\s*${selector.replace(/\./g, "\\.")} \\{ background: (#\\w+); \\}`, "m"))![1].toLowerCase();
  const legacyDark = indexCss.match(/^body \{[^}]*background: (#\w+)/m)![1];
  const legacyLight = indexCss.match(/^html\.light body \{[^}]*background: (#\w+)/m)![1];
  const brandLight = brandCss.match(/^:root \{\s*--ss-bg: (#\w+)/m)![1];
  const brandDark = brandCss.match(/^:root\[data-theme="dark"\] \{\s*--ss-bg: (#\w+)/m)![1];

  expect(background("html")).toBe(legacyDark.toLowerCase());
  expect(background("html.light")).toBe(legacyLight.toLowerCase());
  expect(background("html.brand")).toBe(brandDark.toLowerCase());
  expect(background("html.brand.light")).toBe(brandLight.toLowerCase());
});
