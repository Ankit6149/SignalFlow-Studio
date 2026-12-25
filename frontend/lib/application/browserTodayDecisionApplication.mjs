import { createTodayDecisionApplication } from "./todayDecisionApplication.mjs";
import { createBrowserContentPlanningRepository } from "../infrastructure/contentPlanningAdapters.mjs";
import { createBrowserContentReviewRepository } from "../infrastructure/contentReviewAdapters.mjs";
import { createBrowserContentOpportunityRepository } from "../infrastructure/contentOpportunityAdapters.mjs";
import { createBrowserContentSignalRepository } from "../infrastructure/contentSignalAdapters.mjs";

export function indexSignalReviewOpportunities(newestFirst, inbox) {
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

  const bySignal = new Map();
  for (const opportunity of newestFirst) {
    const sources = sourcesByOpportunity.get(opportunity.opportunityId);
    // Today opens the whole opportunity. Only link it when every current draft binds to this thought.
    if (sources?.size !== 1) continue;
    const [sourceSignalId] = sources;
    if (sourceSignalId && opportunity.signalIds.includes(sourceSignalId) && !bySignal.has(sourceSignalId)) {
      bySignal.set(sourceSignalId, opportunity.opportunityId);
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
    recoverLocalDecisionStatus: true,
  });
}
