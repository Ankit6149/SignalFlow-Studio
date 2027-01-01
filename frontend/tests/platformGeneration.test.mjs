import test from "node:test";
import assert from "node:assert/strict";
import { createConnectedContentSignal, createManualContentSignal, normalizeContentSignal } from "../lib/domain/contentSignals.mjs";
import { createContentOpportunity, opportunityInputFingerprint, selectOpportunityAngle } from "../lib/domain/contentOpportunities.mjs";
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
import { createPlatformGenerationApplication } from "../lib/application/platformGenerationApplication.mjs";
import { createProjectContextFingerprint, normalizeProjectContextSnapshot } from "../lib/domain/projectContexts.mjs";
import { createPlatformReviewApplication } from "../lib/application/platformReviewApplication.mjs";
import { createTodayDecisionApplication } from "../lib/application/todayDecisionApplication.mjs";
import { createMemoryContentReviewRepository } from "../lib/infrastructure/contentReviewAdapters.mjs";
import { createPostgresContentPlanningRepository } from "../lib/infrastructure/postgresContentPlanningAdapter.mjs";
import { createIdentityApplication } from "../lib/application/identityApplication.mjs";
import { createMemoryContentPlanningRepository } from "../lib/infrastructure/contentPlanningAdapters.mjs";
import { createMemoryContentOpportunityRepository } from "../lib/infrastructure/contentOpportunityAdapters.mjs";
import { createMemoryContentSignalRepository } from "../lib/infrastructure/contentSignalAdapters.mjs";
import { createMemoryIdentityRepository } from "../lib/infrastructure/identityAdapters.mjs";
import { createDeterministicIdService } from "../lib/domain/ports.mjs";

const NOW = "2026-08-17T13:00:00.000Z";

function signal(overrides = {}) {
  return createManualContentSignal({
    signalId: "signal-1",
    workspaceId: "local-personal",
    headline: "Privacy changed how the inference layer is designed",
    summary: "Raw private repository context should stay local unless a policy explicitly permits a minimized remote request.",
    observedAt: NOW,
    privacyClassification: "workspace_private",
    ...overrides,
  });
}

function opportunity({
  inputFingerprint = "signal-fingerprint", evidenceLevel = "medium", projectId = null, projectContextSnapshotId = null,
} = {}) {
  const created = createContentOpportunity({
    opportunityId: "opportunity-1",
    workspaceId: "local-personal",
    signalIds: ["signal-1"],
    projectId,
    projectContextSnapshotId,
    inputFingerprint,
    evaluation: {
      recommendation: "post",
      title: "Privacy is an architecture boundary",
      summary: "Explain the implementation decision instead of making a launch claim.",
      whyNow: "The decision is recent and useful.",
      score: 88,
      scoreBreakdown: { freshness: 90, importance: 90, novelty: 80, audienceValue: 88, narrativeFit: 90, evidenceStrength: 80 },
      confidence: 0.9,
      evidenceReadiness: { level: evidenceLevel, reason: "The architecture decision is known." },
      narrativeFit: { level: "strong", reason: "It supports a useful engineering story." },
      repetitionRisk: { level: "unknown", reason: "Narrative memory is not supplied." },
      candidateAngles: [
        { title: "The boundary", summary: "Explain what stays local.", approach: "Lead with the constraint." },
        { title: "The trade-off", summary: "Explain quality versus confidentiality.", approach: "Lead with the trade-off." },
        { title: "The lesson", summary: "Privacy belongs in routing code.", approach: "Lead with the lesson." },
        { title: "The flow", summary: "Explain minimized evidence flow.", approach: "Lead with the architecture." },
      ],
      candidateDestinations: [
        { destination: "linkedin", recommended: true, reason: "Context helps.", format: "narrative post" },
        { destination: "x", recommended: true, reason: "The insight can be concise.", format: "single post" },
      ],
      excludedDestinations: [],
      recommendedMediaTypes: [],
      freshnessState: "fresh",
      productionEffortEstimate: "low",
    },
    evaluationProvenance: { taskId: "task-opportunity", taskType: "opportunity_evaluation", provider: "test", model: "test", routeKind: "remote", evaluatedAt: NOW },
    createdAt: NOW,
  });
  return selectOpportunityAngle(created, "angle-1", NOW);
}

