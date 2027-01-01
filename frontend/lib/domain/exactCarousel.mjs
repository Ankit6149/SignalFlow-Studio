import { canUseAssistantDraftSource } from "./assistantDraftSource.mjs";
import { opportunityInputFingerprint } from "./contentOpportunities.mjs";
import { isCarouselBinding } from "./platformVariantRevisions.mjs";

export function canUseExactCarouselSource(signal, opportunity, strategy) {
  if (!canUseAssistantDraftSource(signal, opportunity) || opportunity.projectContextSnapshotId
    || opportunity.inputFingerprint !== opportunityInputFingerprint(signal)
    || strategy?.selectedAngle?.angleId !== opportunity.selectedAngleId) return false;
  try {
    const planned = JSON.parse(strategy.inputFingerprint);
    return planned.opportunityId === opportunity.opportunityId
      && planned.opportunityFingerprint === opportunity.inputFingerprint;
  } catch {
    return false;
  }
}

export function exactCarouselSourceIsCurrent(revision, signal, opportunity, strategy) {
  return !revision.mediaBindings?.some(isCarouselBinding) || canUseExactCarouselSource(signal, opportunity, strategy);
}
