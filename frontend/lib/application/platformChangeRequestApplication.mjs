import { assistantDraftSourceIsCurrent, staleAssistantDraftSource } from "../domain/assistantDraftSource.mjs";
import { assertPort, createSystemClock, createSystemIdService } from "../domain/ports.mjs";
import { normalizeContentOpportunity } from "../domain/contentOpportunities.mjs";
import { normalizeContentSignal } from "../domain/contentSignals.mjs";
import { normalizeContentPiece, normalizeNarrativeStrategy, normalizePlatformVariant, STRATEGY_STATUSES, VARIANT_STATUSES } from "../domain/contentPlanning.mjs";
import {
  attachPlatformVariantRevision,
  createRequestedPlatformVariantRevision,
  normalizePlatformVariantRevision,
} from "../domain/platformVariantRevisions.mjs";
import { normalizePlatformVariantReview } from "../domain/platformVariantReviews.mjs";
import { IDENTITY_RECORD_KINDS, normalizeIdentityContextSnapshot } from "../domain/identityProfiles.mjs";
import { createInferenceTask, INFERENCE_TASK_TYPES } from "../inference/inferenceTasks.mjs";

function required(value, field, maxLength = 240) {
  const normalized = String(value ?? "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) throw new TypeError(`${field} is required.`);
  if (normalized.length > maxLength) throw new TypeError(`${field} exceeds ${maxLength} characters.`);
  return normalized;
}

function styleMemoryRefs(memory = []) {
  return (Array.isArray(memory) ? memory : []).slice(0, 20).map((item) => ({
    styleMemoryId: item.styleMemoryId,
    updatedAt: item.updatedAt,
  }));
}

function staleRevisionError() {
  const error = new Error("The current revision changed. Reload it before requesting a change.");
  error.code = "stale_revision_context";
  return error;
}

export function createPlatformChangeRequestApplication({
  contentPlanningRepository,
  contentReviewRepository,
  contentOpportunityRepository,
  contentSignalRepository,
  identityRepository,
  styleMemoryApplication = null,
  inferenceAdapter,
  workspaceId = "local-personal",
  userId = "owner",
  clock = createSystemClock(),
  idService = createSystemIdService("signalflow"),
} = {}) {
  const plans = assertPort("contentPlanningRepository", contentPlanningRepository);
  const reviews = assertPort("contentReviewRepository", contentReviewRepository);
  const opportunities = assertPort("contentOpportunityRepository", contentOpportunityRepository);
  const signals = assertPort("contentSignalRepository", contentSignalRepository);
  const identities = assertPort("identityRepository", identityRepository);
  const inference = assertPort("inferenceAdapter", inferenceAdapter);
  const appClock = assertPort("clock", clock);
  const appIds = assertPort("idService", idService);
  const ownerWorkspaceId = required(workspaceId, "workspaceId");
  const ownerUserId = required(userId, "userId");
  if (styleMemoryApplication && typeof styleMemoryApplication.relevantMemory !== "function") {
    throw new TypeError("Platform change requests StyleMemory integration requires relevantMemory().");
  }

  function assertOwned(record) {
    if (record.workspaceId !== ownerWorkspaceId) throw new Error(`${record.kind} belongs to another workspace.`);
    return record;
  }

  async function planningRecord(id, kind, normalize) {
    const stored = await plans.get(required(id, `${kind}Id`));
    if (!stored || stored.kind !== kind) throw new Error(`${kind} ${id} does not exist.`);
    return assertOwned(normalize(stored));
  }

  async function sourceForStrategy(strategy) {
    const storedOpportunity = await opportunities.get(strategy.opportunityId);
    if (!storedOpportunity) throw new Error(`ContentOpportunity ${strategy.opportunityId} does not exist.`);
    const opportunity = assertOwned(normalizeContentOpportunity(storedOpportunity));
    const signalId = opportunity.signalIds?.[0];
    if (!signalId) throw new Error("The current strategy has no canonical source Signal.");
    const storedSignal = await signals.get(signalId);
    if (!storedSignal) throw new Error(`ContentSignal ${signalId} does not exist.`);
    return assertOwned(normalizeContentSignal(storedSignal));
  }

  async function exactIdentitySnapshot(revision) {
    const stored = await identities.get(revision.identityContextSnapshotId);
    if (!stored || stored.kind !== IDENTITY_RECORD_KINDS.CONTEXT_SNAPSHOT) {
      throw new Error(`Identity Context Snapshot ${revision.identityContextSnapshotId} does not exist.`);
    }
    const snapshot = normalizeIdentityContextSnapshot(stored);
    if (snapshot.workspaceId !== ownerWorkspaceId || snapshot.userId !== ownerUserId) throw new Error("Identity Context Snapshot belongs to another owner/workspace.");
    if (snapshot.platform !== revision.destination) throw new Error("Identity Context Snapshot platform does not match the current revision.");
    return snapshot;
  }

  async function latestReviewForRevision(revisionId) {
    return (await reviews.list())
      .filter((record) => record.workspaceId === ownerWorkspaceId && record.kind === "PlatformVariantReview" && record.platformVariantRevisionId === revisionId)
      .map(normalizePlatformVariantReview)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] || null;
  }

  async function contextForCurrentVariant(platformVariantId, expectedCurrentRevisionId) {
    const variant = await planningRecord(platformVariantId, "PlatformVariant", normalizePlatformVariant);
    if (expectedCurrentRevisionId !== undefined && variant.currentRevisionId !== expectedCurrentRevisionId) throw staleRevisionError();
    if (variant.status === VARIANT_STATUSES.OMITTED) throw new Error("An omitted destination has no draft to revise.");
    if (!variant.currentRevisionId) throw new Error("Generate a draft before requesting a change.");
    const parentRevision = await planningRecord(variant.currentRevisionId, "PlatformVariantRevision", normalizePlatformVariantRevision);
    if (parentRevision.platformVariantId !== variant.platformVariantId) throw new Error("Current revision does not belong to the target PlatformVariant.");
    const contentPiece = await planningRecord(variant.contentPieceId, "ContentPiece", normalizeContentPiece);
    const strategy = await requireApprovedStrategy(variant, parentRevision);
    if (parentRevision.contentPieceId !== contentPiece.contentPieceId
      || parentRevision.narrativeStrategyId !== strategy.narrativeStrategyId) {
      throw new Error("The current revision is stale against the approved planning dependencies.");
    }
    const sourceSignal = await sourceForStrategy(strategy);
    if (parentRevision.assistantDraftProvenance) {
      const storedOpportunity = await opportunities.get(strategy.opportunityId);
      if (!assistantDraftSourceIsCurrent(parentRevision, sourceSignal, storedOpportunity ? normalizeContentOpportunity(storedOpportunity) : null)) {
        throw staleAssistantDraftSource();
      }
    }
    const identityContext = await exactIdentitySnapshot(parentRevision);
    const review = await latestReviewForRevision(parentRevision.platformVariantRevisionId);
    return { variant, parentRevision, contentPiece, strategy, sourceSignal, identityContext, review };
  }

  async function requireApprovedStrategy(variant, revision) {
    const strategy = await planningRecord(variant.narrativeStrategyId, "NarrativeStrategy", normalizeNarrativeStrategy);
    if (strategy.status !== STRATEGY_STATUSES.APPROVED || strategy.strategyRevision !== revision.strategyRevision) {
      const error = new Error("The current revision is stale against the approved planning dependencies.");
      error.code = "stale_planning_contract";
      throw error;
    }
    return strategy;
  }

  async function assertChangeSourceUnchanged(context) {
    const current = await sourceForStrategy(context.strategy);
    const original = context.sourceSignal;
    if (current.signalId === original.signalId && current.privacyClassification === original.privacyClassification
      && current.headline === original.headline && current.summary === original.summary && current.boundaryNote === original.boundaryNote) return;
    const error = new Error("The source thought or its privacy setting changed. Open the current thought before retrying this change.");
    error.code = "stale_change_source";
    throw error;
  }

  async function assertChangeTargetUnchanged(variant) {
    const current = await planningRecord(variant.platformVariantId, "PlatformVariant", normalizePlatformVariant);
    if (current.currentRevisionId !== variant.currentRevisionId || current.status !== variant.status
      || current.updatedAt !== variant.updatedAt) throw staleRevisionError();
  }

  async function requestChange(platformVariantId, instruction, { expectedCurrentRevisionId } = {}) {
    const changeRequest = required(instruction, "changeRequest", 2000);
    const context = await contextForCurrentVariant(platformVariantId, expectedCurrentRevisionId);
    const styleMemory = styleMemoryApplication
      ? await styleMemoryApplication.relevantMemory({
        platform: context.variant.destination,
        projectId: context.strategy.projectId || null,
        limit: 8,
      })
      : [];
    const memoryRefs = styleMemoryRefs(styleMemory);
    const now = appClock.now();
    const task = createInferenceTask({
      taskId: appIds.create("task"),
      workspaceId: ownerWorkspaceId,
      taskType: INFERENCE_TASK_TYPES.PLATFORM_VARIANT_REVISION,
      dataClassification: context.sourceSignal.privacyClassification,
      inputRefs: [
        context.parentRevision.platformVariantRevisionId,
        context.variant.platformVariantId,
        context.strategy.narrativeStrategyId,
        context.sourceSignal.signalId,
        context.identityContext.identityContextSnapshotId,
        ...memoryRefs.map((ref) => ref.styleMemoryId),
      ],
      requirements: ["structured_output", "exact_revision", "bounded_change_request", "identity_context", "bounded_style_memory"],
      createdAt: now,
    });

    await requireApprovedStrategy(context.variant, context.parentRevision);
    await assertChangeTargetUnchanged(context.variant);
    await assertChangeSourceUnchanged(context);
    const result = await inference.execute({
      task,
      input: {
        parentRevision: context.parentRevision,
        variant: context.variant,
        strategy: context.strategy,
        contentPiece: context.contentPiece,
        sourceSignal: {
          signalId: context.sourceSignal.signalId,
          workspaceId: context.sourceSignal.workspaceId,
          headline: context.sourceSignal.headline,
          summary: context.sourceSignal.summary,
          boundaryNote: context.sourceSignal.boundaryNote || null,
          privacyClassification: context.sourceSignal.privacyClassification,
        },
        identityContext: context.identityContext,
        styleMemory,
        review: context.review,
        changeRequest,
        dataClassification: context.sourceSignal.privacyClassification,
      },
    });

    const history = (await plans.list())
      .filter((record) => record.kind === "PlatformVariantRevision" && record.platformVariantId === context.variant.platformVariantId)
      .map(normalizePlatformVariantRevision);
    const nextRevision = createRequestedPlatformVariantRevision({
      platformVariantRevisionId: appIds.create("variant-revision"),
      parentRevision: context.parentRevision,
      revisionNumber: Math.max(0, ...history.map((item) => item.revisionNumber)) + 1,
      output: result.output,
      changeRequest,
      styleMemoryRefs: memoryRefs,
      generationProvenance: {
        taskId: task.taskId,
        provider: result.provenance?.provider || "unknown",
        model: result.provenance?.model || "unknown",
        routeKind: result.provenance?.routeKind || "remote",
        promptVersion: result.provenance?.promptVersion || "platform_variant_revision_v1",
        generatedAt: result.provenance?.generatedAt || now,
      },
      createdAt: now,
    });
    await requireApprovedStrategy(context.variant, context.parentRevision);
    await assertChangeSourceUnchanged(context);
    const nextVariant = attachPlatformVariantRevision(context.variant, nextRevision, now);
    if (typeof plans.replaceVariantIfUnchanged === "function") {
      if (!await plans.replaceVariantIfUnchanged(context.variant, nextVariant, nextRevision)) throw staleRevisionError();
      return nextRevision;
    }
    await assertChangeTargetUnchanged(context.variant);
    const persisted = await plans.upsert(nextRevision);
    await plans.upsert(nextVariant);
    return persisted;
  }

  return { requestChange };
}
