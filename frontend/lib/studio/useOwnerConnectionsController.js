"use client";

import { useState } from "react";
import {
  disconnectSocial as disconnectSocialAccount,
  getOwnerSession as getOwnerApiSession,
  getSocialStatus as getSocialConnectionStatus,
  lockOwnerSession as lockOwnerApiSession,
  unlockOwnerSession as unlockOwnerApiSession,
} from "./studioApiClient.mjs";

export function useOwnerConnectionsController({
  setBusy,
  setMessage,
  onRequireOwnerUnlock,
}) {
  const [connections, setConnections] = useState({});
  const [connectionsLoading, setConnectionsLoading] = useState(false);
  const [connectionsError, setConnectionsError] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [ownerKey, setOwnerKey] = useState("");
  const [misconfigured, setMisconfigured] = useState(false);

  async function syncOwnerSession() {
    try {
      const { data } = await getOwnerApiSession();
      setMisconfigured(Boolean(data.misconfigured));
      setAccessToken(data.authenticated ? "cookie-session" : "");
    } catch {
      setAccessToken("");
      setMisconfigured(false);
    }
  }

  async function refreshConnections() {
    setConnectionsLoading(true);
    try {
      const { response, data } = await getSocialConnectionStatus();
      if (!response.ok) {
        const error = new Error("Owner access is required to inspect official connectors.");
        error.status = response.status;
        throw error;
      }
      setConnections(data.platforms || {});
      setConnectionsError("");
    } catch (error) {
      setConnections({});
      setConnectionsError(error?.status === 401 ? "locked" : "failed");
      if (error?.status === 401) {
        setMessage({
          type: "warning",
          text: "Connector status is hidden while the owner session is locked. Unlock the owner session, then refresh status.",
        });
      } else {
        setMessage({
          type: "error",
          text: "SignalFlow could not check connector status right now. Try Refresh status again.",
        });
      }
    } finally {
      setConnectionsLoading(false);
    }
  }

  function connectPlatform(platform) {
    if (!accessToken) {
      onRequireOwnerUnlock?.();
      setMessage({
        type: "warning",
        text: "Unlock the owner session before connecting an official account.",
      });
      return;
    }
    window.location.assign(`/api/social/connect?platform=${encodeURIComponent(platform)}`);
  }

  async function disconnectPlatform(platform) {
    setBusy(true);
    setMessage(null);
    try {
      const { response, data } = await disconnectSocialAccount(platform);
      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Could not disconnect this account.");
      }
      setMessage({ type: "success", text: data.message });
      await refreshConnections();
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function unlockOwnerSession() {
    if (!ownerKey.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const { response, data } = await unlockOwnerApiSession(ownerKey);
      if (!response.ok) {
        if (response.status === 503 || data.code === "owner_access_unconfigured") {
          setMisconfigured(true);
        }
        throw new Error(
          response.status === 401
            ? "That owner key was not accepted. Check the private workspace key and try again."
            : data.error || "The owner key was not accepted.",
        );
      }
      setAccessToken(data.authenticated ? "cookie-session" : "");
      setOwnerKey("");
      setMessage({
        type: "success",
        text: data.locked === false ? "Access lock is disabled for this deployment." : "Owner session unlocked.",
      });
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function lockOwnerSession() {
    await lockOwnerApiSession().catch(() => null);
    setAccessToken("");
    setConnections({});
    setConnectionsError("locked");
    setMessage({ type: "success", text: "Owner session closed." });
  }

  return {
    connections,
    connectionsError,
    connectionsLoading,
    accessToken,
    ownerKey,
    misconfigured,
    setOwnerKey,
    syncOwnerSession,
    refreshConnections,
    connectPlatform,
    disconnectPlatform,
    unlockOwnerSession,
    lockOwnerSession,
  };
}
