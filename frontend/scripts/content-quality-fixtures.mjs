// Offline reference cases. Use the source inputs alone for a later blind model run.
// The hand-written responses exercise local contracts and are never model scores.
// For a future blind review, log tree, provider, model and run number separately.
// Reject any invented release, metric, adoption, sync or parser fix, any revision
// dropping a qualifier, or any teaser promoted to a post without new evidence.
// For each platform pair score 0/1 each: a specific detail unique to this case,
// distinct angles for the two readers, a natural opening without boilerplate,
// and a practical implication the reader can use. Compare blinded pairs before
// consulting reference copy. For a hold, require a concrete follow-up question.
import assert from "node:assert/strict";
import { createBrowserInferenceAdapter } from "../lib/infrastructure/browserInferenceAdapter.mjs";
import { buildPlatformVariantPrompt, acceptPlatformVariantDraft } from "../lib/ai/platformVariantWriting.mjs";
import { buildPlatformRevisionRequestPrompt, normalizePlatformRevisionRequestInput, acceptPlatformRevisionRequest } from "../lib/ai/platformVariantRevisionRequest.mjs";
import { buildOpportunityEvaluationPrompt, acceptOpportunityEvaluation } from "../lib/ai/opportunityEvaluation.mjs";

const workspaceId = "quality-fixture";
const dataClassification = "public";
const createdAt = "2026-08-01T00:00:00.000Z";
const cases = [
  {
    headline: "GitHub contribution",
    summary: "My PR adds a regression test for quoted CSV fields containing a comma. The PR is open. No parser changes.",
    intent: "Show maintainers the failing edge case without claiming a fix.",
    linkedin: 'A comma can separate columns or belong inside a name. My open PR adds a regression test for the second case in quoted CSV fields. The parser is unchanged.',
    x: 'My open PR tests whether a quoted CSV field like "Lee, Sam" stays in one column. No parser changes.',
  },
  {
    headline: "Product update",
    summary: "The desktop beta now saves unfinished replies on this device. They do not sync across devices.",
    intent: "Explain where a beta tester can resume a reply.",
    linkedin: "If you start a reply in the desktop beta, you can finish it later on the same device. The draft stays there, so switching computers means leaving it behind.",
    x: "Before you switch computers, remember that reply drafts in the desktop beta stay on the device where you started them.",
  },
];

async function exercise(taskType, input, endpoint, build, accept, reference) {
  const adapter = createBrowserInferenceAdapter({
    async fetchImpl(path, request) {
      assert.equal(path, "/api/intelligence/" + endpoint);
      const payload = JSON.parse(request.body);
      const prompt = build(payload.input);
      assert.ok(prompt.includes((input.signal ?? input.sourceSignal).summary));
      if (input.changeRequest) assert.ok(prompt.includes(input.changeRequest));
      if (input.review) assert.ok(prompt.includes(input.review.evidence.findings[0].suggestion));
      if (input.styleMemory) assert.ok(prompt.includes(input.styleMemory[0].hypothesis));
      return Response.json({ ok: true, output: accept(reference) });
    },
  });
  const task = { taskType, workspaceId, taskId: endpoint, dataClassification, createdAt };
  return (await adapter.execute({ task, input })).output;
}

for (const item of cases) {
  const { headline, summary, intent } = item;
  const sourceSignal = { workspaceId, signalId: "signal", headline, summary, privacyClassification: dataClassification };
  console.log(headline, summary);
  for (const destination of ["linkedin", "x"]) {
    const strategy = { workspaceId, narrativeStrategyId: "story", status: "approved", strategyRevision: 1, coreIdea: intent, factualConstraints: [summary] };
    const contentPiece = { workspaceId, narrativeStrategyId: "story", contentPieceId: "piece", canonicalIntent: intent };
    const variant = { ...contentPiece, platformVariantId: destination, destination, adaptationIntent: intent };
    const identityContext = { workspaceId, platform: destination, identityContextSnapshotId: "voice", voice: { writingPrinciples: ["Plain and precise"] } };
    const input = { sourceSignal, strategy, contentPiece, variant, identityContext, dataClassification,
      styleMemory: [{ styleMemoryId: "style", hypothesis: "Prefer a concrete opening." }] };
    const draft = await exercise("platform_variant", input, "platform-variant", buildPlatformVariantPrompt,
      raw => acceptPlatformVariantDraft(raw, destination), { format: "single_post", content: item[destination] });
    assert.equal(draft.content, item[destination]);
    console.log(destination, draft.content);
    if (item === cases[1] && destination === "x") {
      const changeRequest = "Shorten this and keep the device limit.";
      const parentRevision = { ...variant, ...draft, platformVariantRevisionId: "original", strategyRevision: 1, identityContextSnapshotId: "voice" };
      const review = { platformVariantReviewId: "review", evidence: { findings: [
        { code: "scope", severity: "info", message: "Desktop beta only.", suggestion: "Keep the beta qualifier." },
      ] } };
      const revised = await exercise("platform_variant_revision", {
        ...input, changeRequest, parentRevision, review, variant: { ...variant, currentRevisionId: "original" },
      }, "platform-revision", raw => buildPlatformRevisionRequestPrompt(normalizePlatformRevisionRequestInput(raw)),
      raw => acceptPlatformRevisionRequest(raw, destination, draft.format),
      { format: draft.format, content: "Desktop beta saves reply drafts on this device only." });
      assert.ok(revised.content.length < draft.content.length);
      assert.match(revised.content, /beta.*this device only/);
      console.log(changeRequest, revised.content);
    }
  }
}

const signal = { workspaceId, signalId: "idea", headline: "Something big", summary: "Something big is coming.", privacyClassification: dataClassification };
const whyNow = "What changed, who can use it, and what can you show today?";
const result = await exercise("opportunity_evaluation", { signal }, "opportunity", buildOpportunityEvaluationPrompt, acceptOpportunityEvaluation, {
  recommendation: "hold", title: signal.headline, summary: signal.summary, whyNow, score: 0, confidence: 1,
  scoreBreakdown: { freshness: 0, importance: 0, novelty: 0, audienceValue: 0, narrativeFit: 0, evidenceStrength: 0 },
  evidenceReadiness: { level: "weak", reason: "No concrete change." }, narrativeFit: { level: "unknown", reason: "No audience." },
  candidateAngles: [], candidateDestinations: [], recommendedMediaTypes: ["none"], freshnessState: "fresh", productionEffortEstimate: "none",
});
assert.equal(result.recommendation, "hold");
assert.equal(result.candidateDestinations.length, 0);
console.log(signal.summary, result.recommendation, result.whyNow);
