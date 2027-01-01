import test from "node:test";
import assert from "node:assert/strict";

import { createBrowserContentSignalApplication } from "../lib/application/browserContentSignalApplication.mjs";
import { createBrowserContentOpportunityApplication } from "../lib/application/browserContentOpportunityApplication.mjs";
import { createBrowserIdentityApplication } from "../lib/application/browserIdentityApplication.mjs";
import { createBrowserGoldenPathAutopilotApplication } from "../lib/application/browserGoldenPathAutopilotApplication.mjs";
import { createBrowserTodayDecisionApplication } from "../lib/application/browserTodayDecisionApplication.mjs";
import { createBrowserPlatformGenerationApplication } from "../lib/application/browserPlatformGenerationApplication.mjs";
import { createBrowserPlatformReviewApplication } from "../lib/application/browserPlatformReviewApplication.mjs";
import { createBrowserPlatformChangeRequestApplication } from "../lib/application/browserPlatformChangeRequestApplication.mjs";
import { createBrowserStyleMemoryApplication } from "../lib/application/browserStyleMemoryApplication.mjs";
import { createNarrativeMemoryApplication } from "../lib/application/narrativeMemoryApplication.mjs";
import { createBrowserContentPlanningRepository } from "../lib/infrastructure/contentPlanningAdapters.mjs";
import { createBrowserContentOpportunityRepository } from "../lib/infrastructure/contentOpportunityAdapters.mjs";
import { createBrowserContentReviewRepository } from "../lib/infrastructure/contentReviewAdapters.mjs";
import { createBrowserNarrativeMemoryRepository } from "../lib/infrastructure/narrativeMemoryAdapters.mjs";

const WORKSPACE_ID = "local-personal";
const NOW = "2026-08-18T17:15:00.000Z";

function createStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
    clear() { values.clear(); },
  };
}

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return JSON.stringify(payload); },
  };
}

function opportunityOutput() {
  return {
    recommendation: "post",
    title: "Privacy is an execution boundary",
    summary: "Explain why privacy changed routing architecture rather than becoming another settings toggle.",
    whyNow: "The implementation decision is recent, concrete, and useful to builders designing private AI systems.",
    score: 91,
    scoreBreakdown: {
      freshness: 92,
      importance: 88,
      novelty: 84,
      audienceValue: 89,
      narrativeFit: 92,
      evidenceStrength: 90,
    },
    confidence: 0.93,
    evidenceReadiness: { level: "strong", reason: "The architectural decision is directly described in the source Signal." },
    narrativeFit: { level: "strong", reason: "The Signal contains a concrete constraint, decision, and engineering trade-off." },
    repetitionRisk: { level: "unknown", reason: "No relevant NarrativeMemory exists yet." },
    candidateAngles: [
      { title: "Architecture boundary", summary: "Show how privacy changes routing architecture.", approach: "Lead with the constraint, then the architectural consequence." },
      { title: "Fail-closed lesson", summary: "Explain why private processing must fail closed.", approach: "Lead with what the system refuses to do silently." },
      { title: "Local-first implication", summary: "Show where local-first architecture becomes necessary.", approach: "Lead with the processing boundary and device implications." },
      { title: "Product principle", summary: "Explain privacy as product behavior rather than a settings label.", approach: "Lead with the user promise and trace it into implementation." },
    ],
    recommendedAngleTitle: "Architecture boundary",
    candidateDestinations: [
      { destination: "linkedin", recommended: true, reason: "The reasoning benefits from context.", format: "single narrative post" },
      { destination: "x", recommended: true, reason: "The core lesson can be concise.", format: "single post" },
    ],
    excludedDestinations: [],
    recommendedMediaTypes: ["text_only"],
    freshnessState: "fresh",
    productionEffortEstimate: "low",
  };
}

function strategyOutput() {
  return {
    title: "Privacy changes the execution architecture",
    coreIdea: "Privacy is an execution boundary: when a Signal is protected, the system must change where inference can run instead of quietly weakening the policy.",
    audienceTakeaway: "A trustworthy AI workflow treats privacy as routing logic and fails closed when an allowed route is unavailable.",
    narrativeArc: [
      "Start with the temptation to treat privacy as a settings toggle.",
      "Show why classification has to participate in inference routing.",
      "End with the fail-closed product behavior and what it protects.",
    ],
    hookDirection: "Open with the engineering consequence of a privacy promise rather than a generic privacy claim.",
    evidencePlan: ["Use only the persisted Signal and its explicit boundary as factual evidence."],
    factualConstraints: ["Do not claim production scale, customer usage, or unimplemented local-model capability."],
    boundaryConstraints: ["Do not expose private repository details or credentials."],
    destinationPlan: [
      { destination: "linkedin", decision: "include", reason: "The trade-off benefits from context.", format: "single narrative post", adaptationNotes: ["Explain the reasoning before implementation detail."] },
      { destination: "x", decision: "include", reason: "The core lesson works as one compact observation.", format: "single post", adaptationNotes: ["Keep the claim narrow and concrete."] },
    ],
    mediaRequirements: [{ type: "text_only", reason: "The architecture lesson is understandable without fabricated visuals.", required: false }],
    sequencingNotes: [],
  };
}

