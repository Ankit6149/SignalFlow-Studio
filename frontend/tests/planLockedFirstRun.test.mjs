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
    assert.match(text, /"Workspace" : "This browser"/, path);
    assert.doesNotMatch(text, /"Direct create"/, path);
  }
});

test("Plan opens saved local drafts without presenting the prepared angle as the owner's selection", async () => {
  const [plan, panel] = await Promise.all([
    source("../components/PlanWorkspace.js"),
    source("../components/CampaignPlanPanel.js"),
  ]);
  assert.match(plan, /<CampaignPlanPanel key=\{activeEntry\.key\} opportunity=\{active\} selectedAngle=\{selectedAngle\}/);
  assert.match(panel, /const \{ strategy, contentPiece \} = bundle;\s+if \(!selectedAngle && !strategy\)/);
  assert.match(panel, /contentPiece \? "Review your saved plan and drafts\."/);
  assert.match(panel, /strategy\?\.approvalOrigin === "autopilot_policy"/);
});

test("revision history labels the working version without implying publication", async () => {
  const [history, styles] = await Promise.all([
    source("../components/RevisionHistoryPanel.js"),
    source("../components/RevisionHistoryPanel.module.css"),
  ]);
  assert.match(history, /entry\.isCurrent \? "Current" : originLabel/);
  assert.doesNotMatch(styles, /content:\s*"[^"]*\blive\b[^"]*"/);
});
