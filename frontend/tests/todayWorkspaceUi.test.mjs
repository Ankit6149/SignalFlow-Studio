import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function source(path) {
  return readFile(new URL(path, import.meta.url), "utf8");
}

test("Today is a real shared-shell route and not a roadmap placeholder", async () => {
  const shell = await source("../components/WorkspaceShell.js");
  const page = await source("../app/today/page.js");
  assert.match(shell, /id: "today", label: "Today", href: "\/today", status: "available"/);
  assert.doesNotMatch(shell, /id: "today", label: "Today", status: "next"/);
  assert.match(page, /TodayWorkspace/);
  assert.match(page, /Review only the exact content decisions that need your judgment/);
});

test("Today keeps the primary owner interaction to judgment rather than workflow administration", async () => {
  const component = await source("../components/TodayWorkspace.js");
  assert.match(component, /Review drafts/);
  assert.match(component, /Nothing needs your judgment/);
  assert.match(component, /blocked \? "Resolve blockers first" : mediaApprovalBlocked \? "Resolve exact media preview" : busy \? "Saving…" : item\.mediaBindings\?\.length \? "Approve text \+ media" : "Approve"/);
  assert.match(component, />Request change<\/button>/);
  assert.match(component, />Reject<\/button>/);
  assert.match(component, /<summary>Checks and source<\/summary>/);
  assert.doesNotMatch(component, /Run checks|Choose this direction|Build campaign plan|Generate drafts|Select a narrative direction/);
});

test("Today includes the destination in accessible names for repeated draft actions", async () => {
  const component = await source("../components/TodayWorkspace.js");
  assert.match(component, /const destination = destinationLabel\(item\.destination\)/);
  assert.match(component, /aria-label=\{`\$\{approveLabel\} for \$\{destination\}`\}[^>]+onClick=\{\(\) => approve\(item\)\}/);
  assert.match(component, /aria-label=\{`Request change for \$\{destination\}`\}[^\n]+>Request change/);
  assert.match(component, /aria-label=\{`Reject for \$\{destination\}`\}[^\n]+>Reject/);
  assert.match(component, /aria-label=\{`\$\{manualLabel\} for \$\{destinationLabel\(destination\.destination\)\}`\}/);
});

test("Today separates blocked work from approval-ready judgment using real review state", async () => {
  const component = await source("../components/TodayWorkspace.js");
  const attentionIndex = component.indexOf('label: "Needs changes"');
  const approvalIndex = component.indexOf('label: "Awaiting approval"');
  assert.ok(attentionIndex >= 0);
  assert.ok(approvalIndex > attentionIndex, "blocking work should be presented before approval-ready work");
  assert.match(component, /decisions\.filter\(\(item\) => item\.reviewVerdict === "block"\)/);
  assert.match(component, /decisions\.filter\(\(item\) => item\.reviewVerdict !== "block"\)/);
  assert.match(component, /Resolve the issues below or reject the draft/);
  assert.match(component, /Read each draft before approving it/);
  assert.doesNotMatch(component, />NEEDS YOU</);
});

test("Today keeps approved copy above secondary opportunities and progress", async () => {
  const component = await source("../components/TodayWorkspace.js");
  const operationalAttention = component.indexOf('items={attentionWork}');
  const decisionQueue = component.indexOf('decisions.length > 0');
  const opportunityQueue = component.lastIndexOf('<TodayOpportunityQueue');
  const progress = component.indexOf('items={progressWork}');
  const comingUp = component.indexOf('<TodayComingUpSection items={comingUp}');
  assert.ok(operationalAttention >= 0);
  assert.ok(decisionQueue > operationalAttention);
  assert.ok(comingUp > decisionQueue);
  assert.ok(opportunityQueue > comingUp);
  assert.ok(progress > opportunityQueue);
  assert.match(component, /label="ATTENTION REQUIRED"/);
  assert.match(component, /label="IN PROGRESS"/);
  assert.match(component, /workState\.length === 0/);
});