function createInferenceFetch(callLog) {
  return async (url, options = {}) => {
    const body = JSON.parse(options.body || "{}");
    const taskType = body?.task?.taskType;
    const destination = body?.input?.variant?.destination || body?.input?.revision?.destination || body?.input?.parentRevision?.destination || null;
    callLog.push({ url, taskType, destination });

    const provenance = {
      taskId: body?.task?.taskId || "task-acceptance",
      taskType,
      provider: "acceptance-test-provider",
      model: "acceptance-test-model",
      routeKind: "remote",
      evaluatedAt: NOW,
      generatedAt: NOW,
      reviewedAt: NOW,
      promptVersion: `${taskType || "acceptance"}_v1`,
    };

    if (taskType === "opportunity_evaluation") {
      return response({ ok: true, output: opportunityOutput(), provenance });
    }
    if (taskType === "narrative_strategy") {
      return response({ ok: true, output: strategyOutput(), provenance });
    }
    if (taskType === "platform_variant") {
      const output = destination === "x"
        ? {
          format: "single_post",
          content: "Privacy is not a settings toggle. If protected context cannot use an allowed inference route, the system should stop—not silently downgrade the boundary.",
          segments: [],
        }
        : {
          format: "single_post",
          content: "A privacy promise changes the architecture.\n\nIf context is protected, that classification has to participate in inference routing. The system should use a permitted route or stop. Quietly falling back to a remote model would turn privacy into decoration.\n\nPrivacy is not only a setting. It is an execution boundary.",
          segments: [],
        };
      return response({ ok: true, output, provenance });
    }
    if (taskType === "platform_variant_revision") {
      assert.equal(destination, "linkedin", "the acceptance change request intentionally targets LinkedIn");
      assert.match(body?.input?.changeRequest || "", /opening more direct/i);
      return response({
        ok: true,
        output: {
          format: "single_post",
          content: "Privacy changes where inference is allowed to run.\n\nOnce context is protected, routing has to enforce that boundary before model choice. Use a permitted route or stop; do not silently weaken the promise.\n\nThat is the product lesson: privacy is execution behavior, not a settings label.",
          segments: [],
        },
        provenance,
      });
    }
    if (taskType === "evidence_critique") {
      return response({
        ok: true,
        output: { verdict: "pass", summary: "The draft stays within the supplied Signal and approved strategy evidence.", findings: [] },
        provenance,
      });
    }
    if (taskType === "authenticity_critique") {
      return response({
        ok: true,
        output: { verdict: "pass", summary: "The draft remains compatible with the saved Voice and destination expression.", findings: [] },
        provenance,
      });
    }
    return response({ ok: false, code: "unexpected_acceptance_task", error: `Unexpected acceptance inference task: ${taskType || url}` }, 400);
  };
}

async function seedOwnerContext({ storage, fetchImpl }) {
  const getStorage = () => storage;
  const identity = createBrowserIdentityApplication({ getStorage, workspaceId: WORKSPACE_ID });
  await identity.saveMinimalProfile({
    primaryTopics: ["software architecture", "AI systems"],
    expertise: ["software engineering"],
    interests: ["privacy-aware product systems"],
    backgroundContext: "Builds software systems and explains concrete engineering trade-offs.",
    desiredAudienceImpressions: ["careful builder who explains trade-offs"],
    qualitiesToSignal: ["thoughtful systems reasoning", "precision"],
    qualitiesToAvoid: ["hype-driven founder persona"],
    writingPrinciples: ["Explain the decision before implementation detail.", "Prefer concrete reasoning over hype."],
    dislikes: ["generic launch language", "engagement bait"],
    blockedPhrases: ["revolutionary AI platform"],
    customBoundaryRules: ["never invent customers, metrics, private repository details, or unimplemented capabilities"],
    linkedinRules: ["Use enough context to make the trade-off understandable."],
    xRules: ["Get to the engineering observation quickly."],
  });

  const signals = createBrowserContentSignalApplication({
    getStorage,
    workspaceId: WORKSPACE_ID,
    validateCanonicalReferences: false,
  });
  const signal = await signals.createManualSignal({
    headline: "Privacy changed the inference routing design",
    summary: "I changed the inference architecture so protected context cannot silently fall back to a remote provider. If a permitted route is unavailable, the system should fail closed. The useful lesson is that privacy has to be part of execution routing, not only a UI setting.",
    signalKind: "lesson",
    privacyClassification: "workspace_private",
    boundaryNote: "Do not expose private repository details, credentials, customers, metrics, or unimplemented capabilities.",
  });

  return { getStorage, signal };
}

function narrativeApplication(getStorage) {
  return createNarrativeMemoryApplication({
    narrativeMemoryRepository: createBrowserNarrativeMemoryRepository({ getStorage }),
    workspaceId: WORKSPACE_ID,
  });
}

function mapByDestination(decisions) {
  return new Map(decisions.map((item) => [item.destination, item]));
}