function approvedStrategy({
  xDecision = "include", inputFingerprint = "strategy-input", mediaRequirements = [], projectId = null,
} = {}) {
  return approveNarrativeStrategy(createNarrativeStrategy({
    narrativeStrategyId: "strategy-1",
    workspaceId: "local-personal",
    opportunityId: "opportunity-1",
    projectId,
    inputFingerprint,
    selectedAngle: { angleId: "angle-1", title: "The boundary", summary: "Explain what stays local.", approach: "Lead with the constraint." },
    identityContextSnapshotId: "strategy-snapshot",
    proposal: {
      title: "Privacy boundary",
      coreIdea: "Privacy must be enforced by routing, not left as prompt guidance.",
      audienceTakeaway: "Choose what data may move before choosing the strongest model.",
      narrativeArc: ["Convenience-first routing", "The confidentiality constraint", "The policy-aware routing decision"],
      hookDirection: "Open with the constraint rather than a launch statement.",
      evidencePlan: ["Use only the known architecture decision."],
      factualConstraints: ["Do not claim local-only inference is fully shipped."],
      boundaryConstraints: ["Do not expose private repository contents."],
      destinationPlan: [
        { destination: "linkedin", decision: "include", reason: "The reasoning benefits from context.", format: "single narrative post", adaptationNotes: ["Explain the trade-off clearly."] },
        { destination: "x", decision: xDecision, reason: xDecision === "exclude" ? "Skip X for this story." : "The insight can stand alone concisely.", format: "single post", adaptationNotes: ["Get to the observation quickly."] },
      ],
      mediaRequirements,
      sequencingNotes: [],
    },
    taskId: "task-strategy",
    createdAt: NOW,
  }), NOW);
}

async function identityApplication(ids = createDeterministicIdService("identity"), identityRepository = createMemoryIdentityRepository()) {
  const application = createIdentityApplication({
    identityRepository,
    workspaceId: "local-personal",
    userId: "owner",
    clock: { now: () => NOW },
    idService: ids,
  });
  await application.saveMinimalProfile({
    primaryTopics: "software systems\nAI products",
    desiredAudienceImpressions: "thoughtful builder",
    qualitiesToSignal: "precise\ncalm",
    qualitiesToAvoid: "hype-driven persona",
    writingPrinciples: "specific over impressive\nexplain trade-offs",
    dislikes: "generic launch language\nforced engagement questions",
    customBoundaryRules: "never expose private repository contents",
    linkedinRules: "Use enough context for the reasoning.",
    xRules: "Get to the observation quickly.",
  });
  return application;
}

async function fixture({ xDecision = "include", inferenceAdapter, beforeGenerating } = {}) {
  const strategy = approvedStrategy({ xDecision });
  const piece = createPrimaryContentPiece({ contentPieceId: "piece-1", strategy, opportunityId: "opportunity-1", createdAt: NOW });
  const linkedin = createPlannedPlatformVariant({ platformVariantId: "variant-linkedin", contentPiece: piece, strategy, destination: "linkedin", createdAt: NOW });
  const x = createPlannedPlatformVariant({ platformVariantId: "variant-x", contentPiece: piece, strategy, destination: "x", createdAt: NOW });
  const ids = createDeterministicIdService("generation");
  const planningRepository = createMemoryContentPlanningRepository([strategy, piece, linkedin, x]);
  const signalRepository = createMemoryContentSignalRepository([signal()]);
  const identity = await identityApplication(ids);
  const application = createPlatformGenerationApplication({
    contentPlanningRepository: beforeGenerating ? {
      ...planningRepository,
      async upsert(record) {
        if (record.status === "generating") await beforeGenerating(signalRepository);
        return planningRepository.upsert(record);
      },
    } : planningRepository,
    contentOpportunityRepository: createMemoryContentOpportunityRepository([opportunity()]),
    contentSignalRepository: signalRepository,
    identityApplication: identity,
    inferenceAdapter: inferenceAdapter || {
      async execute({ task, input }) {
        const destination = input.variant.destination;
        return {
          output: destination === "x"
            ? { format: "single_post", content: "Privacy belongs in the routing layer, not just the prompt.", segments: [] }
            : { format: "single_post", content: "A privacy rule is easy to write down. The harder part is making the architecture enforce it.\n\nThat changed how I think about model routing: decide what data is allowed to move first, then choose the strongest permitted route.", segments: [] },
          provenance: { taskId: task.taskId, provider: "test-provider", model: "test-model", routeKind: "remote", generatedAt: NOW },
        };
      },
    },
    workspaceId: "local-personal",
    clock: { now: () => NOW },
    idService: ids,
  });
  return { application, planningRepository, signalRepository, strategy, piece, linkedin, x };
}

