import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { mergeTodayComingUp, mergeTodayDecisions, mergeTodayWorkState, hostedTodayIsResolved } from "../lib/application/todayDecisionSources.mjs";
import {
  createBrowserHostedTodayDecisionClient,
  normalizeHostedTodayComingUpItem,
  normalizeHostedTodayDecision,
  normalizeHostedTodayWorkItem,
} from "../lib/infrastructure/browserHostedTodayDecisionClient.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(here, "..");
const read = (relative) => fs.readFileSync(path.join(frontendRoot, relative), "utf8");

function decision(overrides = {}) {
  return {
    decisionId: "platform-review:variant-1:revision-1",
    platformVariantId: "variant-1",
    platformVariantRevisionId: "revision-1",
    platformVariantReviewId: "review-1",
    destination: "linkedin",
    revisionNumber: 1,
    reviewedAt: "2026-09-02T10:00:00.000Z",
    mediaBindings: [],
    findings: [],
    ...overrides,
  };
}

function workItem(overrides = {}) {
  return {
    workId: "platform-work:variant-1:none:generation_failed",
    platformVariantId: "variant-1",
    contentPieceId: "piece-1",
    opportunityId: "opportunity-1",
    destination: "linkedin",
    priority: "attention",
    stage: "generation_failed",
    label: "Draft generation failed · retry available",
    explanation: "LinkedIn stopped on a transient generation failure.",
    failureCode: "provider_unavailable",
    retryable: true,
    recoveryAction: "retry_destination",
    correlationId: "provider-safe-ref",
    updatedAt: "2026-09-02T10:30:00.000Z",
    ...overrides,
  };
}

function comingUpItem(overrides = {}) {
  return {
    comingUpId: "coming-up:piece-1",
    contentPieceId: "piece-1",
    narrativeStrategyId: "strategy-1",
    opportunityId: "opportunity-1",
    strategyTitle: "Architecture decision",
    canonicalIntent: "Explain the exact approved architecture decision.",
    purpose: "Share the implementation lesson.",
    schedulingState: "not_scheduled",
    destinations: [{
      destination: "linkedin",
      platformVariantId: "variant-approved-1",
      platformVariantRevisionId: "revision-approved-1",
      status: "approved",
    }],
    updatedAt: "2026-09-02T11:00:00.000Z",
    ...overrides,
  };
}

test("hosted Today browser contract marks canonical server decisions as hosted", () => {
  const normalized = normalizeHostedTodayDecision(decision());
  assert.equal(normalized.origin, "hosted");
  assert.equal(normalized.destination, "linkedin");
  assert.equal(normalized.platformVariantRevisionId, "revision-1");
  assert.throws(
    () => normalizeHostedTodayDecision(decision({ destination: "instagram" })),
    (error) => error?.code === "hosted_today_contract_invalid",
  );
});

test("hosted Today browser client is owner-session aware and non-cacheable", async () => {
  const calls = [];
  const client = createBrowserHostedTodayDecisionClient({
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({
        ok: true,
        workspaceId: "owner-workspace",
        decisions: [decision()],
        workState: [workItem()],
        comingUp: [comingUpItem()],
      }), { status: 200, headers: { "content-type": "application/json" } });
    },
  });
  const result = await client.listDecisions();
  assert.equal(result.decisions.length, 1);
  assert.equal(result.decisions[0].origin, "hosted");
  assert.equal(result.workState.length, 1);
  assert.equal(result.workState[0].origin, "hosted");
  assert.equal(result.comingUp.length, 1);
  assert.equal(result.comingUp[0].origin, "hosted");
  assert.equal(calls[0].url, "/api/today/decisions");
  assert.equal(calls[0].options.credentials, "same-origin");
  assert.equal(calls[0].options.cache, "no-store");
});

test("hosted Today work-state contract is bounded and merges hosted canonical state over mirrored local state", () => {
  const normalized = normalizeHostedTodayWorkItem(workItem());
  assert.equal(normalized.origin, "hosted");
  assert.equal(normalized.priority, "attention");
  assert.equal(normalized.contentPieceId, "piece-1");
  assert.equal(normalized.retryable, true);
  assert.equal(normalized.failureCode, "provider_unavailable");
  assert.equal(normalized.recoveryAction, "retry_destination");
  assert.equal(normalized.correlationId, "provider-safe-ref");
  assert.throws(
    () => normalizeHostedTodayWorkItem(workItem({ priority: "urgent" })),
    (error) => error?.code === "hosted_today_contract_invalid",
  );

  assert.throws(
    () => normalizeHostedTodayWorkItem(workItem({ contentPieceId: "" })),
    (error) => error?.code === "hosted_today_contract_invalid",
  );
  assert.throws(
    () => normalizeHostedTodayWorkItem(workItem({ failureCode: "bad failure payload!" })),
    (error) => error?.code === "hosted_today_contract_invalid",
  );

  const local = workItem({ explanation: "browser copy" });
  const hosted = workItem({ explanation: "canonical hosted copy" });
  const merged = mergeTodayWorkState({ local: [local], hosted: [hosted] });
  assert.equal(merged.length, 1);
  assert.equal(merged[0].origin, "hosted");
  assert.equal(merged[0].explanation, "canonical hosted copy");
});