function countKinds(records) {
  return records.reduce((result, item) => {
    result[item.kind] = (result[item.kind] || 0) + 1;
    return result;
  }, {});
}

test("Golden Path 1 proves thought → recommendation → production → correction → exact approval → memory → reopen", async () => {
  const storage = createStorage();
  const getStorage = () => storage;
  const inferenceCalls = [];
  const fetchImpl = createInferenceFetch(inferenceCalls);
  const { signal } = await seedOwnerContext({ storage, fetchImpl });

  // 1. Owner supplies only a thought/lesson; no URL or campaign is required.
  assert.equal(signal.signalKind, "lesson");
  assert.equal(signal.sourceType, "manual");
  assert.equal(signal.workspaceId, WORKSPACE_ID);

  // 2–5. The real owner-triggered browser composition evaluates the Signal, recommends an
  // explainable angle, builds the strategy/content piece, writes LinkedIn/X, and runs critics.
  const autopilot = createBrowserGoldenPathAutopilotApplication({
    getStorage,
    workspaceId: WORKSPACE_ID,
    fetchImpl,
  });
  const prepared = await autopilot.prepareSignal(signal.signalId);
  assert.equal(prepared.status, "ready_for_judgment");
  assert.equal(prepared.nextRoute, "/today");
  assert.equal(prepared.reviewedCount, 2);

  const opportunityRepository = createBrowserContentOpportunityRepository({ getStorage });
  const [opportunity] = await opportunityRepository.list();
  assert.equal(opportunity.recommendation, "post");
  assert.ok(opportunity.whyNow.length > 20);
  assert.ok(opportunity.score >= 80);
  assert.ok(opportunity.candidateAngles.length >= 3 && opportunity.candidateAngles.length <= 5);
  assert.ok(opportunity.recommendedAngleId, "high-confidence preparation must retain its explicit recommended angle provenance");
  const recommendedAngle = opportunity.candidateAngles.find((item) => item.angleId === opportunity.recommendedAngleId);
  assert.equal(recommendedAngle?.title, "Architecture boundary");
  assert.equal(opportunity.selectedAngleId, null);

  const planningRepository = createBrowserContentPlanningRepository({ getStorage });
  const planning = await planningRepository.list();
  const strategy = planning.find((item) => item.kind === "NarrativeStrategy");
  const piece = planning.find((item) => item.kind === "ContentPiece");
  const variants = planning.filter((item) => item.kind === "PlatformVariant");
  assert.equal(strategy.status, "approved");
  assert.equal(strategy.approvalOrigin, "autopilot_policy");
  assert.equal(strategy.selectedAngle.title, "Architecture boundary");
  assert.ok(piece?.contentPieceId);
  assert.deepEqual(new Set(variants.map((item) => item.destination)), new Set(["linkedin", "x"]));

  const today = createBrowserTodayDecisionApplication({ getStorage, workspaceId: WORKSPACE_ID });
  const initialDecisions = await today.listDecisions();
  assert.equal(initialDecisions.length, 2);
  assert.ok(initialDecisions.every((item) => item.reviewVerdict === "pass"));
  const initialByDestination = mapByDestination(initialDecisions);
  const initialLinkedIn = initialByDestination.get("linkedin");
  const initialX = initialByDestination.get("x");

  // 6a. LinkedIn: owner asks naturally for a precise wording change. The existing bounded
  // change-request application creates an immutable AI-revised child and StyleMemory feedback.
  const changeApplication = createBrowserPlatformChangeRequestApplication({
    getStorage,
    workspaceId: WORKSPACE_ID,
    fetchImpl,
  });
  const changedLinkedIn = await changeApplication.requestChange(
    initialLinkedIn.platformVariantId,
    "Make the opening more direct and keep the architecture boundary precise.",
  );
  assert.equal(changedLinkedIn.origin, "ai_revised");
  assert.equal(changedLinkedIn.parentRevisionId, initialLinkedIn.platformVariantRevisionId);
  assert.match(changedLinkedIn.changeRequest, /opening more direct/i);

  // 6b. X: owner directly edits the exact draft. This exercises the non-AI correction path.
  let reviewTime = Date.now();
  const reviewApplication = createBrowserPlatformReviewApplication({
    getStorage,
    workspaceId: WORKSPACE_ID,
    fetchImpl,
    clock: { now: () => new Date(reviewTime).toISOString() },
  });
  const editedX = await reviewApplication.editCurrentVariant(initialX.platformVariantId, {
    format: "single_post",
    content: "Protected context changes the routing rule: use an allowed inference route or stop. Privacy has to be execution behavior, not a label.",
  });
  assert.equal(editedX.origin, "edited");
  assert.equal(editedX.parentRevisionId, initialX.platformVariantRevisionId);

  // Both new exact revisions must earn fresh critics. Prior reviews/approvals are historical.
  const linkedInReview = await reviewApplication.reviewRevision(initialLinkedIn.platformVariantId, changedLinkedIn.platformVariantRevisionId, {
    expectedCurrentRevisionId: changedLinkedIn.platformVariantRevisionId,
  });
  const xReview = await reviewApplication.reviewRevision(initialX.platformVariantId, editedX.platformVariantRevisionId, {
    expectedCurrentRevisionId: editedX.platformVariantRevisionId,
  });
  assert.equal(linkedInReview.overallVerdict, "pass");
  assert.equal(xReview.overallVerdict, "pass");

  // 7. The owner must see refreshed checks before the exact text becomes available to copy.
  const shownLinkedIn = mapByDestination(await today.listDecisions()).get("linkedin");
  assert.equal(shownLinkedIn.platformVariantReviewId, linkedInReview.platformVariantReviewId);
  reviewTime += 1_000;
  const refreshedLinkedIn = await reviewApplication.reviewRevision(initialLinkedIn.platformVariantId, changedLinkedIn.platformVariantRevisionId, {
    expectedCurrentRevisionId: changedLinkedIn.platformVariantRevisionId,
    refresh: true,
  });
  await assert.rejects(() => reviewApplication.approveRevision(shownLinkedIn.platformVariantId, shownLinkedIn.platformVariantRevisionId, {
    expectedCurrentRevisionId: shownLinkedIn.platformVariantRevisionId,
    expectedReviewId: shownLinkedIn.platformVariantReviewId,
  }), { code: "stale_review_context" });
  assert.equal((await today.listComingUp()).length, 0);
  const currentLinkedIn = mapByDestination(await today.listDecisions()).get("linkedin");
  assert.equal(currentLinkedIn.platformVariantReviewId, refreshedLinkedIn.platformVariantReviewId);

  const linkedInApproval = await reviewApplication.approveRevision(initialLinkedIn.platformVariantId, changedLinkedIn.platformVariantRevisionId, {
    expectedCurrentRevisionId: changedLinkedIn.platformVariantRevisionId,
    expectedReviewId: currentLinkedIn.platformVariantReviewId,
    note: "Approved after the requested wording change.",
  });
  const xApproval = await reviewApplication.approveRevision(initialX.platformVariantId, editedX.platformVariantRevisionId, {
    expectedCurrentRevisionId: editedX.platformVariantRevisionId,
    expectedReviewId: xReview.platformVariantReviewId,
    note: "Approved after my manual edit.",
  });
  assert.equal(linkedInApproval.platformVariantRevisionId, changedLinkedIn.platformVariantRevisionId);
  assert.equal(linkedInApproval.platformVariantReviewId, refreshedLinkedIn.platformVariantReviewId);
  assert.equal(xApproval.platformVariantRevisionId, editedX.platformVariantRevisionId);
  assert.equal(xApproval.platformVariantReviewId, xReview.platformVariantReviewId);
  assert.equal((await today.listDecisions()).length, 0, "Today should clear once both exact revisions are decided");
  const readyToCopy = mapByDestination((await today.listComingUp()).flatMap((item) => item.destinations));
  assert.equal(readyToCopy.get("linkedin").content, changedLinkedIn.content);
  assert.equal(readyToCopy.get("x").content, editedX.content);

  // NarrativeMemory records what was approved internally without claiming audience exposure.
  const narrative = narrativeApplication(getStorage);
  const memories = await narrative.listMemory();
  assert.equal(memories.length, 2);
  assert.deepEqual(new Set(memories.map((item) => item.platform)), new Set(["linkedin", "x"]));
  assert.ok(memories.every((item) => item.historyStrength === "prepared_internal"));
  assert.ok(memories.every((item) => item.publishedAt === null));
  assert.deepEqual(
    new Set(memories.map((item) => item.platformVariantRevisionId)),
    new Set([changedLinkedIn.platformVariantRevisionId, editedX.platformVariantRevisionId]),
  );

  // StyleMemory sees both natural-language feedback and approved owner edits, but this isolated
  // acceptance run must not silently convert one correction into a permanent active personality rule.
  const style = createBrowserStyleMemoryApplication({ getStorage, workspaceId: WORKSPACE_ID });
  const feedback = await style.listFeedbackEvents();
  const feedbackKinds = new Set(feedback.map((item) => item.feedbackKind));
  assert.ok(feedbackKinds.has("changes_requested"));
  assert.ok(feedbackKinds.has("approved_after_edit"));
  assert.ok(feedbackKinds.has("approved_unchanged"));
  const hypotheses = await style.listHypotheses();
  assert.ok(hypotheses.length > 0, "the explicit change request / edit should create explainable candidate learning evidence");
  assert.ok(hypotheses.every((item) => item.status === "candidate"), "single isolated correction evidence must remain a candidate, not a permanent active rule");

  const beforeReopen = {
    planning: (await planningRepository.list()).length,
    opportunities: (await opportunityRepository.list()).length,
    reviews: (await createBrowserContentReviewRepository({ getStorage }).list()).length,
    narrative: memories.length,
    feedback: feedback.length,
    hypotheses: hypotheses.length,
  };

  // 8. Simulate browser/application recreation against the same persisted storage.
  const reopenedToday = createBrowserTodayDecisionApplication({ getStorage, workspaceId: WORKSPACE_ID });
  const reopenedReview = createBrowserPlatformReviewApplication({ getStorage, workspaceId: WORKSPACE_ID, fetchImpl });
  const reopenedNarrative = narrativeApplication(getStorage);
  const reopenedStyle = createBrowserStyleMemoryApplication({ getStorage, workspaceId: WORKSPACE_ID });
  const reopenedPlanning = createBrowserContentPlanningRepository({ getStorage });
  const reopenedOpportunity = createBrowserContentOpportunityRepository({ getStorage });
  const reopenedReviewRepository = createBrowserContentReviewRepository({ getStorage });

  assert.equal((await reopenedToday.listDecisions()).length, 0);
  const reopenedLinkedInBundle = await reopenedReview.getReviewBundle(initialLinkedIn.platformVariantId);
  const reopenedXBundle = await reopenedReview.getReviewBundle(initialX.platformVariantId);
  assert.equal(reopenedLinkedInBundle.revision.platformVariantRevisionId, changedLinkedIn.platformVariantRevisionId);
  assert.equal(reopenedLinkedInBundle.approvalValid, true);
  assert.equal(reopenedXBundle.revision.platformVariantRevisionId, editedX.platformVariantRevisionId);
  assert.equal(reopenedXBundle.approvalValid, true);

  const linkedInHistory = await reopenedReview.getRevisionHistory(initialLinkedIn.platformVariantId);
  const xHistory = await reopenedReview.getRevisionHistory(initialX.platformVariantId);
  assert.equal(linkedInHistory.length, 2);
  assert.equal(xHistory.length, 2);
  assert.ok(linkedInHistory.some((item) => item.revision.platformVariantRevisionId === initialLinkedIn.platformVariantRevisionId));
  assert.ok(xHistory.some((item) => item.revision.platformVariantRevisionId === initialX.platformVariantRevisionId));

  const reopenedMemories = await reopenedNarrative.listMemory();
  const reopenedFeedback = await reopenedStyle.listFeedbackEvents();
  const reopenedHypotheses = await reopenedStyle.listHypotheses();
  assert.equal(reopenedMemories.length, 2);
  assert.ok(reopenedMemories.every((item) => item.historyStrength === "prepared_internal" && item.publishedAt === null));

  const afterReopen = {
    planning: (await reopenedPlanning.list()).length,
    opportunities: (await reopenedOpportunity.list()).length,
    reviews: (await reopenedReviewRepository.list()).length,
    narrative: reopenedMemories.length,
    feedback: reopenedFeedback.length,
    hypotheses: reopenedHypotheses.length,
  };
  assert.deepEqual(afterReopen, beforeReopen, "reopen must preserve canonical state without duplicating records");

  // Sanitized acceptance evidence: concrete enough to audit without copying private source data.
  const acceptanceEvidence = {
    entry: "manual ContentSignal",
    opportunity: {
      recommendation: opportunity.recommendation,
      score: opportunity.score,
      angleCount: opportunity.candidateAngles.length,
      recommendedAngle: recommendedAngle.title,
    },
    strategy: { status: strategy.status, selectedAngle: strategy.selectedAngle.title },
    destinations: [...new Set(variants.map((item) => item.destination))].sort(),
    corrections: ["linkedin:natural_language_change", "x:owner_edit"],
    exactApprovals: [linkedInApproval.platformVariantRevisionId, xApproval.platformVariantRevisionId].sort(),
    narrativeMemory: memories.map((item) => ({ platform: item.platform, historyStrength: item.historyStrength, publishedAt: item.publishedAt })),
    reopened: true,
  };

  assert.deepEqual(acceptanceEvidence.destinations, ["linkedin", "x"]);
  assert.equal(acceptanceEvidence.opportunity.angleCount, 4);
  assert.equal(acceptanceEvidence.narrativeMemory.every((item) => item.historyStrength === "prepared_internal" && item.publishedAt === null), true);
  assert.equal(acceptanceEvidence.reopened, true);

  // The acceptance path intentionally uses the deterministic test inference transport while exercising
  // the same browser-local application/domain/repository composition used by the product.
  assert.ok(inferenceCalls.some((call) => call.taskType === "platform_variant_revision"));
  assert.equal(countKinds(await reopenedPlanning.list()).PlatformVariantRevision, 4);
});