function revisionInput(overrides = {}) {
  return {
    platformVariantRevisionId: "revision-1",
    workspaceId: "local-personal",
    platformVariantId: "variant-x",
    contentPieceId: "piece-1",
    narrativeStrategyId: "strategy-1",
    destination: "x",
    revisionNumber: 1,
    strategyRevision: 1,
    output: { format: "thread", content: "", segments: ["First post", "Second post"] },
    inputFingerprint: "fingerprint",
    identityContextSnapshotId: "snapshot-x",
    generationProvenance: { taskId: "task-1", provider: "test", model: "model", routeKind: "remote", promptVersion: "platform_variant_v1", generatedAt: NOW },
    createdAt: NOW,
    ...overrides,
  };
}

test("PlatformVariantRevision is immutable review-state output and rejects oversized X segments", () => {
  const revision = createPlatformVariantRevision(revisionInput());
  assert.equal(revision.kind, "PlatformVariantRevision");
  assert.equal(revision.status, "review");
  assert.equal(revision.strategyRevision, 1);
  assert.equal(revision.segments.length, 2);
  assert.equal(revision.generationProvenance.provider, "test");
  assert.equal("rawResponse" in revision.generationProvenance, false);

  assert.throws(() => createPlatformVariantRevision(revisionInput({
    platformVariantRevisionId: "revision-long",
    output: { format: "thread", content: "", segments: ["a".repeat(281), "Second post"] },
  })), /280 characters/);
});

test("generated revision can attach only to its exact PlatformVariant", async () => {
  const { x } = await fixture();
  const revision = createPlatformVariantRevision(revisionInput());
  const attached = attachPlatformVariantRevision(x, revision, NOW);
  assert.equal(attached.currentRevisionId, revision.platformVariantRevisionId);
  assert.equal(attached.status, "review");
  assert.throws(() => attachPlatformVariantRevision({ ...x, platformVariantId: "other" }, revision, NOW), /does not belong/);
});

test("approved ContentPiece generates only persisted LinkedIn/X variants with destination-specific Voice snapshots", async () => {
  const seen = [];
  const { application } = await fixture({
    inferenceAdapter: {
      async execute({ task, input }) {
        seen.push({ task, input });
        assert.equal(task.taskType, "platform_variant");
        assert.equal(task.dataClassification, "workspace_private");
        assert.equal(input.strategy.strategyRevision, 1);
        assert.equal(input.identityContext.platform, input.variant.destination);
        return {
          output: input.variant.destination === "x"
            ? { format: "single_post", content: "Privacy belongs in routing code, not only in prompt text.", segments: [] }
            : { format: "single_post", content: "Privacy became a real product boundary only when the routing layer started enforcing it.\n\nThe order matters: decide what data may move first, then choose the strongest route that policy allows.", segments: [] },
          provenance: { taskId: task.taskId, provider: "test-provider", model: "model-a", routeKind: "remote", generatedAt: NOW },
        };
      },
    },
  });
  const result = await application.generateReadyVariants("piece-1");
  assert.equal(result.failed.length, 0);
  assert.equal(result.generated.length, 2);
  assert.deepEqual(seen.map((entry) => entry.input.variant.destination).sort(), ["linkedin", "x"]);
  assert.ok(result.bundle.variants.every((entry) => entry.variant.status === "review"));
  assert.ok(result.bundle.variants.every((entry) => entry.currentRevision?.strategyRevision === 1));
  assert.ok(result.bundle.variants.every((entry) => entry.currentRevision?.generationProvenance.provider === "test-provider"));
});

test("unchanged generation reuses current revision while explicit regeneration appends immutable history", async () => {
  let calls = 0;
  const { application } = await fixture({
    inferenceAdapter: {
      async execute({ task, input }) {
        calls += 1;
        return {
          output: { format: "single_post", content: input.variant.destination === "x" ? `Revision ${calls}` : `LinkedIn revision ${calls}`, segments: [] },
          provenance: { taskId: task.taskId, provider: "test", model: "test", routeKind: "remote", generatedAt: NOW },
        };
      },
    },
  });
  const first = await application.generateVariant("variant-linkedin");
  const cached = await application.generateVariant("variant-linkedin");
  assert.equal(cached.platformVariantRevisionId, first.platformVariantRevisionId);
  assert.equal(calls, 1);

  const second = await application.regenerateVariant("variant-linkedin", {
    expectedCurrentRevisionId: first.platformVariantRevisionId,
  });
  assert.equal(calls, 2);
  assert.equal(second.revisionNumber, 2);
  assert.notEqual(second.platformVariantRevisionId, first.platformVariantRevisionId);
  const bundle = await application.getGenerationBundle("piece-1");
  const linkedin = bundle.variants.find((entry) => entry.variant.destination === "linkedin");
  assert.equal(linkedin.history.length, 2);
  assert.equal(linkedin.currentRevision.platformVariantRevisionId, second.platformVariantRevisionId);
  assert.ok(linkedin.history.some((revision) => revision.platformVariantRevisionId === first.platformVariantRevisionId));

  await assert.rejects(application.regenerateVariant("variant-linkedin", {
    expectedCurrentRevisionId: first.platformVariantRevisionId,
  }), { code: "stale_generation_context" });
  assert.equal(calls, 2, "A stale regeneration request must not start another model call");
});

