"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createBrowserPlatformReviewApplication } from "../lib/application/browserPlatformReviewApplication.mjs";
import styles from "./RevisionHistoryPanel.module.css";

const LOCAL_WORKSPACE_ID = "local-personal";

function titleCase(value) {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function originLabel(revision) {
  if (revision?.editProvenance?.restoredFromRevisionId) return "Restored";
  if (revision?.origin === "edited") return "Owner edit";
  if (revision?.origin === "ai_revised") return "AI change";
  if (revision?.origin === "generated" && revision?.revisionNumber > 1) return "Regenerated";
  return "Generated";
}

function revisionText(revision) {
  if (!revision) return "";
  if (revision.format === "thread") return (revision.segments || []).join("\n\n");
  return revision.content || "";
}

function decisionLabel(entry) {
  if (entry?.approvalValid) return "Approved";
  if (entry?.decision?.decision === "rejected") return "Rejected";
  if (entry?.decision?.decision === "approved") return "Previously approved";
  if (entry?.review?.overallVerdict) return `Reviewed · ${titleCase(entry.review.overallVerdict)}`;
  return "Not reviewed";
}

function decisionState(entry) {
  if (entry?.approvalValid) return "approved";
  if (entry?.decision?.decision === "rejected") return "rejected";
  return entry?.review?.overallVerdict || "pending";
}

function displayTime(value) {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return "Unknown time";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(parsed));
}

function reviewFindings(review) {
  if (!review) return [];
  return [
    ...(review.boundaryPrecheck?.blocked || []),
    ...(review.boundaryPrecheck?.warnings || []),
    ...(review.evidence?.findings || []),
    ...(review.authenticity?.findings || []),
  ];
}

function revisionLabel(history, revisionId, fallbackLength = 10) {
  if (!revisionId) return null;
  const entry = history.find((item) => item.revision.platformVariantRevisionId === revisionId);
  return entry ? `r${entry.revision.revisionNumber}` : revisionId.slice(-fallbackLength);
}

