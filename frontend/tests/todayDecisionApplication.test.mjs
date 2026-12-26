import test from "node:test";
import assert from "node:assert/strict";
import { createManualContentSignal } from "../lib/domain/contentSignals.mjs";
import { createContentOpportunity } from "../lib/domain/contentOpportunities.mjs";
import {
  approveNarrativeStrategy,
  createNarrativeStrategy,
  createPlannedPlatformVariant,
  createPrimaryContentPiece,
  normalizePlatformVariant,
} from "../lib/domain/contentPlanning.mjs";
import {
  attachPlatformVariantRevision,
  createPlatformVariantRevision,
  createRequestedPlatformVariantRevision,
} from "../lib/domain/platformVariantRevisions.mjs";
import {
  createPlatformVariantApproval,
  createPlatformVariantReview,
} from "../lib/domain/platformVariantReviews.mjs";
import { createTodayDecisionApplication, projectOwnerCaptureWorkState, projectOwnerComingUp, projectOwnerDecisions, projectOwnerWorkState } from "../lib/application/todayDecisionApplication.mjs";
import { createBrowserTodayDecisionApplication } from "../lib/application/browserTodayDecisionApplication.mjs";
import { createMemoryContentPlanningRepository } from "../lib/infrastructure/contentPlanningAdapters.mjs";
import { createMemoryContentReviewRepository } from "../lib/infrastructure/contentReviewAdapters.mjs";
import { createMemoryContentOpportunityRepository } from "../lib/infrastructure/contentOpportunityAdapters.mjs";
import { createMemoryContentSignalRepository } from "../lib/infrastructure/contentSignalAdapters.mjs";
import { JOB_STATUSES, JOB_TYPES, createMemoryDurableJobRepository, normalizeDurableJob } from "../lib/domain/durableJobs.mjs";

const WORKSPACE = "local-personal";
const T1 = "2026-08-17T15:00:00.000Z";
const T2 = "2026-08-17T15:10:00.000Z";
const T3 = "2026-08-17T15:20:00.000Z";

