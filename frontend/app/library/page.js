"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import LibraryWorkspace from "../../components/LibraryWorkspace";
import WorkspaceShell from "../../components/WorkspaceShell";
import { createBrowserCampaignApplication } from "../../lib/application/browserCampaignApplication.mjs";
import { CHANNELS } from "../../lib/studio/studioCatalog.mjs";
import { useCampaignEditorSession } from "../../lib/studio/CampaignEditorSessionContext.js";

const LIBRARY_KEY = "signalflow_recovery_library";

export default function LibraryPage() {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState([]);
  const [libraryState, setLibraryState] = useState("loading");
  const [message, setMessage] = useState(null);
  const {
    currentCampaignId,
    setCurrentCampaignId,
    resetEditorSession,
    restoreEditorSession,
  } = useCampaignEditorSession();
  const campaignApplication = useMemo(() => createBrowserCampaignApplication({
    getStorage: () => window.localStorage,
    key: LIBRARY_KEY,
    limit: 30,
  }), []);

  async function refreshLibrary() {
    try {
      setCampaigns(await campaignApplication.listCampaigns());
      setLibraryState("ready");
    } catch {
      setLibraryState("error");
      setMessage({
        type: "error",
        text: "We couldn't read your saved campaigns in this browser.",
      });
    }
  }

  function reloadLibrary() {
    setLibraryState("loading");
    void refreshLibrary();
  }

  useEffect(() => {
    void refreshLibrary();
  }, []);

  function startNewCampaign() {
    resetEditorSession();
    router.push("/studio");
  }

  function openCampaign(item) {
    try {
      const restored = campaignApplication.openCampaign(item);
      restoreEditorSession(restored);
      router.push("/studio");
    } catch {
      setMessage({
        type: "error",
        text: "This saved campaign couldn't be opened. It hasn't been changed.",
      });
    }
  }

  async function deleteCampaign(campaignId) {
    if (!window.confirm("Delete this saved campaign from the current browser?")) return;
    try {
      await campaignApplication.deleteCampaign(campaignId);
      await refreshLibrary();
      if (currentCampaignId === campaignId) setCurrentCampaignId("");
    } catch {
      setMessage({
        type: "error",
        text: "We couldn't update your saved campaigns in this browser.",
      });
    }
  }

  return (
    <WorkspaceShell activeItem="library" statusLabel={libraryState === "error" ? "Library couldn't load" : libraryState === "loading" ? "Loading library…" : "Browser-local library"} statusTone={libraryState === "error" ? "attention" : "ready"}>
      {message && (
        <div className={`toast toast--${message.type}`} role="status" aria-live="polite">
          <span>{message.text}</span>
          <button aria-label="Dismiss message" onClick={() => setMessage(null)}>×</button>
        </div>
      )}
      <LibraryWorkspace
        campaigns={campaigns}
        libraryState={libraryState}
        channels={CHANNELS}
        onLibraryChanged={refreshLibrary}
        onReloadLibrary={reloadLibrary}
        onNewCampaign={startNewCampaign}
        onOpenCampaign={openCampaign}
        onDeleteCampaign={deleteCampaign}
      />
    </WorkspaceShell>
  );
}
