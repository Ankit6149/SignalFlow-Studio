import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testDir, "../..");
const read = (relative) => fs.readFileSync(path.join(repoRoot, relative), "utf8");
const exists = (relative) => fs.existsSync(path.join(repoRoot, relative));

// Affirmative-claim bans only. Truthful negations ("GP2 remains not yet
// accepted", "does not post on your behalf") must keep passing, so each
// pattern requires the capability word adjacent to the claim verb.
const bannedAffirmativeClaims = [
  /GP2\s+(?:is\s+)?(?:accepted|live)\b/i,
  /GP2\s+(?:is\s+)?working\b/i,
  /Golden Path 2\s+(?:is\s+)?(?:accepted|complete)\b/i,
  /GP3\s+(?:is\s+)?(?:available|live|shipped)\b/i,
  /autopublish\w*\s+(?:is\s+)?(?:available|enabled|supported|included)\b/i,
  /supports?\s+autopublish/i,
  /auto-?post\w*\s+(?:is\s+)?(?:available|enabled|supported)\b/i,
  /publishes without approval|posts without (?:your\s+)?approval|fully autonomous/i,
  /native (?:Android|mobile) app\s+(?:is\s+)?(?:available|included)\b/i,
];

function assertNoAffirmativeClaims(content, relative) {
  for (const pattern of bannedAffirmativeClaims) {
    assert.doesNotMatch(content, pattern, `${relative} contains a banned affirmative claim: ${pattern}`);
  }
}

test("GP2 acceptance runbook and launch kit exist", () => {
  assert.equal(exists("docs/GP2_ACCEPTANCE_RUNBOOK.md"), true);
  assert.equal(exists("docs/LAUNCH_KIT.md"), true);
});

test("GP2 runbook sequences Gate-C with probe abort and evidence rules", () => {
  const runbook = read("docs/GP2_ACCEPTANCE_RUNBOOK.md");
  assert.match(runbook, /capture_probe=1/);
  assert.match(runbook, /8\/8|eight/i);
  assert.match(runbook, /401/);
  assert.match(runbook, /403/);
  assert.match(runbook, /429/);
  assert.match(runbook, /model_ineligible/);
  assert.match(runbook, /#315/);
  assert.match(runbook, /ProjectContextSnapshot/);
  assert.match(runbook, /AssetVersion/);
  assert.match(runbook, /visibility receipt/i);
  assert.match(runbook, /GOLDEN_PATH_2_OWNER_ACCEPTANCE\.md/);
  assert.match(runbook, /CURRENT_EXECUTION_STATE\.md/);
  assert.match(runbook, /npm test/);
  assert.match(runbook, /pytest -q/);
  assertNoAffirmativeClaims(runbook, "docs/GP2_ACCEPTANCE_RUNBOOK.md");
});

test("launch kit demos GP1 only with manual copy and limitations", () => {
  const kit = read("docs/LAUNCH_KIT.md");
  assert.match(kit, /Prepare for review/);
  assert.match(kit, /copy/i);
  assert.match(kit, /Limitations/);
  assert.match(kit, /CAPABILITY_MATRIX\.md/);
  assert.match(kit, /CURRENT_EXECUTION_STATE\.md/);
  assert.match(kit, /GP2_ACCEPTANCE_RUNBOOK\.md/);
  assert.match(kit, /<FULL-DEPLOYED-SHA>/);
  assert.match(kit, /Approval-first content operating system that turns meaningful work/);
  assert.match(kit, /content-operating-system/);
  assert.match(kit, /PWA/);
  assertNoAffirmativeClaims(kit, "docs/LAUNCH_KIT.md");
});

test("README and doc indexes link both new documents", () => {
  const readme = read("README.md");
  assert.match(readme, /GP2_ACCEPTANCE_RUNBOOK\.md/);
  assert.match(readme, /LAUNCH_KIT\.md/);

  const docsIndex = read("docs/README.md");
  assert.match(docsIndex, /GP2_ACCEPTANCE_RUNBOOK\.md/);
  assert.match(docsIndex, /LAUNCH_KIT\.md/);

  const acceptanceIndex = read("docs/acceptance/README.md");
  assert.match(acceptanceIndex, /GP2_ACCEPTANCE_RUNBOOK\.md/);
  assert.match(acceptanceIndex, /LAUNCH_KIT\.md/);
});
