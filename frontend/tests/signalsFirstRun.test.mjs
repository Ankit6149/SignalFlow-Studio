import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { indexSignalReviewOpportunities } from "../lib/application/browserTodayDecisionApplication.mjs";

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

test("saved thoughts reopen reviewable and approved drafts from the local inbox after refresh", () => {
  const load = component.slice(component.indexOf("const reload = useCallback"), component.indexOf("const projectOptions"));
  assert.match(load, /todayApplication\.listInbox\(\)\.catch\(\(\) => null\)/);
  assert.match(load, /setReviewInbox\(inbox\)/);
  assert.doesNotMatch(load, /prepareSignal|checkOwnerSession|evaluateSignal/);
  assert.match(component, /indexSignalReviewOpportunities\(newestFirst, reviewInbox\)/);
  assert.match(component, /reviewOpportunityBySignalId\.get\(signal\.signalId\)/);
  assert.match(component, /isActive && reviewOpportunityId\s*\? \{ href: reviewHref\(reviewOpportunityId\)/);
  assert.match(component, /feedback\?\.href \? feedback : savedReview/);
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
    indexSignalReviewOpportunities(opportunities, inbox),
    new Map([["first", "grouped"], ["second", "second-own"]]),
  );
  assert.deepEqual(
    indexSignalReviewOpportunities(opportunities, { comingUp: inbox.comingUp }),
    new Map([["first", "grouped"]]),
  );
  for (const source of ["second", "unrelated", null]) {
    const conflictedInbox = { ...inbox, decisions: [...inbox.decisions, inboxDecision("grouped", source)] };
    assert.deepEqual(indexSignalReviewOpportunities(opportunities, conflictedInbox), new Map([["second", "second-own"]]));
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
    indexSignalReviewOpportunities(opportunities, {
      decisions: [inboxDecision("recent-review", "first"), inboxDecision("old-review", "first"), inboxDecision("unprepared", "unrelated")],
    }),
    new Map([["first", "recent-review"]]),
  );
  assert.deepEqual(indexSignalReviewOpportunities(opportunities, null), new Map());
});

test("Capture reads the saved classification and checks privacy before requesting owner access", () => {
  const action = component.slice(component.indexOf("async function runDraftAction"), component.indexOf("async function prepareForReview"));
  assert.match(action, /await application\.readSignal\(signalId\)[\s\S]*assertRemoteInferenceAllowed\(signal\.privacyClassification\)[\s\S]*await checkOwnerSession\(\)/);
  assert.match(component, /inference_privacy_route_denied[\s\S]*Your thought is saved and kept in this browser/);
});
