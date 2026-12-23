import test from "node:test";
import assert from "node:assert/strict";
import { createManualContentSignal } from "../lib/domain/contentSignals.mjs";
import { createContentOpportunity } from "../lib/domain/contentOpportunities.mjs";
import {
  approveNarrativeStrategy,
  createNarrativeStrategy,
  createPlannedPlatformVariant,
  createPrimaryContentPiece,
} from "../lib/domain/contentPlanning.mjs";
import {
  attachPlatformVariantRevision,
  createPlatformVariantRevision,
} from "../lib/domain/platformVariantRevisions.mjs";
import { createPlatformReviewApplication } from "../lib/application/platformReviewApplication.mjs";
import { createIdentityApplication } from "../lib/application/identityApplication.mjs";
import { projectOwnerComingUp } from "../lib/application/todayDecisionApplication.mjs";
import { createMemoryContentPlanningRepository } from "../lib/infrastructure/contentPlanningAdapters.mjs";
import { createPostgresContentPlanningRepository } from "../lib/infrastructure/postgresContentPlanningAdapter.mjs";
import { createMemoryContentReviewRepository } from "../lib/infrastructure/contentReviewAdapters.mjs";
import { createMemoryContentOpportunityRepository } from "../lib/infrastructure/contentOpportunityAdapters.mjs";
import { createMemoryContentSignalRepository } from "../lib/infrastructure/contentSignalAdapters.mjs";
import { createMemoryIdentityRepository } from "../lib/infrastructure/identityAdapters.mjs";
import { createDeterministicIdService } from "../lib/domain/ports.mjs";

const NOW = "2026-08-17T14:30:00.000Z";

function signal() {
  return createManualContentSignal({
    signalId: "signal-review",
    workspaceId: "local-personal",
    headline: "Privacy belongs in the routing layer",
    summary: "The architecture now treats data classification as a routing constraint before choosing a permitted model route.",
    observedAt: NOW,
    privacyClassification: "workspace_private",
  });
}

function opportunity() {
  return createContentOpportunity({
    opportunityId: "opportunity-review",
    workspaceId: "local-personal",
    signalIds: ["signal-review"],
    inputFingerprint: "signal-review-fingerprint",
    evaluation: {
      recommendation: "post",
      title: "Privacy is a routing decision",
      summary: "Explain the engineering trade-off.",
      whyNow: "The architecture decision is recent.",
      score: 87,
      scoreBreakdown: { freshness: 90, importance: 88, novelty: 80, audienceValue: 87, narrativeFit: 90, evidenceStrength: 78 },
      confidence: 0.9,
      evidenceReadiness: { level: "medium", reason: "The architecture decision is known." },
      narrativeFit: { level: "strong", reason: "It supports a useful engineering story." },
      repetitionRisk: { level: "unknown", reason: "Narrative memory is not supplied." },
      candidateAngles: [
        { title: "Boundary", summary: "Explain the constraint.", approach: "Lead with the boundary." },
        { title: "Trade-off", summary: "Explain quality versus privacy.", approach: "Lead with the trade-off." },
        { title: "Lesson", summary: "Explain the engineering lesson.", approach: "Lead with the lesson." },
        { title: "Flow", summary: "Explain the routing flow.", approach: "Lead with the architecture." },
      ],
      candidateDestinations: [{ destination: "linkedin", recommended: true, reason: "Context helps.", format: "narrative post" }],
      excludedDestinations: [],
      recommendedMediaTypes: [],
      freshnessState: "fresh",
      productionEffortEstimate: "low",
    },
    evaluationProvenance: { taskId: "task-opportunity", taskType: "opportunity_evaluation", provider: "test", model: "test", routeKind: "remote", evaluatedAt: NOW },
    createdAt: NOW,
  });
}

