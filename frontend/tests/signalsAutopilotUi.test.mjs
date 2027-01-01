import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const component = await readFile(new URL("../components/SignalsWorkspace.js", import.meta.url), "utf8");

test("both draft actions check the owner session before sending the saved thought", () => {
  const action = component.slice(component.indexOf("async function runDraftAction"), component.indexOf("function beginEdit"));
  assert.ok(action.indexOf("await checkOwnerSession()") < action.indexOf("await action()"));
  assert.match(action, /if \(access !== "ready"\)[\s\S]*?return;\s*\}\s*await action/);
  assert.match(action, /autopilotApplication\.prepareSignal\(signalId, \{\s*onStage/);
  assert.match(action, /opportunityApplication\.evaluateSignal\(signalId\)/);
  assert.match(component, /<OwnerSessionUnlockPanel\s+knownLocked/);
});

test("draft preparation reports each real blocker beside the saved thought", () => {
  assert.match(component, /codes\.includes\("owner_access_unconfigured"\)/);
  assert.match(component, /codes\.includes\("owner_session_required"\)/);
  assert.match(component, /codes\.includes\("inference_route_unavailable"\)/);
  assert.match(component, /status === "blocked_privacy"/);
  assert.match(component, /status === "not_worth_posting"/);
  assert.match(component, /feedback\.type === "error" \? "alert" : "status"/);
});

test("preparation links to the relevant review, plan, and Voice return without applying approval", () => {
  assert.match(component, /status === "ready_for_judgment"/);
  assert.match(component, /status === "partial_failure" && result\.reviewedCount > 0/);
  assert.match(component, /\/today\?opportunity=\$\{encodeURIComponent\(opportunityId\)\}/);
  assert.match(component, /status === "needs_voice"[\s\S]*?\/voice\?returnTo=\/signals&signal=/);
  assert.match(component, /status === "needs_plan"/);
  assert.match(component, /\/plan\?opportunity=\$\{encodeURIComponent\(opportunityId\)\}/);
  assert.doesNotMatch(component, /approveCurrentVariant|publishNow|autoPublish|\/api\/launch_kit|generateJSON|localStorage\.(?:setItem|removeItem|clear)\s*\(/);
});
