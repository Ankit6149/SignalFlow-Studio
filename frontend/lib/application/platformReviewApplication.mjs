import { assistantDraftSourceIsCurrent, staleAssistantDraftSource } from "../domain/assistantDraftSource.mjs";
import { canUseExactCarouselSource, exactCarouselSourceIsCurrent } from "../domain/exactCarousel.mjs";
import { assertPort, createSystemClock, createSystemIdService } from "../domain/ports.mjs";
import { normalizeContentOpportunity } from "../domain/contentOpportunities.mjs";
import { normalizeContentSignal } from "../domain/contentSignals.mjs";
import {
  normalizeContentPiece,
  normalizeNarrativeStrategy,
  normalizePlatformVariant,
  STRATEGY_STATUSES,
  VARIANT_STATUSES,
} from "../domain/contentPlanning.mjs";
import {
  attachPlatformVariantRevision,
  CAROUSEL_PAGE_ROLES,
  createMediaReboundPlatformVariantRevision,
  isCarouselBinding,
  createEditedPlatformVariantRevision,
  createRestoredPlatformVariantRevision,
  normalizePlatformVariantRevision,
} from "../domain/platformVariantRevisions.mjs";
import {
  APPROVAL_DECISIONS,
  canReflectCurrentVariantDecision,
  createPlatformVariantApproval,
  createPlatformVariantReview,
  normalizePlatformVariantApproval,
  normalizePlatformVariantReview,
  platformVariantApprovalSubmissionKey,
  reviewAllowsApproval,
  reviewAllowsCarouselPdf,
  selectLatestPlatformVariantDecision,
  selectLatestPlatformVariantReview,
} from "../domain/platformVariantReviews.mjs";
import { IDENTITY_RECORD_KINDS, normalizeIdentityContextSnapshot } from "../domain/identityProfiles.mjs";
import { createInferenceTask, INFERENCE_TASK_TYPES } from "../inference/inferenceTasks.mjs";

function required(value, field) {
  const normalized = String(value || "").trim();
  if (!normalized) throw new TypeError(`${field} is required.`);
  return normalized;
}

function staleRevisionError() {
  const error = new Error("This review surface is stale because a newer current revision exists. Reload before making a judgment.");
  error.code = "stale_revision_context";
  return error;
}

function staleDecisionError() {
  const error = new Error("A newer decision was saved for this draft. Review its current status before trying again.");
  error.code = "stale_decision_context";
  return error;
}

function criticProvenance(task, result, promptVersion, fallbackTime) {
  return {
    taskId: task.taskId,
    provider: result.provenance?.provider || "unknown",
    model: result.provenance?.model || "unknown",
    routeKind: result.provenance?.routeKind || "remote",
    promptVersion: result.provenance?.promptVersion || promptVersion,
    reviewedAt: result.provenance?.reviewedAt || fallbackTime,
  };
}