async function fixture({ draftContent = "Privacy became a real product boundary when the routing layer started enforcing it.", inferenceAdapter, narrativeMemoryApplication, clock = { now: () => NOW }, beforeApprovalStatusWrite, wrapPlanningRepository = (repository) => repository } = {}) {
  const ids = createDeterministicIdService("review");
  const identityRepository = createMemoryIdentityRepository();
  const identityApplication = createIdentityApplication({
    identityRepository,
    workspaceId: "local-personal",
    userId: "owner",
    clock: { now: () => NOW },
    idService: ids,
  });
  await identityApplication.saveMinimalProfile({
    primaryTopics: "software systems\nAI products",
    desiredAudienceImpressions: "thoughtful builder",
    qualitiesToSignal: "precise\ncalm",
    qualitiesToAvoid: "hype-driven founder persona",
    writingPrinciples: "specific over impressive\nexplain trade-offs",
    dislikes: "generic launch copy\nforced engagement questions",
    blockedPhrases: "revolutionary AI platform",
    customBoundaryRules: "never invent customer numbers",
    linkedinRules: "Use enough context for the reasoning.",
    xRules: "Get to the observation quickly.",
  });
  const snapshot = await identityApplication.createIdentityContextSnapshot({ platform: "linkedin" });

  const strategy = approveNarrativeStrategy(createNarrativeStrategy({
    narrativeStrategyId: "strategy-review",
    workspaceId: "local-personal",
    opportunityId: "opportunity-review",
    inputFingerprint: "strategy-review-input",
    selectedAngle: { angleId: "angle-1", title: "Boundary", summary: "Explain the constraint.", approach: "Lead with the boundary." },
    identityContextSnapshotId: snapshot.identityContextSnapshotId,
    proposal: {
      coreIdea: "Privacy must be enforced by model routing, not left as prompt guidance.",
      audienceTakeaway: "Decide what data may move before choosing a model.",
      narrativeArc: ["The privacy constraint", "The routing decision"],
      hookDirection: "Lead with the constraint.",
      evidencePlan: ["Use the current architecture decision only."],
      factualConstraints: ["Do not claim the entire product is local-only."],
      boundaryConstraints: ["Do not expose private repository contents."],
      destinationPlan: [{ destination: "linkedin", decision: "include", reason: "Context helps.", format: "single narrative post", adaptationNotes: ["Explain the trade-off clearly."] }],
      mediaRequirements: [], sequencingNotes: [],
    },
    taskId: "task-strategy",
    createdAt: NOW,
  }), NOW);
  const piece = createPrimaryContentPiece({ contentPieceId: "piece-review", strategy, opportunityId: "opportunity-review", createdAt: NOW });
  const plannedVariant = createPlannedPlatformVariant({ platformVariantId: "variant-review", contentPiece: piece, strategy, destination: "linkedin", identityContextSnapshotId: snapshot.identityContextSnapshotId, createdAt: NOW });
  const revision = createPlatformVariantRevision({
    platformVariantRevisionId: "revision-review-1",
    workspaceId: "local-personal",
    platformVariantId: plannedVariant.platformVariantId,
    contentPieceId: piece.contentPieceId,
    narrativeStrategyId: strategy.narrativeStrategyId,
    destination: "linkedin",
    revisionNumber: 1,
    strategyRevision: strategy.strategyRevision,
    output: { format: "single_post", content: draftContent, segments: [] },
    inputFingerprint: "sf-cache-v1-review",
    identityContextSnapshotId: snapshot.identityContextSnapshotId,
    generationProvenance: { taskId: "task-write", provider: "test", model: "writer", routeKind: "remote", promptVersion: "platform_variant_v1", generatedAt: NOW },
    createdAt: NOW,
  });
  const variant = attachPlatformVariantRevision(plannedVariant, revision, NOW);
  const repository = wrapPlanningRepository(createMemoryContentPlanningRepository([strategy, piece, variant, revision]));
  const planningRepository = beforeApprovalStatusWrite ? {
    ...repository,
    async upsert(record) {
      if (record.kind === "PlatformVariant" && record.status === "approved") await beforeApprovalStatusWrite();
      return repository.upsert(record);
    },
    async updateCurrentVariantStatus(variantId, revisionId, status, updatedAt) {
      if (status === "approved") await beforeApprovalStatusWrite();
      return repository.updateCurrentVariantStatus(variantId, revisionId, status, updatedAt);
    },
  } : repository;
  const reviewRepository = createMemoryContentReviewRepository();
  const adapter = inferenceAdapter || {
    async execute({ task }) {
      return {
        output: task.taskType === "evidence_critique"
          ? { verdict: "pass", summary: "Claims are supported by supplied evidence.", findings: [] }
          : { verdict: "pass", summary: "Draft matches the saved Voice.", findings: [] },
        provenance: { taskId: task.taskId, provider: "critic-provider", model: "critic-model", routeKind: "remote", promptVersion: `${task.taskType}_v1`, reviewedAt: NOW },
      };
    },
  };
  const application = createPlatformReviewApplication({
    contentPlanningRepository: planningRepository,
    contentReviewRepository: reviewRepository,
    contentOpportunityRepository: createMemoryContentOpportunityRepository([opportunity()]),
    contentSignalRepository: createMemoryContentSignalRepository([signal()]),
    identityRepository,
    identityApplication,
    inferenceAdapter: adapter,
    narrativeMemoryApplication,
    workspaceId: "local-personal",
    userId: "owner",
    clock,
    idService: ids,
  });
  return { application, planningRepository, reviewRepository, revision };
}

