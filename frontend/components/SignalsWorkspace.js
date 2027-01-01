"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createBrowserContentSignalApplication } from "../lib/application/browserContentSignalApplication.mjs";
import { createBrowserContentOpportunityApplication } from "../lib/application/browserContentOpportunityApplication.mjs";
import { createBrowserGoldenPathAutopilotApplication } from "../lib/application/browserGoldenPathAutopilotApplication.mjs";
import { createBrowserTodayDecisionApplication, indexSignalDraftActions } from "../lib/application/browserTodayDecisionApplication.mjs";
import { createBrowserHostedSignalClient } from "../lib/infrastructure/browserHostedSignalClient.mjs";
import { createBrowserHostedContentOpportunityClient } from "../lib/infrastructure/browserHostedContentOpportunityClient.mjs";
import { CONTENT_SIGNAL_KINDS, canSaveHostedSignal } from "../lib/domain/contentSignals.mjs";
import { assertRemoteInferenceAllowed } from "../lib/inference/inferenceTasks.mjs";
import styles from "./SignalsWorkspace.module.css";
import WorkspaceShell from "./WorkspaceShell";
import OwnerSessionUnlockPanel, { checkOwnerSession } from "./OwnerSessionUnlockPanel";

const LOCAL_WORKSPACE_ID = "local-personal";
const SIGNAL_STORAGE_KEY = "signalflow_content_signals_v1";

const KIND_OPTIONS = [
  [CONTENT_SIGNAL_KINDS.THOUGHT, "Thought"],
  [CONTENT_SIGNAL_KINDS.FEATURE, "Feature"],
  [CONTENT_SIGNAL_KINDS.BUGFIX, "Bug fix"],
  [CONTENT_SIGNAL_KINDS.RELEASE, "Release"],
  [CONTENT_SIGNAL_KINDS.MILESTONE, "Milestone"],
  [CONTENT_SIGNAL_KINDS.LESSON, "Lesson"],
  [CONTENT_SIGNAL_KINDS.RESEARCH, "Research"],
  [CONTENT_SIGNAL_KINDS.LAUNCH, "Launch"],
  [CONTENT_SIGNAL_KINDS.PERSONAL_UPDATE, "Personal update"],
  [CONTENT_SIGNAL_KINDS.CAREER_UPDATE, "Career update"],
  [CONTENT_SIGNAL_KINDS.OPINION, "Opinion"],
  [CONTENT_SIGNAL_KINDS.QUESTION, "Question"],
  [CONTENT_SIGNAL_KINDS.EXTERNAL_TOPIC, "External topic"],
  [CONTENT_SIGNAL_KINDS.OTHER, "Other"],
];

const PRIVACY_OPTIONS = [
  ["workspace_private", "Private to this workspace"],
  ["device_private", "Device private"],
  ["restricted", "Restricted"],
  ["public", "Public-safe context"],
];

const PREPARE_STAGE_LABELS = {
  access: "Checking access…",
  evaluating: "Evaluating…",
  planning: "Planning…",
  writing: "Writing drafts…",
  checking: "Checking drafts…",
};

const STATUS_LABELS = {
  new: "New",
  interpreted: "Interpreted",
  used: "Used",
  ignored: "Ignored",
  snoozed: "Snoozed",
  archived: "Archived",
};

const SOURCE_LABELS = {
  manual: "Manual",
  github: "GitHub",
  browser: "Browser",
  file: "File",
  api: "API",
  mcp: "MCP",
  other: "Other",
};

const EXAMPLE_SIGNAL = "I spent an afternoon chasing a bug that turned out to be a stale cache, not the code I had just changed. What finally helped was writing down each cause I had ruled out instead of keeping it all in my head. Next time, I will keep that short ruled-out list from the start so I stop rechecking the same things.";

const DEFAULT_LIBRARY_FILTERS = Object.freeze({
  status: "active",
  project: "all",
  source: "all",
  kind: "all",
  date: "all",
});

function defaultForm() {
  return {
    thought: "",
    projectId: "",
    signalKind: CONTENT_SIGNAL_KINDS.THOUGHT,
    privacyClassification: "workspace_private",
    occurredAt: "",
    boundaryNote: "",
  };
}

function firstLineHeadline(value) {
  const normalized = String(value || "").trim();
  const firstLine = normalized.split("\n").map((line) => line.trim()).find(Boolean) || normalized;
  if (firstLine.length <= 220) return firstLine;
  return `${firstLine.slice(0, 217).trimEnd()}…`;
}