test("hosted Today work contract accepts bounded capture state without inventing manual retry", () => {
  const normalized = normalizeHostedTodayWorkItem(workItem({
    workId: "capture-work:capture-job-1",
    stage: "capture_retrying",
    priority: "progress",
    label: "Screenshot capture retrying",
    explanation: "LinkedIn screenshot capture is retrying from durable state.",
    failureCode: "worker_unavailable",
    retryable: false,
    recoveryAction: null,
    correlationId: "capture-job-1",
  }));
  assert.equal(normalized.stage, "capture_retrying");
  assert.equal(normalized.retryable, false);
  assert.equal(normalized.failureCode, "worker_unavailable");
  assert.equal(normalized.correlationId, "capture-job-1");
});

test("hosted Today coming-up contract stays approved-only, unscheduled, and prefers hosted canonical projection", () => {
  const normalized = normalizeHostedTodayComingUpItem(comingUpItem());
  assert.equal(normalized.origin, "hosted");
  assert.equal(normalized.schedulingState, "not_scheduled");
  assert.equal(normalized.destinations[0].platformVariantRevisionId, "revision-approved-1");
  assert.throws(
    () => normalizeHostedTodayComingUpItem(comingUpItem({ schedulingState: "scheduled" })),
    (error) => error?.code === "hosted_today_contract_invalid",
  );

  const local = comingUpItem({ canonicalIntent: "browser copy" });
  const hosted = comingUpItem({ canonicalIntent: "canonical hosted copy" });
  const merged = mergeTodayComingUp({ local: [local], hosted: [hosted] });
  assert.equal(merged.length, 1);
  assert.equal(merged[0].origin, "hosted");
  assert.equal(merged[0].canonicalIntent, "canonical hosted copy");
});

test("Today decision merging preserves both sources and prefers hosted canonical state on identical decision identity", () => {
  const localOnly = decision({ decisionId: "local-only", reviewedAt: "2026-09-02T09:00:00.000Z" });
  const mirroredLocal = decision({ decisionId: "mirrored", content: "browser copy" });
  const hosted = decision({ decisionId: "mirrored", content: "canonical hosted copy", reviewedAt: "2026-09-02T11:00:00.000Z" });

  const merged = mergeTodayDecisions({ local: [localOnly, mirroredLocal], hosted: [hosted] });
  assert.deepEqual(merged.map((item) => item.decisionId), ["mirrored", "local-only"]);
  assert.equal(merged[0].origin, "hosted");
  assert.equal(merged[0].content, "canonical hosted copy");
  assert.equal(merged[1].origin, "local");
  assert.equal(hostedTodayIsResolved("ready"), true);
  assert.equal(hostedTodayIsResolved("error"), false);
});

test("hosted review dependencies compose Today and bounded change requests over the same Postgres repositories", () => {
  const dependencies = read("lib/server/hostedPlatformReviewDependencies.mjs");
  assert.match(dependencies, /createPlatformChangeRequestApplication/);
  assert.match(dependencies, /createTodayDecisionApplication/);
  assert.match(dependencies, /createPostgresDurableJobRepository/);
  assert.match(dependencies, /const changeApplication = createPlatformChangeRequestApplication/);
  assert.match(dependencies, /const todayApplication = createTodayDecisionApplication/);
  assert.match(dependencies, /contentPlanningRepository,/);
  assert.match(dependencies, /contentReviewRepository,/);
  assert.match(dependencies, /const durableJobRepository = createPostgresDurableJobRepository/);
  assert.match(dependencies, /durableJobRepository,/);
  assert.match(dependencies, /contentSignalRepository: opportunityCore\.contentSignalRepository/);
  assert.match(dependencies, /contentOpportunityRepository: opportunityCore\.contentOpportunityRepository/);
});

