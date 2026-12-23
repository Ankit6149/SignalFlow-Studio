"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createBrowserIdentityApplication } from "../lib/application/browserIdentityApplication.mjs";
import { createBrowserStyleMemoryApplication } from "../lib/application/browserStyleMemoryApplication.mjs";
import WorkspaceShell from "./WorkspaceShell";
import styles from "./VoiceWorkspace.module.css";

const LOCAL_WORKSPACE_ID = "local-personal";
const LOCAL_USER_ID = "owner";

function lines(value) {
  return Array.isArray(value) ? value.join("\n") : "";
}

function defaultForm() {
  return {
    primaryTopics: "",
    expertise: "",
    interests: "",
    backgroundContext: "",
    desiredAudienceImpressions: "",
    qualitiesToSignal: "",
    qualitiesToAvoid: "",
    dislikes: "generic launch language\nforced engagement questions\nclaims that sound more certain than the evidence",
    writingPrinciples: "specific over impressive\nexplain the reason or trade-off when it matters\nkeep the same person across platforms",
    blockedPhrases: "",
    customBoundaryRules: "never invent metrics, customer claims, or personal vulnerability",
    approvedExamples: "",
    technicalDepth: "balanced",
    vulnerabilityPreference: "selective",
    emojiPolicy: "rare",
    linkedinRules: "Use enough context to make the reasoning clear.\nPrefer reflection, decision, or lesson over launch hype.",
    xRules: "Get to the observation quickly without becoming cryptic.\nUse a thread only when the idea cannot stay coherent in one post.",
  };
}

function formFromProfile(bundle) {
  if (!bundle?.identity && !bundle?.voice && !bundle?.perception && !bundle?.boundary) return defaultForm();
  return {
    ...defaultForm(),
    primaryTopics: lines(bundle.identity?.primaryTopics),
    expertise: lines(bundle.identity?.expertise),
    interests: lines(bundle.identity?.interests),
    backgroundContext: bundle.identity?.backgroundContext || "",
    desiredAudienceImpressions: lines(bundle.perception?.desiredAudienceImpressions),
    qualitiesToSignal: lines(bundle.perception?.qualitiesToSignal),
    qualitiesToAvoid: lines(bundle.perception?.qualitiesToAvoid),
    dislikes: lines(bundle.voice?.dislikes),
    writingPrinciples: lines(bundle.voice?.writingPrinciples),
    blockedPhrases: lines(bundle.boundary?.blockedPhrases),
    customBoundaryRules: (bundle.boundary?.customRules || []).map((item) => item.rule).join("\n"),
    approvedExamples: lines(bundle.voice?.approvedExamples),
    technicalDepth: bundle.identity?.technicalDepth || "balanced",
    vulnerabilityPreference: bundle.identity?.vulnerabilityPreference || "selective",
    emojiPolicy: bundle.voice?.emojiPolicy || "rare",
    linkedinRules: lines(bundle.platformExpressions?.linkedin?.expressionRules),
    xRules: lines(bundle.platformExpressions?.x?.expressionRules),
  };
}

function versionLabel(record) {
  return record ? `v${record.version}` : "Not set";
}

function scopeLabel(scope = {}) {
  if (scope.type === "platform") return scope.platform === "x" ? "X" : "LinkedIn";
  if (scope.type === "project") return "Project";
  return "Global";
}

function statusLabel(status) {
  if (status === "user_confirmed") return "Confirmed";
  if (status === "active") return "Active";
  if (status === "rejected") return "Rejected";
  if (status === "superseded") return "Superseded";
  return "Candidate";
}

function compactRefs(values) {
  return (Array.isArray(values) ? values : []).slice(0, 4);
}

function shortRef(value) {
  const normalized = String(value || "");
  return normalized.length <= 22 ? normalized : `…${normalized.slice(-18)}`;
}