test("one platform failure does not delete or invalidate the successful platform revision", async () => {
  const { application } = await fixture({
    inferenceAdapter: {
      async execute({ task, input }) {
        if (input.variant.destination === "x") {
          const error = new Error("X provider stage failed.");
          error.code = "provider_failed";
          throw error;
        }
        return {
          output: { format: "single_post", content: "LinkedIn remains reviewable even if X fails.", segments: [] },
          provenance: { taskId: task.taskId, provider: "test", model: "test", routeKind: "remote", generatedAt: NOW },
        };
      },
    },
  });
  const result = await application.generateReadyVariants("piece-1");
  assert.equal(result.generated.length, 1);
  assert.equal(result.failed.length, 1);
  const linkedin = result.bundle.variants.find((entry) => entry.variant.destination === "linkedin");
  const x = result.bundle.variants.find((entry) => entry.variant.destination === "x");
  assert.equal(linkedin.variant.status, "review");
  assert.ok(linkedin.currentRevision);
  assert.equal(x.variant.status, "failed");
  assert.equal(x.currentRevision, null);
  assert.equal(x.variant.generationFailure.code, "provider_unknown_failure");
  assert.equal(x.variant.generationFailure.retryable, false);
  assert.equal("message" in x.variant.generationFailure, false);
});

test("failed generation persists only bounded recovery metadata and transient failures become retryable", async () => {
  const { application } = await fixture({
    inferenceAdapter: {
      async execute({ input }) {
        if (input.variant.destination === "x") {
          const error = new Error("raw upstream detail that must not be persisted");
          error.status = 503;
          throw error;
        }
        return {
          output: { format: "single_post", content: "LinkedIn survives the X outage.", segments: [] },
          provenance: { taskId: "task-linkedin", provider: "test", model: "test", routeKind: "remote", generatedAt: NOW },
        };
      },
    },
  });
  const result = await application.generateReadyVariants("piece-1");
  const x = result.bundle.variants.find((entry) => entry.variant.destination === "x").variant;
  assert.equal(x.status, "failed");
  assert.equal(x.generationFailure.code, "provider_unavailable");
  assert.equal(x.generationFailure.retryable, true);
  assert.equal(x.generationFailure.recoveryAction, "retry_destination");
  assert.match(x.generationFailure.correlationId, /^provider-/);
  assert.equal("message" in x.generationFailure, false);
  assert.equal(JSON.stringify(x).includes("raw upstream detail"), false);
});

test("missing inference route is durable but never exposed as a blind retry", async () => {
  const { application } = await fixture({
    inferenceAdapter: {
      async execute({ input }) {
        if (input.variant.destination === "x") {
          const error = new Error("No route");
          error.code = "inference_route_unavailable";
          error.status = 503;
          throw error;
        }
        return {
          output: { format: "single_post", content: "LinkedIn remains available.", segments: [] },
          provenance: { taskId: "task-linkedin", provider: "test", model: "test", routeKind: "remote", generatedAt: NOW },
        };
      },
    },
  });
  const result = await application.generateReadyVariants("piece-1");
  const x = result.bundle.variants.find((entry) => entry.variant.destination === "x").variant;
  assert.equal(x.generationFailure.code, "inference_route_unavailable");
  assert.equal(x.generationFailure.retryable, false);
  assert.equal(x.generationFailure.recoveryAction, "choose_provider");
});

test("explicitly omitted destination never invokes the platform writer", async () => {
  let calls = 0;
  const { application } = await fixture({
    xDecision: "exclude",
    inferenceAdapter: {
      async execute({ task }) {
        calls += 1;
        return {
          output: { format: "single_post", content: "LinkedIn only.", segments: [] },
          provenance: { taskId: task.taskId, provider: "test", model: "test", routeKind: "remote", generatedAt: NOW },
        };
      },
    },
  });
  const result = await application.generateReadyVariants("piece-1");
  assert.equal(calls, 1);
  assert.equal(result.generated.length, 1);
  assert.equal(result.bundle.variants.find((entry) => entry.variant.destination === "x").variant.status, "omitted");
});

