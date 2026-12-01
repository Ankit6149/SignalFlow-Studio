import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function source(path) {
  return readFile(new URL(path, import.meta.url), "utf8");
}

test("hosted opportunity state names a missing owner session explicitly", async () => {
  const application = await source("../lib/application/browserPlanOpportunityApplication.mjs");
  assert.match(application, /\[401, 403\]\.includes\(status\)/);
  assert.match(application, /status: "unavailable", code: "owner_session_required"/);
  // 503 stays a distinct unavailable state (owner_access_unconfigured convention).
  assert.match(application, /if \(status === 503\)/);
});

test("Plan never claims there are no opportunities while locked", async () => {
  const plan = await source("../components/PlanWorkspace.js");
  assert.match(plan, /const hostedLocked = hostedState\.status === "unavailable" && hostedState\.code === "owner_session_required"/);
  assert.match(plan, /hostedLocked \? "Locked" : "No opportunities yet"/);
  assert.match(plan, /Unlock above to see work from your connected sources\./);
  assert.match(plan, /you can start without unlocking/);
});

test("Plan warns in plain words when connected ideas cannot load", async () => {
  const plan = await source("../components/PlanWorkspace.js");
  assert.match(plan, /hostedState\.status !== "ready" && !hostedLocked/);
  assert.match(plan, /Ideas from your connected sources could not load right now, so this list may be incomplete/);
  assert.doesNotMatch(plan, /persisted opportunities|hosted source path|Direct-create planning/);
});

test("origin labels read as plain English everywhere they appear", async () => {
  for (const path of ["../components/PlanWorkspace.js", "../components/TodayWorkspace.js", "../components/TodayOpportunityQueue.js"]) {
    const text = await source(path);
    assert.match(text, /"Connected source" : "Created here"/, path);
    assert.doesNotMatch(text, /"Direct create"/, path);
  }
});
