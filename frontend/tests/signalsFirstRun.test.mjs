import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { indexSignalDraftActions } from "../lib/application/browserTodayDecisionApplication.mjs";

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

test("editing thought details moves focus into the editor and restores it on save or cancel", () => {
  assert.match(component, /const headline = editHeadlineRef\.current;\s*headline\?\.focus\(\{ preventScroll: true \}\);\s*headline\?\.scrollIntoView\(\{ block: "center", behavior: "instant" \}\);/);
  assert.match(component, /<input ref=\{editHeadlineRef\} value=\{editDraft\.headline\}/);
  assert.match(component, /function finishEdit\(signalId\) \{\s*setEditingId\(null\);\s*setEditDraft\(null\);\s*setFocusSignalId\(signalId\);/);
  assert.match(component, /async function saveEdit[\s\S]+if \(!saved\) return;[\s\S]+finishEdit\(signalId\)/);
  assert.match(component, /onClick=\{\(\) => finishEdit\(signal\.signalId\)\} disabled=\{busy\}>Cancel/);
});

test("opening a workspace Plan rechecks Capture edits made while evaluation was pending", () => {
  const update = component.slice(component.indexOf("function updateForm"), component.indexOf("async function loadShared"));
  const action = component.slice(component.indexOf("async function openShared"), component.indexOf("function useExampleSignal"));
  assert.match(update, /captureEdits\.current \+= 1/);
  assert.match(action, /const startedAtEdit = captureEdits\.current;[\s\S]*await .*\.evaluateSignal\(signalId\)[\s\S]*if \(captureEdits\.current !== startedAtEdit\) \{\s*setMessage\(unsavedMessage\);\s*return;\s*\}[\s\S]*window\.location\.assign/);
});

test("draft requirements are visible and optional details stay collapsed", () => {
  assert.match(component, /Drafting requires owner access and a configured model/);
  assert.match(component, /<details className=\{styles\.options\}>\s*<summary>Privacy and optional details/);
  assert.match(component, /<details className=\{styles\.options\}>\s*<summary>Filter saved thoughts/);
  assert.doesNotMatch(component, /className=\{styles\.stats\}|id="workspace-content"/);
});

test("saved thoughts reopen reviewable and approved drafts from the local inbox after refresh", () => {
  const load = component.slice(component.indexOf("const reload = useCallback"), component.indexOf("const projectOptions"));
  assert.match(load, /todayApplication\.listInbox\(\)\.catch\(\(\) => null\)/);
  assert.match(load, /setReviewInbox\(inbox\)/);
  assert.doesNotMatch(load, /prepareSignal|checkOwnerSession|evaluateSignal/);
  assert.match(component, /indexSignalDraftActions\(newestFirst, reviewInbox\)/);
  assert.match(component, /draftActionBySignalId\.get\(signal\.signalId\)/);
  assert.match(component, /isActive && draftAction\s*\? \{ href: reviewHref\(draftAction\.opportunityId\)/);
  assert.match(component, /feedback\?\.href \? feedback : savedDraftAction/);
  assert.match(component, /href=\{nextAction\.href\}>\{nextAction\.label\}<\/Link>/);
});

function inboxDecision(opportunityId, signalId) {
  return { opportunity: { opportunityId }, sourceSignal: signalId ? { signalId } : null };
}

test("review and copy recovery bind the exact reviewed source even when another source sorts first", () => {
  const opportunities = [
    { opportunityId: "grouped", signalIds: ["a-secondary", "first", "second"] },
    { opportunityId: "second-own", signalIds: ["second"] },
  ];
  const inbox = {
    decisions: [inboxDecision("grouped", "first"), inboxDecision("second-own", "second"), inboxDecision("orphaned", "first")],
    comingUp: [{ opportunityId: "grouped", destinations: [{ sourceSignalId: "first" }] }],
  };
  assert.deepEqual(
    indexSignalDraftActions(opportunities, inbox),
    new Map([["first", { opportunityId: "grouped", kind: "review" }], ["second", { opportunityId: "second-own", kind: "review" }]]),
  );
  assert.deepEqual(
    indexSignalDraftActions(opportunities, { comingUp: inbox.comingUp }),
    new Map([["first", { opportunityId: "grouped", kind: "review" }]]),
  );
  for (const source of ["second", "unrelated", null]) {
    const conflictedInbox = { ...inbox, decisions: [...inbox.decisions, inboxDecision("grouped", source)] };
    assert.deepEqual(indexSignalDraftActions(opportunities, conflictedInbox), new Map([["second", { opportunityId: "second-own", kind: "review" }]]));
  }
});

test("recovery chooses the newest reviewable opportunity and skips thoughts with no inbox entry", () => {
  const opportunities = [
    { opportunityId: "new-unprepared", signalIds: ["first"] },
    { opportunityId: "recent-review", signalIds: ["first"] },
    { opportunityId: "old-review", signalIds: ["first"] },
    { opportunityId: "unprepared", signalIds: ["second"] },
  ];
  assert.deepEqual(
    indexSignalDraftActions(opportunities, {
      decisions: [inboxDecision("recent-review", "first"), inboxDecision("old-review", "first"), inboxDecision("unprepared", "unrelated")],
    }),
    new Map([["first", { opportunityId: "recent-review", kind: "review" }]]),
  );
  assert.deepEqual(indexSignalDraftActions(opportunities, null), new Map());
});

test("Capture resumes actionable interrupted work only from an unambiguous thought", () => {
  const opportunities = [
    { opportunityId: "interrupted", signalIds: ["first"] },
    { opportunityId: "shared", signalIds: ["third", "fourth"] },
    { opportunityId: "failed", signalIds: ["second"] },
    { opportunityId: "checks", signalIds: ["fifth"] },
    { opportunityId: "missing-revision", signalIds: ["sixth"] },
    { opportunityId: "conflicting-review", signalIds: ["seventh"] },
  ];
  const inbox = {
    decisions: [inboxDecision("conflicting-review", "another-thought")],
    workState: [
      { opportunityId: "interrupted", stage: "generating" },
      { opportunityId: "shared", stage: "generating" },
      { opportunityId: "failed", stage: "generation_failed", retryable: false },
      { opportunityId: "checks", stage: "checks_pending", platformVariantRevisionId: "exact-revision" },
      { opportunityId: "missing-revision", stage: "checks_pending" },
      { opportunityId: "conflicting-review", stage: "generating" },
    ],
  };
  assert.deepEqual(indexSignalDraftActions(opportunities, inbox), new Map([
    ["first", { opportunityId: "interrupted", kind: "resume" }],
    ["fifth", { opportunityId: "checks", kind: "resume" }],
  ]));
  assert.match(component, /draftAction\.kind === "resume" \? "Resume drafts" : "Review drafts"/);
  assert.match(component, /draftAction\?\.kind !== "resume"[\s\S]*prepareForReview\(signal\.signalId\)/);
});

test("Capture reads the saved classification and checks privacy before requesting owner access", () => {
  const action = component.slice(component.indexOf("async function runDraftAction"), component.indexOf("async function prepareForReview"));
  assert.match(action, /await application\.readSignal\(signalId\)[\s\S]*assertRemoteInferenceAllowed\(signal\.privacyClassification\)[\s\S]*await checkOwnerSession\(\)/);
  assert.match(component, /inference_privacy_route_denied[\s\S]*Your thought is saved and kept in this browser/);
});