function buildFixture({ reviewVerdict = "pass" } = {}) {
  const signal = createManualContentSignal({
    signalId: "signal-today",
    workspaceId: WORKSPACE,
    headline: "Privacy changed the architecture",
    summary: "A privacy constraint moved model choice behind a routing boundary.",
    observedAt: T1,
  });
  const opportunity = createContentOpportunity({
    opportunityId: "opportunity-today",
    workspaceId: WORKSPACE,
    signalIds: [signal.signalId],
    inputFingerprint: "today-opportunity",
    evaluation: {
      recommendation: "post",
      title: "Privacy is a routing decision",
      summary: "Explain the engineering trade-off.",
      whyNow: "The architecture decision is recent and useful to explain.",
      score: 88,
      scoreBreakdown: { freshness: 90, importance: 88, novelty: 82, audienceValue: 86, narrativeFit: 92, evidenceStrength: 80 },
      confidence: 0.92,
      evidenceReadiness: { level: "strong", reason: "The architecture decision is known." },
      narrativeFit: { level: "strong", reason: "It contains a concrete trade-off." },
      repetitionRisk: { level: "unknown", reason: "NarrativeMemory is not implemented." },
      candidateAngles: [
        { title: "Boundary", summary: "Explain the constraint.", approach: "Lead with the boundary." },
        { title: "Trade-off", summary: "Explain the trade-off.", approach: "Lead with the decision." },
        { title: "Lesson", summary: "Explain the lesson.", approach: "Lead with what changed." },
      ],
      candidateDestinations: [{ destination: "linkedin", recommended: true, reason: "The reasoning benefits from context.", format: "single narrative post" }],
      excludedDestinations: [],
      recommendedMediaTypes: ["text_only"],
      freshnessState: "fresh",
      productionEffortEstimate: "low",
    },
    evaluationProvenance: { taskId: "task-opportunity", taskType: "opportunity_evaluation", provider: "test", model: "test", routeKind: "remote", evaluatedAt: T1 },
    createdAt: T1,
  });
  const strategy = approveNarrativeStrategy(createNarrativeStrategy({
    narrativeStrategyId: "strategy-today",
    workspaceId: WORKSPACE,
    opportunityId: opportunity.opportunityId,
    inputFingerprint: "today-strategy",
    selectedAngle: { angleId: "angle-1", title: "Boundary", summary: "Explain the constraint.", approach: "Lead with the boundary." },
    identityContextSnapshotId: "identity-snapshot-today",
    proposal: {
      title: "Privacy belongs in routing",
      coreIdea: "Privacy must constrain routing before a model is selected.",
      audienceTakeaway: "Treat privacy as an execution boundary, not prompt guidance.",
      narrativeArc: ["A privacy constraint appeared", "The routing layer became the enforcement point"],
      hookDirection: "Lead with what changed in the architecture.",
      evidencePlan: ["Use the current architecture decision."],
      factualConstraints: ["Do not claim every route is local."],
      boundaryConstraints: ["Do not expose private repository content."],
      destinationPlan: [{ destination: "linkedin", decision: "include", reason: "Context helps.", format: "single narrative post", adaptationNotes: [] }],
      mediaRequirements: [],
      sequencingNotes: [],
    },
    taskId: "task-strategy",
    createdAt: T1,
  }), T1);
  const piece = createPrimaryContentPiece({ contentPieceId: "piece-today", strategy, opportunityId: opportunity.opportunityId, createdAt: T1 });
  const planned = createPlannedPlatformVariant({
    platformVariantId: "variant-today",
    contentPiece: piece,
    strategy,
    destination: "linkedin",
    identityContextSnapshotId: "identity-snapshot-today",
    createdAt: T1,
  });
  const revision = createPlatformVariantRevision({
    platformVariantRevisionId: "revision-today-1",
    workspaceId: WORKSPACE,
    platformVariantId: planned.platformVariantId,
    contentPieceId: piece.contentPieceId,
    narrativeStrategyId: strategy.narrativeStrategyId,
    destination: "linkedin",
    revisionNumber: 1,
    strategyRevision: strategy.strategyRevision,
    output: { format: "single_post", content: "Privacy stopped being a settings concern when the routing layer had to enforce it.", segments: [] },
    inputFingerprint: "today-revision-1",
    identityContextSnapshotId: "identity-snapshot-today",
    generationProvenance: { taskId: "task-write", provider: "test", model: "writer", routeKind: "remote", promptVersion: "platform_variant_v1", generatedAt: T1 },
    createdAt: T1,
  });
  const variant = attachPlatformVariantRevision(planned, revision, T1);
  const findings = reviewVerdict === "block"
    ? [{ code: "unsupported_claim", severity: "block", message: "One claim is not supported by the supplied evidence.", suggestion: "Remove or qualify it." }]
    : reviewVerdict === "warn"
      ? [{ code: "precision", severity: "warning", message: "One sentence could be more precise." }]
      : [];
  const review = createPlatformVariantReview({
    platformVariantReviewId: "review-today-1",
    workspaceId: WORKSPACE,
    platformVariantId: variant.platformVariantId,
    platformVariantRevisionId: revision.platformVariantRevisionId,
    contentPieceId: piece.contentPieceId,
    narrativeStrategyId: strategy.narrativeStrategyId,
    sourceSignalId: signal.signalId,
    identityContextSnapshotId: revision.identityContextSnapshotId,
    destination: "linkedin",
    strategyRevision: strategy.strategyRevision,
    boundaryPrecheck: { blocked: [], warnings: [] },
    evidence: { verdict: reviewVerdict, summary: reviewVerdict === "block" ? "A claim needs correction." : "Evidence is usable.", findings },
    authenticity: { verdict: "pass", summary: "The revision matches the saved Voice.", findings: [] },
    evidenceProvenance: { taskId: "task-evidence", provider: "test", model: "critic", routeKind: "remote", promptVersion: "evidence_critic_v1", reviewedAt: T2 },
    authenticityProvenance: { taskId: "task-auth", provider: "test", model: "critic", routeKind: "remote", promptVersion: "authenticity_critic_v1", reviewedAt: T2 },
    createdAt: T2,
  });
  return { signal, opportunity, strategy, piece, variant, revision, review };
}

function records(fixture) {
  return {
    planningRecords: [fixture.strategy, fixture.piece, fixture.variant, fixture.revision],
    reviewRecords: [fixture.review],
    signalRecords: [fixture.signal],
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  };
}