test("a timed-out destination can resume exact checks without regenerating successful work", async () => {
  const storage = createStorage();
  const callLog = [];
  const fallback = createInferenceFetch(callLog);
  let failGeneration = true;
  let failCheck = true;
  const fetchImpl = async (url, options) => {
    const { task, input } = JSON.parse(options.body);
    if (task.taskType === "platform_variant" && input.variant.destination === "x" && failGeneration) {
      failGeneration = false;
      return response({ ok: false, code: "provider_timeout", error: "Request timed out." }, 504);
    }
    if (task.taskType === "authenticity_critique" && input.revision.destination === "x" && failCheck) {
      failCheck = false;
      return response({ ok: false, code: "inference_route_unavailable", error: "Model temporarily unavailable." }, 503);
    }
    return fallback(url, options);
  };

  const { getStorage, signal } = await seedOwnerContext({ storage, fetchImpl });
  const options = { getStorage, workspaceId: WORKSPACE_ID, fetchImpl };
  const autopilot = createBrowserGoldenPathAutopilotApplication(options);
  const today = createBrowserTodayDecisionApplication(options);
  const generation = createBrowserPlatformGenerationApplication(options);
  const reviews = createBrowserPlatformReviewApplication(options);

  const prepared = await autopilot.prepareSignal(signal.signalId);
  assert.equal(prepared.status, "partial_failure");
  const partial = await today.listInbox();
  const linkedin = partial.decisions.find((item) => item.destination === "linkedin");
  const failed = partial.workState.find((item) => item.destination === "x");
  assert.ok(linkedin);
  assert.equal(failed.stage, "generation_failed");
  assert.equal(failed.retryable, true);
  assert.equal(partial.comingUp.length, 0);

  const revision = await generation.generateVariant(failed.platformVariantId);
  const checkCurrent = () => reviews.reviewRevision(failed.platformVariantId, revision.platformVariantRevisionId, {
    expectedCurrentRevisionId: revision.platformVariantRevisionId,
  });
  await assert.rejects(checkCurrent, { code: "inference_route_unavailable" });
  assert.equal((await today.listInbox()).workState.find((item) => item.destination === "x").stage, "checks_pending");
  await checkCurrent();

  const ready = await today.listInbox();
  assert.equal(ready.decisions.find((item) => item.destination === "x").platformVariantRevisionId, revision.platformVariantRevisionId);
  assert.equal(ready.decisions.find((item) => item.destination === "linkedin").platformVariantRevisionId, linkedin.platformVariantRevisionId);
  assert.equal(ready.comingUp.length, 0);
  assert.equal(callLog.filter((call) => call.taskType === "platform_variant" && call.destination === "linkedin").length, 1);
});