export function createPlatformReviewApplication({
  contentPlanningRepository,
  contentReviewRepository,
  contentOpportunityRepository,
  contentSignalRepository,
  identityRepository,
  identityApplication,
  narrativeMemoryApplication = null,
  carouselAssets = null,
  decisionStatusRecovery = null,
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
  if (!identityApplication || typeof identityApplication.evaluateBoundaries !== "function") {
    throw new TypeError("Platform review requires the Identity application service.");
  }
  if (narrativeMemoryApplication && (typeof narrativeMemoryApplication.recordApprovedVariant !== "function" || typeof narrativeMemoryApplication.removeMemory !== "function")) {
    throw new TypeError("Narrative memory application must expose recordApprovedVariant() and removeMemory().");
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

  async function requireVariant(platformVariantId) {
    return planningRecord(platformVariantId, "PlatformVariant", normalizePlatformVariant);
  }

  async function requireRevision(platformVariantRevisionId) {
    return planningRecord(platformVariantRevisionId, "PlatformVariantRevision", normalizePlatformVariantRevision);
  }

  async function requireCurrentRevision(variant) {
    if (!variant.currentRevisionId) throw new Error(`${variant.destination === "x" ? "X" : "LinkedIn"} has no current draft revision to review.`);
    const revision = await requireRevision(variant.currentRevisionId);
    if (revision.platformVariantId !== variant.platformVariantId) throw new Error("Current revision does not belong to the PlatformVariant.");
    return revision;
  }

  function assertExpectedCurrent(variant, expectedCurrentRevisionId) {
    const expected = required(expectedCurrentRevisionId, "expectedCurrentRevisionId");
    if (variant.currentRevisionId !== expected) throw staleRevisionError();
  }

  async function opportunityForStrategy(strategy) {
    const storedOpportunity = await opportunities.get(strategy.opportunityId);
    if (!storedOpportunity) throw new Error(`ContentOpportunity ${strategy.opportunityId} does not exist.`);
    return assertOwned(normalizeContentOpportunity(storedOpportunity));
  }

  async function sourceForStrategy(strategy) {
    const opportunity = await opportunityForStrategy(strategy);
    const signalId = opportunity.signalIds?.[0];
    if (!signalId) throw new Error("The reviewed strategy has no canonical source Signal.");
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
    if (snapshot.platform !== revision.destination) throw new Error("Identity Context Snapshot platform does not match the reviewed revision.");
    return snapshot;
  }

  async function reviewRecords() {
    return (await reviews.list()).filter((record) => record.workspaceId === ownerWorkspaceId);
  }

  function reviewStateForRevision(records, revisionId) {
    const matching = records
      .filter((record) => record.kind === "PlatformVariantReview" && record.platformVariantRevisionId === revisionId)
      .map(normalizePlatformVariantReview);
    return selectLatestPlatformVariantReview(matching);
  }

  async function latestReviewForRevision(revisionId) {
    return reviewStateForRevision(await reviewRecords(), revisionId).review;
  }

  function assertExpectedReview(review, expectedReviewId, action = "approving") {
    if (review?.platformVariantReviewId !== expectedReviewId) {
      const error = new Error(`Checks for this draft changed. Review the updated findings before ${action}.`);
      error.code = "stale_review_context";
      throw error;
    }
  }

  async function latestDecisionForRevision(revisionId) {
    return decisionForRevision(await reviewRecords(), revisionId);
  }

  function decisionForRevision(records, revisionId) {
    const decisions = records
      .filter((record) => record.kind === "PlatformVariantApproval" && record.platformVariantRevisionId === revisionId)
      .map(normalizePlatformVariantApproval);
    return selectLatestPlatformVariantDecision(decisions);
  }

  async function assertCurrentDecision(revisionId, approvalId) {
    if ((await latestDecisionForRevision(revisionId))?.platformVariantApprovalId !== approvalId) throw staleDecisionError();
  }

  async function assistantSourceCurrent(revision, strategy) {
    if (!revision.assistantDraftProvenance && !revision.mediaBindings.some(isCarouselBinding)) return true;
    const storedOpportunity = await opportunities.get(strategy.opportunityId);
    if (!storedOpportunity) return false;
    const opportunity = normalizeContentOpportunity(storedOpportunity);
    const signalId = revision.assistantDraftProvenance?.sourceSignalId || opportunity.signalIds[0];
    const storedSignal = signalId ? await signals.get(signalId) : null;
    const signal = storedSignal ? normalizeContentSignal(storedSignal) : null;
    return assistantDraftSourceIsCurrent(revision, signal, opportunity)
      && exactCarouselSourceIsCurrent(revision, signal, opportunity, strategy);
  }

  async function assertAssistantSourceCurrent(revision, strategy) {
    if (!await assistantSourceCurrent(revision, strategy)) throw staleAssistantDraftSource();
  }

  async function contextForRevision(platformVariantId, revisionId, { expectedCurrentRevisionId = null } = {}) {
    const variant = await requireVariant(platformVariantId);
    if (variant.status === VARIANT_STATUSES.OMITTED) throw new Error("An omitted destination has no draft to review.");
    if (expectedCurrentRevisionId) assertExpectedCurrent(variant, expectedCurrentRevisionId);
    const revision = await requireRevision(revisionId);
    if (revision.platformVariantId !== variant.platformVariantId) throw new Error("Selected revision does not belong to the PlatformVariant.");
    const piece = await planningRecord(variant.contentPieceId, "ContentPiece", normalizeContentPiece);
    const strategy = await planningRecord(variant.narrativeStrategyId, "NarrativeStrategy", normalizeNarrativeStrategy);
    if (revision.contentPieceId !== piece.contentPieceId
      || revision.narrativeStrategyId !== strategy.narrativeStrategyId
      || revision.strategyRevision !== strategy.strategyRevision) {
      const error = new Error("This revision belongs to an older planning contract and cannot be judged as the current story without rebuilding the plan.");
      error.code = "stale_planning_contract";
      throw error;
    }
    await assertAssistantSourceCurrent(revision, strategy);
    const sourceSignal = await sourceForStrategy(strategy);
    if (revision.assistantDraftProvenance && (
      sourceSignal.signalId !== revision.assistantDraftProvenance.sourceSignalId
      || sourceSignal.updatedAt !== revision.assistantDraftProvenance.sourceUpdatedAt
    )) throw staleAssistantDraftSource();
    const identityContext = await exactIdentitySnapshot(revision);
    return { variant, revision, piece, strategy, sourceSignal, identityContext };
  }

  async function contextForCurrentVariant(platformVariantId) {
    const variant = await requireVariant(platformVariantId);
    const revision = await requireCurrentRevision(variant);
    return contextForRevision(platformVariantId, revision.platformVariantRevisionId, { expectedCurrentRevisionId: revision.platformVariantRevisionId });
  }

  async function reviewRevision(platformVariantId, platformVariantRevisionId, { refresh = false, expectedCurrentRevisionId } = {}) {
    const context = await contextForRevision(platformVariantId, platformVariantRevisionId, { expectedCurrentRevisionId });
    const { review: existing, latestCreatedAt } = reviewStateForRevision(await reviewRecords(), context.revision.platformVariantRevisionId);
    if (existing && !refresh) return existing;

    async function assertReviewSourceUnchanged() {
      await assertAssistantSourceCurrent(context.revision, context.strategy);
      const current = await sourceForStrategy(context.strategy);
      const original = context.sourceSignal;
      if (current.signalId === original.signalId && current.privacyClassification === original.privacyClassification
        && current.headline === original.headline && current.summary === original.summary && current.boundaryNote === original.boundaryNote) return;
      const error = new Error("The source thought or its privacy setting changed during review. Open the current thought before retrying checks.");
      error.code = "stale_review_source";
      throw error;
    }

    const now = appClock.now();
    const createdAt = latestCreatedAt && latestCreatedAt >= now
      ? new Date(Date.parse(latestCreatedAt) + 1).toISOString()
      : now;
    const boundaryPrecheck = await identityApplication.evaluateBoundaries({
      text: context.revision.content,
      snapshotId: context.revision.identityContextSnapshotId,
    });
    const commonInput = {
      revision: context.revision,
      variant: context.variant,
      strategy: context.strategy,
      contentPiece: context.piece,
      sourceSignal: {
        signalId: context.sourceSignal.signalId,
        workspaceId: context.sourceSignal.workspaceId,
        headline: context.sourceSignal.headline,
        summary: context.sourceSignal.summary,
        boundaryNote: context.sourceSignal.boundaryNote || null,
        privacyClassification: context.sourceSignal.privacyClassification,
      },
      identityContext: context.identityContext,
      dataClassification: context.sourceSignal.privacyClassification,
    };

    const evidenceTask = createInferenceTask({
      taskId: appIds.create("task"),
      workspaceId: ownerWorkspaceId,
      taskType: INFERENCE_TASK_TYPES.EVIDENCE_CRITIQUE,
      dataClassification: context.sourceSignal.privacyClassification,
      inputRefs: [context.revision.platformVariantRevisionId, context.strategy.narrativeStrategyId, context.sourceSignal.signalId],
      requirements: ["structured_output", "exact_revision", "evidence_grounding"],
      createdAt: now,
    });
    await assertReviewSourceUnchanged();
    const evidenceResult = await inference.execute({ task: evidenceTask, input: commonInput });

    const authenticityTask = createInferenceTask({
      taskId: appIds.create("task"),
      workspaceId: ownerWorkspaceId,
      taskType: INFERENCE_TASK_TYPES.AUTHENTICITY_CRITIQUE,
      dataClassification: context.sourceSignal.privacyClassification,
      inputRefs: [context.revision.platformVariantRevisionId, context.revision.identityContextSnapshotId],
      requirements: ["structured_output", "exact_revision", "identity_context"],
      createdAt: now,
    });
    await assertReviewSourceUnchanged();
    const authenticityResult = await inference.execute({ task: authenticityTask, input: commonInput });

    if (expectedCurrentRevisionId) {
      await contextForRevision(platformVariantId, platformVariantRevisionId, { expectedCurrentRevisionId });
    }
    await assertReviewSourceUnchanged();
    return reviews.upsert(createPlatformVariantReview({
      platformVariantReviewId: appIds.create("variant-review"),
      workspaceId: ownerWorkspaceId,
      platformVariantId: context.variant.platformVariantId,
      platformVariantRevisionId: context.revision.platformVariantRevisionId,
      contentPieceId: context.piece.contentPieceId,
      narrativeStrategyId: context.strategy.narrativeStrategyId,
      sourceSignalId: context.sourceSignal.signalId,
      identityContextSnapshotId: context.revision.identityContextSnapshotId,
      destination: context.variant.destination,
      strategyRevision: context.revision.strategyRevision,
      boundaryPrecheck,
      evidence: evidenceResult.output,
      authenticity: authenticityResult.output,
      evidenceProvenance: criticProvenance(evidenceTask, evidenceResult, "evidence_critic_v1", now),
      authenticityProvenance: criticProvenance(authenticityTask, authenticityResult, "authenticity_critic_v1", now),
      createdAt,
    }));
  }

  async function reviewCurrentVariant(platformVariantId, { refresh = false } = {}) {
    const variant = await requireVariant(platformVariantId);
    const revision = await requireCurrentRevision(variant);
    return reviewRevision(platformVariantId, revision.platformVariantRevisionId, {
      refresh,
      expectedCurrentRevisionId: revision.platformVariantRevisionId,
    });
  }

  async function saveEditedChild(variant, revision) {
    if (typeof plans.saveEditedRevisionIfCurrent === "function") {
      const persisted = await plans.saveEditedRevisionIfCurrent(variant, revision);
      if (!persisted) throw staleRevisionError();
      return persisted;
    }
    if (typeof plans.replaceVariantIfUnchanged === "function") {
      const nextVariant = attachPlatformVariantRevision(variant, revision, revision.createdAt);
      if (!await plans.replaceVariantIfUnchanged(variant, nextVariant, revision)) throw staleRevisionError();
      return revision;
    }
    const persisted = await plans.upsert(revision);
    await plans.upsert(attachPlatformVariantRevision(variant, persisted, revision.createdAt));
    return persisted;
  }

  async function carouselContext(platformVariantId, revisionId) {
    if (!carouselAssets || typeof plans.replaceVariantIfUnchanged !== "function") {
      throw new Error("Carousel attachment is available in the browser library.");
    }
    const context = await contextForRevision(platformVariantId, revisionId, { expectedCurrentRevisionId: revisionId });
    if (!planningMatches(context.revision, context.strategy) || context.variant.destination !== "linkedin") {
      throw new Error("Choose an approved LinkedIn plan and its current draft.");
    }
    if (context.strategy.mediaRequirements.some(({ required, type }) => required && !["none", "text_only"].includes(type))
      || context.revision.mediaBindings.some((binding) => !isCarouselBinding(binding))) {
      throw new Error("This draft has a different media requirement or an existing visual. Keep its current media workflow.");
    }
    const opportunity = await opportunityForStrategy(context.strategy);
    if (!canUseExactCarouselSource(context.sourceSignal, opportunity, context.strategy)) {
      throw staleAssistantDraftSource();
    }
    return context;
  }

  async function bindCurrentCarousel(platformVariantId, { expectedCurrentRevisionId, assets } = {}) {
    const { variant, revision } = await carouselContext(platformVariantId, required(expectedCurrentRevisionId, "expectedCurrentRevisionId"));
    if (!Array.isArray(assets) || assets.length < 2 || assets.length > CAROUSEL_PAGE_ROLES.length
      || assets.some((item) => !item?.assetId || !item.assetVersionId)
      || new Set(assets.map((item) => item.assetId)).size !== assets.length) {
      throw new TypeError("Choose two to seven different PNG pages.");
    }
    const mediaBindings = [];
    let dimensions;
    let totalBytes = 0;
    for (const [index, { assetId, assetVersionId }] of assets.entries()) {
      const page = await carouselAssets.readExact({ assetId, assetVersionId, requireCarouselPng: true });
      const size = `${page.width} × ${page.height}`;
      if (dimensions && dimensions !== size) throw new Error("Choose carousel pages with matching dimensions.");
      dimensions = size;
      totalBytes += page.bytes.byteLength;
      if (totalBytes > 2800 * 1024) throw new Error("The carousel is too large for browser review.");
      mediaBindings.push({ assetId, assetVersionId, role: CAROUSEL_PAGE_ROLES[index], source: "asset", contentHash: page.contentHash });
    }
    if (revision.mediaBindings.length === mediaBindings.length && mediaBindings.every((binding, index) =>
      Object.keys(binding).every((key) => binding[key] === revision.mediaBindings[index][key]))) {
      return (await carouselContext(platformVariantId, expectedCurrentRevisionId)).revision;
    }
    const history = await getRevisionHistory(platformVariantId);
    const nextRevision = createMediaReboundPlatformVariantRevision({
      platformVariantRevisionId: appIds.create("variant-revision"),
      parentRevision: revision,
      revisionNumber: Math.max(revision.revisionNumber, ...history.map(({ revision: item }) => item.revisionNumber)) + 1,
      mediaBindings,
      changedBy: ownerUserId,
      reason: "Owner selected the ordered carousel pages from the browser library.",
      createdAt: appClock.now(),
    });
    await carouselContext(platformVariantId, expectedCurrentRevisionId);
    return saveEditedChild(variant, nextRevision);
  }

  async function readCurrentCarousel(platformVariantId, revisionId) {
    const { revision } = await carouselContext(platformVariantId, revisionId);
    if (!revision.mediaBindings.some(isCarouselBinding)) throw new Error("The current draft has no carousel pages.");
    const pages = [];
    for (const binding of revision.mediaBindings) {
      pages.push(await carouselAssets.readExact(binding));
    }
    await carouselContext(platformVariantId, revisionId);
    return { revisionId, pages };
  }

  async function readCheckedCarousel(platformVariantId, revisionId, expectedReviewId) {
    const reviewId = required(expectedReviewId, "expectedReviewId");
    const carousel = await readCurrentCarousel(platformVariantId, revisionId);
    const { review, decision, isCurrent, planningCurrent, sourceCurrent } = await getReviewBundleForRevision(platformVariantId, revisionId);
    if (!isCurrent || !planningCurrent) throw staleRevisionError();
    if (!sourceCurrent) throw staleAssistantDraftSource();
    assertExpectedReview(review, reviewId, "downloading the PDF");
    if (decision?.decision === APPROVAL_DECISIONS.REJECTED) {
      throw new Error("Save and check a new revision before downloading a PDF for this rejected draft.");
    }
    if (!reviewAllowsCarouselPdf(review)) {
      throw new Error("Resolve the draft’s review blockers before downloading its PDF.");
    }
    return carousel;
  }

  async function editCurrentVariant(platformVariantId, { content, segments = [], format = null, expectedCurrentRevisionId } = {}) {
    const { variant, revision } = expectedCurrentRevisionId === undefined
      ? await contextForCurrentVariant(platformVariantId)
      : await contextForRevision(platformVariantId, expectedCurrentRevisionId, { expectedCurrentRevisionId });
    const normalizedContent = String(content ?? "").replace(/\r\n?/g, "\n").trim();
    if (!normalizedContent && !(variant.destination === "x" && format === "thread" && Array.isArray(segments) && segments.length >= 2)) {
      throw new TypeError("Edited draft content is required.");
    }
    const history = (await plans.list())
      .filter((record) => record.kind === "PlatformVariantRevision" && record.platformVariantId === variant.platformVariantId)
      .map(normalizePlatformVariantRevision);
    const nextRevision = createEditedPlatformVariantRevision({
      platformVariantRevisionId: appIds.create("variant-revision"),
      parentRevision: revision,
      revisionNumber: Math.max(0, ...history.map((item) => item.revisionNumber)) + 1,
      content: normalizedContent,
      segments,
      format: format || revision.format,
      editedBy: ownerUserId,
      createdAt: appClock.now(),
    });
    return saveEditedChild(variant, nextRevision);
  }

  function planningMatches(revision, strategy) {
    return strategy.status === STRATEGY_STATUSES.APPROVED
      && revision.narrativeStrategyId === strategy.narrativeStrategyId
      && revision.strategyRevision === strategy.strategyRevision;
  }

  function assertApprovalPlan(revision, strategy) {
    if (planningMatches(revision, strategy)) return;
    const error = new Error("The draft belongs to a plan that is no longer approved. Open the current plan before approving it.");
    error.code = "stale_planning_contract";
    throw error;
  }

  async function confirmApprovalPlan(revision) {
    const strategy = await planningRecord(revision.narrativeStrategyId, "NarrativeStrategy", normalizeNarrativeStrategy);
    assertApprovalPlan(revision, strategy);
  }

  async function confirmSavedCurrentDecision(approval) {
    const { platformVariantId, platformVariantRevisionId: revisionId } = approval;
    const current = await contextForRevision(platformVariantId, revisionId, { expectedCurrentRevisionId: revisionId });
    const records = await reviewRecords();
    if (approval.decision === APPROVAL_DECISIONS.APPROVED) {
      const { review } = reviewStateForRevision(records, revisionId);
      assertExpectedReview(review, approval.platformVariantReviewId);
    }
    if (decisionForRevision(records, revisionId)?.platformVariantApprovalId !== approval.platformVariantApprovalId) {
      throw staleDecisionError();
    }
    const variant = await requireVariant(platformVariantId);
    assertExpectedCurrent(variant, revisionId);
    if (approval.decision === APPROVAL_DECISIONS.APPROVED) await confirmApprovalPlan(current.revision);
    return current.strategy.status === STRATEGY_STATUSES.APPROVED && canReflectCurrentVariantDecision(variant, approval);
  }

  async function persistApproval(context, decision, { note, expectedCurrentRevisionId, expectedReviewId }) {
    const revisionId = context.revision.platformVariantRevisionId;
    const records = await reviewRecords();
    const { review } = reviewStateForRevision(records, revisionId);
    if (decision === APPROVAL_DECISIONS.APPROVED) {
      assertApprovalPlan(context.revision, context.strategy);
      if (expectedReviewId !== undefined) assertExpectedReview(review, required(expectedReviewId, "expectedReviewId"));
      if (!review) {
        const error = new Error("Run the evidence and authenticity checks on this exact revision before approving it.");
        error.code = "review_required";
        throw error;
      }
      if (!reviewAllowsApproval(review)) {
        const error = new Error("This revision has blocking review findings. Edit, restore, or regenerate before approval.");
        error.code = "review_blocked";
        throw error;
      }
    }
    const previousDecision = decisionForRevision(records, revisionId);
    const currentTime = appClock.now();
    const now = previousDecision && previousDecision.decidedAt >= currentTime
      ? new Date(Date.parse(previousDecision.decidedAt) + 1).toISOString()
      : currentTime;
    const approvalRecord = createPlatformVariantApproval({
      platformVariantApprovalId: appIds.create("variant-approval"),
      workspaceId: ownerWorkspaceId,
      platformVariantId: context.variant.platformVariantId,
      platformVariantRevisionId: context.revision.platformVariantRevisionId,
      platformVariantReviewId: review?.platformVariantReviewId || null,
      destination: context.variant.destination,
      decision,
      note,
      decidedBy: ownerUserId,
      decidedAt: now,
    });

    const exactApproval = decision === APPROVAL_DECISIONS.APPROVED
      && expectedCurrentRevisionId === revisionId && expectedReviewId !== undefined;
    if (exactApproval) {
      const key = platformVariantApprovalSubmissionKey(approvalRecord);
      const matching = records.filter((record) => platformVariantApprovalSubmissionKey(record) === key);
      const prior = selectLatestPlatformVariantDecision(matching);
      if (prior) {
        if (!await confirmSavedCurrentDecision(prior)) throw staleDecisionError();
        return prior;
      }
    }

    async function recordApprovedMemory(approval) {
      if (decision !== APPROVAL_DECISIONS.APPROVED || !narrativeMemoryApplication) return null;
      const opportunity = await opportunityForStrategy(context.strategy);
      return narrativeMemoryApplication.recordApprovedVariant({
        approval,
        variant: context.variant,
        revision: context.revision,
        strategy: context.strategy,
        contentPiece: context.piece,
        opportunity,
      });
    }

    const deduplicateAtWrite = exactApproval && typeof reviews.upsertExactApproval === "function";
    let persisted = approvalRecord;
    let derivedMemory = deduplicateAtWrite ? null : await recordApprovedMemory(approvalRecord);
    try {
      if (expectedReviewId !== undefined) assertExpectedReview(await latestReviewForRevision(revisionId), approvalRecord.platformVariantReviewId);
      if (expectedCurrentRevisionId) {
        const currentVariant = await requireVariant(context.variant.platformVariantId);
        assertExpectedCurrent(currentVariant, expectedCurrentRevisionId);
      }
      if (decision === APPROVAL_DECISIONS.APPROVED) {
        await confirmApprovalPlan(context.revision);
        await assertAssistantSourceCurrent(context.revision, context.strategy);
      }
      if (deduplicateAtWrite) {
        const result = await reviews.upsertExactApproval(approvalRecord);
        persisted = result.approval;
        if (!result.inserted) {
          if (!await confirmSavedCurrentDecision(persisted)) throw staleDecisionError();
          return persisted;
        }
        derivedMemory = await recordApprovedMemory(persisted);
      } else {
        persisted = await reviews.upsert(approvalRecord);
      }
      if (expectedReviewId !== undefined) assertExpectedReview(await latestReviewForRevision(revisionId), persisted.platformVariantReviewId);
      const currentVariant = await requireVariant(context.variant.platformVariantId);
      if (expectedCurrentRevisionId) assertExpectedCurrent(currentVariant, expectedCurrentRevisionId);
      await assertCurrentDecision(revisionId, persisted.platformVariantApprovalId);
      if (context.variant.currentRevisionId === revisionId && currentVariant.currentRevisionId === revisionId) {
        const status = decision === APPROVAL_DECISIONS.APPROVED ? VARIANT_STATUSES.APPROVED : VARIANT_STATUSES.REJECTED;
        if (typeof plans.updateCurrentVariantStatus === "function") {
          let statusUpdated;
          try {
            statusUpdated = await plans.updateCurrentVariantStatus(currentVariant.platformVariantId, revisionId, status, persisted.decidedAt);
          } catch (error) {
            const canRecover = decisionStatusRecovery === "hosted"
              || (decisionStatusRecovery === "browser" && error?.name === "QuotaExceededError");
            if (!canRecover) throw error;
            // Acknowledge the durable decision only if recovery still points at the same current draft.
            if (!await confirmSavedCurrentDecision(persisted)) throw error;
            return persisted;
          }
          if (!statusUpdated) {
            assertExpectedCurrent(await requireVariant(currentVariant.platformVariantId), revisionId);
            throw staleDecisionError();
          }
        } else {
          await plans.upsert(normalizePlatformVariant({ ...currentVariant, status, updatedAt: persisted.decidedAt }));
        }
        if (expectedReviewId !== undefined) assertExpectedReview(await latestReviewForRevision(revisionId), persisted.platformVariantReviewId);
        await assertCurrentDecision(revisionId, persisted.platformVariantApprovalId);
      }
      if (decision === APPROVAL_DECISIONS.APPROVED) {
        await confirmApprovalPlan(context.revision);
        await assertAssistantSourceCurrent(context.revision, context.strategy);
      }
      return persisted;
    } catch (error) {
      if (derivedMemory?.narrativeMemoryId && derivedMemory.platformVariantApprovalId === persisted.platformVariantApprovalId) {
        try { await narrativeMemoryApplication.removeMemory(derivedMemory.narrativeMemoryId); } catch {}
      }
      throw error;
    }
  }

  async function approveRevision(platformVariantId, platformVariantRevisionId, { expectedCurrentRevisionId, expectedReviewId, note = "" } = {}) {
    const context = await contextForRevision(platformVariantId, platformVariantRevisionId, { expectedCurrentRevisionId });
    if (context.revision.mediaBindings.some(isCarouselBinding)) {
      await readCurrentCarousel(platformVariantId, platformVariantRevisionId);
    }
    return persistApproval(context, APPROVAL_DECISIONS.APPROVED, { note, expectedCurrentRevisionId, expectedReviewId });
  }

  async function approveCurrentVariant(platformVariantId, note = "") {
    const variant = await requireVariant(platformVariantId);
    const revision = await requireCurrentRevision(variant);
    return approveRevision(platformVariantId, revision.platformVariantRevisionId, {
      expectedCurrentRevisionId: revision.platformVariantRevisionId,
      note,
    });
  }

  async function rejectRevision(platformVariantId, platformVariantRevisionId, { expectedCurrentRevisionId, note = "" } = {}) {
    const context = await contextForRevision(platformVariantId, platformVariantRevisionId, { expectedCurrentRevisionId });
    return persistApproval(context, APPROVAL_DECISIONS.REJECTED, { note, expectedCurrentRevisionId });
  }

  async function rejectCurrentVariant(platformVariantId, note = "") {
    const variant = await requireVariant(platformVariantId);
    const revision = await requireCurrentRevision(variant);
    return rejectRevision(platformVariantId, revision.platformVariantRevisionId, {
      expectedCurrentRevisionId: revision.platformVariantRevisionId,
      note,
    });
  }

  async function restoreRevision(platformVariantId, sourceRevisionId, { expectedCurrentRevisionId } = {}) {
    const variant = await requireVariant(platformVariantId);
    assertExpectedCurrent(variant, expectedCurrentRevisionId);
    if (!variant.currentRevisionId) throw new Error("There is no current revision to restore against.");
    if (sourceRevisionId === variant.currentRevisionId) {
      const error = new Error("That revision is already current.");
      error.code = "revision_already_current";
      throw error;
    }
    const currentRevision = await requireRevision(variant.currentRevisionId);
    const sourceRevision = await requireRevision(sourceRevisionId);
    if (sourceRevision.platformVariantId !== variant.platformVariantId) throw new Error("The selected historical revision belongs to another PlatformVariant.");
    const strategy = await planningRecord(variant.narrativeStrategyId, "NarrativeStrategy", normalizeNarrativeStrategy);
    if (sourceRevision.strategyRevision !== strategy.strategyRevision || currentRevision.strategyRevision !== strategy.strategyRevision) {
      const error = new Error("A revision from an older campaign-plan revision cannot be restored into the current story contract.");
      error.code = "stale_planning_contract";
      throw error;
    }
    const history = (await plans.list())
      .filter((record) => record.kind === "PlatformVariantRevision" && record.platformVariantId === variant.platformVariantId)
      .map(normalizePlatformVariantRevision);
    const now = appClock.now();
    await assertAssistantSourceCurrent(sourceRevision, strategy);
    const restored = createRestoredPlatformVariantRevision({
      platformVariantRevisionId: appIds.create("variant-revision"),
      currentRevision,
      sourceRevision,
      revisionNumber: Math.max(0, ...history.map((item) => item.revisionNumber)) + 1,
      restoredBy: ownerUserId,
      createdAt: now,
    });
    return saveEditedChild(variant, restored);
  }

  async function getReviewBundleForRevision(platformVariantId, platformVariantRevisionId) {
    const variant = await requireVariant(platformVariantId);
    const revision = await requireRevision(platformVariantRevisionId);
    if (revision.platformVariantId !== variant.platformVariantId) throw new Error("Selected revision does not belong to the PlatformVariant.");
    const records = await reviewRecords();
    const { review } = reviewStateForRevision(records, revision.platformVariantRevisionId);
    const decision = decisionForRevision(records, revision.platformVariantRevisionId);
    const currentStrategy = await planningRecord(variant.narrativeStrategyId, "NarrativeStrategy", normalizeNarrativeStrategy);
    const isCurrent = variant.currentRevisionId === revision.platformVariantRevisionId;
    const sourceCurrent = await assistantSourceCurrent(revision, currentStrategy);
    const planningCurrent = planningMatches(revision, currentStrategy);
    const approvalValid = Boolean(decision?.decision === APPROVAL_DECISIONS.APPROVED
      && sourceCurrent && review
      && decision.platformVariantReviewId === review.platformVariantReviewId
      && (!isCurrent || (planningCurrent && (decisionStatusRecovery !== "hosted" || canReflectCurrentVariantDecision(variant, decision))))
      && reviewAllowsApproval(review));
    return {
      variant,
      revision,
      review,
      decision,
      approvalValid,
      isCurrent,
      planningCurrent,
      sourceCurrent,
    };
  }

  async function getReviewBundle(platformVariantId) {
    const variant = await requireVariant(platformVariantId);
    if (!variant.currentRevisionId) return { variant, revision: null, review: null, decision: null, approvalValid: false, isCurrent: false, planningCurrent: false };
    return getReviewBundleForRevision(platformVariantId, variant.currentRevisionId);
  }

  async function getRevisionHistory(platformVariantId) {
    const variant = await requireVariant(platformVariantId);
    const history = (await plans.list())
      .filter((record) => record.kind === "PlatformVariantRevision" && record.workspaceId === ownerWorkspaceId && record.platformVariantId === variant.platformVariantId)
      .map(normalizePlatformVariantRevision)
      .sort((left, right) => right.revisionNumber - left.revisionNumber || right.createdAt.localeCompare(left.createdAt));
    const records = await reviewRecords();
    const currentStrategy = await planningRecord(variant.narrativeStrategyId, "NarrativeStrategy", normalizeNarrativeStrategy);
    return history.map((revision) => {
      const { review } = reviewStateForRevision(records, revision.platformVariantRevisionId);
      const decision = decisionForRevision(records, revision.platformVariantRevisionId);
      const isCurrent = variant.currentRevisionId === revision.platformVariantRevisionId;
      const planningCurrent = planningMatches(revision, currentStrategy);
      return {
        revision,
        review,
        decision,
        isCurrent,
        planningCurrent,
        approvalValid: Boolean(decision?.decision === APPROVAL_DECISIONS.APPROVED
          && review
          && decision.platformVariantReviewId === review.platformVariantReviewId
          && (!isCurrent || planningCurrent)
          && reviewAllowsApproval(review)),
      };
    });
  }

  return {
    reviewRevision,
    reviewCurrentVariant,
    editCurrentVariant,
    bindCurrentCarousel,
    readCurrentCarousel,
    readCheckedCarousel,
    approveRevision,
    approveCurrentVariant,
    rejectRevision,
    rejectCurrentVariant,
    restoreRevision,
    getReviewBundleForRevision,
    getReviewBundle,
    getRevisionHistory,
  };
}