test("retrying a failed row does not replace a draft saved while the writer was running", async () => {
  let calls = 0;
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const { application, planningRepository, x } = await fixture({
    inferenceAdapter: {
      async execute() {
        calls += 1;
        if (calls === 1) throw Object.assign(new Error("timed out"), { status: 504 });
        started.resolve();
        await release.promise;
        return {
          output: { format: "single_post", content: "A delayed response for the same destination." },
          provenance: { taskId: "task-retry", provider: "fixture", model: "fixture", routeKind: "remote", generatedAt: NOW },
        };
      },
    },
  });

  await assert.rejects(application.generateVariant(x.platformVariantId), { code: "provider_timeout" });
  const failed = await planningRepository.get(x.platformVariantId);
  const retryOptions = { expectedFailureUpdatedAt: failed.updatedAt };
  const pendingRetry = application.generateVariant(x.platformVariantId, retryOptions);

  await started.promise;
  const replacement = createPlatformVariantRevision(revisionInput({ platformVariantRevisionId: "other-tab-draft" }));
  await planningRepository.upsert(replacement);
  await planningRepository.upsert(attachPlatformVariantRevision(x, replacement, NOW));
  release.resolve();

  await assert.rejects(pendingRetry, { code: "stale_generation_context" });
  await assert.rejects(application.generateVariant(x.platformVariantId, retryOptions), { code: "stale_generation_context" });
  assert.equal(calls, 2);
  assert.equal((await planningRepository.get(x.platformVariantId)).currentRevisionId, replacement.platformVariantRevisionId);
  assert.deepEqual((await planningRepository.list()).filter((item) => item.kind === "PlatformVariantRevision"), [replacement]);
});

test("generation rereads the source after claiming the draft and before inference", async () => {
  let requests = 0;
  const { application, planningRepository, x } = await fixture({
    async beforeGenerating(repository) {
      await repository.upsert(signal({ privacyClassification: "restricted" }));
    },
    inferenceAdapter: {
      async execute() { requests += 1; throw new Error("Synthetic fetch must not run"); },
    },
  });
  await assert.rejects(application.generateVariant(x.platformVariantId), { code: "stale_generation_source" });
  assert.equal(requests, 0);
  const variant = await planningRepository.get(x.platformVariantId);
  assert.equal(variant.currentRevisionId, null);
  assert.equal(variant.generationFailure.code, "stale_generation_source");
  assert.equal(variant.generationFailure.retryable, false);
});

test("a source change during inference leaves the delayed draft unattached", async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const { application, planningRepository, signalRepository, x } = await fixture({
    inferenceAdapter: {
      async execute() {
        started.resolve();
        await release.promise;
        return { output: { format: "single_post", content: "Synthetic delayed draft." } };
      },
    },
  });
  const generation = application.generateVariant(x.platformVariantId);
  const result = assert.rejects(generation, { code: "stale_generation_source" });
  await started.promise;
  await signalRepository.upsert(signal({ summary: "A newer synthetic thought." }));
  release.resolve();
  await result;
  assert.equal((await planningRepository.list()).some((record) => record.kind === "PlatformVariantRevision"), false);
});

test("ordinary preparation does not dispatch a second draft for a generating destination", async () => {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  let calls = 0;
  const { application, x } = await fixture({
    inferenceAdapter: {
      async execute() {
        calls += 1;
        if (calls === 1) {
          started.resolve();
          await release.promise;
        }
        return { output: { format: "single_post", content: "Synthetic in-flight draft." } };
      },
    },
  });
  const inFlight = application.generateVariant(x.platformVariantId);
  await started.promise;
  try {
    await assert.rejects(application.generateVariant(x.platformVariantId), { code: "generation_in_progress" });
    assert.equal(calls, 1);
  } finally {
    release.resolve();
    await inFlight;
  }
});