export default function VoiceWorkspace() {
  const [form, setForm] = useState(defaultForm);
  const [profile, setProfile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [snapshot, setSnapshot] = useState(null);
  const [snapshotPlatform, setSnapshotPlatform] = useState("linkedin");
  const [hypotheses, setHypotheses] = useState([]);
  const [memoryBusyId, setMemoryBusyId] = useState(null);
  const [editingMemoryId, setEditingMemoryId] = useState(null);
  const [editingMemoryText, setEditingMemoryText] = useState("");
  const params = useSearchParams();
  const target = params.get("returnTo") || "";
  const returnTo = ["/signals", "/today", "/plan"].includes(target) ? target : "";
  const returnSignalId = returnTo === "/signals" ? params.get("signal") || "" : "";
  const [justSaved, setJustSaved] = useState(false);

  const application = useMemo(() => createBrowserIdentityApplication({
    getStorage: () => window.localStorage,
    workspaceId: LOCAL_WORKSPACE_ID,
    userId: LOCAL_USER_ID,
  }), []);

  const styleApplication = useMemo(() => createBrowserStyleMemoryApplication({
    getStorage: () => window.localStorage,
    workspaceId: LOCAL_WORKSPACE_ID,
    userId: LOCAL_USER_ID,
  }), []);

  const reload = useCallback(async () => {
    try {
      const [current, learned] = await Promise.all([
        application.getMinimalProfile(),
        styleApplication.listHypotheses(),
      ]);
      setProfile(current);
      setForm(formFromProfile(current));
      setHypotheses(learned);
    } catch (error) {
      setMessage({ type: "error", text: error?.message || "SignalFlow could not load your Voice profile." });
    }
  }, [application, styleApplication]);

  useEffect(() => { reload(); }, [reload]);
  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const saved = await application.saveMinimalProfile(form);
      setProfile(saved);
      setJustSaved(true);
      setMessage({ type: "success", text: "Voice saved. You can refine it any time — previous versions remain in browser-local history." });
    } catch (error) {
      setMessage({ type: "error", text: error?.message || "SignalFlow could not save this Voice profile." });
    } finally {
      setBusy(false);
    }
  }

  async function previewSnapshot() {
    setBusy(true);
    setMessage(null);
    try {
      const created = await application.createIdentityContextSnapshot({ platform: snapshotPlatform });
      setSnapshot(created);
      setMessage({ type: "success", text: `${snapshotPlatform === "x" ? "X" : "LinkedIn"} context snapshot created from exact profile versions.` });
    } catch (error) {
      setMessage({ type: "error", text: error?.message || "SignalFlow could not resolve the identity context." });
    } finally {
      setBusy(false);
    }
  }

  async function runMemoryAction(styleMemoryId, operation, successText) {
    setMemoryBusyId(styleMemoryId);
    setMessage(null);
    try {
      await operation();
      setEditingMemoryId(null);
      setEditingMemoryText("");
      setHypotheses(await styleApplication.listHypotheses());
      setMessage({ type: "success", text: successText });
    } catch (error) {
      setMessage({ type: "error", text: error?.message || "SignalFlow could not update this learned preference." });
    } finally {
      setMemoryBusyId(null);
    }
  }

  function startMemoryEdit(item) {
    setEditingMemoryId(item.styleMemoryId);
    setEditingMemoryText(item.hypothesis);
  }

  async function saveMemoryEdit(item) {
    await runMemoryAction(
      item.styleMemoryId,
      () => styleApplication.editHypothesis(item.styleMemoryId, editingMemoryText),
      "Learned preference edited and explicitly confirmed. Explicit Voice and boundaries still outrank it.",
    );
  }

  async function resetLearning() {
    setMemoryBusyId("reset");
    setMessage(null);
    try {
      const count = await styleApplication.resetHypotheses();
      setHypotheses([]);
      setEditingMemoryId(null);
      setEditingMemoryText("");
      setMessage({ type: "success", text: `Reset ${count} learned preference${count === 1 ? "" : "s"}. Review/campaign history was not deleted.` });
    } catch (error) {
      setMessage({ type: "error", text: error?.message || "SignalFlow could not reset style learning." });
    } finally {
      setMemoryBusyId(null);
    }
  }

  return (
    <WorkspaceShell activeItem="voice" statusLabel="Your voice, saved in this browser" statusTone="ready">
      <div className={styles.page}>
        <header className={styles.heading}>
          <div>
            <p className={styles.eyebrow}>Voice</p>
            <h1>Teach SignalFlow what should remain recognizably you.</h1>
            <p>Explicit instructions about identity, perception, voice, and boundaries that every draft follows.</p>
          </div>
          <div className={styles.versionStrip} aria-label="Current profile versions">
            <span>Identity <b>{versionLabel(profile?.identity)}</b></span>
            <span>Voice <b>{versionLabel(profile?.voice)}</b></span>
            <span>Boundaries <b>{versionLabel(profile?.boundary)}</b></span>
          </div>
        </header>

        <div className={`${styles.message} ${styles.snapshotControls}`}><span>Set your voice once, then SignalFlow writes like you — the defaults are a fine start, so save now and refine later.</span><button type="submit" form="voice-profile-form" disabled={busy}>{busy ? "Saving…" : "Save voice and continue"}</button></div>
        {returnTo && !justSaved && <div className={styles.message} role="status">You came here because a draft needs your voice first. The defaults below are enough to start — save once, then continue. You can refine everything later.</div>}
        {message && <div className={`${styles.message} ${styles[`message_${message.type}`] || ""}`} role={message.type === "error" ? "alert" : "status"}>{message.text}</div>}
        {returnTo && justSaved && (
          <div className={styles.message} role="status">
            {returnSignalId
              ? <a href={`/signals?signal=${encodeURIComponent(returnSignalId)}`}>Back to your thought</a>
              : <Link href={returnTo}>{`Continue to ${returnTo === "/signals" ? "Signals" : returnTo === "/today" ? "Today" : "Plan"}`}</Link>}
          </div>
        )}

        <div className={styles.layout}>
          <form id="voice-profile-form" className={styles.form} onSubmit={save}>
            <section className={styles.section}>
              <div className={styles.sectionIntro}>
                <span>1. Identity</span>
                <h2>What do you actually work on and care about?</h2>
                <p>Enough context to prevent SignalFlow from reducing you to one job title or one project.</p>
              </div>
              <div className={styles.fields}>
                <label><span>Primary things you work / talk about</span><textarea rows={4} value={form.primaryTopics} onChange={(event) => update("primaryTopics", event.target.value)} placeholder={"software systems\nAI products\nhardware / engineering\nscience..."} /></label>
                <div className={styles.twoCol}>
                  <label><span>Expertise / credible context</span><textarea rows={3} value={form.expertise} onChange={(event) => update("expertise", event.target.value)} /></label>
                  <label><span>Interests beyond the obvious</span><textarea rows={3} value={form.interests} onChange={(event) => update("interests", event.target.value)} /></label>
                </div>
                <label><span>Background worth knowing when relevant</span><textarea rows={3} value={form.backgroundContext} onChange={(event) => update("backgroundContext", event.target.value)} placeholder="Only context that may legitimately influence public communication." /></label>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.sectionIntro}>
                <span>2. Perception</span>
                <h2>How should people understand you over time?</h2>
                <p>Desired perception is different from sounding impressive in every post.</p>
              </div>
              <div className={styles.fields}>
                <label><span>What should a thoughtful reader come away believing?</span><textarea rows={4} value={form.desiredAudienceImpressions} onChange={(event) => update("desiredAudienceImpressions", event.target.value)} /></label>
                <div className={styles.twoCol}>
                  <label><span>Qualities to signal</span><textarea rows={3} value={form.qualitiesToSignal} onChange={(event) => update("qualitiesToSignal", event.target.value)} /></label>
                  <label><span>Qualities / impressions to avoid</span><textarea rows={3} value={form.qualitiesToAvoid} onChange={(event) => update("qualitiesToAvoid", event.target.value)} /></label>
                </div>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.sectionIntro}>
                <span>3. Voice</span>
                <h2>What makes AI-written content stop sounding like you?</h2>
                <p>Write rules in plain language. Explicit rules always outrank learned preferences.</p>
              </div>
              <div className={styles.fields}>
                <div className={styles.twoCol}>
                  <label><span>Writing principles</span><textarea rows={5} value={form.writingPrinciples} onChange={(event) => update("writingPrinciples", event.target.value)} /></label>
                  <label><span>Things you dislike in AI writing</span><textarea rows={5} value={form.dislikes} onChange={(event) => update("dislikes", event.target.value)} /></label>
                </div>
                <label><span>Optional example of your own writing</span><textarea rows={5} value={form.approvedExamples} onChange={(event) => update("approvedExamples", event.target.value)} placeholder="Paste one example you genuinely like. This remains explicit profile context, not a training claim." /></label>
                <div className={styles.compactGrid}>
                  <label><span>Technical depth</span><select value={form.technicalDepth} onChange={(event) => update("technicalDepth", event.target.value)}><option value="light">Light</option><option value="balanced">Balanced</option><option value="deep">Deep when useful</option></select></label>
                  <label><span>Personal vulnerability</span><select value={form.vulnerabilityPreference} onChange={(event) => update("vulnerabilityPreference", event.target.value)}><option value="avoid">Avoid</option><option value="selective">Selective</option><option value="open">Open when genuine</option></select></label>
                  <label><span>Emoji</span><select value={form.emojiPolicy} onChange={(event) => update("emojiPolicy", event.target.value)}><option value="none">None</option><option value="rare">Rare</option><option value="natural">Natural only</option><option value="allowed">Allowed</option></select></label>
                </div>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.sectionIntro}>
                <span>4. Boundaries</span>
                <h2>What must SignalFlow never invent, expose or turn into a style?</h2>
                <p>Explicit boundaries have higher precedence than campaign instructions, platform conventions, or learned preferences.</p>
              </div>
              <div className={styles.fields}>
                <div className={styles.twoCol}>
                  <label><span>Blocked phrases / claims</span><textarea rows={4} value={form.blockedPhrases} onChange={(event) => update("blockedPhrases", event.target.value)} placeholder="One exact phrase or claim per line." /></label>
                  <label><span>Other hard rules</span><textarea rows={4} value={form.customBoundaryRules} onChange={(event) => update("customBoundaryRules", event.target.value)} /></label>
                </div>
                <p className={styles.policyNote}>Built in for this profile: unverified metrics and fabricated vulnerability are block-level rules; exaggerated launch language is flagged by default.</p>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.sectionIntro}>
                <span>5. Platform expression</span>
                <h2>Same person. Different native expression.</h2>
                <p>LinkedIn and X can adapt depth and pacing, but neither may override global boundaries.</p>
              </div>
              <div className={styles.fields}>
                <div className={styles.twoCol}>
                  <label><span>LinkedIn</span><textarea rows={5} value={form.linkedinRules} onChange={(event) => update("linkedinRules", event.target.value)} /></label>
                  <label><span>X</span><textarea rows={5} value={form.xRules} onChange={(event) => update("xRules", event.target.value)} /></label>
                </div>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.sectionIntro}>
                <span>6. Learned preferences</span>
                <h2>What SignalFlow has inferred from your real corrections.</h2>
                <p>These are explainable hypotheses, not a hidden personality profile. Candidate patterns need evidence; confirmed patterns still remain below explicit Voice and boundaries.</p>
              </div>
              <div className={styles.learnedPanel}>
                <div className={styles.learnedHeader}>
                  <div><strong>{hypotheses.length} learned preference{hypotheses.length === 1 ? "" : "s"}</strong><span>Reset removes style hypotheses only. It does not delete campaign, approval, or publication history.</span></div>
                  <button type="button" className={styles.quietButton} onClick={resetLearning} disabled={memoryBusyId === "reset" || hypotheses.length === 0}>{memoryBusyId === "reset" ? "Resetting…" : "Reset learning"}</button>
                </div>
                {hypotheses.length === 0 ? (
                  <div className={styles.learnedEmpty}>No learned preferences yet. SignalFlow will only create them from eligible review feedback; one isolated edit normally remains a candidate rather than becoming a rule.</div>
                ) : (
                  <div className={styles.memoryList}>
                    {hypotheses.map((item) => {
                      const editing = editingMemoryId === item.styleMemoryId;
                      const actionBusy = memoryBusyId === item.styleMemoryId;
                      const supporting = compactRefs(item.supportingFeedbackEventIds);
                      const contradicting = compactRefs(item.contradictingFeedbackEventIds);
                      const approvedExamples = compactRefs(item.exampleApprovedRevisionIds);
                      const rejectedExamples = compactRefs(item.exampleRejectedRevisionIds);
                      return (
                        <article className={styles.memoryItem} key={item.styleMemoryId}>
                          <div className={styles.memoryMeta}>
                            <span>{scopeLabel(item.scope)}</span>
                            <span>{statusLabel(item.status)}</span>
                            <span>{Math.round(item.confidence * 100)}% confidence</span>
                            <span>{item.evidenceCount} evidence</span>
                          </div>
                          {editing ? (
                            <label className={styles.memoryEdit}><span>Edit learned preference</span><textarea rows={3} value={editingMemoryText} onChange={(event) => setEditingMemoryText(event.target.value)} maxLength={600} /></label>
                          ) : <p className={styles.memoryText}>{item.hypothesis}</p>}
                          <details className={styles.memoryEvidence}>
                            <summary>Why SignalFlow learned this</summary>
                            <p>Only safe immutable references are shown here. Raw before/after draft text is not copied into StyleMemory.</p>
                            <div className={styles.evidenceGrid}>
                              <div><span>Supporting feedback</span><b>{item.supportingFeedbackEventIds?.length || 0}</b>{supporting.map((ref) => <code key={ref} title={ref}>{shortRef(ref)}</code>)}</div>
                              <div><span>Contradicting feedback</span><b>{item.contradictingFeedbackEventIds?.length || 0}</b>{contradicting.map((ref) => <code key={ref} title={ref}>{shortRef(ref)}</code>)}</div>
                              <div><span>Approved examples</span><b>{item.exampleApprovedRevisionIds?.length || 0}</b>{approvedExamples.map((ref) => <code key={ref} title={ref}>{shortRef(ref)}</code>)}</div>
                              <div><span>Rejected examples</span><b>{item.exampleRejectedRevisionIds?.length || 0}</b>{rejectedExamples.map((ref) => <code key={ref} title={ref}>{shortRef(ref)}</code>)}</div>
                            </div>
                          </details>
                          <div className={styles.memoryActions}>
                            {editing ? (
                              <>
                                <button type="button" onClick={() => saveMemoryEdit(item)} disabled={actionBusy || !editingMemoryText.trim()}>Save + confirm</button>
                                <button type="button" className={styles.quietButton} onClick={() => { setEditingMemoryId(null); setEditingMemoryText(""); }} disabled={actionBusy}>Cancel</button>
                              </>
                            ) : (
                              <>
                                <button type="button" onClick={() => runMemoryAction(item.styleMemoryId, () => styleApplication.confirmHypothesis(item.styleMemoryId), "Learned preference explicitly confirmed.")} disabled={actionBusy || item.status === "user_confirmed"}>Confirm</button>
                                <button type="button" className={styles.quietButton} onClick={() => startMemoryEdit(item)} disabled={actionBusy}>Edit</button>
                                <button type="button" className={styles.quietButton} onClick={() => runMemoryAction(item.styleMemoryId, () => styleApplication.weakenHypothesis(item.styleMemoryId), "Preference weakened to a candidate. More consistent evidence is required before it becomes active again.")} disabled={actionBusy}>Not always</button>
                                <button type="button" className={styles.dangerButton} onClick={() => runMemoryAction(item.styleMemoryId, () => styleApplication.forgetHypothesis(item.styleMemoryId), "Learned preference forgotten. Historical campaign/review records remain intact.")} disabled={actionBusy}>Forget</button>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            <div className={styles.saveBar}>
              <div><strong>Save explicit profile</strong><span>Creates new versions; it does not erase the previous profile history.</span></div>
              <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save Voice"}</button>
            </div>
          </form>

          <aside className={styles.inspector}>
            <div className={styles.inspectorHead}><span>Generation context</span><strong>See what a future draft will inherit.</strong><p>A snapshot freezes exact explicit profile versions. Learned preferences are resolved separately at generation time and their safe IDs/timestamps are recorded on the exact draft revision.</p></div>
            <div className={styles.snapshotControls}>
              <label><span>Preview for</span><select value={snapshotPlatform} onChange={(event) => setSnapshotPlatform(event.target.value)}><option value="linkedin">LinkedIn</option><option value="x">X</option></select></label>
              <button type="button" onClick={previewSnapshot} disabled={busy}>Resolve snapshot</button>
            </div>

            <ol className={styles.precedence}>
              <li><b>1</b><span>Safety / authorization</span></li>
              <li><b>2</b><span>Explicit boundaries</span></li>
              <li><b>3</b><span>Campaign instruction</span></li>
              <li><b>4</b><span>Platform expression</span></li>
              <li><b>5</b><span>Global identity + voice</span></li>
              <li><b>6</b><span>Learned preference · bounded</span></li>
            </ol>

            {snapshot ? (
              <div className={styles.snapshot}>
                <span>Snapshot created</span>
                <strong>{snapshotPlatform === "x" ? "X" : "LinkedIn"} · {snapshot.identityContextSnapshotId.slice(-12)}</strong>
                <div className={styles.snapshotRefs}>
                  {Object.entries(snapshot.profileRefs || {}).map(([key, ref]) => <p key={key}><span>{key}</span><b>v{ref.version}</b></p>)}
                </div>
                <small>{snapshot.effectiveRules.length} ordered explicit rules available to strategy/generation. Learned preferences remain a separate lower-precedence input.</small>
              </div>
            ) : (
              <div className={styles.snapshotEmpty}>Save your profile, then resolve a context snapshot to inspect the versioned explicit generation input.</div>
            )}
          </aside>
        </div>
      </div>
    </WorkspaceShell>
  );
}