test("review runs evidence then authenticity as separate exact-revision tasks and caches the persisted review", async () => {
  const calls = [];
  const { application } = await fixture({
    inferenceAdapter: {
      async execute({ task, input }) {
        calls.push(task.taskType);
        assert.equal(input.revision.platformVariantRevisionId, "revision-review-1");
        assert.equal(input.variant.currentRevisionId, "revision-review-1");
        assert.equal(input.identityContext.identityContextSnapshotId, input.revision.identityContextSnapshotId);
        return {
          output: task.taskType === "evidence_critique"
            ? { verdict: "warn", summary: "One precision note.", findings: [{ code: "precision", severity: "warning", message: "Avoid implying every route is local.", suggestion: "Say permitted route instead." }] }
            : { verdict: "pass", summary: "Voice matches.", findings: [] },
          provenance: { taskId: task.taskId, provider: "test", model: "critic", routeKind: "remote", promptVersion: `${task.taskType}_v1`, reviewedAt: NOW },
        };
      },
    },
  });
  const first = await application.reviewCurrentVariant("variant-review");
  assert.deepEqual(calls, ["evidence_critique", "authenticity_critique"]);
  assert.equal(first.platformVariantRevisionId, "revision-review-1");
  assert.equal(first.overallVerdict, "warn");
  const cached = await application.reviewCurrentVariant("variant-review");
  assert.equal(cached.platformVariantReviewId, first.platformVariantReviewId);
  assert.equal(calls.length, 2);
});

test("explicit boundary precheck escalates review to block even when both remote critics pass", async () => {
  const { application } = await fixture({ draftContent: "This revolutionary AI platform changes everything about private work." });
  const review = await application.reviewCurrentVariant("variant-review");
  assert.equal(review.overallVerdict, "block");
  assert.ok(review.boundaryPrecheck.blocked.length > 0);
  await assert.rejects(() => application.approveCurrentVariant("variant-review"), (error) => error.code === "review_blocked");
});