test("Today projects one exact reviewed current revision and recommends the remaining human decision", () => {
  const fixture = buildFixture();
  const projected = projectOwnerDecisions(records(fixture));
  assert.equal(projected.length, 1);
  assert.equal(projected[0].decisionId, "platform-review:variant-today:revision-today-1");
  assert.equal(projected[0].platformVariantRevisionId, "revision-today-1");
  assert.equal(projected[0].recommendedAction, "approve");
  assert.equal(projected[0].sourceSignal.headline, "Privacy changed the architecture");
  assert.equal(projected[0].strategy.selectedAngle.title, "Boundary");
  assert.equal(projected[0].evidenceVerdict, "pass");
});

test("blocking exact review remains in Today but recommends change instead of approval", () => {
  const fixture = buildFixture({ reviewVerdict: "block" });
  const [item] = projectOwnerDecisions(records(fixture));
  assert.equal(item.reviewVerdict, "block");
  assert.equal(item.recommendedAction, "request_change");
  assert.equal(item.blockers, 1);
  assert.match(item.why, /blocking issue/i);
});

test("exact approval or rejection removes the current revision from Today", () => {
  const fixture = buildFixture();
  const approval = createPlatformVariantApproval({
    platformVariantApprovalId: "approval-today-1",
    workspaceId: WORKSPACE,
    platformVariantId: fixture.variant.platformVariantId,
    platformVariantRevisionId: fixture.revision.platformVariantRevisionId,
    platformVariantReviewId: fixture.review.platformVariantReviewId,
    destination: "linkedin",
    decision: "approved",
    note: "Ship this exact revision.",
    decidedBy: "owner",
    decidedAt: T3,
  });
  assert.equal(projectOwnerDecisions({ ...records(fixture), reviewRecords: [fixture.review, approval] }).length, 0);

  const rejection = createPlatformVariantApproval({
    ...approval,
    platformVariantApprovalId: "rejection-today-1",
    platformVariantReviewId: null,
    decision: "rejected",
    note: "Not this story.",
  });
  assert.equal(projectOwnerDecisions({ ...records(fixture), reviewRecords: [fixture.review, rejection] }).length, 0);
});

test("a newer review invalidates an older exact approval and returns the same revision to Today once", () => {
  const fixture = buildFixture();
  const approval = createPlatformVariantApproval({
    platformVariantApprovalId: "approval-today-old-review",
    workspaceId: WORKSPACE,
    platformVariantId: fixture.variant.platformVariantId,
    platformVariantRevisionId: fixture.revision.platformVariantRevisionId,
    platformVariantReviewId: fixture.review.platformVariantReviewId,
    destination: "linkedin",
    decision: "approved",
    decidedBy: "owner",
    decidedAt: T2,
  });
  const newerReview = createPlatformVariantReview({
    ...fixture.review,
    platformVariantReviewId: "review-today-2",
    evidence: { verdict: "warn", summary: "A newer precision check has one warning.", findings: [{ code: "precision", severity: "warning", message: "Qualify one sentence." }] },
    evidenceProvenance: { ...fixture.review.evidenceProvenance, taskId: "task-evidence-2", reviewedAt: T3 },
    authenticityProvenance: { ...fixture.review.authenticityProvenance, taskId: "task-auth-2", reviewedAt: T3 },
    createdAt: T3,
  });
  const projected = projectOwnerDecisions({ ...records(fixture), reviewRecords: [fixture.review, approval, newerReview] });
  assert.equal(projected.length, 1);
  assert.equal(projected[0].platformVariantReviewId, "review-today-2");
  assert.equal(projected[0].warnings, 1);
});