test("browser preparation keeps Device-private and Restricted input off the inference transport", async () => {
  const storage = createStorage();
  const calls = [];
  const fetchImpl = createInferenceFetch(calls);
  const { getStorage } = await seedOwnerContext({ storage, fetchImpl });
  const options = { getStorage, workspaceId: WORKSPACE_ID, fetchImpl };
  const signals = createBrowserContentSignalApplication(options);
  const autopilot = createBrowserGoldenPathAutopilotApplication(options);
  for (const privacyClassification of ["device_private", "restricted"]) {
    const signal = await signals.createManualSignal({
      headline: "Synthetic protected fixture",
      summary: "Synthetic summary that must stay in browser storage.",
      boundaryNote: "Synthetic boundary that must stay in browser storage.",
      privacyClassification,
    });
    const result = await autopilot.prepareSignal(signal.signalId);
    assert.equal(result.status, "blocked_privacy");
    assert.equal(result.code, "inference_privacy_route_denied");
    assert.equal(result.records.opportunityId, null);
    assert.deepEqual(await signals.readSignal(signal.signalId), signal);
  }
  assert.deepEqual(calls, []);
});

test("browser reload recovers exact approval when the second storage write exceeds quota", async () => {
  const storage = createStorage();
  const calls = [];
  const fetchImpl = createInferenceFetch(calls);
  const { getStorage, signal } = await seedOwnerContext({ storage, fetchImpl });
  const options = { getStorage, workspaceId: WORKSPACE_ID, fetchImpl };
  const autopilot = createBrowserGoldenPathAutopilotApplication(options);
  const prepared = await autopilot.prepareSignal(signal.signalId);
  assert.equal(prepared.status, "ready_for_judgment");
  const before = await createBrowserTodayDecisionApplication(options).listInbox();
  const draft = before.decisions.find((item) => item.destination === "linkedin");
  const set = storage.setItem;
  let failureCount = 0;
  storage.setItem = (key, value) => {
    if (key === "signalflow_content_planning_v1" && JSON.parse(value).some((record) => (
      record.platformVariantId === draft.platformVariantId && record.status === "approved"
    ))) {
      failureCount += 1;
      assert.ok(JSON.parse(storage.getItem("signalflow_content_reviews_v1")).some((record) => (
        record.kind === "PlatformVariantApproval"
        && record.platformVariantRevisionId === draft.platformVariantRevisionId
        && record.platformVariantReviewId === draft.platformVariantReviewId
      )));
      throw new DOMException("Synthetic quota failure", "QuotaExceededError");
    }
    set(key, value);
  };
  const checkpoint = calls.length;
  const reviews = createBrowserPlatformReviewApplication(options);
  await reviews.approveRevision(draft.platformVariantId, draft.platformVariantRevisionId, {
    expectedCurrentRevisionId: draft.platformVariantRevisionId,
    expectedReviewId: draft.platformVariantReviewId,
  });
  assert.equal(failureCount, 1);
  const reopenedToday = createBrowserTodayDecisionApplication(options);
  const reopenedPlanReview = createBrowserPlatformReviewApplication(options);
  const plan = await reopenedPlanReview.getReviewBundle(draft.platformVariantId);
  assert.equal(plan.variant.status, "review");
  assert.equal(plan.approvalValid, true);
  const inbox = await reopenedToday.listInbox();
  assert.deepEqual(inbox.decisions.map((item) => item.destination), ["x"]);
  assert.deepEqual(inbox.comingUp.flatMap((item) => item.destinations).map((item) => [
    item.destination, item.platformVariantRevisionId, item.content,
  ]), [["linkedin", draft.platformVariantRevisionId, draft.content]]);
  assert.equal(calls.length, checkpoint);

  const latestReview = await reopenedPlanReview.reviewRevision(draft.platformVariantId, draft.platformVariantRevisionId, {
    expectedCurrentRevisionId: draft.platformVariantRevisionId,
    refresh: true,
  });
  assert.notEqual(latestReview.platformVariantReviewId, draft.platformVariantReviewId);
  assert.equal((await reopenedPlanReview.getReviewBundle(draft.platformVariantId)).approvalValid, false);
  const stale = await reopenedToday.listInbox();
  assert.equal(stale.comingUp.length, 0);
  assert.equal(stale.decisions.find((item) => item.destination === "linkedin").platformVariantReviewId, latestReview.platformVariantReviewId);
  await assert.rejects(reopenedPlanReview.approveRevision(draft.platformVariantId, draft.platformVariantRevisionId, {
    expectedCurrentRevisionId: draft.platformVariantRevisionId,
    expectedReviewId: draft.platformVariantReviewId,
  }), { code: "stale_review_context" });
});

