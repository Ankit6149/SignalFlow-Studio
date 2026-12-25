import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(testDir, "..");
const ui = fs.readFileSync(path.join(frontendRoot, "components/VoiceWorkspace.js"), "utf8");

test("Voice quick-start bar sits directly under the heading with one plain sentence", () => {
  const sentence = "Set your voice once, then SignalFlow writes like you — the defaults are a fine start, so save now and refine later.";
  assert.ok(ui.includes(sentence), "quick-start sentence is present");
  const headerEnd = ui.indexOf("</header>");
  const barIndex = ui.indexOf(sentence);
  const layoutIndex = ui.indexOf("styles.layout");
  const firstSectionIndex = ui.indexOf("1. Identity");
  assert.ok(headerEnd > -1 && barIndex > headerEnd, "bar is after the page heading");
  assert.ok(barIndex < layoutIndex, "bar is before the form layout (no scrolling to find Save)");
  assert.ok(barIndex < firstSectionIndex, "bar is before the first form section");
});

test("quick-start button uses the existing save handler and busy state", () => {
  assert.match(ui, /<form id="voice-profile-form" className=\{styles\.form\} onSubmit=\{save\}>/);
  assert.match(
    ui,
    /<button type="submit" form="voice-profile-form" disabled=\{busy\}>\{busy \? "Saving…" : "Save voice and continue"\}<\/button>/,
  );
  // Exactly one save path: the pre-existing save() -> saveMinimalProfile.
  assert.equal(ui.match(/saveMinimalProfile/g).length, 1);
  assert.match(ui, /async function save\(event\) \{/);
  assert.doesNotMatch(ui, /quickSave|handleQuickStart|onClick=\{save\}/);
  // Bottom save bar is unchanged.
  assert.match(ui, /<button type="submit" disabled=\{busy\}>\{busy \? "Saving…" : "Save Voice"\}<\/button>/);
});

test("Voice returns to an allowlisted workspace and can focus the saved thought", () => {
  assert.match(ui, /const params = useSearchParams\(\)/);
  assert.match(ui, /const target = params\.get\("returnTo"\)/);
  assert.match(ui, /\["\/signals", "\/today", "\/plan"\]\.includes\(target\)/);
  assert.match(ui, /\{returnTo && !justSaved &&/);
  assert.match(ui, /\{returnTo && justSaved && \(\s*<div className=\{styles\.message\} role="status">[\s\S]*?<a href=\{\x60\/signals\?signal=\$\{encodeURIComponent\(returnSignalId\)\}/);
  assert.match(ui, /setJustSaved\(true\);/);
});
