"use client";

import { useId, useState } from "react";
import styles from "./PlatformReviewPanel.module.css";

export default function HostedAssistantDraftForm({ client, contentPieceId, variant, onSaved }) {
  const fieldId = useId();
  const [context, setContext] = useState(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const destination = variant.destination === "x" ? "X" : "LinkedIn";

  async function preview() {
    setBusy("preview");
    setError("");
    try {
      setContext(await client.previewAssistantDraft(contentPieceId, variant.platformVariantId));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy("");
    }
  }

  async function save(event) {
    event.preventDefault();
    if (!context || !text.trim() || busy) return;
    setBusy("save");
    setError("");
    try {
      await client.saveAssistantDraft(contentPieceId, variant.platformVariantId, {
        previewToken: context.previewToken,
        content: text,
      });
      await onSaved();
    } catch (failure) {
      setError(failure.message);
      if (failure.status === 409) setContext(null);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className={styles.reviewPanel}>
      {!context ? (
        <div className={styles.reviewGate}>
          <div><p>Use assistant-written text for {destination}.</p>{text && <p>Your text is kept here while you recheck the source.</p>}</div>
          <button type="button" onClick={preview} disabled={Boolean(busy)}>{busy ? "Checking source…" : `Check source for ${destination}`}</button>
        </div>
      ) : (
        <form className={`${styles.editForm} ${styles.assistantDraftForm}`} onSubmit={save}>
          <section aria-label="Source for this draft">
            <strong>{context.source.headline}</strong>
            <p>{context.source.summary}</p>
            {context.source.boundaryNote && <p>Source boundary · {context.source.boundaryNote}</p>}
            <p>Plan angle · {context.opportunity.angle}</p>
          </section>
          <label htmlFor={fieldId}>
            <span>{destination} draft text</span>
            <textarea id={fieldId} value={text} onChange={(event) => setText(event.target.value)} rows={5} maxLength={context.maxLength} readOnly={busy === "save"} required />
          </label>
          <small>{text.length}/{context.maxLength} characters. Saving leaves this draft unapproved.</small>
          <div><button type="submit" disabled={Boolean(busy) || !text.trim()}>{busy ? "Saving…" : `Save unapproved ${destination} draft`}</button></div>
        </form>
      )}
      {error && <p role="alert" className={styles.message_error}>{error}</p>}
    </div>
  );
}