test("Today presents approved draft text for manual copy", async () => {
  const component = await source("../components/TodayWorkspace.js");
  assert.match(component, /Ready to copy/);
  assert.match(component, /Copy an approved draft and paste it into LinkedIn or X yourself/);
  assert.match(component, /item\.destinations\.map/);
  assert.match(component, /View approved text/);
  assert.match(component, /mergeTodayComingUp/);
  assert.doesNotMatch(component, /scheduledAt|exactPublishAt|calendar slot/);
});

test("opening manual Copy revalidates approval before mounting selectable text", async () => {
  const component = await source("../components/TodayWorkspace.js");
  assert.match(component, /onClick=\{\(\) => onCopy\(item\.origin, destination, \{ manual: true \}\)\}/);
  assert.match(component, /\{manualCopy && \(\s*<textarea/);
  const copy = component.slice(component.indexOf("async function copyExactText"), component.indexOf("async function approve(item)"));
  assert.match(copy, /if \(!await confirmApprovalForCopy\(snapshot, attempt\)\) return;\s*if \(manual\)/);
  assert.match(copy, /catch \{\s*if \(attempt === copyAttempt\.current && await confirmApprovalForCopy\(snapshot, attempt\)\)/);
});

test("Today production state stays truthful about generation, checks, and required media", async () => {
  const component = await source("../components/TodayWorkspace.js");
  assert.match(component, /mergeTodayWorkState/);
  assert.match(component, /item\.variantStatus/);
  assert.match(component, /item\.explanation/);
  assert.match(component, /\/plan\?opportunity=\$\{encodeURIComponent\(item\.opportunityId\)\}/);
  assert.doesNotMatch(component, /scheduled publication|publish at|calendar slot/i);
});

test("Today capture progress and terminal failures stay visible without a generic capture retry button", async () => {
  const component = await source("../components/TodayWorkspace.js");
  assert.match(component, /item\.stage === "generation_failed" && item\.retryable/);
  assert.doesNotMatch(component, /item\.stage\.startsWith\("capture_"\)[\s\S]{0,240}Retry destination/);
  assert.match(component, /item\.correlationId/);
  assert.match(component, /Open Plan/);
});

test("Today retries generation and runs checks against the resulting exact revision", async () => {
  const component = await source("../components/TodayWorkspace.js");
  const css = await source("../components/TodayWorkspace.module.css");
  assert.match(component, /createBrowserPlatformGenerationApplication/);
  assert.match(component, /createBrowserHostedGp2PreparationClient/);
  assert.match(component, /async function retryWork\(item\)/);
  assert.match(component, /if \(!canRetryWork\(item\)\) return/);
  assert.match(component, /hostedReviewClient\.reviewRevision\(item\.platformVariantId, item\.platformVariantRevisionId, \{\s*expectedCurrentRevisionId: item\.platformVariantRevisionId/);
  assert.match(component, /item\.stage === "checks_pending" && Boolean\(item\.platformVariantRevisionId\)/);
  assert.match(component, /reviewApplication\.reviewRevision\(item\.platformVariantId, revisionId, \{\s*expectedCurrentRevisionId: revisionId/);
  assert.match(component, /Retry checks/);
  assert.match(component, /hostedPreparationClient\.prepareContentPiece\(item\.contentPieceId\)/);
  assert.match(component, /generationApplication\.generateVariant\(item\.platformVariantId, item\.stage === "generating" \? \{\s*expectedGenerationUpdatedAt: item\.updatedAt,\s*\} : \{\s*expectedFailureUpdatedAt: item\.updatedAt/);
  assert.match(component, /item\.origin === "local" && item\.stage === "generating"/);
  assert.match(component, /item\.stage === "generation_failed" && item\.retryable/);
  assert.match(component, /Retry destination/);
  assert.match(component, /item\.correlationId/);
  assert.match(component, /Recovery ref/);
  assert.match(css, /\.workStateActions/);
  assert.match(css, /\.workStateCopy code/);
});

test("Today delegates to application services and binds judgment to the exact visible revision", async () => {
  const component = await source("../components/TodayWorkspace.js");
  assert.match(component, /createBrowserTodayDecisionApplication/);
  assert.match(component, /createBrowserPlatformReviewApplication/);
  assert.match(component, /createBrowserPlatformChangeRequestApplication/);
  assert.match(component, /todayApplication\.listInbox\(\)/);
  assert.match(component, /reviewApplication\.approveRevision\(item\.platformVariantId, item\.platformVariantRevisionId/);
  assert.equal(component.match(/expectedReviewId: item\.platformVariantReviewId/g)?.length, 2);
  assert.match(component, /reviewApplication\.rejectRevision\(item\.platformVariantId, item\.platformVariantRevisionId/);
  assert.match(component, /expectedCurrentRevisionId:\s*item\.platformVariantRevisionId/);
  assert.match(component, /changeApplication\.requestChange\(item\.platformVariantId, instruction, \{\s*expectedCurrentRevisionId: item\.platformVariantRevisionId/);
  assert.doesNotMatch(component, /\/api\/|generateJSON|localStorage\.(setItem|removeItem)/);
});

test("Today fails safe when its visible decision became stale", async () => {
  const component = await source("../components/TodayWorkspace.js");
  assert.match(component, /error\?\.code === "stale_revision_context"/);
  assert.match(component, /newer revision became current/i);
  assert.match(component, /unseen content/i);
});

test("Today composes requested revision plus exact critics so the owner returns directly to judgment", async () => {
  const component = await source("../components/TodayWorkspace.js");
  const requestIndex = component.indexOf("await changeApplication.requestChange");
  const reviewIndex = component.indexOf("await reviewApplication.reviewRevision", requestIndex);
  assert.ok(requestIndex >= 0, "Today should request a bounded exact revision through the application service");
  assert.ok(reviewIndex > requestIndex, "Today should re-run critics after the requested revision is persisted");
  assert.match(component, /reviewApplication\.reviewRevision\(item\.platformVariantId, nextRevision\.platformVariantRevisionId, \{\s*expectedCurrentRevisionId: nextRevision\.platformVariantRevisionId/);
  assert.match(component, /revisionCreated = true/);
  assert.match(component, /new revision was saved, but its checks did not finish/i);
  assert.match(component, /It will not appear as approval-ready until checks complete/i);
});

test("blocked review or unresolved exact media prevents approval in the primary decision row", async () => {
  const component = await source("../components/TodayWorkspace.js");
  assert.match(component, /const blocked = item\.reviewVerdict === "block"/);
  assert.match(component, /const mediaApprovalBlocked = Boolean\(item\.mediaBindings\?\.length && !mediaPreviewStates\[item\.decisionId\]\?\.ready\)/);
  assert.match(component, /disabled=\{Boolean\(busyId\) \|\| blocked \|\| mediaApprovalBlocked\}/);
  assert.match(component, /blocked \? "Resolve blockers first"/);
  assert.match(component, /mediaApprovalBlocked \? "Resolve exact media preview"/);
  assert.match(component, /blocked \? styles\.primaryAction : styles\.secondaryAction/);
});

test("Today visual system stays restrained, responsive and focus-safe", async () => {
  const css = await source("../components/TodayWorkspace.module.css");
  assert.match(css, /background:transparent/);
  assert.match(css, /color:#181714/);
  assert.match(css, /#8b713d/);
  assert.match(css, /#fcfbf8/);
  assert.match(css, /@media\s*\(\s*max-width:\s*800px\s*\)/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /box-shadow:0 9px 24px rgba\(24,23,20,\.025\)/);
  assert.doesNotMatch(css, /border-radius:\s*(1rem|2rem|3rem)/);
});

test("Today reads the live route query and keeps approved drafts reachable in Plan", async () => {
  const component = await source("../components/TodayWorkspace.js");
  assert.match(component, /const focusedOpportunity = useSearchParams\(\)\.get\("opportunity"\)/);
  const approved = component.slice(component.indexOf("function TodayComingUpSection"), component.indexOf("function TodayExactMediaPreview"));
  assert.match(approved, /Open Plan<\/Link>/);
});
