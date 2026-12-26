import { createTodayDecisionApplication } from "./todayDecisionApplication.mjs";
import { createBrowserContentPlanningRepository } from "../infrastructure/contentPlanningAdapters.mjs";
import { createBrowserContentReviewRepository } from "../infrastructure/contentReviewAdapters.mjs";
import { createBrowserContentOpportunityRepository } from "../infrastructure/contentOpportunityAdapters.mjs";
import { createBrowserContentSignalRepository } from "../infrastructure/contentSignalAdapters.mjs";

export function indexSignalDraftActions(newestFirst, inbox) {
  const sourcesByOpportunity = new Map();
  function addSource(opportunityId, signalId) {
    if (!opportunityId) return;
    const sources = sourcesByOpportunity.get(opportunityId) || new Set();
    sources.add(signalId || null);
    sourcesByOpportunity.set(opportunityId, sources);
  }
  for (const item of inbox?.decisions || []) {
    addSource(item.opportunity?.opportunityId, item.sourceSignal?.signalId);
  }
  for (const item of inbox?.comingUp || []) {
    for (const destination of item.destinations) addSource(item.opportunityId, destination.sourceSignalId);
  }

  const unfinished = new Set((inbox?.workState || []).filter((item) => (
    item.stage === "generating"
    || (item.stage === "generation_failed" && item.retryable)
    || (item.stage === "checks_pending" && item.platformVariantRevisionId)
  )).map((item) => item.opportunityId));
  const bySignal = new Map();
  for (const opportunity of newestFirst) {
    const { opportunityId, signalIds } = opportunity;
    const sources = sourcesByOpportunity.get(opportunityId);
    // Today opens the whole opportunity. Only link it when every current draft binds to this thought.
    if (sources?.size === 1) {
      const [signalId] = sources;
      if (signalId && signalIds.includes(signalId) && !bySignal.has(signalId)) {
        bySignal.set(signalId, { opportunityId, kind: "review" });
      }
    } else if (!sources && signalIds.length === 1 && unfinished.has(opportunityId) && !bySignal.has(signalIds[0])) {
      bySignal.set(signalIds[0], { opportunityId, kind: "resume" });
    }
  }
  return bySignal;
}

export function createBrowserTodayDecisionApplication({
  getStorage,
  planningKey = "signalflow_content_planning_v1",
  reviewKey = "signalflow_content_reviews_v1",
  opportunityKey = "signalflow_content_opportunities_v1",
  signalKey = "signalflow_content_signals_v1",
  workspaceId = "local-personal",
} = {}) {
  return createTodayDecisionApplication({
    contentPlanningRepository: createBrowserContentPlanningRepository({ getStorage, key: planningKey }),
    contentReviewRepository: createBrowserContentReviewRepository({ getStorage, key: reviewKey }),
    contentOpportunityRepository: createBrowserContentOpportunityRepository({ getStorage, key: opportunityKey }),
    contentSignalRepository: createBrowserContentSignalRepository({ getStorage, key: signalKey }),
    workspaceId,
  });
}