export default function RevisionHistoryPanel({ variantId, currentRevisionId, reviewId, decisionId, onChanged, onStatus = null, context = "plan" }) {
  const [history, setHistory] = useState([]);
  const [selectedId, setSelectedId] = useState(currentRevisionId || "");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState(null);
  const previousRevisionId = useRef(currentRevisionId);
  const readSequence = useRef(0);

  const application = useMemo(() => createBrowserPlatformReviewApplication({
    getStorage: () => window.localStorage,
    workspaceId: LOCAL_WORKSPACE_ID,
  }), []);

  const publishStatus = useCallback((status) => {
    setMessage(status);
    onStatus?.(status);
  }, [onStatus]);

  const reload = useCallback(async ({ preserveSelection = true } = {}) => {
    if (!variantId) return;
    const sequence = ++readSequence.current;
    try {
      const next = await application.getRevisionHistory(variantId);
      if (sequence !== readSequence.current) return;
      setHistory(next);
      setSelectedId((current) => {
        if (preserveSelection && next.some((entry) => entry.revision.platformVariantRevisionId === current)) return current;
        return next.find((entry) => entry.isCurrent)?.revision.platformVariantRevisionId || next[0]?.revision.platformVariantRevisionId || "";
      });
    } catch (error) {
      if (sequence === readSequence.current) {
        publishStatus({ type: "error", text: error?.message || "SignalFlow could not load revision history." });
      }
    }
  }, [application, publishStatus, variantId]);

  useEffect(() => {
    const preserveSelection = previousRevisionId.current === currentRevisionId;
    previousRevisionId.current = currentRevisionId;
    reload({ preserveSelection });
    return () => { readSequence.current += 1; };
  }, [currentRevisionId, decisionId, reload, reviewId]);

  const selected = history.find((entry) => entry.revision.platformVariantRevisionId === selectedId) || null;
  const current = history.find((entry) => entry.isCurrent) || null;
  const selectedIsCurrent = Boolean(selected?.isCurrent);
  const findings = reviewFindings(selected?.review);
  const blocked = selected?.review?.overallVerdict === "block";
  const parentLabel = revisionLabel(history, selected?.revision.parentRevisionId);
  const restoredFromLabel = revisionLabel(history, selected?.revision.editProvenance?.restoredFromRevisionId, 12);

  async function run(key, operation, successText) {
    setBusy(key);
    publishStatus(null);
    try {
      const result = await operation();
      await onChanged?.();
      await reload({ preserveSelection: key !== "restore" });
      publishStatus({ type: "success", text: successText });
      return result;
    } catch (error) {
      const text = error?.code === "stale_revision_context"
        ? "A newer revision became current after this history view loaded. SignalFlow refreshed the state instead of applying a judgment to unseen content."
        : (error?.message || "SignalFlow could not update this revision judgment.");
      publishStatus({ type: "error", text });
      await onChanged?.();
      await reload({ preserveSelection: false });
      return null;
    } finally {
      setBusy("");
    }
  }

  async function runChecks() {
    if (!selected || !currentRevisionId) return;
    await run(
      "review",
      () => application.reviewRevision(variantId, selected.revision.platformVariantRevisionId, {
        expectedCurrentRevisionId: currentRevisionId,
        refresh: Boolean(selected.review),
      }),
      `Checks are pinned to historical revision ${selected.revision.revisionNumber}.`,
    );
  }

  async function approveHistorical() {
    if (!selected || !currentRevisionId) return;
    await run(
      "approve",
      () => application.approveRevision(variantId, selected.revision.platformVariantRevisionId, {
        expectedCurrentRevisionId: currentRevisionId,
        expectedReviewId: selected.review.platformVariantReviewId,
        note: "Approved from revision history.",
      }),
      `Revision ${selected.revision.revisionNumber} is explicitly approved. The newer current working revision was not silently replaced.`,
    );
  }

  async function rejectHistorical() {
    if (!selected || !currentRevisionId) return;
    await run(
      "reject",
      () => application.rejectRevision(variantId, selected.revision.platformVariantRevisionId, {
        expectedCurrentRevisionId: currentRevisionId,
        note: "Rejected from revision history.",
      }),
      `Revision ${selected.revision.revisionNumber} is explicitly rejected. Its immutable content remains in history.`,
    );
  }

  async function restoreHistorical() {
    if (!selected || !currentRevisionId) return;
    const sourceRevisionNumber = selected.revision.revisionNumber;
    await run(
      "restore",
      async () => {
        const restored = await application.restoreRevision(variantId, selected.revision.platformVariantRevisionId, {
          expectedCurrentRevisionId: currentRevisionId,
        });
        if (context === "today") {
          try {
            await application.reviewRevision(variantId, restored.platformVariantRevisionId, {
              expectedCurrentRevisionId: restored.platformVariantRevisionId,
            });
          } catch (error) {
            const reviewError = new Error(`Revision ${sourceRevisionNumber} was restored as the new current revision, but its evidence/authenticity checks did not finish: ${error?.message || "review unavailable"}. Open Plan or retry checks before approval.`);
            reviewError.code = "restored_review_failed";
            throw reviewError;
          }
        }
        return restored;
      },
      context === "today"
        ? `Revision ${sourceRevisionNumber} was restored as a new immutable current child and re-checked. It remains in Today for your judgment.`
        : `Revision ${sourceRevisionNumber} was restored as a new immutable current child. Run checks on the new revision before approval.`,
    );
  }

  if (!history.length) return null;

  return (
    <details className={styles.history} data-context={context}>
      <summary>
        <span>Revision history</span>
        <small>{history.length} saved revision{history.length === 1 ? "" : "s"}</small>
      </summary>

      <div className={styles.body}>
        {message && <div className={`${styles.message} ${styles[`message_${message.type}`] || ""}`} role="status">{message.text}</div>}

        <div className={styles.rail} aria-label="Immutable revisions">
          {history.map((entry) => (
            <button
              type="button"
              className={styles.revisionButton}
              data-selected={entry.revision.platformVariantRevisionId === selectedId}
              data-current={entry.isCurrent}
              aria-pressed={entry.revision.platformVariantRevisionId === selectedId}
              aria-current={entry.isCurrent ? "true" : undefined}
              key={entry.revision.platformVariantRevisionId}
              onClick={() => { setSelectedId(entry.revision.platformVariantRevisionId); publishStatus(null); }}
            >
              <span>r{entry.revision.revisionNumber}</span>
              <strong>{entry.isCurrent ? "Current" : originLabel(entry.revision)}</strong>
              <small>{decisionLabel(entry)}</small>
            </button>
          ))}
        </div>

        {selected && current && (
          <div className={styles.selection}>
            <header className={styles.selectionHeader}>
              <div>
                <span>{selectedIsCurrent ? "CURRENT WORKING REVISION" : "SELECTED HISTORICAL REVISION"}</span>
                <strong>Revision {selected.revision.revisionNumber} · {originLabel(selected.revision)}</strong>
                <p>{displayTime(selected.revision.createdAt)}{parentLabel ? ` · child of ${parentLabel}` : ""}</p>
              </div>
              <div className={styles.state} data-state={decisionState(selected)}>{decisionLabel(selected)}</div>
            </header>

            {selected.revision.changeRequest && (
              <p className={styles.restoreNote}>AI change request: “{selected.revision.changeRequest}”</p>
            )}
            {restoredFromLabel && (
              <p className={styles.restoreNote}>Restored from immutable revision {restoredFromLabel}; the intervening revisions were not overwritten.</p>
            )}
            {!selected.planningCurrent && (
              <p className={styles.staleNote}>This revision belongs to an older campaign-plan revision. It remains inspectable, but SignalFlow will not newly review, judge, or restore it into the current story contract.</p>
            )}

            {!selectedIsCurrent && (
              <div className={styles.compare} aria-label="Current and selected revision comparison">
                <section><span>CURRENT · r{current.revision.revisionNumber}</span><p>{revisionText(current.revision)}</p></section>
                <section><span>SELECTED · r{selected.revision.revisionNumber}</span><p>{revisionText(selected.revision)}</p></section>
              </div>
            )}

            <div className={styles.reviewSummary}>
              <div><span>Evidence</span><strong>{selected.review ? titleCase(selected.review.evidence.verdict) : "Not reviewed"}</strong><p>{selected.review?.evidence.summary || "No evidence critic result is pinned to this exact revision."}</p></div>
              <div><span>Authenticity</span><strong>{selected.review ? titleCase(selected.review.authenticity.verdict) : "Not reviewed"}</strong><p>{selected.review?.authenticity.summary || "No authenticity critic result is pinned to this exact revision."}</p></div>
            </div>

            {findings.length > 0 && (
              <details className={styles.findings}>
                <summary>{findings.length} review finding{findings.length === 1 ? "" : "s"}</summary>
                {findings.map((finding, index) => <p key={`${finding.code}-${index}`} data-severity={finding.severity}><strong>{titleCase(finding.severity)}</strong>{finding.message}</p>)}
              </details>
            )}

            {!selectedIsCurrent && selected.planningCurrent && (
              <div className={styles.actions}>
                <button type="button" onClick={runChecks} disabled={Boolean(busy)}>{busy === "review" ? "Checking…" : selected.review ? "Re-run exact checks" : "Run exact checks"}</button>
                {!selected.approvalValid && selected.decision?.decision !== "rejected" && (
                  <button type="button" className={styles.approve} onClick={approveHistorical} disabled={Boolean(busy) || !selected.review || blocked}>{blocked ? "Blocked" : busy === "approve" ? "Approving…" : "Approve selected"}</button>
                )}
                {!selected.approvalValid && selected.decision?.decision !== "rejected" && <button type="button" onClick={rejectHistorical} disabled={Boolean(busy)}>{busy === "reject" ? "Rejecting…" : "Reject selected"}</button>}
                <button type="button" className={styles.restore} onClick={restoreHistorical} disabled={Boolean(busy)}>{busy === "restore" ? (context === "today" ? "Restoring + checking…" : "Restoring…") : "Restore as new current"}</button>
              </div>
            )}

            {selectedIsCurrent && <p className={styles.currentNote}>Current-revision editing, change requests, regeneration and final approval remain in the primary review controls above. History never silently changes the active draft.</p>}
          </div>
        )}
      </div>
    </details>
  );
}