test("a new current revision stays out of Today until its exact critics have completed, then re-enters", () => {
  const fixture = buildFixture();
  const revised = createRequestedPlatformVariantRevision({
    platformVariantRevisionId: "revision-today-2",
    parentRevision: fixture.revision,
    revisionNumber: 2,
    output: { format: "single_post", content: "Privacy became an execution rule when routing started enforcing the boundary.", segments: [] },
    changeRequest: "Make the opening more direct.",
    generationProvenance: { taskId: "task-revise", provider: "test", model: "writer", routeKind: "remote", promptVersion: "platform_variant_revision_v1", generatedAt: T3 },
    createdAt: T3,
  });
  const currentVariant = attachPlatformVariantRevision(fixture.variant, revised, T3);
  const planningRecords = [fixture.strategy, fixture.piece, currentVariant, fixture.revision, revised];
  assert.equal(projectOwnerDecisions({ ...records(fixture), planningRecords }).length, 0);

  const revisedReview = createPlatformVariantReview({
    ...fixture.review,
    platformVariantReviewId: "review-today-revised",
    platformVariantRevisionId: revised.platformVariantRevisionId,
    evidenceProvenance: { ...fixture.review.evidenceProvenance, taskId: "task-evidence-revised", reviewedAt: T3 },
    authenticityProvenance: { ...fixture.review.authenticityProvenance, taskId: "task-auth-revised", reviewedAt: T3 },
    createdAt: T3,
  });
  const projected = projectOwnerDecisions({ ...records(fixture), planningRecords, reviewRecords: [fixture.review, revisedReview] });
  assert.equal(projected.length, 1);
  assert.equal(projected[0].platformVariantRevisionId, revised.platformVariantRevisionId);
  assert.equal(projected[0].revisionOrigin, "ai_revised");
});


test("Today suppresses an already-reviewed text-only revision while strategy-required media is still missing", () => {
  const fixture = buildFixture();
  const strategyWithRequiredMedia = {
    ...fixture.strategy,
    mediaRequirements: [{ type: "screenshot", reason: "The claim needs visible proof.", required: true }],
  };
  const projected = projectOwnerDecisions({
    ...records(fixture),
    planningRecords: [strategyWithRequiredMedia, fixture.piece, fixture.variant, fixture.revision],
  });
  assert.equal(projected.length, 0);
});
test("application derives decisions through repository ports rather than persisting a Today store", async () => {
  const fixture = buildFixture();
  const application = createTodayDecisionApplication({
    contentPlanningRepository: createMemoryContentPlanningRepository(records(fixture).planningRecords),
    contentReviewRepository: createMemoryContentReviewRepository(records(fixture).reviewRecords),
    contentSignalRepository: createMemoryContentSignalRepository(records(fixture).signalRecords),
    contentOpportunityRepository: createMemoryContentOpportunityRepository(records(fixture).opportunityRecords),
    workspaceId: WORKSPACE,
  });
  const decisions = await application.listDecisions();
  assert.equal(decisions.length, 1);
  assert.equal(decisions[0].type, "platform_review");
});

test("browser reopen reconstructs the same Today queue from canonical local repositories", async () => {
  const fixture = buildFixture();
  const data = new Map([
    ["signalflow_content_planning_v1", JSON.stringify(records(fixture).planningRecords)],
    ["signalflow_content_reviews_v1", JSON.stringify(records(fixture).reviewRecords)],
    ["signalflow_content_signals_v1", JSON.stringify(records(fixture).signalRecords)],
    ["signalflow_content_opportunities_v1", JSON.stringify(records(fixture).opportunityRecords)],
  ]);
  const storage = {
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, value); },
    removeItem(key) { data.delete(key); },
  };
  const first = createBrowserTodayDecisionApplication({ getStorage: () => storage, workspaceId: WORKSPACE });
  const second = createBrowserTodayDecisionApplication({ getStorage: () => storage, workspaceId: WORKSPACE });
  assert.deepEqual(await second.listDecisions(), await first.listDecisions());
  assert.equal((await second.listDecisions()).length, 1);
});