test("a reopened browser supersedes an interrupted exact destination without letting the late response replace it", async () => {
  const storage = createStorage();
  const calls = [];
  const fallback = createInferenceFetch(calls);
  const firstStarted = Promise.withResolvers();
  const oldRequest = Promise.withResolvers();
  let firstX = true;
  const fetchImpl = async (url, request) => {
    const { task, input } = JSON.parse(request.body);
    if (firstX && task.taskType === "platform_variant" && input.variant.destination === "x") {
      firstX = false;
      firstStarted.resolve();
      await oldRequest.promise;
    }
    return fallback(url, request);
  };
  const { getStorage, signal } = await seedOwnerContext({ storage, fetchImpl });
  const options = { getStorage, workspaceId: WORKSPACE_ID, fetchImpl, clock: { now: () => NOW } };
  const firstPage = createBrowserGoldenPathAutopilotApplication(options);
  const opening = firstPage.prepareSignal(signal.signalId);
  await Promise.race([firstStarted.promise, opening]);
  try {
    const reopenedToday = createBrowserTodayDecisionApplication(options);
    const reopenedGeneration = createBrowserPlatformGenerationApplication(options);
    const reopenedReview = createBrowserPlatformReviewApplication(options);
    const pending = (await reopenedToday.listInbox()).workState.find((item) => item.destination === "x");
    assert.equal(pending.stage, "generating");
    const retry = () => reopenedGeneration.generateVariant(pending.platformVariantId, {
      expectedGenerationUpdatedAt: pending.updatedAt,
    });
    const revision = await retry();
    await assert.rejects(retry, { code: "stale_generation_context" });
    const review = await reopenedReview.reviewRevision(pending.platformVariantId, revision.platformVariantRevisionId, {
      expectedCurrentRevisionId: revision.platformVariantRevisionId,
    });
    assert.equal((await reopenedToday.listInbox()).comingUp.length, 0);
    await reopenedReview.approveRevision(pending.platformVariantId, revision.platformVariantRevisionId, {
      expectedCurrentRevisionId: revision.platformVariantRevisionId,
      expectedReviewId: review.platformVariantReviewId,
    });
  } finally {
    oldRequest.resolve();
  }
  await opening;
  const plan = createBrowserContentPlanningRepository(options);
  const x = (await plan.list()).filter((record) => record.kind === "PlatformVariantRevision" && record.destination === "x");
  assert.equal(x.length, 1);
  assert.equal((await createBrowserPlatformReviewApplication(options).getReviewBundle(x[0].platformVariantId)).approvalValid, true);
  const copy = (await createBrowserTodayDecisionApplication(options).listInbox()).comingUp.flatMap((item) => item.destinations);
  assert.equal(copy.length, 1);
  assert.equal(copy[0].platformVariantRevisionId, x[0].platformVariantRevisionId);
});

