"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createBrowserTodayDecisionApplication } from "../lib/application/browserTodayDecisionApplication.mjs";
import { createBrowserPlatformReviewApplication } from "../lib/application/browserPlatformReviewApplication.mjs";
import { createBrowserPlatformChangeRequestApplication } from "../lib/application/browserPlatformChangeRequestApplication.mjs";
import { createBrowserPlatformGenerationApplication } from "../lib/application/browserPlatformGenerationApplication.mjs";
import { mergeTodayComingUp, mergeTodayDecisions, mergeTodayWorkState } from "../lib/application/todayDecisionSources.mjs";
import { createBrowserHostedTodayDecisionClient } from "../lib/infrastructure/browserHostedTodayDecisionClient.mjs";
import { createBrowserHostedPlatformReviewClient } from "../lib/infrastructure/browserHostedPlatformReviewClient.mjs";
import { createBrowserHostedChangeRequestClient } from "../lib/infrastructure/browserHostedChangeRequestClient.mjs";
import { createBrowserHostedExactMediaPreviewAdapter } from "../lib/infrastructure/browserHostedExactMediaPreviewAdapter.mjs";
import { createBrowserHostedGp2PreparationClient } from "../lib/infrastructure/browserHostedGp2PreparationClient.mjs";
import ExactMediaRevisionPreview from "./ExactMediaRevisionPreview";
import RevisionHistoryPanel from "./RevisionHistoryPanel";
import TodayOpportunityQueue from "./TodayOpportunityQueue";
import WorkspaceShell from "./WorkspaceShell";
import OwnerSessionUnlockPanel from "./OwnerSessionUnlockPanel";
import styles from "./TodayWorkspace.module.css";

const LOCAL_WORKSPACE_ID = "local-personal";
const MAX_CHANGE_REQUEST_LENGTH = 2000;