test("warning-level reviewed revision can be approved exactly and a later edit invalidates current approval without deleting history", async () => {
  const { application, reviewRepository } = await fixture({
    inferenceAdapter: {
      async execute({ task }) {
        return {
          output: task.taskType === "evidence_critique"
            ? { verdict: "pass", summary: "Supported.", findings: [] }
            : { verdict: "warn", summary: "Minor style warning.", findings: [{ code: "slightly_formal", severity: "warning", message: "This is slightly more formal than the saved Voice." }] },
          provenance: { taskId: task.taskId, provider: "test", model: "critic", routeKind: "remote", promptVersion: `${task.taskType}_v1`, reviewedAt: NOW },
        };
      },
    },
  });
  const review = await application.reviewCurrentVariant("variant-review");
  const approval = await application.approveCurrentVariant("variant-review", "Looks right.");
  assert.equal(approval.platformVariantRevisionId, review.platformVariantRevisionId);
  assert.equal((await application.getReviewBundle("variant-review")).approvalValid, true);

  const edited = await application.editCurrentVariant("variant-review", { content: "Privacy became real only when routing code enforced the boundary." });
  assert.equal(edited.origin, "edited");
  assert.equal(edited.parentRevisionId, "revision-review-1");
  const current = await application.getReviewBundle("variant-review");
  assert.equal(current.revision.platformVariantRevisionId, edited.platformVariantRevisionId);
  assert.equal(current.review, null);
  assert.equal(current.decision, null);
  assert.equal(current.approvalValid, false);
  assert.ok((await reviewRepository.list()).some((record) => record.kind === "PlatformVariantApproval" && record.platformVariantRevisionId === "revision-review-1"));
});

test("approval is impossible before critics and rejection pins the current exact revision", async () => {
  const { application } = await fixture();
  await assert.rejects(() => application.approveCurrentVariant("variant-review"), (error) => error.code === "review_required");
  const rejection = await application.rejectCurrentVariant("variant-review", "Not the story I want to tell.");
  assert.equal(rejection.decision, "rejected");
  assert.equal(rejection.platformVariantRevisionId, "revision-review-1");
  const bundle = await application.getReviewBundle("variant-review");
  assert.equal(bundle.variant.status, "rejected");
  assert.equal(bundle.decision.platformVariantApprovalId, rejection.platformVariantApprovalId);
});

test("an exact check that finishes after an edit does not review or replace the new draft", async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const { application, revision, reviewRepository } = await fixture({
    inferenceAdapter: {
      async execute({ task }) {
        if (task.taskType === "authenticity_critique") {
          started.resolve();
          await release.promise;
        }
        return {
          output: { verdict: "pass", summary: "Check passed for the original revision.", findings: [] },
          provenance: { taskId: task.taskId, provider: "fixture", model: "fixture", routeKind: "remote", reviewedAt: NOW },
        };
      },
    },
  });
  const checking = application.reviewRevision(revision.platformVariantId, revision.platformVariantRevisionId, {
    expectedCurrentRevisionId: revision.platformVariantRevisionId,
  });
  await started.promise;
  const edited = await application.editCurrentVariant(revision.platformVariantId, { content: "A newer saved draft." });
  release.resolve();

  await assert.rejects(checking, { code: "stale_revision_context" });
  assert.equal((await reviewRepository.list()).length, 0);
  assert.equal((await application.getReviewBundle(revision.platformVariantId)).revision.platformVariantRevisionId, edited.platformVariantRevisionId);
});

test("approval does not overwrite a revision edited while saving its approval", async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const removedMemory = [];
  const { application, revision, reviewRepository } = await fixture({
    narrativeMemoryApplication: {
      async recordApprovedVariant() {
        started.resolve();
        await release.promise;
        return { narrativeMemoryId: "pending-memory" };
      },
      async removeMemory(id) { removedMemory.push(id); },
    },
  });
  await application.reviewCurrentVariant(revision.platformVariantId);
  const approval = application.approveRevision(revision.platformVariantId, revision.platformVariantRevisionId, {
    expectedCurrentRevisionId: revision.platformVariantRevisionId,
  });
  await started.promise;
  const edited = await application.editCurrentVariant(revision.platformVariantId, { content: "Keep this newer draft." });
  release.resolve();

  await assert.rejects(approval, { code: "stale_revision_context" });
  assert.deepEqual(removedMemory, ["pending-memory"]);
  assert.equal((await reviewRepository.list()).filter((item) => item.kind === "PlatformVariantApproval").length, 0);
  assert.equal((await application.getReviewBundle(revision.platformVariantId)).revision.platformVariantRevisionId, edited.platformVariantRevisionId);
});