test("overlapping browser approvals preserve both exact destinations and their prepared history", async () => {
  const storage = createStorage();
  const calls = [];
  const fetchImpl = createInferenceFetch(calls);
  const { getStorage, signal } = await seedOwnerContext({ storage, fetchImpl });
  const options = { getStorage, fetchImpl, workspaceId: WORKSPACE_ID };
  assert.equal((await createBrowserGoldenPathAutopilotApplication(options).prepareSignal(signal.signalId)).status, "ready_for_judgment");
  const displayed = await createBrowserTodayDecisionApplication(options).listDecisions();
  assert.equal(displayed.length, 2);
  const preparedCallCount = calls.length;
  const results = await Promise.allSettled(displayed.map((item) =>
    createBrowserPlatformReviewApplication(options).approveRevision(item.platformVariantId, item.platformVariantRevisionId, {
      expectedCurrentRevisionId: item.platformVariantRevisionId,
      expectedReviewId: item.platformVariantReviewId,
    })));
  const reopen = await createBrowserTodayDecisionApplication(options).listInbox();
  const approvals = (await createBrowserContentReviewRepository(options).list()).filter((record) => record.kind === "PlatformVariantApproval");
  const history = await narrativeApplication(getStorage).listMemory();
  assert.deepEqual({
    saved: results.map((result) => result.status === "fulfilled" ? result.status : result.reason?.code),
    approvals: approvals.length,
    history: history.length,
    pending: reopen.decisions.length,
  }, { saved: ["fulfilled", "fulfilled"], approvals: 2, history: 2, pending: 0 });
  const copy = reopen.comingUp.flatMap((item) => item.destinations);
  for (const item of displayed) {
    const approval = approvals.find((record) => record.destination === item.destination);
    assert.equal(approval.platformVariantReviewId, item.platformVariantReviewId);
    assert.equal(approval.platformVariantRevisionId, item.platformVariantRevisionId);
    assert.ok(history.some((record) => record.platformVariantApprovalId === approval.platformVariantApprovalId));
    assert.ok(copy.some((row) => row.platformVariantRevisionId === item.platformVariantRevisionId && row.content === item.content));
  }
  assert.equal(calls.length, preparedCallCount);
});

