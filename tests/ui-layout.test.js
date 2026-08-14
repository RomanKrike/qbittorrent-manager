import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("settings popup: settings area scrolls and action buttons do not overlay content", async () => {
  const css = await readFile(new URL("../popup.css", import.meta.url), "utf8");
  const settingsView = css.match(/\.settings-view\s*\{([^}]*)\}/)?.[1] || "";
  const settingsActions = css.match(/\.settings-actions\s*\{([^}]*)\}/)?.[1] || "";

  assert.match(settingsView, /height:\s*600px/);
  assert.match(settingsView, /overflow-y:\s*auto/);
  assert.doesNotMatch(settingsActions, /position:\s*sticky/);
  assert.doesNotMatch(settingsActions, /position:\s*fixed/);
});

test("settings popup: close control uses the same icon-button visual language", async () => {
  const html = await readFile(new URL("../popup.html", import.meta.url), "utf8");
  assert.match(html, /id="back-button"[^>]*class="icon-button settings-close"/);
  assert.match(html, /href="#icon-close"/);
});