test("Today Coming up projects only exact approved destination variants and never invents schedule dates", () => {
  const fixture = buildFixture();
  const approvedVariant = normalizePlatformVariant({
    ...fixture.variant,
    status: "approved",
    updatedAt: T3,
  });
  const approval = createPlatformVariantApproval({
    platformVariantApprovalId: "approval-today-exact-copy",
    workspaceId: WORKSPACE,
    platformVariantId: fixture.variant.platformVariantId,
    platformVariantRevisionId: fixture.revision.platformVariantRevisionId,
    platformVariantReviewId: fixture.review.platformVariantReviewId,
    destination: "linkedin",
    decision: "approved",
    decidedBy: "owner",
    decidedAt: T3,
  });
  const input = {
    planningRecords: [fixture.strategy, fixture.piece, approvedVariant, fixture.revision],
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  };
  const comingUp = projectOwnerComingUp({ ...input, reviewRecords: [fixture.review, approval] });
  assert.equal(comingUp.length, 1);
  assert.equal(comingUp[0].comingUpId, "coming-up:piece-today");
  assert.equal(comingUp[0].schedulingState, "not_scheduled");
  assert.equal(comingUp[0].destinations.length, 1);
  assert.equal(comingUp[0].destinations[0].destination, "linkedin");
  assert.equal(comingUp[0].destinations[0].platformVariantRevisionId, "revision-today-1");
  assert.equal(comingUp[0].destinations[0].sourceSignalId, fixture.review.sourceSignalId);
  assert.equal(comingUp[0].destinations[0].content, fixture.revision.content);
  assert.equal("scheduledAt" in comingUp[0], false);
  assert.equal("publishAt" in comingUp[0], false);

  const tiedReview = createPlatformVariantReview({ ...fixture.review, platformVariantReviewId: "review-tied" });
  const ambiguous = { ...input, reviewRecords: [fixture.review, tiedReview, approval] };
  assert.equal(projectOwnerComingUp(ambiguous).length, 0);
  assert.equal(projectOwnerDecisions(ambiguous).length, 0);
  assert.equal(projectOwnerWorkState(ambiguous)[0].stage, "checks_pending");

  const tiedRejection = createPlatformVariantApproval({
    ...approval,
    platformVariantApprovalId: "zz-tied-rejection",
    decision: "rejected",
  });
  assert.equal(projectOwnerComingUp({ ...input, reviewRecords: [fixture.review, approval, tiedRejection] }).length, 0);

  assert.equal(projectOwnerComingUp(input).length, 0, "status alone does not authorize copy");
  const reviewAgedOut = { ...input, reviewRecords: [approval] };
  assert.equal(projectOwnerComingUp(reviewAgedOut).length, 0);
  assert.equal(projectOwnerWorkState(reviewAgedOut)[0].stage, "checks_pending");
  assert.equal(projectOwnerWorkState(reviewAgedOut)[0].platformVariantRevisionId, fixture.revision.platformVariantRevisionId);

  const supersededPlan = {
    ...input,
    planningRecords: [{ ...fixture.strategy, strategyRevision: 2 }, fixture.piece, approvedVariant, fixture.revision],
    reviewRecords: [fixture.review, approval],
  };
  assert.equal(projectOwnerComingUp(supersededPlan).length, 0);
  assert.equal(projectOwnerDecisions(supersededPlan).length, 0);
  assert.equal(projectOwnerWorkState(supersededPlan)[0].stage, "planning_changed");

  const newerReview = createPlatformVariantReview({
    ...fixture.review,
    platformVariantReviewId: "review-today-rechecked",
    createdAt: T3,
  });
  assert.equal(projectOwnerComingUp({ ...input, reviewRecords: [fixture.review, approval, newerReview] }).length, 0);

  assert.equal(projectOwnerComingUp({
    planningRecords: records(fixture).planningRecords,
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  }).length, 0);
});