test("overlapping Capture, Opportunity and Plan writes retain both stored records", async () => {
  const storage = createStorage();
  const getStorage = () => storage;
  const options = { getStorage, workspaceId: WORKSPACE_ID, fetchImpl: createInferenceFetch([]) };
  const destinations = ["linkedin", "x"];
  const signals = await Promise.all(destinations.map((destination) =>
    createBrowserContentSignalApplication(options).createManualSignal({
      headline: `Synthetic ${destination} thought`,
      summary: `Synthetic ${destination} context for testing concurrent storage.`,
    })));
  const reopened = await createBrowserContentSignalApplication(options).listSignals();
  assert.deepEqual(new Set(reopened.map((signal) => signal.signalId)), new Set(signals.map((signal) => signal.signalId)));
  const opportunities = await Promise.all(signals.map((signal) =>
    createBrowserContentOpportunityApplication(options).evaluateSignal(signal.signalId)));
  assert.deepEqual(new Set((await createBrowserContentOpportunityRepository(options).list()).map((item) => item.opportunityId)),
    new Set(opportunities.map((item) => item.opportunityId)));
  const variants = await Promise.all(destinations.map((destination) =>
    createBrowserContentPlanningRepository(options).upsert({
      kind: "PlatformVariant",
      platformVariantId: `fixture-${destination}`,
      workspaceId: WORKSPACE_ID,
      contentPieceId: "fixture-piece",
      narrativeStrategyId: "fixture-strategy",
      destination,
      createdAt: NOW,
    })));
  assert.deepEqual(new Set((await createBrowserContentPlanningRepository(options).list()).map((item) => item.platformVariantId)),
    new Set(variants.map((item) => item.platformVariantId)));
});

test("reclassifying a thought during evidence review stops the subsequent authenticity request", async () => {
  const storage = createStorage();
  const calls = [];
  const fallback = createInferenceFetch(calls);
  const evidenceStarted = Promise.withResolvers();
  const releaseEvidence = Promise.withResolvers();
  let holdEvidence = false;
  const fetchImpl = async (url, request) => {
    const { task } = JSON.parse(request.body);
    const response = await fallback(url, request);
    if (holdEvidence && task.taskType === "evidence_critique") {
      evidenceStarted.resolve();
      await releaseEvidence.promise;
    }
    return response;
  };
  const { getStorage, signal } = await seedOwnerContext({ storage, fetchImpl });
  const options = { getStorage, workspaceId: WORKSPACE_ID, fetchImpl, clock: { now: () => NOW } };
  assert.equal((await createBrowserGoldenPathAutopilotApplication(options).prepareSignal(signal.signalId)).status, "ready_for_judgment");
  const shown = (await createBrowserTodayDecisionApplication(options).listDecisions()).find((item) => item.destination === "linkedin");
  const checkpoint = calls.length;
  holdEvidence = true;
  const reviewApp = createBrowserPlatformReviewApplication(options);
  const pending = reviewApp.reviewRevision(shown.platformVariantId, shown.platformVariantRevisionId, {
    expectedCurrentRevisionId: shown.platformVariantRevisionId,
    refresh: true,
  });
  await Promise.race([evidenceStarted.promise, pending]);
  try {
    await createBrowserContentSignalApplication(options).updateSignalMetadata(signal.signalId, { privacyClassification: "restricted" });
  } finally {
    releaseEvidence.resolve();
  }
  await assert.rejects(pending, { code: "stale_review_source" });
  assert.deepEqual(calls.slice(checkpoint).map((call) => call.taskType), ["evidence_critique"]);
  const reopened = await createBrowserPlatformReviewApplication(options).getReviewBundle(shown.platformVariantId);
  assert.equal(reopened.review.platformVariantReviewId, shown.platformVariantReviewId);
});
