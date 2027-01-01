"use client";

import { useEffect, useState } from "react";
import styles from "./OwnerSessionUnlockPanel.module.css";

async function readJson(response) {
  let body = {};
  try {
    body = await response.json();
  } catch {
    body = {};
  }
  if (!response.ok) {
    const error = new Error("owner_session_request_failed");
    error.status = response.status;
    error.code = body?.code || (response.status === 401 ? "owner_session_required" : "owner_session_request_failed");
    throw error;
  }
  return body;
}

export async function checkOwnerSession() {
  const response = await fetch("/api/session", { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response);
  if (body.misconfigured) return "unconfigured";
  if (body.authenticated === true || body.locked === false) return "ready";
  if (body.locked === true) return "locked";
  throw new Error("Owner session status is unavailable.");
}

function messageFor(error) {
  if (error?.status === 401 || error?.code === "owner_session_required") return "That owner key was not accepted. Check the private workspace key and try again.";
  if (error?.code === "owner_access_unconfigured") return "Owner access is not configured on this deployment yet.";
  return "SignalFlow could not unlock the owner session right now. Please try again.";
}

export default function OwnerSessionUnlockPanel({
  title = "Unlock this workspace to continue.",
  description = "Connected work stays private until your owner session is unlocked.",
  hint = "Only for drafts — saving a Signal works now.",
  knownLocked = false,
  onUnlocked,
}) {
  const [state, setState] = useState({ status: knownLocked ? "locked" : "checking", misconfigured: false });
  const [ownerKey, setOwnerKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(knownLocked);

  useEffect(() => {
    if (knownLocked) return;
    let cancelled = false;
    checkOwnerSession().then((status) => {
      if (!cancelled) setState({ status, misconfigured: status === "unconfigured" });
    }).catch(() => {
      if (!cancelled) setState({ status: "locked", misconfigured: false });
    });
    return () => { cancelled = true; };
  }, [knownLocked]);

  async function unlock(event) {
    event.preventDefault();
    const accessKey = ownerKey.trim();
    if (!accessKey) return;
    setState((current) => ({ ...current, status: "unlocking" }));
    setMessage("");
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ access_key: accessKey }),
      });
      await readJson(response);
      setOwnerKey("");
      if (onUnlocked) onUnlocked();
      else window.location.reload();
    } catch (error) {
      setMessage(messageFor(error));
      setState({ status: "locked", misconfigured: error?.code === "owner_access_unconfigured" });
    }
  }

  if (state.status === "checking" || state.status === "ready") return null;

  if (state.misconfigured) {
    return (
      <section className={styles.card} data-tone="attention" aria-label="Owner access unavailable">
        <div>
          <span className={styles.kicker}>Private workspace</span>
          <strong>Owner access needs deployment setup.</strong>
          <p>The hosted app cannot open private connected work until its owner access lock is configured.</p>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="owner-unlock-title">
      <details className={styles.details} open={open || state.status === "unlocking" || Boolean(message)} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className={styles.summary}>
          <span className={styles.summaryText}>
            <strong id="owner-unlock-title">{title}</strong>
            <span className={styles.summaryHint}>{hint}</span>
          </span>
          <span className={styles.unlockAffordance}>Unlock</span>
        </summary>
        <div className={styles.body}>
      <div className={styles.copy}>
        <span className={styles.kicker}>Private workspace</span>

        <p>{description}</p>
        <p>This key was set by whoever deployed this SignalFlow instance (its SIGNALFLOW_ACCESS_KEY secret). It is not your GitHub password or a model API key, and it cannot be recovered here. If you deployed this instance, check your hosting provider&apos;s environment settings; otherwise ask its owner.</p>
      </div>
      <form className={styles.form} onSubmit={unlock}>
        <label htmlFor="workspace-owner-key">Owner access key</label>
        <div className={styles.inputRow}>
          <input
            id="workspace-owner-key"
            type={showKey ? "text" : "password"}
            value={ownerKey}
            onChange={(event) => setOwnerKey(event.target.value)}
            placeholder="Enter the private workspace key"
            autoComplete="current-password"
            required
            autoFocus={knownLocked}
          />
          <button type="button" className={styles.reveal} onClick={() => setShowKey((value) => !value)} aria-label={showKey ? "Hide owner access key" : "Show owner access key"}>
            {showKey ? "Hide" : "Show"}
          </button>
        </div>
        {message && <p className={styles.error} role="alert">{message}</p>}
        <button type="submit" className={styles.primary} disabled={!ownerKey.trim() || state.status === "unlocking"}>
          {state.status === "unlocking" ? "Unlocking…" : "Unlock & continue"}
        </button>
        <small>The key is exchanged for the secure owner session and is not saved by this panel. Never paste it into chat.</small>
      </form>
        </div>
      </details>
    </section>
  );
}
