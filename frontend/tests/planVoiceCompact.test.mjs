import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(testDir, "..");
const read = (rel) => fs.readFileSync(path.join(frontendRoot, rel), "utf8");

const planJs = read("components/PlanWorkspace.js");
const planCss = read("components/PlanWorkspace.module.css");
const voiceJs = read("components/VoiceWorkspace.js");
const voiceCss = read("components/VoiceWorkspace.module.css");

function assertToolScaleH1(css, label) {
  const override = ".heading h1 { font-size: 1.375rem; font-weight: 650; line-height: 1.25; letter-spacing: -0.01em; max-width: none; }";
  const overrideIndex = css.lastIndexOf(override);
  assert.ok(overrideIndex > -1, `${label}: fixed 1.375rem h1 override is present`);
  // The override must come after every display-sized clamp heading rule so it wins.
  const lastClamp = css.lastIndexOf("clamp(2.1rem");
  assert.ok(lastClamp > -1, `${label}: legacy clamp heading still in source (append-only change)`);
  assert.ok(overrideIndex > lastClamp, `${label}: h1 override sits after the clamp rule`);
  // Override lives in the appended tail of the file.
  assert.ok(css.indexOf("Operate: tool scale") > -1, `${label}: tool-scale block marker present`);
  assert.ok(overrideIndex > css.indexOf("Operate: tool scale"), `${label}: h1 override is inside the appended block`);
}

test("Plan heading is overridden to tool scale at the end of the module CSS", () => {
  assertToolScaleH1(planCss, "Plan");
  assert.match(planCss, /\.page \{ padding: 1\.25rem 0 1\.5rem; \}/);
  assert.match(planCss, /\.heading p \{ font-size: 0\.875rem; color: #565d66; max-width: 65ch;/);
  assert.match(planCss, /\.opportunityHero h2 \{ font-size: 1rem; font-weight: 600;/);
  assert.match(planCss, /\.empty h2 \{ font-size: 1rem; font-weight: 600;/);
  assert.match(planCss, /\.angleCard strong \{ font-size: 0\.9375rem; font-weight: 600; \}/);
  assert.match(planCss, /\.eyebrow \{ font-size: 0\.72rem; \}/);
});

test("Voice heading is overridden to tool scale at the end of the module CSS", () => {
  assertToolScaleH1(voiceCss, "Voice");
  assert.match(voiceCss, /\.page \{ padding: 1\.25rem 0 1\.5rem; \}/);
  assert.match(voiceCss, /font-size: 0\.875rem; color: #565d66; max-width: 65ch;/);
  assert.match(voiceCss, /\.sectionIntro h2 \{ font-size: 1rem; font-weight: 600;/);
  assert.match(voiceCss, /\.inspectorHead strong \{ font-size: 0\.9375rem; font-weight: 600;/);
  assert.match(voiceCss, /\.eyebrow \{ font-size: 0\.72rem; \}/);
});

test("Plan header subcopy is one functional sentence and the H1 is unchanged", () => {
  assert.match(planJs, /<h1>Choose the story before SignalFlow writes the post\.<\/h1>/);
  assert.match(
    planJs,
    /<p>Accept SignalFlow&apos;s suggested angle, choose another, write your own, snooze it, or decide it should never become a post\.<\/p>/,
  );
  assert.doesNotMatch(planJs, /Ideas from your connected work and from the Signals you captured wait here/);
});

test("Voice header subcopy is one functional sentence and the H1 is unchanged", () => {
  assert.match(voiceJs, /<h1>Teach SignalFlow what should remain recognizably you\.<\/h1>/);
  assert.match(
    voiceJs,
    /<p>Explicit instructions about identity, perception, voice, and boundaries that every draft follows\.<\/p>/,
  );
  assert.doesNotMatch(voiceJs, /This is not a tone preset/);
});

test("Work surfaces and save paths are untouched", () => {
  // Plan: opportunity inbox/detail + Capture CTA remain.
  assert.match(planJs, /aria-label="Opportunity inbox"/);
  assert.match(planJs, /\+ Capture another signal/);
  assert.match(planJs, /Capture a signal/);
  // Voice: quick-start bar + form + single save path remain.
  assert.match(voiceJs, /Save voice and continue/);
  assert.match(voiceJs, /<form id="voice-profile-form" className=\{styles\.form\} onSubmit=\{save\}>/);
  assert.equal(voiceJs.match(/saveMinimalProfile/g).length, 1);
});