test("approval rejects refreshed checks for the same revision until the owner sees them", async () => {
  let time = NOW;
  const { application, revision, reviewRepository } = await fixture({ clock: { now: () => time } });
  const { platformVariantId, platformVariantRevisionId } = revision;
  const shown = await application.reviewCurrentVariant(platformVariantId);
  time = "2026-08-17T14:31:00.000Z";
  const refreshed = await application.reviewCurrentVariant(platformVariantId, { refresh: true });
  assert.notEqual(refreshed.platformVariantReviewId, shown.platformVariantReviewId);

  const approve = (expectedReviewId) => application.approveRevision(platformVariantId, platformVariantRevisionId, {
    expectedCurrentRevisionId: platformVariantRevisionId,
    expectedReviewId,
  });
  await assert.rejects(() => approve(shown.platformVariantReviewId), { code: "stale_review_context" });
  assert.equal((await reviewRepository.list()).filter((item) => item.kind === "PlatformVariantApproval").length, 0);
  assert.equal((await application.getReviewBundle(platformVariantId)).approvalValid, false);

  const approval = await approve(refreshed.platformVariantReviewId);
  assert.equal(approval.platformVariantReviewId, refreshed.platformVariantReviewId);
  assert.equal((await application.getReviewBundle(platformVariantId)).approvalValid, true);
  assert.deepEqual(await reviewRepository.get(shown.platformVariantReviewId), shown);
});

test("approval rechecks the visible review after preparing narrative memory", async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const removedMemory = [];
  let time = NOW;
  const { application, revision, reviewRepository } = await fixture({
    clock: { now: () => time },
    narrativeMemoryApplication: {
      async recordApprovedVariant() {
        started.resolve();
        await release.promise;
        return { narrativeMemoryId: "pending-memory" };
      },
      async removeMemory(id) { removedMemory.push(id); },
    },
  });
  const shown = await application.reviewCurrentVariant(revision.platformVariantId);
  const saving = application.approveRevision(revision.platformVariantId, revision.platformVariantRevisionId, {
    expectedCurrentRevisionId: revision.platformVariantRevisionId,
    expectedReviewId: shown.platformVariantReviewId,
  });
  await started.promise;
  time = "2026-08-17T14:31:00.000Z";
  await application.reviewCurrentVariant(revision.platformVariantId, { refresh: true });
  release.resolve();

  await assert.rejects(saving, { code: "stale_review_context" });
  assert.deepEqual(removedMemory, ["pending-memory"]);
  assert.equal((await reviewRepository.list()).filter((item) => item.kind === "PlatformVariantApproval").length, 0);
});

test("an approval cannot move the current pointer back after an edit reaches storage first", async () => {
  const writingStatus = Promise.withResolvers();
  const release = Promise.withResolvers();
  const { application, revision, reviewRepository } = await fixture({
    async beforeApprovalStatusWrite() {
      writingStatus.resolve();
      await release.promise;
    },
  });
  const { platformVariantId, platformVariantRevisionId } = revision;
  const shown = await application.reviewCurrentVariant(platformVariantId);
  const saving = application.approveRevision(platformVariantId, platformVariantRevisionId, {
    expectedCurrentRevisionId: platformVariantRevisionId,
    expectedReviewId: shown.platformVariantReviewId,
  });
  await writingStatus.promise;
  const edited = await application.editCurrentVariant(platformVariantId, { content: "The current owner edit must survive." });
  release.resolve();

  await assert.rejects(saving, { code: "stale_revision_context" });
  const current = await application.getReviewBundle(platformVariantId);
  assert.equal(current.revision.platformVariantRevisionId, edited.platformVariantRevisionId);
  assert.equal(current.approvalValid, false);
  const approval = (await reviewRepository.list()).find((record) => record.kind === "PlatformVariantApproval");
  assert.equal(approval.platformVariantRevisionId, platformVariantRevisionId);
  assert.equal(approval.platformVariantReviewId, shown.platformVariantReviewId);
});