function titleCase(value) {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function destinationLabel(value) {
  return value === "x" ? "X" : "LinkedIn";
}

function originLabel(item) {
  if (item.revisionOrigin === "assistant_supplied") return "Assistant supplied";
  if (item.revisionOrigin === "edited") return "Owner edited";
  if (item.revisionOrigin === "ai_revised") return "AI revised";
  if (item.revisionOrigin === "media_rebound") return "Media updated";
  return "Generated";
}

function sourceLabel(item) {
  return item.origin === "hosted" ? "Workspace" : "This browser";
}

function hostedUnavailableText(error) {
  if (error?.status === 401 || error?.code === "owner_session_required") {
    return "Work from your connected sources is locked. Unlock above to see it — anything saved in this browser still works below.";
  }
  if (error?.code === "owner_access_unconfigured") {
    return "Connected sources are not set up on this deployment yet. Work saved in this browser still works below.";
  }
  return "Work from your connected sources could not load right now, so this list may be incomplete — Today will not claim all clear until it can check. Work saved in this browser still works below.";
}

function ReviewState({ item }) {
  return (
    <div className={styles.reviewState} aria-label="Quality checks">
      <span data-verdict={item.evidenceVerdict}>Evidence <strong>{titleCase(item.evidenceVerdict)}</strong></span>
      <span data-verdict={item.authenticityVerdict}>Authenticity <strong>{titleCase(item.authenticityVerdict)}</strong></span>
      {item.blockers > 0 && <span data-verdict="block">{item.blockers} blocker{item.blockers === 1 ? "" : "s"}</span>}
      {item.warnings > 0 && <span data-verdict="warn">{item.warnings} warning{item.warnings === 1 ? "" : "s"}</span>}
    </div>
  );
}

function RevisionPreview({ item }) {
  if (item.destination === "x" && item.format === "thread" && item.segments?.length) {
    return (
      <div className={styles.threadPreview}>
        {item.segments.map((segment, index) => <p key={`${item.platformVariantRevisionId}-${index}`}><span>{index + 1}</span>{segment}</p>)}
      </div>
    );
  }
  return <p className={styles.revisionCopy}>{item.content}</p>;
}

function canRetryWork(item) {
  return (item.stage === "generation_failed" && item.retryable)
    || (item.origin === "local" && item.stage === "generating")
    || (item.stage === "checks_pending" && Boolean(item.platformVariantRevisionId));
}

function TodayWorkStateSection({ items, label, description, tone, onRetry, busyId }) {
  if (!items.length) return null;
  return (
    <section className={styles.workStateSection} aria-label={label.toLowerCase()} data-priority={tone}>
      <div className={styles.queueHeader}>
        <div><span>{label}</span><p>{description}</p></div>
        <small>{items.length} item{items.length === 1 ? "" : "s"}</small>
      </div>
      <div className={styles.workStateList}>
        {items.map((item) => {
          const retrying = busyId === item.workId;
          return (
            <article className={styles.workStateCard} key={item.workId} data-stage={item.stage}>
              <div className={styles.workStateMeta}>
                <span>{destinationLabel(item.destination)}</span>
                <span>{sourceLabel(item)}</span>
                <span>{titleCase(item.variantStatus)}</span>
              </div>
              <div className={styles.workStateCopy}>
                <strong>{item.label}</strong>
                <p>{item.strategyTitle || item.opportunityTitle || "Editorial work"}</p>
                <small>{item.origin === "local" && item.stage === "generating"
                  ? "If drafting was interrupted, retry this destination. Reloading leaves saved drafts in place and does not restart generation."
                  : item.explanation}</small>
                {item.correlationId && <code>Recovery ref · {item.correlationId}</code>}
              </div>
              <div className={styles.workStateActions}>
                {canRetryWork(item) && (
                  <button type="button" onClick={() => onRetry?.(item)} disabled={Boolean(busyId)}>
                    {retrying ? "Retrying…" : item.stage === "checks_pending" ? "Retry checks" : "Retry destination"}
                  </button>
                )}
                {item.opportunityId && <Link href={`/plan?opportunity=${encodeURIComponent(item.opportunityId)}`}>Open Plan</Link>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function approvedText(destination) {
  return destination.segments?.length ? destination.segments.join("\n\n") : String(destination.content || "");
}

function matchesApprovedCopy(destination, { platformVariantId, platformVariantRevisionId, text }) {
  return destination.platformVariantId === platformVariantId
    && destination.platformVariantRevisionId === platformVariantRevisionId
    && approvedText(destination) === text;
}

function TodayComingUpSection({ items, onCopy, approvedRevisionId, verifiedManualCopy }) {
  const focusCopy = useCallback((button) => button?.focus(), []);
  const selectApprovedText = useCallback((input) => {
    input?.focus();
    input?.select();
  }, []);
  if (!items.length) return null;
  return (
    <section className={styles.comingUpSection} aria-labelledby="ready-to-copy-title">
      <div className={styles.queueHeader}>
        <div>
          <h2 id="ready-to-copy-title">Ready to copy</h2>
          <p>Copy an approved draft and paste it into LinkedIn or X yourself.</p>
        </div>
      </div>
      <div className={styles.comingUpList}>
        {items.map((item) => (
          <article className={styles.comingUpCard} key={item.comingUpId}>
            <div className={styles.comingUpCopy}>
              <h3>{item.strategyTitle || item.opportunityTitle || "Approved draft"}</h3>
              <div className={styles.comingUpDestinations}>
                {item.destinations.map((destination) => {
                  const manualCopy = verifiedManualCopy?.origin === item.origin && matchesApprovedCopy(destination, verifiedManualCopy);
                  const text = approvedText(destination);
                  const manualLabel = manualCopy ? "Hide approved text" : "View approved text";
                  return (
                    <div key={destination.platformVariantId}>
                      <span>{destinationLabel(destination.destination)} · Approved</span>
                      {text.trim() && (
                        <>
                          <button
                            type="button"
                            ref={approvedRevisionId === destination.platformVariantRevisionId ? focusCopy : undefined}
                            onClick={() => onCopy(item.origin, destination)}
                          >Copy {destinationLabel(destination.destination)} text</button>
                          <button
                            type="button"
                            className={styles.manualTextButton}
                            aria-expanded={manualCopy}
                            aria-label={`${manualLabel} for ${destinationLabel(destination.destination)}`}
                            onClick={() => onCopy(item.origin, destination, { manual: true })}
                          >{manualLabel}</button>
                          {manualCopy && (
                            <textarea
                              aria-label={`Approved ${destinationLabel(destination.destination)} text`}
                              readOnly
                              rows={5}
                              value={verifiedManualCopy.text}
                              ref={selectApprovedText}
                            />
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            {item.opportunityId && <Link className={styles.approvedPlanLink} href={`/plan?opportunity=${encodeURIComponent(item.opportunityId)}`}>Open Plan</Link>}
          </article>
        ))}
      </div>
    </section>
  );
}

function TodayExactMediaPreview({ item, onState, hostedPreviewAdapter }) {
  const handleState = useCallback((next) => onState(item.decisionId, next), [item.decisionId, onState]);
  return (
    <ExactMediaRevisionPreview
      mediaBindings={item.mediaBindings || []}
      onPreviewState={handleState}
      previewAdapter={item.origin === "hosted" ? hostedPreviewAdapter : null}
    />
  );
}

export default function TodayWorkspace() {
  const [localInbox, setLocalInbox] = useState(null);
  const [hostedInbox, setHostedInbox] = useState(null);
  const focusedOpportunity = useSearchParams().get("opportunity") || "";
  const [approvedRevisionId, setApprovedRevisionId] = useState("");
  const [verifiedManualCopy, setVerifiedManualCopy] = useState(null);
  const copyAttempt = useRef(null);
  const localLoad = useRef(0);
  const hostedLoad = useRef(0);
  const [retryNeedsOwner, setRetryNeedsOwner] = useState(false);
  const [localDecisionStatus, setLocalDecisionStatus] = useState("loading");
  const [hostedDecisionStatus, setHostedDecisionStatus] = useState("loading");
  const [hostedDecisionError, setHostedDecisionError] = useState(null);
  const [opportunityCount, setOpportunityCount] = useState(null);
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState(null);
  const [requestingId, setRequestingId] = useState("");
  const [changeRequest, setChangeRequest] = useState("");
  const [rejectingId, setRejectingId] = useState("");
  const [rejectNote, setRejectNote] = useState("");
  const [mediaPreviewStates, setMediaPreviewStates] = useState({});

  const todayApplication = useMemo(() => createBrowserTodayDecisionApplication({
    getStorage: () => window.localStorage,
    workspaceId: LOCAL_WORKSPACE_ID,
  }), []);
  const reviewApplication = useMemo(() => createBrowserPlatformReviewApplication({
    getStorage: () => window.localStorage,
    workspaceId: LOCAL_WORKSPACE_ID,
  }), []);
  const changeApplication = useMemo(() => createBrowserPlatformChangeRequestApplication({
    getStorage: () => window.localStorage,
    workspaceId: LOCAL_WORKSPACE_ID,
  }), []);
  const generationApplication = useMemo(() => createBrowserPlatformGenerationApplication({
    getStorage: () => window.localStorage,
    workspaceId: LOCAL_WORKSPACE_ID,
  }), []);
  const hostedTodayClient = useMemo(() => createBrowserHostedTodayDecisionClient(), []);
  const hostedReviewClient = useMemo(() => createBrowserHostedPlatformReviewClient(), []);
  const hostedChangeClient = useMemo(() => createBrowserHostedChangeRequestClient(), []);
  const hostedPreparationClient = useMemo(() => createBrowserHostedGp2PreparationClient(), []);
  const hostedPreviewAdapter = useMemo(() => createBrowserHostedExactMediaPreviewAdapter(), []);

  const handleMediaPreviewState = useCallback((decisionId, next) => {
    setMediaPreviewStates((current) => ({ ...current, [decisionId]: next }));
  }, []);

  const reloadLocal = useCallback(async () => {
    setVerifiedManualCopy((current) => current?.origin === "local" ? null : current);
    const load = ++localLoad.current;
    try {
      const inbox = await todayApplication.listInbox();
      if (load !== localLoad.current) return;
      setLocalInbox(inbox);
      setLocalDecisionStatus("ready");
    } catch (error) {
      if (load !== localLoad.current) return;
      setLocalInbox(null);
      setLocalDecisionStatus("error");
      setMessage({ type: "error", text: error?.message || "SignalFlow could not load saved drafts." });
    }
  }, [todayApplication]);

  const reloadHosted = useCallback(async () => {
    setVerifiedManualCopy((current) => current?.origin === "hosted" ? null : current);
    const load = ++hostedLoad.current;
    try {
      const inbox = await hostedTodayClient.listInbox();
      if (load !== hostedLoad.current) return;
      setHostedInbox(inbox);
      setHostedDecisionStatus("ready");
      setHostedDecisionError(null);
    } catch (error) {
      if (load !== hostedLoad.current) return;
      setHostedInbox(null);
      setHostedDecisionStatus("error");
      setHostedDecisionError(error);
    }
  }, [hostedTodayClient]);

  const reload = useCallback(async (origin) => {
    if (origin === "local") return reloadLocal();
    if (origin === "hosted") return reloadHosted();
    await Promise.allSettled([reloadLocal(), reloadHosted()]);
  }, [reloadLocal, reloadHosted]);

  useEffect(() => {
    void reload();
    function refreshLocal(event) {
      if (event.storageArea !== window.localStorage || (event.key !== null && !event.key.startsWith("signalflow_content_"))) return;
      if (copyAttempt.current?.origin === "local") copyAttempt.current = null;
      void reloadLocal();
    }
    window.addEventListener("storage", refreshLocal);
    return () => window.removeEventListener("storage", refreshLocal);
  }, [reload, reloadLocal]);

  const decisions = useMemo(() => mergeTodayDecisions({
    local: localInbox?.decisions,
    hosted: focusedOpportunity ? [] : hostedInbox?.decisions,
  }).filter((item) => !focusedOpportunity || (item.origin === "local" && item.opportunity?.opportunityId === focusedOpportunity)), [localInbox, hostedInbox, focusedOpportunity]);
  const workState = useMemo(() => mergeTodayWorkState({
    local: localInbox?.workState,
    hosted: focusedOpportunity ? [] : hostedInbox?.workState,
  }).filter((item) => !focusedOpportunity || (item.origin === "local" && item.opportunityId === focusedOpportunity)), [localInbox, hostedInbox, focusedOpportunity]);
  const comingUp = useMemo(() => mergeTodayComingUp({
    local: localInbox?.comingUp,
    hosted: focusedOpportunity ? [] : hostedInbox?.comingUp,
  }).filter((item) => !focusedOpportunity || (item.origin === "local" && item.opportunityId === focusedOpportunity)), [localInbox, hostedInbox, focusedOpportunity]);

  async function decide(item, action, successText) {
    setBusyId(item.decisionId);
    setMessage(null);
    try {
      await action();
      await reload(item.origin);
      setMessage({ type: "success", text: successText });
      return true;
    } catch (error) {
      await reload(item.origin);
      setMessage({
        type: "error",
        text: error?.code === "stale_revision_context"
          ? "A newer revision became current after this decision loaded. SignalFlow refreshed Today instead of applying your judgment to unseen content."
          : (error?.message || "SignalFlow could not save that decision."),
      });
      return false;
    } finally {
      setBusyId("");
    }
  }

  async function retryWork(item) {
    if (!canRetryWork(item)) return;
    setBusyId(item.workId);
    setMessage(null);
    setRetryNeedsOwner(false);
    try {
      if (item.origin === "hosted" && item.stage === "checks_pending") {
        await hostedReviewClient.reviewRevision(item.platformVariantId, item.platformVariantRevisionId, {
          expectedCurrentRevisionId: item.platformVariantRevisionId,
        });
      } else if (item.origin === "hosted") {
        await hostedPreparationClient.prepareContentPiece(item.contentPieceId);
      } else {
        const revisionId = item.stage === "checks_pending"
          ? item.platformVariantRevisionId
          : (await generationApplication.generateVariant(item.platformVariantId, item.stage === "generating" ? {
              expectedGenerationUpdatedAt: item.updatedAt,
            } : {
              expectedFailureUpdatedAt: item.updatedAt,
            })).platformVariantRevisionId;
        await reviewApplication.reviewRevision(item.platformVariantId, revisionId, {
          expectedCurrentRevisionId: revisionId,
        });
      }
      await reload(item.origin);
      setMessage({
        type: "success",
        text: `${destinationLabel(item.destination)} recovery ran against canonical state. Today has refreshed the exact current status; successful work on other destinations was left intact.`,
      });
    } catch (error) {
      if (error?.code === "owner_session_required" || error?.status === 401) setRetryNeedsOwner(true);
      await reload(item.origin);
      setMessage({
        type: "error",
        text: error?.message || `${destinationLabel(item.destination)} could not be retried safely.`,
      });
    } finally {
      setBusyId("");
    }
  }

  async function confirmApprovalForCopy(snapshot, attempt) {
    let errorText;
    try {
      const current = snapshot.origin === "hosted"
        ? (await hostedTodayClient.listInbox()).comingUp
        : await todayApplication.listComingUp();
      const stillApproved = current.some((item) => item.destinations.some((destination) => matchesApprovedCopy(destination, snapshot)));
      if (stillApproved) return attempt === copyAttempt.current;
      errorText = "This draft’s approval has changed. Review the current version before copying.";
    } catch {
      errorText = "SignalFlow couldn’t confirm the draft’s approval. Refresh and try again.";
    }
    if (attempt === copyAttempt.current) {
      await reload(snapshot.origin);
      if (attempt === copyAttempt.current) setMessage({ type: "error", text: errorText });
    }
    return false;
  }

  async function copyExactText(origin, source, { manual = false } = {}) {
    const attempt = { origin };
    copyAttempt.current = attempt;
    setApprovedRevisionId("");
    setVerifiedManualCopy(null);
    setMessage(null);
    if (manual && verifiedManualCopy?.origin === origin && matchesApprovedCopy(source, verifiedManualCopy)) return;
    const snapshot = {
      origin,
      platformVariantId: source.platformVariantId,
      platformVariantRevisionId: source.platformVariantRevisionId,
      text: approvedText(source),
    };
    if (!await confirmApprovalForCopy(snapshot, attempt)) return;
    if (manual) {
      setVerifiedManualCopy(snapshot);
      return;
    }

    try {
      await navigator.clipboard.writeText(snapshot.text);
      if (attempt === copyAttempt.current) setMessage({ type: "success", text: `Copied the approved ${destinationLabel(source.destination)} text.` });
    } catch {
      if (attempt === copyAttempt.current && await confirmApprovalForCopy(snapshot, attempt)) {
        setVerifiedManualCopy(snapshot);
        setMessage({ type: "error", text: "Clipboard access failed. Copy the selected approved text manually." });
      }
    }
  }

  async function approve(item) {
    const mediaState = mediaPreviewStates[item.decisionId];
    if (item.mediaBindings?.length && !mediaState?.ready) {
      setMessage({ type: "error", text: "SignalFlow cannot approve this media-bound revision until Today visibly resolves the exact AssetVersion attached to it." });
      return;
    }
    const action = item.origin === "hosted"
      ? () => hostedReviewClient.approveRevision(item.platformVariantId, item.platformVariantRevisionId, {
          expectedCurrentRevisionId: item.platformVariantRevisionId,
          expectedReviewId: item.platformVariantReviewId,
          visibleMedia: mediaState?.visibleMedia || [],
        })
      : () => reviewApplication.approveRevision(item.platformVariantId, item.platformVariantRevisionId, {
          expectedCurrentRevisionId: item.platformVariantRevisionId,
          expectedReviewId: item.platformVariantReviewId,
        });
    const approved = await decide(
      item,
      action,
      item.mediaBindings?.length
        ? `${destinationLabel(item.destination)} revision ${item.revisionNumber} is approved as this exact text + media combination.`
        : `${destinationLabel(item.destination)} approved. It’s ready to copy.`,
    );
    if (approved) setApprovedRevisionId(item.platformVariantRevisionId);
  }

  async function reject(event, item) {
    event.preventDefault();
    const action = item.origin === "hosted"
      ? () => hostedReviewClient.rejectRevision(item.platformVariantId, item.platformVariantRevisionId, {
          expectedCurrentRevisionId: item.platformVariantRevisionId,
          note: rejectNote.trim(),
        })
      : () => reviewApplication.rejectRevision(item.platformVariantId, item.platformVariantRevisionId, {
          expectedCurrentRevisionId: item.platformVariantRevisionId,
          note: rejectNote.trim(),
        });
    const saved = await decide(
      item,
      action,
      `${destinationLabel(item.destination)} revision ${item.revisionNumber} is rejected. Its text/media history is preserved.`,
    );
    if (saved) {
      setRejectingId("");
      setRejectNote("");
    }
  }

  async function requestChange(event, item) {
    event.preventDefault();
    const instruction = changeRequest.trim();
    if (!instruction) return;
    setBusyId(item.decisionId);
    setMessage(null);
    let revisionCreated = false;
    try {
      if (item.origin === "hosted") {
        const nextRevision = await hostedChangeClient.requestChange(item.platformVariantId, instruction, {
          expectedCurrentRevisionId: item.platformVariantRevisionId,
        });
        revisionCreated = true;
        await hostedReviewClient.reviewRevision(item.platformVariantId, nextRevision.platformVariantRevisionId, {
          expectedCurrentRevisionId: nextRevision.platformVariantRevisionId,
        });
      } else {
        const nextRevision = await changeApplication.requestChange(item.platformVariantId, instruction, {
          expectedCurrentRevisionId: item.platformVariantRevisionId,
        });
        revisionCreated = true;
        await reviewApplication.reviewRevision(item.platformVariantId, nextRevision.platformVariantRevisionId, {
          expectedCurrentRevisionId: nextRevision.platformVariantRevisionId,
        });
      }
      await reload(item.origin);
      setRequestingId("");
      setChangeRequest("");
      setMessage({ type: "success", text: "SignalFlow revised the exact draft, preserved its exact media binding, and re-ran evidence/authenticity checks. The new revision is ready for your judgment." });
    } catch (error) {
      await reload(item.origin);
      setMessage({
        type: "error",
        text: error?.code === "stale_revision_context"
          ? "A newer revision became current after this decision loaded. SignalFlow refreshed Today instead of changing unseen content."
          : revisionCreated
            ? `The new revision was saved, but its checks did not finish: ${error?.message || "review unavailable"}. It will not appear as approval-ready until checks complete.`
            : (error?.message || "SignalFlow could not apply that change request."),
      });
    } finally {
      setBusyId("");
    }
  }

  const attentionWork = workState.filter((item) => item.priority === "attention");
  const progressWork = workState.filter((item) => item.priority !== "attention");
  const inboxLoading = localDecisionStatus === "loading";
  const sourcesLoading = hostedDecisionStatus === "loading" || opportunityCount === null;
  const emptyDrafts = decisions.length === 0 && workState.length === 0 && comingUp.length === 0;
  const hostedLocked = hostedDecisionStatus === "error"
    && (hostedDecisionError?.status === 401 || hostedDecisionError?.code === "owner_session_required");
  const allClear = !focusedOpportunity && !inboxLoading && !sourcesLoading
    && localDecisionStatus === "ready"
    && hostedDecisionStatus === "ready"
    && emptyDrafts
    && opportunityCount === 0;
  const showCaptureStarter = !focusedOpportunity && !inboxLoading && !allClear
    && localDecisionStatus === "ready" && emptyDrafts && !sourcesLoading && (opportunityCount === 0 || opportunityCount === -1);

  return (
    <WorkspaceShell activeItem="today" statusLabel={null} showOwnerPanel={!focusedOpportunity && !retryNeedsOwner}>
      <div className={styles.page}>
        <header className={styles.heading}>
          <div>
            <h1>Review drafts</h1>
            <p>Approve the versions you want to use. Then copy the approved text to post yourself.</p>
          </div>
          <Link className={styles.planLink} href={focusedOpportunity ? "/today" : "/signals"}>{focusedOpportunity ? "All drafts" : "Capture a thought"}</Link>
        </header>

        {retryNeedsOwner && (
          <OwnerSessionUnlockPanel
            knownLocked
            title="Unlock to retry draft preparation"
            description="Draft generation and checks require owner access."
            onUnlocked={() => {
              setRetryNeedsOwner(false);
              setMessage({ type: "success", text: "Workspace unlocked. You can retry the draft now." });
              void reloadHosted();
            }}
          />
        )}

        {message && <div className={`${styles.message} ${styles[`message_${message.type}`] || ""}`} role={message.type === "error" ? "alert" : "status"}>{message.text}</div>}
        {hostedDecisionStatus === "error" && !hostedLocked && !focusedOpportunity && (
          <div className={`${styles.message} ${styles.message_error}`} role="alert">{hostedUnavailableText(hostedDecisionError)}</div>
        )}

        {inboxLoading && (
          <section className={styles.loading} aria-live="polite">Checking what needs your judgment…</section>
        )}

        {!inboxLoading && focusedOpportunity && emptyDrafts && localDecisionStatus === "ready" && (
          <p className={styles.message} role="status">There are no drafts for this thought yet. <Link href={`/plan?opportunity=${encodeURIComponent(focusedOpportunity)}`}>Open its plan</Link></p>
        )}

        {!inboxLoading && (
          <TodayWorkStateSection
            items={attentionWork}
            label="ATTENTION REQUIRED"
            description="Production could not safely advance these destination drafts. Nothing is approval-ready until the underlying failure is resolved."
            tone="attention"
            onRetry={retryWork}
            busyId={busyId}
          />
        )}

        {!inboxLoading && decisions.length > 0 && (
          <>
            {[
              {
                id: "attention",
                label: "Needs changes",
                description: "Resolve the issues below or reject the draft.",
                items: decisions.filter((item) => item.reviewVerdict === "block"),
                tone: "attention",
              },
              {
                id: "approval",
                label: "Awaiting approval",
                description: "Read each draft before approving it.",
                items: decisions.filter((item) => item.reviewVerdict !== "block"),
                tone: "approval",
              },
            ].filter((group) => group.items.length > 0).map((group) => (
              <section className={styles.queue} aria-label={group.label.toLowerCase()} data-priority={group.tone} key={group.id}>
                <div className={styles.queueHeader}>
                  <div><h2>{group.label}</h2><p>{group.description}</p></div>
                  <small>{group.items.length} decision{group.items.length === 1 ? "" : "s"}</small>
                </div>
                {group.items.map((item) => {
              const busy = busyId === item.decisionId;
              const blocked = item.reviewVerdict === "block";
              const isRequesting = requestingId === item.decisionId;
              const isRejecting = rejectingId === item.decisionId;
              const mediaApprovalBlocked = Boolean(item.mediaBindings?.length && !mediaPreviewStates[item.decisionId]?.ready);
              const destination = destinationLabel(item.destination);
              const approveLabel = blocked ? "Resolve blockers first" : mediaApprovalBlocked ? "Resolve exact media preview" : busy ? "Saving…" : item.mediaBindings?.length ? "Approve text + media" : "Approve";
              return (
                <article className={styles.decision} key={item.decisionId} data-recommended={item.recommendedAction}>
                  <div className={styles.decisionMeta}>
                    <div><span className={styles.destination}>{destination}</span><span>REVISION {item.revisionNumber}</span><span>{sourceLabel(item)}</span><span>{originLabel(item)}</span></div>
                    <ReviewState item={item} />
                  </div>

                  <h3 className={styles.draftTitle}>{item.strategy.title || item.strategy.selectedAngle.title}</h3>
                  <RevisionPreview item={item} />
                  <TodayExactMediaPreview item={item} onState={handleMediaPreviewState} hostedPreviewAdapter={hostedPreviewAdapter} />
                  {(blocked || item.warnings > 0) && <p className={styles.reviewNotice}>{item.why} See checks and source below.</p>}

                  {isRequesting ? (
                    <form className={styles.inlineForm} onSubmit={(event) => requestChange(event, item)}>
                      <label><span>WHAT SHOULD CHANGE?</span><textarea rows={3} maxLength={MAX_CHANGE_REQUEST_LENGTH} value={changeRequest} onChange={(event) => setChangeRequest(event.target.value)} placeholder="Make the opening less promotional, keep the architecture point, and shorten the ending." autoFocus /></label>
                      <div className={styles.formMeta}><small>SignalFlow will keep the destination, approved story plan, Voice snapshot, exact media binding and revision history, then re-run checks.</small><span>{changeRequest.length}/{MAX_CHANGE_REQUEST_LENGTH}</span></div>
                      <div className={styles.formActions}><button type="button" onClick={() => { setRequestingId(""); setChangeRequest(""); }} disabled={busy}>Cancel</button><button type="submit" className={styles.primaryAction} disabled={Boolean(busyId) || !changeRequest.trim()}>{busy ? "Revising + checking…" : "Request change"}</button></div>
                    </form>
                  ) : isRejecting ? (
                    <form className={styles.inlineForm} onSubmit={(event) => reject(event, item)}>
                      <label><span>REJECTION NOTE · OPTIONAL</span><input value={rejectNote} onChange={(event) => setRejectNote(event.target.value)} placeholder="Why this exact revision should not be used" /></label>
                      <div className={styles.formActions}><button type="button" onClick={() => { setRejectingId(""); setRejectNote(""); }} disabled={busy}>Cancel</button><button type="submit" disabled={Boolean(busyId)}>{busy ? "Rejecting…" : "Reject exact revision"}</button></div>
                    </form>
                  ) : (
                    <div className={styles.actions}>
                      <div className={styles.mainActions}>
                        <button type="button" className={blocked ? styles.secondaryAction : styles.primaryAction} aria-label={`${approveLabel} for ${destination}`} onClick={() => approve(item)} disabled={Boolean(busyId) || blocked || mediaApprovalBlocked}>{approveLabel}</button>
                        <button type="button" className={blocked ? styles.primaryAction : styles.secondaryAction} aria-label={`Request change for ${destination}`} onClick={() => { setRequestingId(item.decisionId); setChangeRequest(""); }} disabled={Boolean(busyId)}>Request change</button>
                        <button type="button" className={styles.quietAction} aria-label={`Reject for ${destination}`} onClick={() => { setRejectingId(item.decisionId); setRejectNote(""); }} disabled={Boolean(busyId)}>Reject</button>
                      </div>
                    </div>
                  )}

                  <details className={styles.details} open={blocked || undefined}>
                    <summary>Checks and source</summary>
                    <div className={styles.detailsGrid}>
                      <section><span>SOURCE</span><strong>{item.sourceSignal?.headline || "Signal"}</strong><p>{item.sourceSignal?.summary || "Canonical source context is preserved with the decision."}</p></section>
                      {item.opportunity && <section><span>OPPORTUNITY</span><strong>{item.opportunity.title} · {item.opportunity.score}/100</strong><p>{item.opportunity.whyNow}</p></section>}
                      <section><span>SELECTED ANGLE</span><strong>{item.strategy.selectedAngle.title}</strong><p>{item.strategy.selectedAngle.summary}</p></section>
                      <section><span>STRATEGY</span><strong>{item.strategy.coreIdea}</strong><p>{item.strategy.audienceTakeaway}</p></section>
                      <section><span>REVISION BINDING</span><strong>Strategy revision {item.strategy.strategyRevision}</strong><p>Voice snapshot {item.identityContextSnapshotId} · {sourceLabel(item)} · {originLabel(item)}{item.mediaBindings?.length ? ` · ${item.mediaBindings.length} exact media binding${item.mediaBindings.length === 1 ? "" : "s"}` : ""}</p></section>
                      <section><span>REVIEW</span><strong>{titleCase(item.reviewVerdict)}</strong><p>{item.evidenceSummary} {item.authenticitySummary}</p></section>
                      {item.origin === "hosted" && <section><span>HISTORY</span><strong>Durable hosted revisions</strong><p>Immutable hosted revision history remains server-side and is available from the full plan. Today only applies judgment to the exact current revision shown here.</p></section>}
                    </div>
                    {item.findings.length > 0 && <div className={styles.findings}><span>FINDINGS</span>{item.findings.map((finding, index) => <p key={`${finding.code}-${index}`} data-severity={finding.severity}><strong>{titleCase(finding.severity)}</strong>{finding.message}</p>)}</div>}
                    {item.origin !== "hosted" && (
                      <RevisionHistoryPanel
                        variantId={item.platformVariantId}
                        currentRevisionId={item.platformVariantRevisionId}
                        reviewId={item.platformVariantReviewId}
                        onChanged={reload}
                        onStatus={setMessage}
                        context="today"
                      />
                    )}
                    <div className={styles.detailLinks}>{item.opportunity?.opportunityId && <Link href={`/plan?opportunity=${encodeURIComponent(item.opportunity.opportunityId)}`}>Open full plan</Link>}</div>
                  </details>
                </article>
              );
                })}
              </section>
            ))}
          </>
        )}

        {!inboxLoading && <TodayComingUpSection items={comingUp} onCopy={copyExactText} approvedRevisionId={approvedRevisionId} verifiedManualCopy={verifiedManualCopy} />}

        {!focusedOpportunity && <TodayOpportunityQueue onStatus={setMessage} onCountChange={setOpportunityCount} />}

        {!inboxLoading && (
          <TodayWorkStateSection
            items={progressWork}
            label="IN PROGRESS"
            description="Persistent editorial production state that is not ready for your judgment yet. SignalFlow keeps it visible without turning it into a fake approval task."
            tone="progress"
            onRetry={retryWork}
            busyId={busyId}
          />
        )}

        {showCaptureStarter && (
          <section className={styles.empty}>
            <span>Start here</span>
            <h2>Capture your first Signal.</h2>
            <p>Write down one thing that happened in your work. SignalFlow will decide whether it is worth saying, draft it in your voice, and bring the exact text back here for your approval.</p>
            <div><Link href="/signals">Capture a Signal</Link><Link href="/voice">Set your voice</Link></div>
          </section>
        )}

        {!inboxLoading && allClear && (
          <section className={styles.empty}>
            <span>All clear</span>
            <h2>Nothing needs your judgment.</h2>
            <p>No ranked opportunity, production exception, or reviewed draft currently needs your decision. You can keep working instead of watching a dashboard.</p>
            <div><Link href="/signals">Capture a signal</Link><Link href="/plan">Open Plan</Link></div>
          </section>
        )}
      </div>
    </WorkspaceShell>
  );
}
