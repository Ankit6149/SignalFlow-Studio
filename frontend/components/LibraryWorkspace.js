"use client";

import PlatformIcon from "./PlatformIcon";
import PortableTransferPanel from "./PortableTransferPanel";

function formatDate(value) {
  if (!value) return "Just now";
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function channelLabel(channels, id) {
  return channels.find((channel) => channel.id === id)?.label || "";
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M4 10h11M11 5l5 5-5 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function LibraryWorkspace({
  campaigns,
  libraryState = "ready",
  channels,
  onLibraryChanged,
  onReloadLibrary,
  onNewCampaign,
  onOpenCampaign,
  onDeleteCampaign,
}) {
  const reloadLibrary = onReloadLibrary || onLibraryChanged;
  return (
    <main className="secondary-page" id="workspace-content">
      <header className="secondary-heading">
        <div>
          <p className="eyebrow eyebrow--dark">
            <span /> Local library
          </p>
          <h1>Your saved campaigns.</h1>
          <p>Stored in this browser. Nothing here is treated as published.</p>
        </div>
        <button className="button button--dark" onClick={onNewCampaign}>
          New campaign <ArrowIcon />
        </button>
      </header>

      {libraryState === "loading" ? (
        <div className="empty-library" role="status" aria-live="polite">
          <span>◇</span>
          <h2>Loading your saved campaigns…</h2>
        </div>
      ) : libraryState === "error" ? (
        <div className="empty-library" role="alert">
          <span>◇</span>
          <h2>Library couldn't load.</h2>
          <p>
            We couldn't read your saved campaigns in this browser. They may still be there — reload
            the page, or restore a backup below.
          </p>
          <button className="button button--dark" onClick={reloadLibrary}>
            Reload
          </button>
        </div>
      ) : campaigns.length === 0 ? (
        <div className="empty-library">
          <span>◇</span>
          <h2>Nothing saved yet.</h2>
          <p>
            Campaigns you save in Create (step 3, 'Save locally') will show up here. Saving works
            without unlocking — everything stays in this browser.
          </p>
          <button className="button button--dark" onClick={onNewCampaign}>
            Create your first campaign <ArrowIcon />
          </button>
        </div>
      ) : (
        <div className="library-grid">
          {campaigns.map((item) => (
            <article key={item.campaignId} className="library-card">
              <div className="library-card__top">
                <span>{item.providerUsed || "Generated"}</span>
                <small>{formatDate(item.updatedAt)}</small>
              </div>
              <h2>{item.title}</h2>
              <div className="library-card__channels">
                {(item.channels || [])
                  .filter((id) => channelLabel(channels, id))
                  .map((id) => (
                    <span key={id} title={channelLabel(channels, id)}>
                      <PlatformIcon platform={id} size={14} />
                    </span>
                  ))}
              </div>
              <p>
                {item.preview?.slice(0, 170) || "No preview text saved."}
                {item.preview?.length > 170 ? "…" : ""}
              </p>
              <footer>
                <button onClick={() => onOpenCampaign(item)}>Open campaign</button>
                <button className="danger-link" onClick={() => onDeleteCampaign(item.campaignId)}>
                  Delete
                </button>
              </footer>
            </article>
          ))}
        </div>
      )}

      <PortableTransferPanel
        campaigns={campaigns}
        onLibraryChanged={onLibraryChanged}
      />
    </main>
  );
}
