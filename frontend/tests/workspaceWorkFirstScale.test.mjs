import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function source(path) {
  return readFile(new URL(path, import.meta.url), "utf8");
}

test("Signals leads with work: compact header, no manifesto card or explainer rail", async () => {
  const ui = await source("../components/SignalsWorkspace.js");
  const css = await source("../components/SignalsWorkspace.module.css");
  assert.doesNotMatch(ui, /Owner-first contract/);
  assert.doesNotMatch(ui, /nextCard|Signals are evidence\. Today is judgment\./);
  assert.match(ui, /<h1>Capture a thought<\/h1>/);
  assert.ok(ui.indexOf("styles.captureCard") < ui.indexOf("styles.librarySection"));
  assert.match(css, /width: min\(52rem, 100%\)/);
});

test("Today leads with the draft decision and manual copy", async () => {
  const ui = await source("../components/TodayWorkspace.js");
  assert.match(ui, /<h1>Review drafts<\/h1>/);
  assert.match(ui, /Approve the versions you want to use/);
  assert.match(ui, /<RevisionPreview item=\{item\}/);
  assert.match(ui, /Ready to copy/);
});

test("shell no longer forces display-size page titles", async () => {
  const shell = await source("../components/WorkspaceShell.module.css");
  const displayAt = shell.lastIndexOf("clamp(2.15rem, 3.7vw, 3.85rem) !important");
  const fixedAt = shell.lastIndexOf("font-size: 1.375rem !important");
  assert.ok(displayAt > -1 && fixedAt > displayAt, "fixed shell title override must come last");
});

test("backup panel and empty library stay at tool scale", async () => {
  const transfer = await source("../components/PortableTransferPanel.module.css");
  assert.match(transfer, /:global\(\.portable-transfer__heading h2\) \{\s*max-width: none;\s*font-size: 1rem;/);
  const workspace = await source("../app/app-workspace.css");
  assert.match(workspace, /\.app-shell \.empty-library \{ min-height: 0; padding: 2rem 1rem; \}/);
});

test("shared secondary surfaces use the fixed work-first scale", async () => {
  const css = await source("../app/app-workspace.css");
  assert.match(css, /\.app-shell \.secondary-heading h1 \{\s*font-size: 1\.375rem;/);
  const studio = await source("../app/studio-product.css");
  assert.doesNotMatch(studio, /\.app-shell \.secondary-heading h1/, "styleCascade: secondary rules live only in app-workspace.css");
});