test("hosted Today recovers a recorded approval from a lagging status only while the exact judgment is valid", () => {
  const fixture = buildFixture();
  const approval = createPlatformVariantApproval({
    platformVariantApprovalId: "approval-status-lag",
    workspaceId: WORKSPACE,
    platformVariantId: fixture.variant.platformVariantId,
    platformVariantRevisionId: fixture.revision.platformVariantRevisionId,
    platformVariantReviewId: fixture.review.platformVariantReviewId,
    destination: "linkedin",
    decision: "approved",
    decidedBy: "owner",
    decidedAt: T3,
  });
  const input = { ...records(fixture), workspaceId: WORKSPACE };
  const project = (variant, reviewRecords = [fixture.review, approval]) => projectOwnerComingUp({
    ...input, planningRecords: [fixture.strategy, fixture.piece, variant, fixture.revision], reviewRecords,
  });
  const [recovered] = project(fixture.variant);
  assert.equal(recovered.destinations[0].platformVariantRevisionId, fixture.revision.platformVariantRevisionId);
  assert.equal(recovered.updatedAt, approval.decidedAt);
  assert.deepEqual(project(fixture.variant, [fixture.review]), []);
  for (const status of ["failed", "generating", "omitted", "planned"]) {
    const unavailable = normalizePlatformVariant({
      ...fixture.variant, status, omittedReason: status === "omitted" ? "Fixture exclusion" : null,
    });
    assert.deepEqual(project(unavailable), []);
  }

  const rejectedVariant = normalizePlatformVariant({
    ...fixture.variant, status: "rejected", updatedAt: approval.decidedAt,
  });
  assert.deepEqual(project(rejectedVariant), []);
  const laterApproval = createPlatformVariantApproval({ ...approval, decidedAt: "2026-08-17T15:20:00.001Z" });
  assert.equal(project(rejectedVariant, [fixture.review, laterApproval]).length, 1);
  const rejection = createPlatformVariantApproval({ ...approval, decision: "rejected", platformVariantApprovalId: "latest-rejection" });
  assert.deepEqual(project(fixture.variant, [fixture.review, approval, rejection]), []);
  const wrongDestination = createPlatformVariantApproval({ ...approval, destination: "x" });
  assert.deepEqual(project(fixture.variant, [fixture.review, wrongDestination]), []);
  const newReview = createPlatformVariantReview({
    ...fixture.review, platformVariantReviewId: "newer-checks", createdAt: T3,
  });
  assert.deepEqual(project(fixture.variant, [fixture.review, approval, newReview]), []);
  assert.equal(projectOwnerDecisions({ ...input, reviewRecords: [fixture.review, approval, newReview] }).length, 1);
});

test("Today work state elevates a failed destination generation without inventing an error detail", () => {
  const fixture = buildFixture();
  const failed = normalizePlatformVariant({
    ...fixture.variant,
    status: "failed",
    currentRevisionId: null,
    updatedAt: T3,
  });
  const work = projectOwnerWorkState({
    planningRecords: [fixture.strategy, fixture.piece, failed, fixture.revision],
    reviewRecords: [],
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  });
  assert.equal(work.length, 1);
  assert.equal(work[0].stage, "generation_failed");
  assert.equal(work[0].priority, "attention");
  assert.equal(work[0].retryable, false);
  assert.equal(work[0].failureCode, null);
  assert.equal(work[0].recoveryAction, null);
  assert.match(work[0].explanation, /did not produce a current revision/i);
  assert.doesNotMatch(work[0].explanation, /timeout|quota|credential/i);
});

test("Today exposes retry only from persisted retryable generation failure metadata", () => {
  const fixture = buildFixture();
  const failed = normalizePlatformVariant({
    ...fixture.variant,
    status: "failed",
    currentRevisionId: null,
    generationFailure: {
      code: "provider_unavailable",
      retryable: true,
      recoveryAction: "retry_destination",
      correlationId: "provider-safe-ref",
      failedAt: T3,
    },
    updatedAt: T3,
  });
  const [item] = projectOwnerWorkState({
    planningRecords: [fixture.strategy, fixture.piece, failed, fixture.revision],
    reviewRecords: [],
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  });
  assert.equal(item.retryable, true);
  assert.equal(item.failureCode, "provider_unavailable");
  assert.equal(item.recoveryAction, "retry_destination");
  assert.equal(item.correlationId, "provider-safe-ref");
  assert.match(item.label, /retry available/i);
  assert.match(item.explanation, /transient/i);
});

test("Today explains non-retryable route failures without offering retry semantics", () => {
  const fixture = buildFixture();
  const failed = normalizePlatformVariant({
    ...fixture.variant,
    status: "failed",
    currentRevisionId: null,
    generationFailure: {
      code: "inference_route_unavailable",
      retryable: false,
      recoveryAction: "choose_provider",
      correlationId: "provider-route-ref",
      failedAt: T3,
    },
    updatedAt: T3,
  });
  const [item] = projectOwnerWorkState({
    planningRecords: [fixture.strategy, fixture.piece, failed, fixture.revision],
    reviewRecords: [],
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  });
  assert.equal(item.retryable, false);
  assert.equal(item.failureCode, "inference_route_unavailable");
  assert.equal(item.recoveryAction, "choose_provider");
  assert.match(item.explanation, /supported provider route/i);
  assert.doesNotMatch(item.label, /retry available/i);
});