async function assistantFixture({
  source = signal(), evidenceLevel = "medium", xDecision, mediaRequirements, beforeWrite, inference, owner = "owner",
  projectContext = null, storedProjectContext = projectContext,
} = {}) {
  const sourceFingerprint = opportunityInputFingerprint(source, projectContext);
  const selected = opportunity({
    inputFingerprint: sourceFingerprint, evidenceLevel, projectId: source.projectId,
    projectContextSnapshotId: projectContext?.projectContextSnapshotId || null,
  });
  const strategy = approvedStrategy({
    xDecision, mediaRequirements, projectId: source.projectId,
    inputFingerprint: JSON.stringify({
      opportunityId: selected.opportunityId, opportunityFingerprint: sourceFingerprint,
      projectContext: projectContext ? {
        projectContextSnapshotId: projectContext.projectContextSnapshotId, fingerprint: projectContext.fingerprint,
      } : null,
    }),
  });
  const piece = createPrimaryContentPiece({ contentPieceId: "piece-1", strategy, opportunityId: selected.opportunityId, createdAt: NOW });
  const variant = createPlannedPlatformVariant({ platformVariantId: "variant-x", contentPiece: piece, strategy, destination: "x", createdAt: NOW });
  const plans = createMemoryContentPlanningRepository([strategy, piece, variant]);
  const writing = new Set();
  const signals = createMemoryContentSignalRepository([source]);
  const opportunities = createMemoryContentOpportunityRepository([selected]);
  const identities = createMemoryIdentityRepository();
  const reviews = createMemoryContentReviewRepository();
  const clock = { now: () => NOW };
  const idService = createDeterministicIdService("assistant");
  const identity = await identityApplication(idService, identities);
  const fallback = { async execute() { assert.fail("Assistant draft intake must not execute inference"); } };
  const generationOptions = {
    contentPlanningRepository: {
      ...plans,
      async replaceVariantIfUnchanged(expected, next, revision, context) {
        await beforeWrite?.({ signals, opportunities, plans });
        const currentSource = context ? await signals.get(context.source.signalId) : null;
        const current = await plans.get(expected.platformVariantId);
        const id = expected.platformVariantId;
        if (writing.has(id) || current.currentRevisionId !== expected.currentRevisionId || current.updatedAt !== expected.updatedAt
          || (context && opportunityInputFingerprint(currentSource) !== opportunityInputFingerprint(context.source))) return false;
        writing.add(id);
        try {
          await plans.upsert(next);
          await plans.upsert(revision);
          return true;
        } finally {
          writing.delete(id);
        }
      },
    },
    contentOpportunityRepository: opportunities,
    contentSignalRepository: signals,
    projectContextRepository: { async get() { return storedProjectContext; } },
    identityApplication: identity,
    inferenceAdapter: fallback,
    userId: owner,
    clock,
    idService,
  };
  const review = createPlatformReviewApplication({
    ...generationOptions,
    userId: "owner",
    identityRepository: identities,
    contentReviewRepository: reviews,
    inferenceAdapter: inference || fallback,
  });
  const today = createTodayDecisionApplication({ ...generationOptions, contentReviewRepository: reviews });
  const app = createPlatformGenerationApplication(generationOptions);
  const preview = () => app.previewAssistantDraft(piece.contentPieceId, variant.platformVariantId);
  const save = (previewToken, content = "Summarize only the public architecture decision.") => (
    app.saveAssistantDraft(piece.contentPieceId, variant.platformVariantId, { previewToken, content })
  );
  return { app, preview, save, plans, signals, opportunities, identities, reviews, review, today, source, selected, strategy, piece, variant, generationOptions };
}

test("assistant text saves once as an exact unapproved revision, reopens, and edits without running inference", async () => {
  const fx = await assistantFixture();
  const context = await fx.preview();
  assert.equal(context.source.headline, fx.source.headline);
  assert.equal(context.opportunity.opportunityId, fx.selected.opportunityId);
  assert.equal(context.maxLength, 280);
  assert.equal((await fx.plans.list()).length, 3);
  assert.equal((await fx.today.listComingUp()).length, 0);
  await assert.rejects(fx.save(context.previewToken, "x".repeat(281)), /character limit/);
  const revision = await fx.save(context.previewToken);
  const variantId = fx.variant.platformVariantId;
  const revisionId = revision.platformVariantRevisionId;
  assert.equal(revision.revisionNumber, 1);
  assert.equal(revision.origin, "assistant_supplied");
  assert.equal(revision.generationProvenance, null);
  assert.equal(revision.assistantDraftProvenance.suppliedBy, "owner");
  assert.equal(revision.assistantDraftProvenance.opportunityFingerprint, fx.selected.inputFingerprint);
  const reopened = await createPlatformGenerationApplication(fx.generationOptions).getGenerationBundle(fx.piece.contentPieceId);
  assert.deepEqual(reopened.variants[0].currentRevision, revision);
  assert.equal(reopened.variants[0].variant.status, "review");
  const unreviewed = await fx.review.getReviewBundleForRevision(variantId, revisionId);
  assert.equal(unreviewed.approvalValid, false);
  assert.equal(unreviewed.review, null);
  await assert.rejects(fx.review.approveCurrentVariant(variantId), { code: "review_required" });
  await assert.rejects(fx.save(context.previewToken), { code: "assistant_draft_destination_unavailable" });
  await assert.rejects(fx.app.generateVariant(variantId), { code: "assistant_draft_destination_unavailable" });
  const edit = await fx.review.editCurrentVariant(variantId, { expectedCurrentRevisionId: revisionId, content: "Owner refined the supplied draft." });
  assert.deepEqual(edit.assistantDraftProvenance, revision.assistantDraftProvenance);
  assert.equal(edit.parentRevisionId, revisionId);
  assert.equal(edit.origin, "edited");
  await assert.rejects(fx.review.reviewRevision(variantId, revisionId, { expectedCurrentRevisionId: revisionId }), { code: "stale_revision_context" });
  assert.equal((await fx.reviews.list()).length, 0);
  assert.equal((await fx.today.listComingUp()).length, 0);
});