test("an edit winning the Postgres approval update leaves only the newer draft eligible for approval", async () => {
  const updateReachedExecutor = Promise.withResolvers();
  const resumeUpdate = Promise.withResolvers();
  const updates = [];
  const { application, revision, planningRepository, reviewRepository } = await fixture({
    wrapPlanningRepository(memory) {
      const postgres = createPostgresContentPlanningRepository({
        workspaceId: "local-personal",
        database: {
          async query(sql, [variantId, workspaceId, currentRevisionId, status, updatedAt]) {
            assert.match(sql, /UPDATE sf_content_planning_records[\s\S]*record ->> 'currentRevisionId' = \$3[\s\S]*RETURNING record_id/);
            assert.equal(workspaceId, "local-personal");
            if (updates.length === 0) {
              updateReachedExecutor.resolve();
              await resumeUpdate.promise;
            }
            const applied = await memory.updateCurrentVariantStatus(variantId, currentRevisionId, status, updatedAt);
            updates.push({ currentRevisionId, applied });
            return { rows: applied ? [{ record_id: variantId }] : [] };
          },
        },
      });
      return { ...memory, updateCurrentVariantStatus: postgres.updateCurrentVariantStatus };
    },
  });
  const { platformVariantId, platformVariantRevisionId } = revision;
  const approve = (review) => application.approveRevision(platformVariantId, review.platformVariantRevisionId, {
    expectedCurrentRevisionId: review.platformVariantRevisionId,
    expectedReviewId: review.platformVariantReviewId,
  });
  const copyQueue = async () => projectOwnerComingUp({
    planningRecords: await planningRepository.list(),
    reviewRecords: await reviewRepository.list(),
  });
  const shown = await application.reviewCurrentVariant(platformVariantId);
  const saving = approve(shown);
  await Promise.race([updateReachedExecutor.promise, saving]);
  let edited;
  try {
    edited = await application.editCurrentVariant(platformVariantId, { content: "Only the new draft should reach Copy." });
  } finally {
    resumeUpdate.resolve();
  }

  await assert.rejects(saving, { code: "stale_revision_context" });
  assert.deepEqual(updates, [{ currentRevisionId: platformVariantRevisionId, applied: false }]);
  assert.equal((await planningRepository.get(platformVariantId)).currentRevisionId, edited.platformVariantRevisionId);
  assert.deepEqual(await copyQueue(), []);

  const refreshed = await application.reviewCurrentVariant(platformVariantId);
  await approve(refreshed);
  assert.deepEqual(updates.at(-1), { currentRevisionId: edited.platformVariantRevisionId, applied: true });
  assert.equal((await copyQueue())[0].destinations[0].content, edited.content);
});

test("a refresh completed during the approval status write produces a stale response", async () => {
  const writingStatus = Promise.withResolvers();
  const release = Promise.withResolvers();
  let time = NOW;
  const { application, revision } = await fixture({
    clock: { now: () => time },
    async beforeApprovalStatusWrite() {
      writingStatus.resolve();
      await release.promise;
    },
  });
  const { platformVariantId, platformVariantRevisionId } = revision;
  const shown = await application.reviewCurrentVariant(platformVariantId);
  const saving = application.approveRevision(platformVariantId, platformVariantRevisionId, {
    expectedCurrentRevisionId: platformVariantRevisionId,
    expectedReviewId: shown.platformVariantReviewId,
  });
  await writingStatus.promise;
  time = "2026-08-17T14:31:00.000Z";
  const refreshed = await application.reviewCurrentVariant(platformVariantId, { refresh: true });
  release.resolve();

  await assert.rejects(saving, { code: "stale_review_context" });
  const current = await application.getReviewBundle(platformVariantId);
  assert.equal(current.review.platformVariantReviewId, refreshed.platformVariantReviewId);
  assert.equal(current.decision.platformVariantReviewId, shown.platformVariantReviewId);
  assert.equal(current.approvalValid, false);
});

