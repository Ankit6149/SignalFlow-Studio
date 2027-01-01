import { opportunityInputFingerprint } from "./contentOpportunities.mjs";
import { canSaveHostedSignal } from "./contentSignals.mjs";

export function canUseAssistantDraftSource(signal, opportunity) {
  return Boolean(signal && opportunity
    && signal.workspaceId === opportunity.workspaceId
    && opportunity.signalIds.length === 1 && opportunity.signalIds[0] === signal.signalId
    && ["manual", "github"].includes(signal.sourceType)
    && (signal.sourceType !== "github" || /^[a-f0-9]{40,64}$/i.test(signal.sourceRevision || ""))
    && ["new", "interpreted", "used"].includes(signal.status)
    && signal.summary && canSaveHostedSignal(signal.privacyClassification)
    && opportunity.status === "selected" && opportunity.recommendation === "post"
    && opportunity.freshnessState !== "expired"
    && opportunity.evaluationProvenance
    && ["strong", "medium"].includes(opportunity.evidenceReadiness.level));
}

export function assistantDraftSourceIsCurrent(revision, signal, opportunity) {
  const source = revision.assistantDraftProvenance;
  return !source || (canUseAssistantDraftSource(signal, opportunity)
    && revision.workspaceId === signal.workspaceId
    && source.opportunityId === opportunity.opportunityId
    && source.opportunityFingerprint === opportunity.inputFingerprint
    && source.opportunityUpdatedAt === opportunity.updatedAt
    && source.sourceSignalId === signal.signalId
    && source.sourceUpdatedAt === signal.updatedAt
    && source.sourceFingerprint === opportunityInputFingerprint(signal));
}

export function staleAssistantDraftSource() {
  const error = new Error("The source or selected opportunity changed. Open the current opportunity and review its evidence before using this draft.");
  error.code = "stale_assistant_draft_source";
  error.status = 409;
  return error;
}
