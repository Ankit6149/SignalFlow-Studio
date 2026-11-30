"use client";

import { useState } from "react";

const OWNER_KEY_ORIGIN =
  "This key was set by whoever deployed this SignalFlow instance (the SIGNALFLOW_ACCESS_KEY deployment secret). It is not your GitHub password or a model API key, and it cannot be recovered or reset here. If you did not deploy this instance, ask its owner; if you did, check your hosting provider's environment settings.";

export default function SettingsWorkspace({
  ownerSessionActive,
  misconfigured = false,
  ownerKey,
  busy,
  onOwnerKeyChange,
  onUnlockOwner,
  onLockOwner,
  onExportLibrary,
  onClearLibrary,
}) {
  const [showOwnerKey, setShowOwnerKey] = useState(false);

  function submitUnlock(event) {
    event.preventDefault();
    onUnlockOwner();
  }
  return (
    <main className="secondary-page settings-page" id="workspace-content">
      <header className="secondary-heading">
        <div>
          <p className="eyebrow eyebrow--dark">
            <span /> Product settings
          </p>
          <h1>Keep setup out of the creative flow.</h1>
          <p>Model provider is chosen per campaign in Create → Advanced model settings. This page controls owner access and local data.</p>
        </div>
      </header>

      <div className="settings-grid">
        <section className="settings-card">
          <span className="settings-card__number">01</span>
          <h2>Owner access</h2>
          <p>Unlock official social connectors and private connected work for this hosted instance.</p>
          {misconfigured ? (
            <div className="settings-misconfigured" role="status">
              <strong>Owner access needs deployment setup.</strong>
              <p>The hosted app cannot open private connected work until its owner access lock is configured.</p>
            </div>
          ) : ownerSessionActive ? (
            <div className="settings-success">
              <span /> Owner session is active.
              <a className="button button--dark" href="/connections">Continue to Connections →</a>
              <button onClick={onLockOwner}>Lock this browser</button>
              <p>Locking only locks this browser. Connections stay as they are; disconnect them in Connections.</p>
            </div>
          ) : (
            <>
              <p>{OWNER_KEY_ORIGIN}</p>
              <form className="settings-form" onSubmit={submitUnlock}>
                <label htmlFor="settings-owner-key">Owner access key</label>
                <input
                  id="settings-owner-key"
                  type={showOwnerKey ? "text" : "password"}
                  value={ownerKey}
                  onChange={(event) => onOwnerKeyChange(event.target.value)}
                  placeholder="Enter the private workspace key"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowOwnerKey((value) => !value)}
                  aria-label={showOwnerKey ? "Hide owner access key" : "Show owner access key"}
                >
                  {showOwnerKey ? "Hide" : "Show"}
                </button>
                <button className="button button--dark" type="submit" disabled={busy || !ownerKey.trim()}>
                  Unlock
                </button>
              </form>
              <p>Never paste this key into chat, GitHub, or a third-party form. Do not paste a GitHub, OAuth, webhook, or model-provider secret here.</p>
              <p>The key is exchanged for the secure owner session and is not saved by this panel.</p>
            </>
          )}
        </section>

        <section className="settings-card">
          <span className="settings-card__number">02</span>
          <h2>Local data</h2>
          <p>Saved campaigns live in this browser. Export anything important before clearing local storage.</p>
          <div className="settings-actions">
            <button onClick={onExportLibrary}>Export library</button>
            <button className="danger-link" onClick={onClearLibrary} disabled={!ownerSessionActive}>Clear library</button>
          </div>
          {!ownerSessionActive && <p>Unlock the owner session to clear the local library.</p>}
        </section>

        <section className="settings-card settings-card--wide">
          <span className="settings-card__number">03</span>
          <h2>Security and publishing policy</h2>
          <p>
            Temporary model keys are used only for connection testing and generation in this browser session and are not saved in the campaign library. Social OAuth tokens
            remain encrypted in HTTP-only cookies and are never returned to page JavaScript or saved in
            the campaign library. Manual channels never claim API publication.
          </p>
          <div className="settings-links">
            <a href="/privacy">Read privacy details</a>
            <a href="/terms">Read product terms</a>
            <a href="/llms.txt">Open AI-readable summary</a>
          </div>
        </section>
      </div>
    </main>
  );
}
