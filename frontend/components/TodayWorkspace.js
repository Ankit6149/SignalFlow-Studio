"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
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
  if (item.revisionOrigin === "edited") return "Owner edited";
  if (item.revisionOrigin === "ai_revised") return "AI revised";
  if (item.revisionOrigin === "media_rebound") return "Media updated";
  return "Generated";
}

function sourceLabel(item) {
  return item.origin === "hosted" ? "Connected source" : "Direct create";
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
                <small>{item.explanation}</small>
                {item.correlationId && <code>Recovery ref · {item.correlationId}</code>}
              </div>
              <div className={styles.workStateActions}>
                {item.stage === "generation_failed" && item.retryable && (
                  <button type="button" onClick={() => onRetry?.(item)} disabled={retrying}>
                    {retrying ? "Retrying…" : "Retry destination"}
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

function TodayComingUpSection({ items, onCopy }) {
  if (!items.length) return null;
  return (
    <section className={styles.comingUpSection} aria-label="coming up">
      <div className={styles.queueHeader}>
        <div>
          <span>Coming up</span>
          <p>Approved drafts, ready to post. Scheduling is not automated yet — copy the exact approved text and post it yourself.</p>
        </div>
        <small>{items.length} piece{items.length === 1 ? "" : "s"}</small>
      </div>
      <div className={styles.comingUpList}>
        {items.map((item) => (
          <article className={styles.comingUpCard} key={item.comingUpId}>
            <div className={styles.comingUpMeta}>
              <span>Approved</span>
              <span>Not scheduled</span>
              <span>{sourceLabel(item)}</span>
            </div>
            <div className={styles.comingUpCopy}>
              <strong>{item.strategyTitle || item.opportunityTitle || "Approved editorial piece"}</strong>
              <p>{item.canonicalIntent || item.purpose}</p>
              <div className={styles.comingUpDestinations}>
                {item.destinations.map((destination) => (
                  <span key={destination.platformVariantId}>{destinationLabel(destination.destination)} · exact revision approved{(destination.content || destination.segments?.length) ? <button type="button" onClick={() => onCopy?.(destination)}>Copy {destinationLabel(destination.destination)} text</button> : null}</span>
                ))}
              </div>
            </div>
            <Link href={`/plan?opportunity=${encodeURIComponent(item.opportunityId)}`}>Open Plan</Link>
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
  const [decisions, setDecisions] = useState([]);
  const [workState, setWorkState] = useState([]);
  const [comingUp, setComingUp] = useState([]);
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

  const reload = useCallback(async () => {
    const [localResult, hostedResult] = await Promise.allSettled([
      todayApplication.listInbox(),
      hostedTodayClient.listInbox(),
    ]);

    const local = localResult.status === "fulfilled" ? localResult.value.decisions : [];
    const hosted = hostedResult.status === "fulfilled" ? hostedResult.value.decisions : [];
    const localWork = localResult.status === "fulfilled" ? localResult.value.workState : [];
    const hostedWork = hostedResult.status === "fulfilled" ? hostedResult.value.workState : [];
    const localComingUp = localResult.status === "fulfilled" ? localResult.value.comingUp : [];
    const hostedComingUp = hostedResult.status === "fulfilled" ? hostedResult.value.comingUp : [];

    setLocalDecisionStatus(localResult.status === "fulfilled" ? "ready" : "error");
    setHostedDecisionStatus(hostedResult.status === "fulfilled" ? "ready" : "error");
    setHostedDecisionError(hostedResult.status === "rejected" ? hostedResult.reason : null);
    setDecisions(mergeTodayDecisions({ local, hosted }));
    setWorkState(mergeTodayWorkState({ local: localWork, hosted: hostedWork }));
    setComingUp(mergeTodayComingUp({ local: localComingUp, hosted: hostedComingUp }));

    if (localResult.status === "rejected") {
      setMessage({ type: "error", text: localResult.reason?.message || "SignalFlow could not reconstruct direct-create review decisions." });
    }
  }, [hostedTodayClient, todayApplication]);

  useEffect(() => { void reload(); }, [reload]);

  async function decide(item, action, successText) {
    setBusyId(item.decisionId);
    setMessage(null);
    try {
      await action();
      await reload();
      setMessage({ type: "success", text: successText });
      return true;
    } catch (error) {
      await reload();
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
    if (item?.stage !== "generation_failed" || item?.retryable !== true) return;
    setBusyId(item.workId);
    setMessage(null);
    try {
      if (item.origin === "hosted") {
        await hostedPreparationClient.prepareContentPiece(item.contentPieceId);
      } else {
        await generationApplication.generateVariant(item.platformVariantId);
      }
      await reload();
      setMessage({
        type: "success",
        text: `${destinationLabel(item.destination)} recovery ran against canonical state. Today has refreshed the exact current status; successful work on other destinations was left intact.`,
      });
    } catch (error) {
      await reload();
      setMessage({
        type: "error",
        text: error?.message || `${destinationLabel(item.destination)} could not be retried safely.`,
      });
    } finally {
      setBusyId("");
    }
  }

  async function copyExactText(source) {
    const text = source.segments?.length ? source.segments.join("\n\n") : String(source.content || "");
    if (!text.trim()) {
      setMessage({ type: "error", text: "There is no text to copy for this draft yet." });
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ type: "success", text: `Copied the exact ${destinationLabel(source.destination)} text. Paste it where you post — SignalFlow has not published it.` });
    } catch {
      setMessage({ type: "error", text: "Copy did not work in this browser. Select the draft text and copy it manually." });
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
          visibleMedia: mediaState?.visibleMedia || [],
        })
      : () => reviewApplication.approveRevision(item.platformVariantId, item.platformVariantRevisionId, {
          expectedCurrentRevisionId: item.platformVariantRevisionId,
        });
    await decide(
      item,
      action,
      item.mediaBindings?.length
        ? `${destinationLabel(item.destination)} revision ${item.revisionNumber} is approved as this exact text + media combination.`
        : `${destinationLabel(item.destination)} revision ${item.revisionNumber} is approved exactly. Find it under Coming up to copy and post it.`,
    );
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
        const visible = await reviewApplication.getReviewBundle(item.platformVariantId);
        if (visible.revision?.platformVariantRevisionId !== item.platformVariantRevisionId) {
          const error = new Error("A newer revision became current after this decision loaded.");
          error.code = "stale_revision_context";
          throw error;
        }
        await changeApplication.requestChange(item.platformVariantId, instruction);
        revisionCreated = true;
        await reviewApplication.reviewCurrentVariant(item.platformVariantId);
      }
      await reload();
      setRequestingId("");
      setChangeRequest("");
      setMessage({ type: "success", text: "SignalFlow revised the exact draft, preserved its exact media binding, and re-ran evidence/authenticity checks. The new revision is ready for your judgment." });
    } catch (error) {
      await reload();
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
  const inboxLoading = localDecisionStatus === "loading" || hostedDecisionStatus === "loading" || opportunityCount === null;
  const hostedLocked = hostedDecisionStatus === "error"
    && (hostedDecisionError?.status === 401 || hostedDecisionError?.code === "owner_session_required");
  const allClear = !inboxLoading
    && localDecisionStatus === "ready"
    && hostedDecisionStatus === "ready"
    && decisions.length === 0
    && workState.length === 0
    && opportunityCount === 0;
  const showCaptureStarter = !inboxLoading && !allClear
    && localDecisionStatus === "ready"
    && decisions.length === 0
    && workState.length === 0
    && (opportunityCount === 0 || (hostedLocked && opportunityCount < 0));

  return (
    <WorkspaceShell activeItem="today" statusLabel="Decision inbox, Personal Alpha" statusTone="ready">
      <main className={styles.page} id="workspace-content">
        <header className={styles.heading}>
          <div>
            <p className={styles.eyebrow}>Today</p>
            <h1>Only the decisions that need you.</h1>
            <p>SignalFlow keeps the working context, planning, revisions and checks underneath. This surface asks for the final judgment.</p>
          </div>
          <Link className={styles.planLink} href="/plan">Advanced planning</Link>
        </header>

        {message && <div className={`${styles.message} ${styles[`message_${message.type}`] || ""}`} role={message.type === "error" ? "alert" : "status"}>{message.text}</div>}
        {hostedDecisionStatus === "error" && !hostedLocked && (
          <div className={`${styles.message} ${styles.message_error}`} role="alert">{hostedUnavailableText(hostedDecisionError)}</div>
        )}

        {inboxLoading && (
          <section className={styles.loading} aria-live="polite">Checking what needs your judgment…</section>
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
                label: "ATTENTION REQUIRED",
                description: "These exact revisions have blocking evidence, authenticity, or boundary findings. Resolve or reject them before approval.",
                items: decisions.filter((item) => item.reviewVerdict === "block"),
                tone: "attention",
              },
              {
                id: "approval",
                label: "NEEDS APPROVAL",
                description: "Checks are complete. Your judgment is the remaining gate for these exact revisions.",
                items: decisions.filter((item) => item.reviewVerdict !== "block"),
                tone: "approval",
              },
            ].filter((group) => group.items.length > 0).map((group) => (
              <section className={styles.queue} aria-label={group.label.toLowerCase()} data-priority={group.tone} key={group.id}>
                <div className={styles.queueHeader}>
                  <div><span>{group.label}</span><p>{group.description}</p></div>
                  <small>{group.items.length} decision{group.items.length === 1 ? "" : "s"}</small>
                </div>
                {group.items.map((item) => {
              const busy = busyId === item.decisionId;
              const blocked = item.reviewVerdict === "block";
              const isRequesting = requestingId === item.decisionId;
              const isRejecting = rejectingId === item.decisionId;
              const mediaApprovalBlocked = Boolean(item.mediaBindings?.length && !mediaPreviewStates[item.decisionId]?.ready);
              return (
                <article className={styles.decision} key={item.decisionId} data-recommended={item.recommendedAction}>
                  <div className={styles.decisionMeta}>
                    <div><span className={styles.destination}>{destinationLabel(item.destination)}</span><span>REVISION {item.revisionNumber}</span><span>{sourceLabel(item)}</span><span>{originLabel(item)}</span></div>
                    <ReviewState item={item} />
                  </div>

                  <div className={styles.contextLine}>
                    <span>Why this needs you</span>
                    <p>{item.why}</p>
                  </div>

                  <div className={styles.storyContext}>
                    <small>{item.sourceSignal?.headline || item.opportunity?.title || "Saved Signal"}</small>
                    <strong>{item.strategy.title || item.strategy.selectedAngle.title}</strong>
                    <p>{item.strategy.audienceTakeaway}</p>
                  </div>

                  <RevisionPreview item={item} />
                  <TodayExactMediaPreview item={item} onState={handleMediaPreviewState} hostedPreviewAdapter={hostedPreviewAdapter} />

                  {isRequesting ? (
                    <form className={styles.inlineForm} onSubmit={(event) => requestChange(event, item)}>
                      <label><span>WHAT SHOULD CHANGE?</span><textarea rows={3} maxLength={MAX_CHANGE_REQUEST_LENGTH} value={changeRequest} onChange={(event) => setChangeRequest(event.target.value)} placeholder="Make the opening less promotional, keep the architecture point, and shorten the ending." autoFocus /></label>
                      <div className={styles.formMeta}><small>SignalFlow will keep the destination, approved story plan, Voice snapshot, exact media binding and revision history, then re-run checks.</small><span>{changeRequest.length}/{MAX_CHANGE_REQUEST_LENGTH}</span></div>
                      <div className={styles.formActions}><button type="button" onClick={() => { setRequestingId(""); setChangeRequest(""); }} disabled={busy}>Cancel</button><button type="submit" className={styles.primaryAction} disabled={busy || !changeRequest.trim()}>{busy ? "Revising + checking…" : "Request change"}</button></div>
                    </form>
                  ) : isRejecting ? (
                    <form className={styles.inlineForm} onSubmit={(event) => reject(event, item)}>
                      <label><span>REJECTION NOTE · OPTIONAL</span><input value={rejectNote} onChange={(event) => setRejectNote(event.target.value)} placeholder="Why this exact revision should not be used" /></label>
                      <div className={styles.formActions}><button type="button" onClick={() => { setRejectingId(""); setRejectNote(""); }} disabled={busy}>Cancel</button><button type="submit" disabled={busy}>{busy ? "Rejecting…" : "Reject exact revision"}</button></div>
                    </form>
                  ) : (
                    <div className={styles.actions}>
                      <div className={styles.mainActions}>
                        <button type="button" className={blocked ? styles.secondaryAction : styles.primaryAction} onClick={() => approve(item)} disabled={busy || blocked || mediaApprovalBlocked}>{blocked ? "Resolve blockers first" : mediaApprovalBlocked ? "Resolve exact media preview" : busy ? "Saving…" : item.mediaBindings?.length ? "Approve text + media" : "Approve"}</button>
                        <button type="button" className={blocked ? styles.primaryAction : styles.secondaryAction} onClick={() => { setRequestingId(item.decisionId); setChangeRequest(""); }} disabled={busy}>Request change</button>
                        <button type="button" className={styles.quietAction} onClick={() => { setRejectingId(item.decisionId); setRejectNote(""); }} disabled={busy}>Reject</button>
                        <button type="button" className={styles.quietAction} onClick={() => copyExactText(item)} disabled={busy}>Copy text</button>
                      </div>
                    </div>
                  )}

                  <details className={styles.details}>
                    <summary>Details</summary>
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

        <TodayOpportunityQueue onStatus={setMessage} onCountChange={setOpportunityCount} />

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

        {!inboxLoading && <TodayComingUpSection items={comingUp} onCopy={copyExactText} />}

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
      </main>
    </WorkspaceShell>
  );
}
