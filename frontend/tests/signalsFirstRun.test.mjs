import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const component = await readFile(new URL("../components/SignalsWorkspace.js", import.meta.url), "utf8");

test("the example fills and focuses the thought without submitting it or overwriting an entry", () => {
  const handler = component.slice(component.indexOf("function useExampleSignal()"), component.indexOf("async function submitSignal"));
  assert.match(handler, /if \(form\.thought\.trim\(\)\) return;/);
  assert.match(handler, /updateForm\("thought", EXAMPLE_SIGNAL\)/);
  assert.match(handler, /thoughtInputRef\.current\?\.focus\(\)/);
  assert.doesNotMatch(handler, /createManualSignal|prepareSignal|evaluateSignal/);
  assert.match(component, /<button type="button"[^>]+onClick=\{useExampleSignal\}[^\n]*>Use an example/);
  assert.match(component, /<label htmlFor="signal-thought">What happened\?/);
  assert.match(component, /<textarea id="signal-thought" ref=\{thoughtInputRef\} value=\{form\.thought\}/);
});

test("the example is a short first-person lesson", () => {
  const [, example] = component.match(/const EXAMPLE_SIGNAL = "([^"]+)";/);
  assert.match(example, /^I /);
  assert.equal(example.split(/[.!?]+/).filter((part) => part.trim()).length, 3);
  assert.doesNotMatch(example, /\d|%|users|customers|revenue|followers/i);
});

test("saving stays local and focuses the saved thought even after a different history filter", () => {
  const save = component.slice(component.indexOf("async function submitSignal"), component.indexOf("async function runAction"));
  assert.match(save, /const saved = await application\.createManualSignal/);
  assert.match(save, /setLibraryFilters\(DEFAULT_LIBRARY_FILTERS\)/);
  assert.match(save, /setFocusSignalId\(saved\.signalId\)/);
  assert.doesNotMatch(save, /prepareSignal|evaluateSignal|checkOwnerSession/);
  assert.match(component, /focusedSignalRef\.current\.focus\(\)/);
  assert.match(component, /<button type="submit" disabled=\{busy\}>Save thought/);
});

test("draft requirements are visible and optional details stay collapsed", () => {
  assert.match(component, /Drafting requires owner access and a configured model/);
  assert.match(component, /<details className=\{styles\.options\}>\s*<summary>Privacy and optional details/);
  assert.match(component, /<details className=\{styles\.options\}>\s*<summary>Filter saved thoughts/);
  assert.doesNotMatch(component, /className=\{styles\.stats\}|id="workspace-content"/);
});
