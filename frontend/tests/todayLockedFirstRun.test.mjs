import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function source(path) {
  return readFile(new URL(path, import.meta.url), "utf8");
}

test("Today treats a missing owner session as locked, not as an error", async () => {
  const today = await source("../components/TodayWorkspace.js");
  assert.match(today, /const hostedLocked = hostedDecisionStatus === "error"/);
  assert.match(today, /hostedDecisionError\?\.status === 401 \|\| hostedDecisionError\?\.code === "owner_session_required"/);
  // The red alert is for genuine failures; the unlock bar already covers locked.
  assert.match(today, /\{hostedDecisionStatus === "error" && !hostedLocked && !focusedOpportunity && \(/);
});

test("locked fresh users still get the Capture your first Signal starter", async () => {
  const today = await source("../components/TodayWorkspace.js");
  assert.match(today, /!sourcesLoading && \(opportunityCount === 0 \|\| opportunityCount === -1\)/);
  assert.match(today, /Capture your first Signal\./);
});

test("Today never claims all clear while the hosted source is unreadable", async () => {
  const today = await source("../components/TodayWorkspace.js");
  assert.match(today, /const allClear = !focusedOpportunity && !inboxLoading && !sourcesLoading[\s\S]*?hostedDecisionStatus === "ready"/);
  assert.match(today, /Today will not claim all clear until it can check/);
});

test("Today locked and unavailable copy is plain, not internal jargon", async () => {
  const today = await source("../components/TodayWorkspace.js");
  const queue = await source("../components/TodayOpportunityQueue.js");
  for (const text of [today, queue]) {
    assert.doesNotMatch(text, /Direct-create (decisions|opportunities)/);
    assert.doesNotMatch(text, /remain usable|remain actionable/);
    assert.doesNotMatch(text, /Connected-source (review decisions|opportunit)/);
  }
  assert.match(today, /Work from your connected sources is locked\. Unlock above to see it/);
});

test("empty opportunity queue stays silent while locked or unavailable", async () => {
  const queue = await source("../components/TodayOpportunityQueue.js");
  assert.match(queue, /hostedState\.status === "unavailable" \? null/);
  assert.match(queue, /Ideas from connected sources could not load right now/);
});