test("assistant preview and save fail closed for stale, weak, unavailable or unsafe source and destination", async () => {
  const fx = await assistantFixture();
  const { previewToken } = await fx.preview();
  await assert.rejects(fx.save("f".repeat(64)), { code: "stale_assistant_draft_source" });
  await fx.signals.upsert(normalizeContentSignal({ ...fx.source, summary: "Changed evidence from the same ID." }));
  await assert.rejects(fx.save(previewToken), { code: "stale_assistant_draft_source" });
  assert.equal((await fx.plans.list()).length, 3);
  for (const privacyClassification of ["device_private", "restricted"]) {
    const denied = await assistantFixture({ source: signal({ privacyClassification }) });
    await assert.rejects(denied.preview(), { code: "stale_assistant_draft_source" });
    await assert.rejects(denied.save(previewToken), { code: "stale_assistant_draft_source" });
  }
  const weak = await assistantFixture({ evidenceLevel: "weak" });
  await assert.rejects(weak.preview(), { code: "stale_assistant_draft_source" });
  const omitted = await assistantFixture({ xDecision: "exclude" });
  await assert.rejects(omitted.preview(), { code: "assistant_draft_destination_unavailable" });
  const media = await assistantFixture({ mediaRequirements: [{ type: "screenshot", required: true, reason: "Show the exact feature." }] });
  await assert.rejects(media.preview(), { code: "assistant_draft_media_required" });
  const anonymous = await assistantFixture({ owner: null });
  await assert.rejects(anonymous.preview(), { code: "assistant_draft_unavailable" });
});

test("assistant intake compares the exact source at attachment and never overwrites concurrent first drafts", async () => {
  const racedSource = await assistantFixture({
    beforeWrite: async ({ signals }) => {
      await signals.upsert(normalizeContentSignal({ ...signal(), summary: "Changed between preview validation and the guarded write." }));
    },
  });
  const stale = await racedSource.preview();
  await assert.rejects(racedSource.save(stale.previewToken), { code: "stale_assistant_draft_context" });
  assert.equal((await racedSource.plans.list()).length, 3);

  let entered = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const fx = await assistantFixture({ beforeWrite: async () => {
    entered += 1;
    if (entered === 2) release();
    await gate;
  } });
  const { previewToken } = await fx.preview();
  const results = await Promise.allSettled([fx.save(previewToken, "First."), fx.save(previewToken, "Second.")]);
  assert.equal(entered, 2);
  assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
  assert.equal(results.filter(({ status }) => status === "rejected").length, 1);
  const bundle = await fx.app.getGenerationBundle(fx.piece.contentPieceId);
  assert.equal(bundle.variants[0].history.length, 1);
});

test("assistant exact review and Copy become unavailable when bound source changes after approval", async () => {
  let criticCalls = 0;
  const fx = await assistantFixture({
    inference: { async execute({ input }) {
      criticCalls += 1;
      assert.equal(input.revision.assistantDraftProvenance.sourceSignalId, "signal-1");
      return { output: { verdict: "pass", summary: "Fixture evidence supports the selected text.", findings: [] } };
    } },
  });
  const { previewToken } = await fx.preview();
  const revision = await fx.save(previewToken);
  const variantId = revision.platformVariantId;
  const revisionId = revision.platformVariantRevisionId;
  const review = await fx.review.reviewRevision(variantId, revisionId, { expectedCurrentRevisionId: revisionId });
  assert.equal(criticCalls, 2);
  await assert.rejects(fx.review.approveRevision(variantId, revisionId, {
    expectedCurrentRevisionId: revisionId, expectedReviewId: "obsolete-review",
  }), { code: "stale_review_context" });
  const approval = await fx.review.approveRevision(variantId, revisionId, {
    expectedCurrentRevisionId: revisionId, expectedReviewId: review.platformVariantReviewId,
  });
  assert.equal(approval.decision, "approved");
  assert.equal((await fx.today.listComingUp())[0].destinations[0].platformVariantRevisionId, revisionId);
  await fx.signals.upsert(normalizeContentSignal({ ...fx.source, privacyClassification: "restricted" }));
  const stale = await fx.review.getReviewBundleForRevision(variantId, revisionId);
  assert.equal(stale.sourceCurrent, false);
  assert.equal(stale.approvalValid, false);
  assert.equal((await fx.today.listComingUp()).length, 0);
  assert.equal((await fx.today.listWorkState())[0].stage, "source_changed");
  await assert.rejects(fx.review.reviewRevision(variantId, revisionId, { expectedCurrentRevisionId: revisionId }), { code: "stale_assistant_draft_source" });
  assert.equal(criticCalls, 2);
});