test("a delayed status write cannot supersede a completed decision for the same revision", async (t) => {
  for (const { delayed, winner, sameTick } of [
    { delayed: "approved", winner: "rejected", sameTick: true },
    { delayed: "rejected", winner: "approved", sameTick: false },
  ]) {
    await t.test(`keeps ${winner} when ${delayed} resumes late`, async () => {
      const writing = Promise.withResolvers();
      const resume = Promise.withResolvers();
      let now = NOW;
      const { application, planningRepository, reviewRepository, revision } = await fixture({
        clock: { now: () => now },
        wrapPlanningRepository(repository) {
          return {
            ...repository,
            async updateCurrentVariantStatus(variantId, revisionId, status, at) {
              if (status === delayed) {
                writing.resolve();
                await resume.promise;
              }
              return repository.updateCurrentVariantStatus(variantId, revisionId, status, at);
            },
          };
        },
      });
      const { platformVariantId, platformVariantRevisionId } = revision;
      const review = await application.reviewCurrentVariant(platformVariantId);
      const options = { expectedCurrentRevisionId: platformVariantRevisionId };
      const actions = {
        approved: () => application.approveRevision(platformVariantId, platformVariantRevisionId, {
          ...options, expectedReviewId: review.platformVariantReviewId,
        }),
        rejected: () => application.rejectRevision(platformVariantId, platformVariantRevisionId, options),
      };
      const inFlight = actions[delayed]();
      await Promise.race([writing.promise, inFlight]);
      try {
        if (!sameTick) now = "2026-08-17T14:30:00.001Z";
        await actions[winner]();
      } finally {
        resume.resolve();
      }

      const outcome = (await Promise.allSettled([inFlight]))[0];
      const bundle = await application.getReviewBundle(platformVariantId);
      const comingUp = projectOwnerComingUp({
        planningRecords: await planningRepository.list(),
        reviewRecords: await reviewRepository.list(),
      });
      assert.equal(comingUp.length, winner === "approved" ? 1 : 0);
      assert.equal(bundle.variant.status, winner);
      assert.equal(bundle.decision.decision, winner);
      assert.equal(outcome.reason?.code, "stale_decision_context");
    });
  }
});

test("a same-tick refresh with blocking findings supersedes the previously visible pass", async () => {
  let verdict = "pass";
  const { application, revision } = await fixture({
    inferenceAdapter: {
      async execute({ task }) {
        return {
          output: {
            verdict,
            summary: "Synthetic review result.",
            findings: verdict === "block" ? [{ code: "missing_evidence", severity: "block", message: "This claim needs evidence." }] : [],
          },
          provenance: { taskId: task.taskId, provider: "fixture", model: "fixture", routeKind: "remote", reviewedAt: NOW },
        };
      },
    },
  });
  const { platformVariantId, platformVariantRevisionId } = revision;
  const shown = await application.reviewCurrentVariant(platformVariantId);
  verdict = "block";
  const refreshed = await application.reviewCurrentVariant(platformVariantId, { refresh: true });
  const approve = (expectedReviewId) => application.approveRevision(platformVariantId, platformVariantRevisionId, {
    expectedCurrentRevisionId: platformVariantRevisionId,
    expectedReviewId,
  });
  assert.equal(refreshed.overallVerdict, "block");
  await assert.rejects(() => approve(shown.platformVariantReviewId), { code: "stale_review_context" });
  await assert.rejects(() => approve(refreshed.platformVariantReviewId), { code: "review_blocked" });
});

test("checks with an ambiguous latest timestamp require a fresh review", async () => {
  const { application, revision, reviewRepository } = await fixture();
  const { platformVariantId, platformVariantRevisionId } = revision;
  const shown = await application.reviewCurrentVariant(platformVariantId);
  await reviewRepository.upsert({ ...shown, platformVariantReviewId: "zz-concurrent-review" });
  await assert.rejects(() => application.approveRevision(platformVariantId, platformVariantRevisionId, {
    expectedCurrentRevisionId: platformVariantRevisionId,
    expectedReviewId: shown.platformVariantReviewId,
  }), { code: "stale_review_context" });
  const refreshed = await application.reviewCurrentVariant(platformVariantId);
  assert.ok(refreshed.createdAt > shown.createdAt);
  assert.equal((await application.getReviewBundle(platformVariantId)).review.platformVariantReviewId, refreshed.platformVariantReviewId);
});