function toIso(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function formatDate(value) {
  if (!value) return "Just now";
  try {
    return new Intl.DateTimeFormat("en", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function titleCase(value) {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function reviewHref(opportunityId) {
  return opportunityId ? `/today?opportunity=${encodeURIComponent(opportunityId)}` : "/today";
}

function preparationNotice(result) {
  const { status, code, failures = [], records, explanation } = result;
  const opportunityId = records?.opportunityId;
  const plan = opportunityId ? `/plan?opportunity=${encodeURIComponent(opportunityId)}` : "/plan";
  const review = reviewHref(opportunityId);

  if (status === "ready_for_judgment") {
    return { text: "Your drafts are ready to review.", href: review, label: "Review drafts", pause: true };
  }
  const hasReviewedDrafts = status === "partial_failure" && result.reviewedCount > 0;
  const availableDrafts = hasReviewedDrafts ? { href: review, label: "Review available drafts" } : {};
  const codes = [code, ...failures.map((failure) => failure.code)];
  if (codes.includes("owner_access_unconfigured")) {
    return { text: "Drafting is unavailable here. This deployment needs owner access set up. Your thought is saved in this browser.", type: "error", ...availableDrafts };
  }
  if (codes.includes("owner_session_required")) {
    return { unlock: true, ...availableDrafts };
  }
  if (codes.includes("inference_route_unavailable")) {
    return { text: "Drafting needs a working model route. Ask the workspace owner to configure or restore one, then try again. Your thought is saved.", type: "error", ...availableDrafts };
  }
  if (status === "blocked_privacy" || codes.includes("inference_privacy_route_denied")) {
    return { text: "Your thought is saved and kept in this browser. Its privacy setting blocks hosted drafting. Keep it as a note or save a separate, shareable thought for a permitted model route.", type: "error", ...availableDrafts };
  }
  if (hasReviewedDrafts) {
    return { text: "Some drafts are ready. You can review them now or retry preparation for the remaining drafts.", ...availableDrafts };
  }
  if (status === "needs_voice") {
    return { text: "Save a Voice profile once so drafts can reflect how you write.", href: `/voice?returnTo=/signals&signal=${encodeURIComponent(records.signalId)}`, label: "Set up Voice", pause: true };
  }
  if (status === "needs_plan") {
    return { text: explanation, href: plan, label: "Continue in Plan", pause: true };
  }
  if (status === "not_worth_posting") {
    return { text: explanation || "SignalFlow recommends keeping this thought as a note." };
  }
  return {
    text: "Preparation could not finish. Your thought is saved and you can try again.",
    type: "error",
    ...(opportunityId ? { href: plan, label: "Open Plan" } : {}),
  };
}

function SignalProvenanceDetails({ signal }) {
  const eventRef = signal.externalEventRef || null;
  const hasSourceRefs = Boolean(
    signal.sourceConnectionId
    || signal.sourceRevision
    || eventRef
    || signal.sourceArtifactIds?.length
    || signal.assetIds?.length,
  );

  return (
    <details className={styles.provenanceDetails}>
      <summary>Source + assets{hasSourceRefs ? "" : " · no attached references"}</summary>
      <div className={styles.provenanceGrid}>
        <section>
          <span>Source</span>
          <strong>{SOURCE_LABELS[signal.sourceType] || titleCase(signal.sourceType)}</strong>
          <p>{signal.provenance?.ingestionMethod ? titleCase(signal.provenance.ingestionMethod) : "Canonical Signal record"}</p>
        </section>
        <section>
          <span>Captured</span>
          <strong>{formatDate(signal.provenance?.capturedAt || signal.observedAt)}</strong>
          {signal.provenance?.actorRef && <p className={styles.referenceValue}>{signal.provenance.actorRef}</p>}
        </section>
        {signal.sourceConnectionId && (
          <section>
            <span>Connection</span>
            <strong className={styles.referenceValue}>{signal.sourceConnectionId}</strong>
          </section>
        )}
        {signal.sourceRevision && (
          <section>
            <span>Source revision</span>
            <strong className={styles.referenceValue}>{signal.sourceRevision}</strong>
          </section>
        )}
        {eventRef && (
          <section>
            <span>External event</span>
            <strong>{titleCase(eventRef.provider)}</strong>
            <p className={styles.referenceValue}>{eventRef.eventId}</p>
            {eventRef.idempotencyKey && <p className={styles.referenceValue}>Idempotency · {eventRef.idempotencyKey}</p>}
          </section>
        )}
        {signal.sourceArtifactIds?.length > 0 && (
          <section>
            <span>Source artifacts · {signal.sourceArtifactIds.length}</span>
            <div className={styles.referenceList}>
              {signal.sourceArtifactIds.map((sourceArtifactId) => <code key={sourceArtifactId}>{sourceArtifactId}</code>)}
            </div>
          </section>
        )}
        {signal.assetIds?.length > 0 && (
          <section>
            <span>Attached assets · {signal.assetIds.length}</span>
            <div className={styles.referenceList}>
              {signal.assetIds.map((assetId) => <code key={assetId}>{assetId}</code>)}
            </div>
          </section>
        )}
      </div>
      {!hasSourceRefs && <p className={styles.provenanceEmpty}>This Signal has no connected source, artifact, event, or asset references attached.</p>}
    </details>
  );
}

export default function SignalsWorkspace() {
  const [form, setForm] = useState(defaultForm);
  const captureEdits = useRef(0);
  const hosted = useMemo(() => createBrowserHostedSignalClient(), []);
  const [shared, setShared] = useState(null);
  const [signals, setSignals] = useState([]);
  const [opportunities, setOpportunities] = useState([]);
  const [reviewInbox, setReviewInbox] = useState(null);
  const [libraryFilters, setLibraryFilters] = useState(DEFAULT_LIBRARY_FILTERS);
  const [busy, setBusy] = useState(false);
  const [ideaBusyId, setIdeaBusyId] = useState("");
  const [prepareBusyId, setPrepareBusyId] = useState("");
  const [prepareStage, setPrepareStage] = useState("");
  const [message, setMessage] = useState(null);
  const [notice, setNotice] = useState(null);
  const [focusSignalId, setFocusSignalId] = useState("");
  const focusedSignalRef = useRef(null);
  const nextActionRef = useRef(null);
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const editHeadlineRef = useRef(null);
  const thoughtInputRef = useRef(null);

  const application = useMemo(() => createBrowserContentSignalApplication({
    getStorage: () => window.localStorage,
    key: SIGNAL_STORAGE_KEY,
    workspaceId: LOCAL_WORKSPACE_ID,
    validateCanonicalReferences: true,
  }), []);

  const opportunityApplication = useMemo(() => createBrowserContentOpportunityApplication({
    getStorage: () => window.localStorage,
    signalKey: SIGNAL_STORAGE_KEY,
    workspaceId: LOCAL_WORKSPACE_ID,
  }), []);

  const autopilotApplication = useMemo(() => createBrowserGoldenPathAutopilotApplication({
    getStorage: () => window.localStorage,
    workspaceId: LOCAL_WORKSPACE_ID,
  }), []);

  const todayApplication = useMemo(() => createBrowserTodayDecisionApplication({
    getStorage: () => window.localStorage,
    signalKey: SIGNAL_STORAGE_KEY,
    workspaceId: LOCAL_WORKSPACE_ID,
  }), []);

  const reload = useCallback(async () => {
    try {
      const [nextSignals, nextOpportunities, inbox] = await Promise.all([
        application.listSignals({ includeArchived: true }),
        opportunityApplication.listRankedOpportunities({ includeRejected: true }),
        todayApplication.listInbox().catch(() => null),
      ]);
      setSignals(nextSignals);
      setOpportunities(nextOpportunities);
      setReviewInbox(inbox);
    } catch (error) {
      setMessage({ type: "error", text: error?.message || "Signals could not be loaded from this browser." });
    }
  }, [application, opportunityApplication, todayApplication]);

  useEffect(() => {
    reload();
  }, [reload]);

  const projectOptions = useMemo(() => Array.from(new Set(
    signals.map((signal) => signal.projectId).filter(Boolean),
  )).sort((left, right) => left.localeCompare(right)), [signals]);

  const sourceOptions = useMemo(() => Array.from(new Set(
    signals.map((signal) => signal.sourceType).filter(Boolean),
  )).sort((left, right) => left.localeCompare(right)), [signals]);

  const kindOptions = useMemo(() => Array.from(new Set(
    signals.map((signal) => signal.signalKind).filter(Boolean),
  )).sort((left, right) => left.localeCompare(right)), [signals]);

  const visibleSignals = useMemo(() => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    return signals.filter((signal) => {
      const { status, project, source, kind, date } = libraryFilters;
      if (status === "active" && !["new", "interpreted", "used"].includes(signal.status)) return false;
      if (status === "interpreted_used" && !["interpreted", "used"].includes(signal.status)) return false;
      if (!["all", "active", "interpreted_used"].includes(status) && signal.status !== status) return false;

      if (project === "unassigned" && signal.projectId) return false;
      if (!["all", "unassigned"].includes(project) && signal.projectId !== project) return false;
      if (source !== "all" && signal.sourceType !== source) return false;
      if (kind !== "all" && signal.signalKind !== kind) return false;

      if (date !== "all") {
        const observedAt = Date.parse(signal.observedAt || signal.createdAt || "");
        if (!Number.isFinite(observedAt)) return false;
        const age = Math.max(0, now - observedAt);
        if (date === "7d" && age > 7 * day) return false;
        if (date === "30d" && age > 30 * day) return false;
        if (date === "older" && age <= 30 * day) return false;
      }
      return true;
    });
  }, [libraryFilters, signals]);

  const { opportunityBySignalId, draftActionBySignalId } = useMemo(() => {
    const bySignal = new Map();
    const newestFirst = [...opportunities].sort((left, right) => (
      Date.parse(right.updatedAt || right.createdAt || "") - Date.parse(left.updatedAt || left.createdAt || "")
    ));
    for (const opportunity of newestFirst) {
      for (const signalId of opportunity.signalIds || []) {
        if (!bySignal.has(signalId)) bySignal.set(signalId, opportunity);
      }
    }
    return {
      opportunityBySignalId: bySignal,
      draftActionBySignalId: indexSignalDraftActions(newestFirst, reviewInbox),
    };
  }, [opportunities, reviewInbox]);

  useEffect(() => {
    const signalId = new URLSearchParams(window.location.search).get("signal");
    if (signalId) setFocusSignalId(signalId);
  }, []);

  useEffect(() => {
    if (focusedSignalRef.current) {
      focusedSignalRef.current.focus();
      setFocusSignalId("");
    }
  }, [focusSignalId, visibleSignals]);

  useEffect(() => {
    if (notice?.href && !notice.unlock && document.activeElement === document.body) {
      nextActionRef.current?.focus();
    }
  }, [notice]);

  useEffect(() => {
    if (!editingId) return;
    const headline = editHeadlineRef.current;
    headline?.focus({ preventScroll: true });
    headline?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [editingId]);

  function setLibraryFilter(key, value) {
    setLibraryFilters((current) => ({ ...current, [key]: value }));
  }

  function updateForm(key, value) {
    captureEdits.current += 1;
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  async function loadShared() {
    setBusy(true);
    setMessage(null);
    try {
      setShared(await hosted.listSignals());
    } catch (error) {
      setShared(null);
      setMessage({ type: "error", text: error.message, unlock: error.status === 401 });
    } finally {
      setBusy(false);
    }
  }

  async function openShared(signalId) {
    setBusy(true);
    setMessage(null);
    try {
      const unsavedMessage = { type: "error", text: "Save or clear your unsaved changes before leaving for Plan." };
      if (form.thought.trim() || form.projectId.trim() || form.boundaryNote.trim() || form.occurredAt || editingId) {
        setMessage(unsavedMessage);
        return;
      }
      const startedAtEdit = captureEdits.current;
      const opportunity = await createBrowserHostedContentOpportunityClient().evaluateSignal(signalId);
      if (opportunity.recommendation !== "post" || ["snoozed", "rejected", "expired"].includes(opportunity.status)) {
        setMessage({ type: "success", text: `Saved for later. ${opportunity.whyNow}` });
        return;
      }
      if (captureEdits.current !== startedAtEdit) {
        setMessage(unsavedMessage);
        return;
      }
      window.location.assign(`/plan?opportunity=${encodeURIComponent("hosted:" + opportunity.opportunityId)}`);
    } catch (error) {
      setMessage({ type: "error", text: error.message, unlock: error.status === 401 });
    } finally {
      setBusy(false);
    }
  }

  function useExampleSignal() {
    if (form.thought.trim()) return;
    updateForm("thought", EXAMPLE_SIGNAL);
    thoughtInputRef.current?.focus();
  }

  async function submitSignal(event) {
    event.preventDefault();
    const thought = form.thought.trim();
    if (!thought) {
      setMessage({ type: "error", text: "Write the thought, event, lesson, or topic you want SignalFlow to remember." });
      return;
    }

    setBusy(true);
    setMessage(null);
    try {
      const input = {
        headline: firstLineHeadline(thought),
        summary: thought,
        projectId: form.projectId.trim() || null,
        signalKind: form.signalKind,
        privacyClassification: form.privacyClassification,
        occurredAt: toIso(form.occurredAt),
        boundaryNote: form.boundaryNote.trim() || null,
      };
      if (event.nativeEvent.submitter?.value === "hosted") {
        const saved = await hosted.createManualSignal(input);
        setForm(current => current === form ? defaultForm() : current);
        setMessage({ type: "success", text: "Saved to your workspace. Open in Plan to find an angle or return to your drafts." });
        setShared(current => [saved, ...(current || [])]);
        const all = await hosted.listSignals().catch(() => null);
        if (all) setShared(all);
        else setMessage({ type: "success", text: "Thought saved. Refresh the workspace to see the full list." });
        return;
      }
      const saved = await application.createManualSignal(input);
      setForm(current => current === form ? defaultForm() : current);
      setLibraryFilters(DEFAULT_LIBRARY_FILTERS);
      setNotice({ signalId: saved.signalId, text: "Saved in this browser." });
      setFocusSignalId(saved.signalId);
      await reload();
    } catch (error) {
      setMessage({ type: "error", unlock: error.status === 401, text: error?.message || "The signal could not be saved." });
    } finally {
      setBusy(false);
    }
  }

  async function runAction(action, successText) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await reload();
      setMessage({ type: "success", text: successText });
      return true;
    } catch (error) {
      setMessage({ type: "error", text: error?.message || "The signal could not be updated." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function runDraftAction(signalId, action) {
    setBusy(true);
    setMessage(null);
    setNotice(null);
    try {
      const signal = await application.readSignal(signalId);
      if (!signal) throw new Error("This thought is no longer saved in this browser.");
      assertRemoteInferenceAllowed(signal.privacyClassification);
      const access = await checkOwnerSession().catch(() => "unavailable");
      if (access !== "ready") {
        const feedback = access === "unavailable"
          ? { text: "Could not check owner access. Your thought is saved. Try again in a moment.", type: "error" }
          : preparationNotice({ code: access === "locked" ? "owner_session_required" : "owner_access_unconfigured" });
        setNotice({ signalId, ...feedback });
        return;
      }
      await action();
    } catch (error) {
      setNotice({ signalId, ...preparationNotice({ code: error?.code }) });
    } finally {
      setPrepareBusyId("");
      setPrepareStage("");
      setIdeaBusyId("");
      setBusy(false);
    }
  }

  async function prepareForReview(signalId) {
    setPrepareBusyId(signalId);
    setPrepareStage("access");
    await runDraftAction(signalId, async () => {
      const result = await autopilotApplication.prepareSignal(signalId, {
        onStage: (stageEvent) => setPrepareStage(stageEvent.stage),
      });
      setNotice({ signalId, ...preparationNotice(result) });
      await reload();
    });
  }

  async function findIdeas(signalId) {
    setIdeaBusyId(signalId);
    await runDraftAction(signalId, async () => {
      const opportunity = await opportunityApplication.evaluateSignal(signalId);
      window.location.assign(`/plan?opportunity=${encodeURIComponent(opportunity.opportunityId)}`);
    });
  }

  function beginEdit(signal) {
    setEditingId(signal.signalId);
    setEditDraft({
      headline: signal.headline,
      summary: signal.summary,
      projectId: signal.projectId || "",
      signalKind: signal.signalKind,
      privacyClassification: signal.privacyClassification,
      boundaryNote: signal.boundaryNote || "",
    });
  }

  function finishEdit(signalId) {
    setEditingId(null);
    setEditDraft(null);
    setFocusSignalId(signalId);
  }

  async function saveEdit(signalId) {
    if (!editDraft?.headline?.trim()) {
      setMessage({ type: "error", text: "A signal needs a headline." });
      return;
    }
    const saved = await runAction(
      () => application.updateSignalMetadata(signalId, {
        headline: editDraft.headline.trim(),
        summary: editDraft.summary.trim(),
        projectId: editDraft.projectId.trim() || null,
        signalKind: editDraft.signalKind,
        privacyClassification: editDraft.privacyClassification,
        boundaryNote: editDraft.boundaryNote.trim() || null,
      }),
      "Signal details updated.",
    );
    if (!saved) return;
    if (notice?.signalId === signalId) setNotice(null);
    finishEdit(signalId);
  }

  async function snooze24Hours(signalId) {
    const until = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    await runAction(() => application.snoozeSignal(signalId, until), "Signal snoozed for 24 hours.");
  }

  return (
    <WorkspaceShell activeItem="signals" statusLabel={null}>
      <div className={styles.page}>
        <header className={styles.hero}>
          <h1>Capture a thought</h1>
          <p>Save a lesson or moment from your work. When you’re ready, prepare drafts for LinkedIn and X, then approve and copy the ones you want to post.</p>
        </header>

        {message && (
          <div className={`${styles.message} ${message.type === "error" ? styles.messageError : ""}`} role={message.type === "error" ? "alert" : "status"}>
            {message.text}
          </div>
        )}

        {message?.unlock && (
          <OwnerSessionUnlockPanel
            knownLocked
            title="Unlock your workspace"
            hint="Your unsaved thought stays in this form."
            description="Unlock, then retry the workspace action."
            onUnlocked={() => setMessage({ type: "success", text: "Workspace unlocked. Retry your action." })}
          />
        )}

        <section className={styles.captureCard} aria-label="Capture a thought">
          <form onSubmit={submitSignal} className={styles.form}>
            <div className={styles.cardHeading}>
              <label htmlFor="signal-thought">What happened?</label>
              <button type="button" className={styles.quietButton} onClick={useExampleSignal} disabled={busy || form.thought.trim().length > 0}>Use an example</button>
            </div>
            <textarea id="signal-thought" ref={thoughtInputRef} value={form.thought} onChange={(event) => updateForm("thought", event.target.value)} placeholder="I learned something worth sharing when…" rows={5} maxLength={12000} required />

            <details className={styles.options}>
              <summary>Privacy and optional details</summary>
              <div className={styles.fieldGrid}>
                <label><span>Kind</span><select value={form.signalKind} onChange={(event) => updateForm("signalKind", event.target.value)}>{KIND_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label><span>Project reference <em>optional</em></span><input value={form.projectId} onChange={(event) => updateForm("projectId", event.target.value)} placeholder="signalflow-studio" maxLength={240} /></label>
                <label><span>Privacy</span><select value={form.privacyClassification} onChange={(event) => updateForm("privacyClassification", event.target.value)}>{PRIVACY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label><span>When it happened <em>optional</em></span><input type="datetime-local" value={form.occurredAt} onChange={(event) => updateForm("occurredAt", event.target.value)} /></label>
              </div>

              <label className={styles.fullField}>
                <span>Boundary note <em>optional</em></span>
                <textarea value={form.boundaryNote} onChange={(event) => updateForm("boundaryNote", event.target.value)} placeholder="For example: do not mention the client name or expose private repository details." rows={3} maxLength={4000} />
              </label>
            </details>
            <div className={styles.formFooter}>
              <button type="submit" disabled={busy}>Save thought</button>
              <span>Saved in this browser. Drafting requires owner access and a configured model.</span>
              {canSaveHostedSignal(form.privacyClassification) && <>
                <button type="submit" value="hosted" disabled={busy}>Save to workspace</button>
                <span>Available on your other devices. This saves a new thought without running a model.</span>
              </>}
            </div>
          </form>
        </section>

        <section className={styles.librarySection} aria-labelledby="shared-thoughts">
          <div className={styles.libraryHeader}>
            <h2 id="shared-thoughts">Workspace thoughts</h2>
            <button className={styles.quietButton} type="button" disabled={busy} onClick={loadShared}>
              {shared ? "Refresh workspace" : "Load workspace"}
            </button>
          </div>
          {shared?.length === 0 && <p>No workspace thoughts yet.</p>}
          {shared?.length > 0 && <div className={styles.signalList}>
            {shared.map(signal => (
              <article key={signal.signalId} className={styles.signalCard}>
                <p className={styles.thoughtContext}>{signal.summary || signal.headline}</p>
                <div className={styles.signalActions}>
                  <button type="button" disabled={busy} onClick={() => openShared(signal.signalId)}>Open in Plan</button>
                  <span>Uses the workspace model if this thought has no saved evaluation.</span>
                </div>
              </article>
            ))}
          </div>}
        </section>

        <section className={styles.librarySection} aria-labelledby="saved-signals-title">
          <div className={styles.libraryHeader}>
            <h2 id="saved-signals-title">Saved thoughts</h2>
            {signals.length > 0 && <span>{visibleSignals.length} of {signals.length} shown</span>}
          </div>
          {signals.length > 0 && <details className={styles.options}>
            <summary>Filter saved thoughts</summary>
            <div className={styles.filterBar} aria-label="Signal history filters">
              <label className={styles.filterLabel}>
                <span>Status</span>
                <select value={libraryFilters.status} onChange={(event) => setLibraryFilter("status", event.target.value)}>
                  <option value="active">Active</option>
                  <option value="new">New</option>
                  <option value="interpreted_used">Interpreted / used</option>
                  <option value="snoozed">Snoozed</option>
                  <option value="ignored">Ignored</option>
                  <option value="archived">Archived</option>
                  <option value="all">All statuses</option>
                </select>
              </label>
              <label className={styles.filterLabel}>
                <span>Project</span>
                <select value={libraryFilters.project} onChange={(event) => setLibraryFilter("project", event.target.value)}>
                  <option value="all">All projects</option>
                  <option value="unassigned">No project</option>
                  {projectOptions.map((projectId) => <option key={projectId} value={projectId}>{projectId}</option>)}
                </select>
              </label>
              <label className={styles.filterLabel}>
                <span>Source</span>
                <select value={libraryFilters.source} onChange={(event) => setLibraryFilter("source", event.target.value)}>
                  <option value="all">All sources</option>
                  {sourceOptions.map((sourceType) => <option key={sourceType} value={sourceType}>{SOURCE_LABELS[sourceType] || titleCase(sourceType)}</option>)}
                </select>
              </label>
              <label className={styles.filterLabel}>
                <span>Kind</span>
                <select value={libraryFilters.kind} onChange={(event) => setLibraryFilter("kind", event.target.value)}>
                  <option value="all">All kinds</option>
                  {kindOptions.map((kind) => <option key={kind} value={kind}>{KIND_OPTIONS.find(([value]) => value === kind)?.[1] || titleCase(kind)}</option>)}
                </select>
              </label>
              <label className={styles.filterLabel}>
                <span>Observed</span>
                <select value={libraryFilters.date} onChange={(event) => setLibraryFilter("date", event.target.value)}>
                  <option value="all">Any date</option>
                  <option value="7d">Last 7 days</option>
                  <option value="30d">Last 30 days</option>
                  <option value="older">Older than 30 days</option>
                </select>
              </label>
              <button type="button" className={styles.resetFilters} onClick={() => setLibraryFilters(DEFAULT_LIBRARY_FILTERS)}>Reset</button>
            </div>
          </details>}

          {visibleSignals.length === 0 ? (
            <p className={styles.emptyState}>{signals.length ? "No saved thoughts match these filters." : "Your saved thoughts will appear here."}</p>
          ) : (
            <div className={styles.signalList}>
              {visibleSignals.map((signal) => {
                const isEditing = editingId === signal.signalId;
                const isActive = !["ignored", "archived", "snoozed"].includes(signal.status);
                const currentOpportunity = opportunityBySignalId.get(signal.signalId) || null;
                const feedback = notice?.signalId === signal.signalId ? notice : null;
                const draftAction = draftActionBySignalId.get(signal.signalId);
                const savedDraftAction = isActive && draftAction
                  ? { href: reviewHref(draftAction.opportunityId), label: draftAction.kind === "resume" ? "Resume drafts" : "Review drafts" }
                  : null;
                const nextAction = feedback?.href ? feedback : savedDraftAction;
                return (
                  <article className={styles.signalCard} key={signal.signalId} tabIndex={-1} ref={focusSignalId === signal.signalId ? focusedSignalRef : null}>
                    <div className={styles.signalMeta}>
                      <span className={styles.status}>{STATUS_LABELS[signal.status] || signal.status}</span>
                      <span>{signal.signalKind.replaceAll("_", " ")}</span>
                      <span>Source · {SOURCE_LABELS[signal.sourceType] || signal.sourceType}</span>
                      <span>{signal.privacyClassification.replaceAll("_", " ")}</span>
                      {signal.projectId && <span>Project · {signal.projectId}</span>}
                    </div>

                    {isEditing ? (
                      <div className={styles.editForm}>
                        <label><span>Headline</span><input ref={editHeadlineRef} value={editDraft.headline} onChange={(event) => setEditDraft((previous) => ({ ...previous, headline: event.target.value }))} maxLength={240} /></label>
                        <label><span>Context</span><textarea value={editDraft.summary} onChange={(event) => setEditDraft((previous) => ({ ...previous, summary: event.target.value }))} rows={5} maxLength={12000} /></label>
                        <div className={styles.fieldGrid}>
                          <label><span>Project</span><input value={editDraft.projectId} onChange={(event) => setEditDraft((previous) => ({ ...previous, projectId: event.target.value }))} maxLength={240} /></label>
                          <label><span>Kind</span><select value={editDraft.signalKind} onChange={(event) => setEditDraft((previous) => ({ ...previous, signalKind: event.target.value }))}>{KIND_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                          <label><span>Privacy</span><select value={editDraft.privacyClassification} onChange={(event) => setEditDraft((previous) => ({ ...previous, privacyClassification: event.target.value }))}>{PRIVACY_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                        </div>
                        <label><span>Boundary note</span><textarea value={editDraft.boundaryNote} onChange={(event) => setEditDraft((previous) => ({ ...previous, boundaryNote: event.target.value }))} rows={2} maxLength={4000} /></label>
                        <div className={styles.editActions}>
                          <button type="button" onClick={() => saveEdit(signal.signalId)} disabled={busy}>Save changes</button>
                          <button type="button" className={styles.quietButton} onClick={() => finishEdit(signal.signalId)} disabled={busy}>Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className={styles.signalCopy}>
                          <h3>{signal.headline}</h3>
                        </div>
                        <div className={styles.signalActions}>
                          {nextAction && <Link className={styles.primaryLink} ref={feedback?.href ? nextActionRef : undefined} href={nextAction.href}>{nextAction.label}</Link>}
                          {isActive && !feedback?.pause && !feedback?.unlock && draftAction?.kind !== "resume" && (
                            <button type="button" className={nextAction ? styles.quietButton : styles.ideaButton} onClick={() => prepareForReview(signal.signalId)} disabled={busy}>
                              {prepareBusyId === signal.signalId ? (PREPARE_STAGE_LABELS[prepareStage] || "Preparing…") : "Prepare for review"}
                            </button>
                          )}
                        </div>
                        {prepareBusyId === signal.signalId && <p className={styles.rowNotice} role="status">{PREPARE_STAGE_LABELS[prepareStage]}</p>}
                        {feedback?.text && <p className={styles.rowNotice} data-tone={feedback.type} role={feedback.type === "error" ? "alert" : "status"}>{feedback.text}</p>}
                        {feedback?.unlock && (
                          <OwnerSessionUnlockPanel
                            knownLocked
                            title="Unlock to prepare drafts"
                            description="Drafting uses the workspace model and needs owner access. Your thought is already saved."
                            onUnlocked={() => {
                              setNotice({ signalId: signal.signalId, text: "Workspace unlocked. You can prepare drafts now." });
                              setFocusSignalId(signal.signalId);
                            }}
                          />
                        )}
                        <details className={styles.options}>
                          <summary>Thought details and actions</summary>
                          {signal.summary && signal.summary !== signal.headline && <p className={styles.thoughtContext}>{signal.summary}</p>}
                          {signal.boundaryNote && <div className={styles.boundary}><strong>Boundary</strong><span>{signal.boundaryNote}</span></div>}
                          <div className={styles.opportunityRelationship} data-state={currentOpportunity ? currentOpportunity.status : "none"}>
                            <span>Opportunity relationship</span>
                            {currentOpportunity ? (
                              <>
                                <div>
                                  <strong>{currentOpportunity.title}</strong>
                                  <p>{titleCase(currentOpportunity.recommendation)} · {titleCase(currentOpportunity.status)} · score {Math.round(Number(currentOpportunity.score || 0))}</p>
                                </div>
                                <Link href={`/plan?opportunity=${encodeURIComponent(currentOpportunity.opportunityId)}`}>Open in Plan</Link>
                              </>
                            ) : (
                              <p>No opportunity has been evaluated from this Signal yet.</p>
                            )}
                          </div>
                          <SignalProvenanceDetails signal={signal} />
                          <div className={styles.signalFoot}>
                            <div>
                              <span>Observed {formatDate(signal.observedAt)}</span>
                              {signal.occurredAt && <span>Occurred {formatDate(signal.occurredAt)}</span>}
                              {signal.status === "snoozed" && signal.snoozedUntil && <span>Until {formatDate(signal.snoozedUntil)}</span>}
                              {(signal.sourceArtifactIds.length > 0 || signal.assetIds.length > 0) && <span>{signal.sourceArtifactIds.length} sources · {signal.assetIds.length} assets</span>}
                            </div>
                            <div className={styles.signalActions}>
                              {isActive && <button type="button" className={styles.quietButton} onClick={() => findIdeas(signal.signalId)} disabled={busy || feedback?.unlock}>{ideaBusyId === signal.signalId ? "Finding ideas…" : "Find ideas"}</button>}
                              <button type="button" onClick={() => beginEdit(signal)} disabled={busy} title="Edit this Signal's context and metadata">Add context</button>
                              {signal.status === "ignored" || signal.status === "archived" || signal.status === "snoozed" ? (
                                <button type="button" onClick={() => runAction(() => application.restoreSignal(signal.signalId), "Signal restored to active review.")} disabled={busy}>Restore</button>
                              ) : (
                                <>
                                  <button type="button" onClick={() => snooze24Hours(signal.signalId)} disabled={busy}>Snooze 24h</button>
                                  <button type="button" onClick={() => runAction(() => application.ignoreSignal(signal.signalId), "Signal ignored. It remains in history.")} disabled={busy}>Ignore</button>
                                </>
                              )}
                              {signal.status !== "archived" && <button type="button" className={styles.quietButton} onClick={() => runAction(() => application.archiveSignal(signal.signalId), "Signal archived. Its provenance is retained.")} disabled={busy}>Archive</button>}
                            </div>
                          </div>
                        </details>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </WorkspaceShell>
  );
}
