import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const componentUrl = new URL("../components/SignalsWorkspace.js", import.meta.url);

async function source() {
  return readFile(componentUrl, "utf8");
}

function exampleSignal(text) {
  const match = text.match(/const EXAMPLE_SIGNAL = "([^"]+)";/);
  assert.ok(match, "EXAMPLE_SIGNAL constant is defined");
  return match[1];
}

function stripSection(text) {
  const start = text.indexOf('aria-labelledby="how-signalflow-works-title"');
  assert.notEqual(start, -1, "how-it-works strip is rendered");
  const end = text.indexOf("</section>", start);
  assert.notEqual(end, -1, "how-it-works strip closes");
  return text.slice(start, end);
}

test("Use an example sits beside the Manual intake heading, outside the save form", async () => {
  const text = await source();
  assert.match(text, /<span>Manual intake<\/span>/);
  assert.match(text, /<button type="button" className=\{styles\.quietButton\} onClick=\{useExampleSignal\}/);
  assert.match(text, />Use an example<\/button>/);
  const headingIndex = text.indexOf("Manual intake");
  const buttonIndex = text.indexOf("Use an example");
  const formIndex = text.indexOf("<form onSubmit={submitSignal}");
  assert.ok(headingIndex > -1 && buttonIndex > headingIndex, "example button follows the Manual intake heading");
  assert.ok(formIndex > buttonIndex, "example button is outside the save form, so it cannot submit it");
});

test("Use an example prefills the textarea and focuses it without saving", async () => {
  const text = await source();
  const handlerStart = text.indexOf("function useExampleSignal()");
  assert.notEqual(handlerStart, -1);
  const handler = text.slice(handlerStart, text.indexOf("async function submitSignal", handlerStart));
  assert.match(handler, /updateForm\("thought", EXAMPLE_SIGNAL\)/);
  assert.match(handler, /thoughtInputRef\.current\?\.focus\(\)/);
  assert.doesNotMatch(handler, /createManualSignal|submitSignal|prepareSignal|evaluateSignal/);
  assert.match(text, /const thoughtInputRef = useRef\(null\)/);
  assert.match(text, /<textarea ref=\{thoughtInputRef\} value=\{form\.thought\}/);
});

test("Use an example never overwrites text the user already typed", async () => {
  const text = await source();
  assert.match(text, /disabled=\{busy \|\| form\.thought\.trim\(\)\.length > 0\}/);
  const handlerStart = text.indexOf("function useExampleSignal()");
  const handler = text.slice(handlerStart, text.indexOf("async function submitSignal", handlerStart));
  assert.match(handler, /if \(form\.thought\.trim\(\)\) return;/);
});

test("the example is a short first-person engineering lesson with no invented metrics", async () => {
  const text = await source();
  const example = exampleSignal(text);
  const sentences = example.split(/[.!?]+/).map((part) => part.trim()).filter(Boolean);
  assert.ok(sentences.length >= 2 && sentences.length <= 3, `expected 2-3 sentences, got ${sentences.length}`);
  assert.match(example, /^I /);
  assert.match(example, /\bI\b/);
  assert.doesNotMatch(example, /\d|%/);
  assert.doesNotMatch(example, /users|customers|revenue|followers/i);
});

test("the how-it-works strip shows only when no Signals are saved yet", async () => {
  const text = await source();
  assert.match(text, /\{signals\.length === 0 && \(/);
  const gateIndex = text.indexOf("{signals.length === 0 && (");
  const stripIndex = text.indexOf('id="how-signalflow-works-title"');
  const formIndex = text.indexOf("<form onSubmit={submitSignal}");
  assert.ok(stripIndex > gateIndex, "strip is inside the zero-signals gate");
  assert.ok(formIndex > stripIndex, "strip sits above the capture form");
  assert.match(text, />How SignalFlow works</);
  assert.doesNotMatch(text, /\{visibleSignals\.length === 0 && \(\s*<section[^>]*how-signalflow-works-title/);
});

test("the strip numbers the four steps in order and marks step 1 as current", async () => {
  const text = await source();
  const strip = stripSection(text);
  const steps = [
    "1. Capture what happened",
    "2. Prepare for review",
    "3. Approve in Today",
    "4. Copy and post it",
  ];
  let previous = -1;
  for (const step of steps) {
    const index = strip.indexOf(step);
    assert.ok(index > previous, `step in order: ${step}`);
    previous = index;
  }
  const stepOne = strip.slice(strip.indexOf('aria-current="step"'), strip.indexOf("2. Prepare for review"));
  assert.match(stepOne, /1\. Capture what happened/);
  assert.match(stepOne, /you are here/);
  assert.match(stepOne, /<u>1\. Capture what happened<\/u>/);
});

test("the strip notes Voice is one click with defaults and links to Voice and Today", async () => {
  const text = await source();
  const strip = stripSection(text);
  assert.match(strip, /<Link href="\/voice">/);
  assert.match(strip, /<Link href="\/today">/);
  assert.match(strip, /one click/);
  assert.match(strip, /defaults are fine to start/);
});

test("the strip ends with the concrete next action and uses plain words only", async () => {
  const text = await source();
  const strip = stripSection(text);
  const stepFourIndex = strip.indexOf("4. Copy and post it");
  const nextAction = strip.slice(strip.indexOf("Start now:"));
  assert.ok(strip.indexOf("Start now:") > stepFourIndex, "next action comes after step 4");
  assert.match(nextAction, /write yours in the box below/);
  assert.match(nextAction, /Use an example/);
  assert.doesNotMatch(strip, /Opportunit|canonical|intake|provenance|inference|autopilot/i);
});

test("existing save and prepare behavior stays in place for first-run users", async () => {
  const text = await source();
  assert.match(text, /application\.createManualSignal/);
  assert.match(text, /"Save signal"/);
  assert.match(text, /No AI call to save/);
  assert.match(text, /autopilotApplication\.prepareSignal\(signalId,\s*\{\s*onStage/);
  assert.match(text, /Prepare for review/);
});