test("hosted Today route stays owner-only, no-store, and derives decisions instead of creating a second state store", () => {
  const route = read("app/api/today/decisions/route.js");
  assert.match(route, /requireOwnerAccess\(request\)/);
  assert.match(route, /cache-control": "private, no-store, max-age=0"/);
  assert.match(route, /apps\.todayApplication\.listInbox\(\)/);
  assert.match(route, /workState: inbox\.workState/);
  assert.match(route, /comingUp: inbox\.comingUp/);
  assert.doesNotMatch(route, /INSERT|UPDATE|DELETE/);
});

test("hosted change requests reject stale exact revision context before inference", () => {
  const route = read("app/api/platform-review/change-request/route.js");
  assert.match(route, /const expectedCurrentRevisionId = opaque\(body\.expectedCurrentRevisionId/);
  assert.match(route, /apps\.changeApplication\.requestChange\(platformVariantId, changeRequest, \{ expectedCurrentRevisionId \}\)/);
  assert.match(route, /"stale_revision_context", "stale_planning_contract", "stale_change_source"/);
  assert.match(route, /requireOwnerAccess\(request\)/);
  assert.match(route, /MAX_CHANGE_REQUEST_LENGTH = 2000/);
  assert.match(route, /cache-control": "private, no-store, max-age=0"/);
});

test("Today dispatches hosted judgments to hosted persistence and exact-media adapters without weakening local review", () => {
  const today = read("components/TodayWorkspace.js");
  assert.match(today, /createBrowserHostedTodayDecisionClient/);
  assert.match(today, /createBrowserHostedPlatformReviewClient/);
  assert.match(today, /createBrowserHostedChangeRequestClient/);
  assert.match(today, /createBrowserHostedExactMediaPreviewAdapter/);
  assert.match(today, /createBrowserHostedGp2PreparationClient/);
  assert.match(today, /hostedPreparationClient\.prepareContentPiece\(item\.contentPieceId\)/);
  assert.match(today, /Promise\.allSettled/);
  assert.match(today, /todayApplication\.listInbox\(\)/);
  assert.match(today, /hostedTodayClient\.listInbox\(\)/);
  assert.match(today, /mergeTodayDecisions\(\{\s*local: localInbox\?\.decisions,\s*hosted: focusedOpportunity \? \[\] : hostedInbox\?\.decisions/);
  assert.match(today, /mergeTodayWorkState\(\{\s*local: localInbox\?\.workState,\s*hosted: focusedOpportunity \? \[\] : hostedInbox\?\.workState/);
  assert.match(today, /mergeTodayComingUp\(\{\s*local: localInbox\?\.comingUp,\s*hosted: focusedOpportunity \? \[\] : hostedInbox\?\.comingUp/);
  assert.match(today, /item\.origin === "hosted"/);
  assert.match(today, /hostedReviewClient\.approveRevision/);
  assert.match(today, /visibleMedia: mediaState\?\.visibleMedia \|\| \[\]/);
  assert.match(today, /hostedReviewClient\.rejectRevision/);
  assert.match(today, /hostedChangeClient\.requestChange/);
  assert.match(today, /expectedCurrentRevisionId: item\.platformVariantRevisionId/);
  assert.match(today, /hostedReviewClient\.reviewRevision/);
  assert.match(today, /previewAdapter=\{item\.origin === "hosted" \? hostedPreviewAdapter : null\}/);
  assert.match(today, /item\.origin !== "hosted" &&/);
  assert.match(today, /localDecisionStatus === "ready"/);
  assert.match(today, /hostedDecisionStatus === "ready"/);
  assert.match(today, /Today will not claim all clear/i);
});

test("hosted inbox preserves exact approved text and segment order through the owner client", async () => {
  const destination = {
    ...comingUpItem().destinations[0],
    destination: "x",
    content: "A line with spacing.\n\nA second line.",
    segments: [" First post", "Second post "],
  };
  const client = createBrowserHostedTodayDecisionClient({
    fetchImpl: async () => Response.json({
      ok: true,
      workspaceId: "owner-workspace",
      decisions: [],
      workState: [],
      comingUp: [comingUpItem({ destinations: [destination] })],
    }),
  });
  const current = (await client.listInbox()).comingUp[0].destinations[0];
  assert.deepEqual(current, destination);
  const legacy = normalizeHostedTodayComingUpItem(comingUpItem());
  assert.equal(legacy.destinations[0].content, "");
  assert.deepEqual(legacy.destinations[0].segments, []);
  const unapproved = normalizeHostedTodayComingUpItem(comingUpItem({ destinations: [{ ...destination, status: "review" }] }));
  assert.equal(unapproved.destinations[0].content, "");
  assert.deepEqual(unapproved.destinations[0].segments, []);
});