test("Today projects durable capture retry state only for required media on the exact current revision", () => {
  const fixture = buildFixture();
  const strategy = {
    ...fixture.strategy,
    mediaRequirements: [{ type: "screenshot", reason: "Visible proof is required.", required: true }],
  };
  const job = normalizeDurableJob({
    jobId: "capture-job-durable-1",
    workspaceId: WORKSPACE,
    resourceType: "capture_job",
    resourceId: "capture-job-1",
    jobType: JOB_TYPES.CAPTURE_SCREENSHOT,
    inputVersion: 1,
    inputRef: "capture-recipe-1",
    idempotencyKey: "capture-idem-1",
    status: JOB_STATUSES.RETRYING,
    attemptCount: 2,
    retryPolicy: { maxAttempts: 3, initialBackoffSeconds: 15, maxBackoffSeconds: 60 },
    correlationId: fixture.revision.platformVariantRevisionId,
    lastError: { code: "worker_unavailable", retryable: true, externalOutcomeUnknown: false, message: "worker unavailable" },
    nextAttemptAt: T3,
    createdAt: T1,
    updatedAt: T2,
  });
  const work = projectOwnerCaptureWorkState({
    planningRecords: [strategy, fixture.piece, fixture.variant, fixture.revision],
    durableJobRecords: [job],
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  });
  assert.equal(work.length, 1);
  assert.equal(work[0].stage, "capture_retrying");
  assert.equal(work[0].priority, "progress");
  assert.equal(work[0].platformVariantRevisionId, fixture.revision.platformVariantRevisionId);
  assert.equal(work[0].retryable, false, "durable retry remains worker-owned instead of exposing a duplicate manual retry");
  assert.match(work[0].explanation, /retrying from durable state/i);

  const stale = normalizeDurableJob({ ...job, jobId: "capture-stale", idempotencyKey: "capture-stale", correlationId: "revision-no-longer-current" });
  assert.equal(projectOwnerCaptureWorkState({
    planningRecords: [strategy, fixture.piece, fixture.variant, fixture.revision],
    durableJobRecords: [stale],
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  }).length, 0);
});

test("terminal required capture failure becomes attention without a blind retry", () => {
  const fixture = buildFixture();
  const strategy = {
    ...fixture.strategy,
    mediaRequirements: [{ type: "screenshot", reason: "Visible proof is required.", required: true }],
  };
  const failed = normalizeDurableJob({
    jobId: "capture-job-durable-failed",
    workspaceId: WORKSPACE,
    resourceType: "capture_job",
    resourceId: "capture-job-failed",
    jobType: JOB_TYPES.CAPTURE_SCREENSHOT,
    inputVersion: 1,
    inputRef: "capture-recipe-1",
    idempotencyKey: "capture-idem-failed",
    status: JOB_STATUSES.FAILED,
    attemptCount: 1,
    correlationId: fixture.revision.platformVariantRevisionId,
    lastError: { code: "privacy_rule_triggered", retryable: false, externalOutcomeUnknown: false, message: "privacy rule triggered" },
    createdAt: T1,
    updatedAt: T3,
    completedAt: T3,
  });
  const [item] = projectOwnerCaptureWorkState({
    planningRecords: [strategy, fixture.piece, fixture.variant, fixture.revision],
    durableJobRecords: [failed],
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  });
  assert.equal(item.priority, "attention");
  assert.equal(item.stage, "capture_failed");
  assert.equal(item.failureCode, "privacy_rule_triggered");
  assert.equal(item.retryable, false);
  assert.equal(item.recoveryAction, "open_plan");
  assert.match(item.explanation, /current text revision remains safe/i);
});

