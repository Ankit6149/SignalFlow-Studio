import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, "..");
const read = (relative) => fs.readFileSync(path.join(frontend, relative), "utf8");

test("the theme loads one sans family for the whole product", () => {
  const globals = read("app/globals.css");
  assert.match(globals, /family=DM\+Sans:wght@400;500;600;700&display=swap/);
  assert.doesNotMatch(globals, /Playfair Display|Manrope/);
  const brand = read("components/BrandMark.module.css");
  assert.match(brand, /font-family:\s*"DM Sans"/);
  assert.doesNotMatch(brand, /Manrope/);
});

test("the core palette is clean neutral, not warm cream", () => {
  const globals = read("app/globals.css");
  assert.match(globals, /--paper:\s*#fafaf9/);
  assert.match(globals, /--ink:\s*#16181d/);
  const shell = read("components/WorkspaceShell.module.css");
  assert.match(shell, /--canvas:\s*#fafaf9/);
  const landingCss = read("components/LandingPage.module.css");
  assert.match(landingCss, /--canvas:#fafaf9/);
  assert.doesNotMatch(landingCss, /--canvas:#f5f2eb/);
});

test("landing headlines are plain sentences without glow or italic accents", () => {
  const landing = read("components/LandingPage.js");
  assert.doesNotMatch(landing, /heroGlow/);
  assert.doesNotMatch(landing, /<em>/);
  assert.doesNotMatch(landing, /Capture a Signal <Arrow/);
  assert.match(landing, /Turn one thing you learned this week into a LinkedIn and X post/);
  assert.match(landing, /Real work/);
  assert.match(landing, /Your judgment/);
});

test("GP1 workspace headings and labels use the quiet sans treatment", () => {
  for (const file of [
    "components/SignalsWorkspace.module.css",
    "components/TodayWorkspace.module.css",
    "components/PlanWorkspace.module.css",
    "components/VoiceWorkspace.module.css",
  ]) {
    const css = read(file);
    assert.match(css, /Theme: signals settle into finished copy/, file);
    assert.match(css, /text-transform:\s*none/, file);
  }
  assert.match(read("components/TodayWorkspace.js"), /styles\.eyebrow\}>Today</);
  assert.match(read("components/PlanWorkspace.js"), /styles\.eyebrow\}>Plan</);
  assert.match(read("components/VoiceWorkspace.js"), /styles\.eyebrow\}>Voice</);
  assert.match(read("components/SignalsWorkspace.js"), /styles\.eyebrow\}>Signals</);
});