test("Postgres assistant save uses one guarded insert-and-attach query with the previewed source and plan scope", async () => {
  const fx = await assistantFixture();
  const revision = await fx.save((await fx.preview()).previewToken);
  const calls = [];
  const postgres = createPostgresContentPlanningRepository({
    workspaceId: "local-personal",
    database: { async query(sql, args) {
      calls.push({ sql, args });
      return [];
    } },
  });
  const next = await fx.plans.get(fx.variant.platformVariantId);
  await assert.rejects(postgres.replaceVariantIfUnchanged(fx.variant, next, revision), /exact source and plan/);
  assert.equal(await postgres.replaceVariantIfUnchanged(fx.variant, next, revision, {
    source: fx.source, opportunity: fx.selected, projectContext: null, strategy: fx.strategy, piece: fx.piece,
  }), false);
  assert.equal(calls.length, 1);
  const [{ sql, args }] = calls;
  assert.match(sql, /WITH attached AS \(\s+UPDATE sf_content_planning_records/);
  assert.match(sql, /SELECT 1 FROM sf_content_signals[\s\S]*privacy_classification IN \('public', 'workspace_private'\)[\s\S]*FOR SHARE/);
  assert.match(sql, /SELECT 1 FROM sf_content_opportunities[\s\S]*input_fingerprint = \$25[\s\S]*FOR SHARE/);
  assert.match(sql, /NOT EXISTS[\s\S]*record_kind = 'PlatformVariantRevision'/);
  assert.match(sql, /FROM attached\s+RETURNING record_id/);
  assert.equal(args.length, 31);
  assert.equal(args[15], fx.source.signalId);
  assert.equal(args[24], fx.selected.inputFingerprint);
  assert.equal(args[29], fx.strategy.inputFingerprint);
});


test("GitHub intake binds the exact source commit and pinned workspace project evidence", async () => {
  const projectId = "project-fixture";
  const commit = "b".repeat(40);
  const source = createConnectedContentSignal({
    signalId: "signal-1", workspaceId: "local-personal", projectId, sourceType: "github",
    sourceConnectionId: "connection-fixture", sourceRevision: commit,
    externalEventRef: { provider: "github", eventId: "event-fixture" },
    headline: "A saved release", summary: "The committed change makes an exact approval visible.",
    privacyClassification: "public", observedAt: NOW,
  });
  const evidence = {
    projectId, repositoryRef: { provider: "github", owner: "fixture", repository: "sample", revision: commit },
    sourceArtifactIds: ["readme-fixture"],
  };
  const projectContext = normalizeProjectContextSnapshot({
    ...evidence, projectContextSnapshotId: "snapshot-fixture", workspaceId: "local-personal", version: 1,
    privacyClass: "public", fingerprint: createProjectContextFingerprint(evidence), createdAt: NOW,
  });
  const fx = await assistantFixture({ source, projectContext });
  const preview = await fx.preview();
  assert.equal(preview.source.sourceRevision, commit);
  assert.equal(preview.projectContext.repositoryRef.revision, commit);
  assert.equal((await fx.save(preview.previewToken)).assistantDraftProvenance.opportunityFingerprint, fx.selected.inputFingerprint);
  const absent = await assistantFixture({ source, projectContext, storedProjectContext: null });
  await assert.rejects(absent.preview(), { code: "stale_assistant_draft_source" });
  const restricted = await assistantFixture({
    source, projectContext, storedProjectContext: { ...projectContext, privacyClass: "restricted" },
  });
  await assert.rejects(restricted.preview(), { code: "stale_assistant_draft_source" });
  const unpinned = await assistantFixture({ source: normalizeContentSignal({ ...source, sourceRevision: "main" }), projectContext });
  await assert.rejects(unpinned.preview(), { code: "stale_assistant_draft_source" });
});