test("Today inbox replaces generic media-pending state with exact durable capture state", async () => {
  const fixture = buildFixture();
  const strategy = {
    ...fixture.strategy,
    mediaRequirements: [{ type: "screenshot", reason: "Visible proof is required.", required: true }],
  };
  const job = normalizeDurableJob({
    jobId: "capture-job-inbox",
    workspaceId: WORKSPACE,
    resourceType: "capture_job",
    resourceId: "capture-resource-inbox",
    jobType: JOB_TYPES.CAPTURE_SCREENSHOT,
    inputVersion: 1,
    inputRef: "capture-recipe-1",
    idempotencyKey: "capture-idem-inbox",
    status: JOB_STATUSES.RUNNING,
    attemptCount: 1,
    correlationId: fixture.revision.platformVariantRevisionId,
    createdAt: T1,
    updatedAt: T2,
  });
  const application = createTodayDecisionApplication({
    contentPlanningRepository: createMemoryContentPlanningRepository([strategy, fixture.piece, fixture.variant, fixture.revision]),
    contentReviewRepository: createMemoryContentReviewRepository([fixture.review]),
    contentSignalRepository: createMemoryContentSignalRepository([fixture.signal]),
    contentOpportunityRepository: createMemoryContentOpportunityRepository([fixture.opportunity]),
    durableJobRepository: createMemoryDurableJobRepository([job]),
    workspaceId: WORKSPACE,
  });
  const inbox = await application.listInbox();
  assert.equal(inbox.workState.filter((item) => item.stage === "media_required").length, 0);
  assert.equal(inbox.workState.filter((item) => item.stage === "capture_running").length, 1);
});

test("Today work state reconstructs planned generation and exact-check progress from canonical variant state", () => {
  const fixture = buildFixture();
  const planned = normalizePlatformVariant({
    ...fixture.variant,
    status: "planned",
    currentRevisionId: null,
    updatedAt: T2,
  });
  const plannedWork = projectOwnerWorkState({
    planningRecords: [fixture.strategy, fixture.piece, planned, fixture.revision],
    reviewRecords: [],
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  });
  assert.equal(plannedWork[0].stage, "draft_pending");
  assert.equal(plannedWork[0].priority, "progress");

  const checksPending = projectOwnerWorkState({
    planningRecords: records(fixture).planningRecords,
    reviewRecords: [],
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  });
  assert.equal(checksPending.length, 1);
  assert.equal(checksPending[0].stage, "checks_pending");
});

test("required strategy media remains visible as progress instead of becoming approval-ready", () => {
  const fixture = buildFixture();
  const strategy = {
    ...fixture.strategy,
    mediaRequirements: [{ type: "screenshot", reason: "Visible proof is required.", required: true }],
  };
  const work = projectOwnerWorkState({
    planningRecords: [strategy, fixture.piece, fixture.variant, fixture.revision],
    reviewRecords: [fixture.review],
    opportunityRecords: [fixture.opportunity],
    workspaceId: WORKSPACE,
  });
  assert.equal(work.length, 1);
  assert.equal(work[0].stage, "media_required");
  assert.equal(work[0].priority, "progress");
});

test("review-ready exact revisions are not duplicated into Today progress", () => {
  const fixture = buildFixture();
  assert.equal(projectOwnerDecisions(records(fixture)).length, 1);
  assert.equal(projectOwnerWorkState({
    planningRecords: records(fixture).planningRecords,
    reviewRecords: records(fixture).reviewRecords,
    opportunityRecords: records(fixture).opportunityRecords,
    workspaceId: WORKSPACE,
  }).length, 0);
});

test("Today application reconstructs decisions and work state from one canonical inbox load", async () => {
  const fixture = buildFixture();
  const application = createTodayDecisionApplication({
    contentPlanningRepository: createMemoryContentPlanningRepository(records(fixture).planningRecords),
    contentReviewRepository: createMemoryContentReviewRepository(records(fixture).reviewRecords),
    contentSignalRepository: createMemoryContentSignalRepository(records(fixture).signalRecords),
    contentOpportunityRepository: createMemoryContentOpportunityRepository(records(fixture).opportunityRecords),
    workspaceId: WORKSPACE,
  });
  const inbox = await application.listInbox();
  assert.equal(inbox.decisions.length, 1);
  assert.equal(inbox.workState.length, 0);
  assert.equal(inbox.comingUp.length, 0);
  assert.deepEqual(await application.listDecisions(), inbox.decisions);
  assert.deepEqual(await application.listWorkState(), inbox.workState);
  assert.deepEqual(await application.listComingUp(), inbox.comingUp);
});
