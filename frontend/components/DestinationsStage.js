"use client";

import PlatformIcon from "./PlatformIcon";
import { CHANNEL_GROUPS, channelMeta } from "../lib/studio/studioCatalog.mjs";

export default function DestinationsStage({
  active,
  channels,
  onUseCoreChannels,
  onSelectAllChannels,
  onClearChannels,
  onToggleChannel,
  providerReadiness,
  providerStatusLoading,
  provider,
  form,
  onUpdateForm,
  providerCredentialPlacement,
  availableProviders,
  providerStatuses,
  onSelectProvider,
  providerTest,
  onTestProviderConnection,
  strategyReview,
  onReviewSource,
  onRebuildStrategy,
  busy,
  composeReady,
  sourceAndChannelsReady,
  sourceSignals,
  sourceHealth,
}) {
  return (
    <>
      <div className="panel-kicker panel-kicker--with-actions">
        <span>02</span>
        <b>Channels and output</b>
        <div>
          <button onClick={onUseCoreChannels}>Core</button>
          <button onClick={onSelectAllChannels}>All</button>
          <button onClick={onClearChannels}>Clear</button>
        </div>
      </div>

      <div className="channel-groups">
        {CHANNEL_GROUPS.map((group) => {
          const groupChannels = group.channels.map(channelMeta);
          const selectedCount = groupChannels.filter((channel) => channels.includes(channel.id)).length;
          return (
            <section className="channel-group" key={group.id} aria-labelledby={`channel-group-${group.id}`}>
              <header className="channel-group__header">
                <div>
                  <strong id={`channel-group-${group.id}`}>{group.label}</strong>
                  <small>{group.description}</small>
                </div>
                <span>{selectedCount}/{groupChannels.length} selected</span>
              </header>
              <div className="channel-picker">
                {groupChannels.map((channel) => {
                  const selected = channels.includes(channel.id);
                  return (
                    <button
                      key={channel.id}
                      className={selected ? "channel-option is-selected" : "channel-option"}
                      onClick={() => onToggleChannel(channel.id)}
                      aria-pressed={selected}
                    >
                      <span className="channel-option__mark">
                        <PlatformIcon platform={channel.id} size={18} branded={!selected} />
                      </span>
                      <span>
                        <strong>{channel.label}</strong>
                        <small>{channel.tone}</small>
                      </span>
                      <i>{selected ? "✓" : "+"}</i>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <aside className="model-route-panel" aria-label="Which AI writes the drafts">
        <header className="model-route-panel__header">
          <div>
            <div className="model-route-panel__eyebrow">AI model</div>
            <h3>Which AI writes the drafts</h3>
          </div>
          <span className="model-route-status">
            {providerStatusLoading ? "Checking" : providerReadiness.ready ? "Can test" : "Setup needed"}
          </span>
        </header>

        <div className="model-route-current" aria-live="polite">
          <div>
            <span>Current model</span>
            <strong>{provider.label}</strong>
          </div>
          <small>{providerReadiness.reason}</small>
        </div>

        <div className="model-route-core">
          <label className="field">
            <span>Audience</span>
            <input
              value={form.audience}
              onChange={(event) => onUpdateForm("audience", event.target.value)}
            />
          </label>
          {providerCredentialPlacement === "primary" && (
            <label className="field model-route-primary-key">
              <span>Temporary API key</span>
              <input
                type="password"
                value={form.apiKey}
                onChange={(event) => onUpdateForm("apiKey", event.target.value)}
                placeholder={`Required for ${provider.label} here`}
                autoComplete="off"
              />
              <small>
                This workspace's model isn't available to you right now. Unlock above, or paste your own API key — it's used once and not saved.
              </small>
            </label>
          )}
        </div>

        <details className="model-route-advanced">
          <summary>
            <span>Advanced model settings</span>
            <small>{provider.label}</small>
          </summary>
          <div className="model-route-advanced__content">
            <div className="model-provider-grid" role="list" aria-label="Available model providers">
              {availableProviders.map((item) => {
                const status = providerStatuses[item.id];
                const configured = Boolean(status?.configured);
                const localEndpoint = configured && status?.isLocal;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`model-provider-option ${form.provider === item.id ? "is-selected" : ""}`}
                    onClick={() => onSelectProvider(item.id)}
                    aria-pressed={form.provider === item.id}
                  >
                    <span>{item.label}</span>
                    <small
                      className={configured && !localEndpoint ? "is-configured" : ""}
                      aria-label={localEndpoint ? "Local endpoint option" : configured ? "Configured on server" : "Not configured on server"}
                    />
                  </button>
                );
              })}
            </div>

            <div className="model-route-fields">
              {providerCredentialPlacement === "advanced" && (
                <label className="field">
                  <span>Temporary API key</span>
                  <input
                    type="password"
                    value={form.apiKey}
                    onChange={(event) => onUpdateForm("apiKey", event.target.value)}
                    placeholder={form.provider === "custom"
                      ? "Optional when the custom endpoint requires authentication"
                      : "Optional temporary override for this request"}
                    autoComplete="off"
                  />
                </label>
              )}
              {["ollama", "lmstudio", "custom"].includes(form.provider) && (
                <label className="field">
                  <span>Base URL</span>
                  <input
                    value={form.baseUrl}
                    onChange={(event) => onUpdateForm("baseUrl", event.target.value)}
                    placeholder={form.provider === "ollama"
                      ? "http://localhost:11434/v1"
                      : form.provider === "lmstudio"
                        ? "http://localhost:1234/v1"
                        : "https://provider.example/v1"}
                  />
                </label>
              )}
              <label className="field">
                <span>Model override</span>
                <input
                  value={form.model}
                  onChange={(event) => onUpdateForm("model", event.target.value)}
                  placeholder={providerStatuses[form.provider]?.defaultModel || "Leave blank for the provider default"}
                />
              </label>
            </div>
          </div>
        </details>

        <div className="model-route-actions">
          <button
            type="button"
            className="button button--outline"
            onClick={onTestProviderConnection}
            disabled={providerTest.status === "testing" || !providerReadiness.ready}
          >
            {providerTest.status === "testing" ? "Testing…" : "Test connection"}
          </button>
        </div>
        {providerTest.status !== "idle" && (
          <p className={`model-route-message ${providerTest.status === "error" ? "is-error" : ""}`} role="status">
            {providerTest.message}
          </p>
        )}
        <p className="model-route-note">
          Temporary keys are sent only with this request. SignalFlow does not save them in the campaign library.
        </p>
      </aside>

      {active && strategyReview && (
        <section className="strategy-review-panel" role="alert" aria-labelledby="strategy-review-title">
          <div>
            <span>Draft plan</span>
            <h3 id="strategy-review-title">
              The plan for these drafts didn't check out.
            </h3>
            <p>No drafts were written from this plan. Check what you gave us to write from, or try building the plan again.</p>
          </div>
          <ul>
            {(strategyReview.issues || []).map((item, index) => (
              <li key={item.code || index}>

                <span>{item.message || (typeof item === "string" ? item : "Something in the plan needs checking.")}</span>
              </li>
            ))}
          </ul>
          <div className="strategy-review-panel__actions">
            <button type="button" className="button button--outline" onClick={onReviewSource}>
              Review source
            </button>
            <button
              type="button"
              className="button button--dark"
              onClick={onRebuildStrategy}
              disabled={busy || !composeReady}
            >
              Rebuild strategy
            </button>
          </div>
        </section>
      )}

      {active && (
        <div className="output-empty">
          <div className="compose-readiness">
            <div className="compose-readiness__top">
              <div>
                <span>Campaign readiness</span>
                <h3>
                  {!sourceAndChannelsReady
                    ? "Add something to write from, and pick at least one platform."
                    : sourceHealth?.status === "needs_verification"
                      ? "Ready to verify source and build."
                      : providerReadiness.ready
                        ? "Ready to shape the campaign."
                        : "Connect an AI model."}
                </h3>
              </div>
              <b className={composeReady && sourceHealth?.status === "ready" ? "is-ready" : ""}>
                {sourceHealth?.status === "needs_verification" && providerReadiness.ready
                  ? "Verify on build"
                  : composeReady
                    ? "Ready"
                    : providerReadiness.ready
                      ? "Needs source"
                      : "Needs model"}
              </b>
            </div>
            <p>
              {!sourceAndChannelsReady
                ? sourceHealth?.reason || "Add something to write from, and pick at least one platform."
                : sourceHealth?.status === "needs_verification"
                  ? "We'll check your links and repo first, before any model call. If we can't read any of them, we'll stop and tell you which one failed."
                  : providerReadiness.ready
                    ? "SignalFlow has something to write from and an AI model ready to build editable drafts."
                    : providerReadiness.reason}
            </p>
            <div className="compose-readiness__metrics">
              <div><strong>{sourceSignals}</strong><span>things to write from</span></div>
              <div><strong>{channels.length}</strong><span>destinations</span></div>
              <div><strong>{provider.label}</strong><span>AI model</span></div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
