"use client";

import { useEffect, useState } from "react";
import styles from "./Gp2ReadinessPanel.module.css";

const CHECK_LABELS = Object.freeze({
  database: "Durable database",
  owner_lock: "Owner access lock",
  github_app: "GitHub App connection",
  github_webhook: "GitHub webhook verification",
  private_asset_storage: "Private Asset storage",
  capture_worker: "Bounded screenshot worker",
  exact_media_preview: "Exact media visibility receipts",
  inference: "Hosted inference route",
});
const CHECK_IDS = Object.freeze(Object.keys(CHECK_LABELS));
const CONFIGURATION_NAME = /^[A-Z0-9_+|.-]{1,240}$/;
const CAPTURE_ENVIRONMENT = /^[a-z0-9_-]{2,40}$/;
const RUNTIME_STATUS = /^[a-z0-9_-]{1,64}$/;
const GATEWAY_STATUSES = new Set([
  "authorized",
  "unauthorized",
  "forbidden",
  "rate_limited",
  "upstream_error",
  "unavailable",
  "unreachable",
  "missing",
  "model_ineligible",
  "model_unavailable",
  "availability_unknown",
  "response_invalid",
]);

async function readJson(response) {
  const text = await response.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
  if (!response.ok) {
    const error = new Error(body?.error || body?.code || `request_failed_${response.status}`);
    error.code = body?.code || `request_failed_${response.status}`;
    error.status = response.status;
    throw error;
  }
  return body;
}

function safeMissing(values) {
  return Array.isArray(values)
    ? values
      .map((value) => String(value || "").trim())
      .filter((value) => CONFIGURATION_NAME.test(value))
      .slice(0, 16)
    : [];
}

function safeBlockedBy(values, currentId) {
  return Array.isArray(values)
    ? Array.from(new Set(values
      .map((value) => String(value || "").trim())
      .filter((value) => CHECK_LABELS[value] && value !== currentId)))
      .slice(0, CHECK_IDS.length)
    : [];
}

function normalizeReadiness(body) {
  const raw = body?.gp2;
  if (!raw || typeof raw.ready !== "boolean" || !Array.isArray(raw.checks)) {
    const error = new Error("gp2_readiness_contract_invalid");
    error.code = "gp2_readiness_contract_invalid";
    throw error;
  }

  const byId = new Map();
  for (const item of raw.checks) {
    const id = String(item?.id || "").trim();
    if (!CHECK_LABELS[id] || typeof item?.configured !== "boolean" || byId.has(id)) {
      const error = new Error("gp2_readiness_contract_invalid");
      error.code = "gp2_readiness_contract_invalid";
      throw error;
    }
    const environmentValue = String(item?.environment || "").trim().toLowerCase();
    const runtimeStatusValue = String(item?.runtimeStatus || "").trim().toLowerCase();
    const gatewayStatusValue = String(item?.gatewayStatus || "").trim().toLowerCase();
    byId.set(id, Object.freeze({
      id,
      label: CHECK_LABELS[id],
      configured: item.configured === true,
      missing: safeMissing(item.missing),
      blockedBy: safeBlockedBy(item.blockedBy, id),
      environment: environmentValue && CAPTURE_ENVIRONMENT.test(environmentValue) ? environmentValue : null,
      liveChecked: item.liveChecked === true,
      runtimeStatus: runtimeStatusValue && RUNTIME_STATUS.test(runtimeStatusValue) ? runtimeStatusValue : null,
      verification: id === "inference" && item.verification === "configuration_only" ? "configuration_only" : null,
      gatewayStatus: GATEWAY_STATUSES.has(gatewayStatusValue) ? gatewayStatusValue : null,
    }));
  }

  if (raw.checks.length !== CHECK_IDS.length || CHECK_IDS.some((id) => !byId.has(id))) {
    const error = new Error("gp2_readiness_contract_invalid");
    error.code = "gp2_readiness_contract_invalid";
    throw error;
  }

  const checks = CHECK_IDS.map((id) => byId.get(id));
  return Object.freeze({
    ready: raw.ready === true && checks.every((item) => item.configured),
    checks,
  });
}

function readinessState(item) {
  if (item.configured && item.verification === "configuration_only") return "unverified";
  if (item.configured) return "ready";
  if (item.missing.length === 0 && item.blockedBy.length > 0) return "blocked";
  return "missing";
}

function runtimeStatusLabel(value) {
  switch (value) {
    case "ready": return "reachable";
    case "unreachable": return "unreachable";
    case "protocol_error": return "protocol error";
    case "configuration_invalid": return "invalid configuration";
    default: return "unavailable";
  }
}

function gatewayStatusLabel(value) {
  switch (value) {
    case "authorized": return "authorized";
    case "unauthorized": return "credential rejected";
    case "forbidden": return "team or project access denied";
    case "rate_limited": return "rate limited";
    case "upstream_error": return "Gateway upstream error";
    case "unreachable": return "unreachable";
    case "missing": return "credential missing";
    case "model_ineligible": return "configured model is not eligible";
    case "model_unavailable": return "configured model is unavailable";
    case "availability_unknown": return "model eligibility is unknown";
    case "response_invalid": return "Gateway availability response was invalid";
    default: return "unavailable";
  }
}

function blockerGuidance(item) {
  if (item.id === "inference") {
    if (item.gatewayStatus === "forbidden") {
      return "Vercel AI Gateway recognized the deployment credential but denied team or project access. Fix Gateway access in Vercel, or configure one approved direct hosted provider. SignalFlow will keep blocked opportunity work stopped until inference is healthy.";
    }
    if (item.gatewayStatus === "unauthorized") {
      return "The configured Vercel AI Gateway credential was rejected. Repair the Gateway credential or configure one approved direct hosted provider before retrying blocked work.";
    }
    if (item.gatewayStatus === "rate_limited") {
      return "Vercel AI Gateway is currently rate limited. Recheck after the provider limit clears; SignalFlow will not requeue blocked work while inference is unavailable.";
    }
    if (item.gatewayStatus === "model_ineligible") {
      return "Vercel accepted the Gateway credential, but the configured generation model is not eligible for this team/project. Review the Gateway model policy/availability or choose an eligible generation model before retrying blocked work.";
    }
    if (item.gatewayStatus === "model_unavailable") {
      return "The configured Vercel AI Gateway model is not present in the current Gateway catalog. Choose a current eligible language model before retrying blocked work.";
    }
    if (item.gatewayStatus === "availability_unknown" || item.gatewayStatus === "response_invalid") {
      return "SignalFlow could not prove that the configured Gateway model is usable, so inference remains blocked. Recheck Gateway availability before retrying durable work.";
    }
    if (item.missing.some((name) => name.includes("VERCEL_RUNTIME_OIDC") || name.includes("AI_GATEWAY_API_KEY"))) {
      return "Configure Vercel runtime OIDC / AI Gateway access, or one approved direct hosted provider. Provider secrets remain server-only.";
    }
  }

  if (item.id === "capture_worker") {
    if (item.missing.includes("SIGNALFLOW_CDP_BROWSER_WS_ENDPOINT")) {
      return "Configure one approved server-only WSS CDP browser endpoint. Add the bearer-token setting only when that browser provider requires it, then run Test browser worker.";
    }
    if (item.missing.includes("SIGNALFLOW_CDP_BROWSER_ACCESS")) {
      return "The browser endpoint is configured but did not pass the live CDP probe. Check provider access and transport configuration before running capture acceptance.";
    }
  }

  return "";
}

export default function Gp2ReadinessPanel() {
  const [state, setState] = useState({ loading: true, readiness: null, error: null });
  const [recovery, setRecovery] = useState({ status: "idle", message: "" });

  async function refresh({ liveCapture = false } = {}) {
    setState((current) => ({ ...current, loading: true, error: null }));
    try {
      const endpoint = liveCapture ? "/api/gp2/readiness?capture_probe=1" : "/api/gp2/readiness";
      const response = await fetch(endpoint, {
        cache: "no-store",
        credentials: "same-origin",
      });
      const body = await readJson(response);
      setState({ loading: false, readiness: normalizeReadiness(body), error: null });
    } catch (error) {
      setState({ loading: false, readiness: null, error });
    }
  }

  async function recoverBlockedWork() {
    setRecovery({ status: "working", message: "" });
    try {
      const response = await fetch("/api/gp2/recovery", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const body = await readJson(response);
      const recoveredCount = Math.max(0, Math.min(3, Number(body?.recoveredCount || 0)));
      setRecovery({
        status: "success",
        message: recoveredCount > 0
          ? `${recoveredCount} blocked ${recoveredCount === 1 ? "job was" : "jobs were"} requeued. Durable processing has restarted.`
          : "No recoverable blocked opportunity work is waiting right now.",
      });
      await refresh();
    } catch (error) {
      setRecovery({
        status: "error",
        message: error?.code === "gp2_inference_not_ready"
          ? "Inference is still blocked, so SignalFlow did not requeue any failed work. Fix the inference route and recheck first."
          : "SignalFlow could not restart blocked work safely. No manual database change is required; recheck automation health before retrying.",
      });
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const checks = state.readiness?.checks || [];
  const readyCount = checks.filter((item) => readinessState(item) === "ready").length;
  const totalCount = checks.length;
  const directMissingCount = checks.filter((item) => readinessState(item) === "missing").length;
  const inferenceReady = checks.some((item) => item.id === "inference" && item.configured);
  const inferenceUnverified = checks.some((item) => readinessState(item) === "unverified");
  const recoveryBusy = recovery.status === "working";

  return (
    <section className={styles.panel} aria-labelledby="gp2-readiness-title">
      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Automation health</p>
          <h2 id="gp2-readiness-title">Can SignalFlow run the full GitHub workflow?</h2>
          <p>This is a technical health check for the automation behind GitHub evidence, screenshots, and exact review. It should support the connection flow—not become the connection flow.</p>
        </div>
        <div className={styles.actions}>
          {totalCount > 0 && <span className={styles.summary}>{readyCount}/{totalCount} ready</span>}
          <button type="button" onClick={() => void refresh({ liveCapture: true })} disabled={state.loading || recoveryBusy}>
            {state.loading ? "Checking…" : "Test browser worker"}
          </button>
          <button
            type="button"
            onClick={() => void recoverBlockedWork()}
            disabled={state.loading || recoveryBusy || !inferenceReady}
            title={inferenceReady ? "Restart recoverable opportunity work that failed during an inference outage." : "Inference must be healthy before blocked work can be retried."}
          >
            {recoveryBusy ? "Restarting…" : "Retry blocked work"}
          </button>
          <button type="button" onClick={() => void refresh()} disabled={state.loading || recoveryBusy}>
            {state.loading ? "Checking…" : "Recheck"}
          </button>
        </div>
      </div>

      {recovery.message && (
        <div className={styles.statusBox} data-tone={recovery.status === "error" ? "attention" : "neutral"}>
          <strong>{recovery.status === "error" ? "Recovery did not run" : "Recovery check complete"}</strong>
          <p>{recovery.message}</p>
        </div>
      )}

      {state.loading ? (
        <div className={styles.statusBox}>Checking protected automation health…</div>
      ) : state.error?.status === 401 ? (
        <div className={styles.statusBox} data-tone="neutral">
          <strong>Automation details are private</strong>
          <p>Unlock the workspace in the GitHub connection section above. This health check will become available automatically in the same owner session.</p>
        </div>
      ) : state.error?.code === "owner_access_unconfigured" ? (
        <div className={styles.statusBox} data-tone="attention">
          <strong>Owner lock configuration required</strong>
          <p>This public hosted deployment must configure its private owner access lock before protected automation readiness can be inspected.</p>
        </div>
      ) : state.error ? (
        <div className={styles.statusBox} data-tone="attention">
          <strong>Automation health check unavailable</strong>
          <p>SignalFlow could not read the protected readiness contract. The connection workflow remains unchanged; recheck after the owner session and deployment are healthy.</p>
        </div>
      ) : (
        <>
          <div className={styles.overall} data-ready={state.readiness.ready && !inferenceUnverified}>
            <div>
              <strong>{state.readiness.ready ? (inferenceUnverified ? "Model configured · drafting unverified" : "Automation infrastructure is ready") : `${directMissingCount} direct setup ${directMissingCount === 1 ? "item" : "items"} still need attention`}</strong>
              <span>{state.readiness.ready ? (inferenceUnverified ? "The model route is configured. Preparing a draft verifies whether it can generate." : "The production dependencies needed for the full workflow are configured.") : "Fix the direct setup items once. Downstream blocked checks will clear when their dependency becomes ready."}</span>
            </div>
            <i aria-hidden="true" />
          </div>

          <details className={styles.details}>
            <summary>
              <span>Technical readiness details</span>
              <small>{readyCount} of {totalCount} checks ready</small>
            </summary>
            <p className={styles.detailsIntro}>Each missing setting is shown only at the dependency that owns it. The browser worker live check runs only when you request it because opening a remote browser connection can consume provider runtime. Blocked inference work is retried only after the inference health check is genuinely ready.</p>
            <div className={styles.grid}>
              {checks.map((item) => {
                const itemState = readinessState(item);
                return (
                  <article className={styles.check} key={item.id} data-state={itemState}>
                    <div className={styles.checkHeading}>
                      <span className={styles.dot} aria-hidden="true" />
                      <strong>{item.label}</strong>
                      <small>{itemState === "ready" ? "Ready" : itemState === "unverified" ? "Configured" : itemState === "blocked" ? "Blocked" : "Missing"}</small>
                    </div>
                    {item.environment && <p>Capture environment: <code>{item.environment}</code></p>}
                    {item.id === "capture_worker" && item.liveChecked && (
                      <p>Live worker check: <strong>{runtimeStatusLabel(item.runtimeStatus)}</strong></p>
                    )}
                    {itemState === "unverified" && <p>Draft generation has not been verified.</p>}
                    {item.id === "inference" && item.gatewayStatus && (
                      <p>Vercel AI Gateway: <strong>{gatewayStatusLabel(item.gatewayStatus)}</strong></p>
                    )}
                    {item.missing.length > 0 && (
                      <ul className={styles.missing} aria-label={`Missing settings for ${item.label}`}>
                        {item.missing.map((name) => <li key={name}><code>{name}</code></li>)}
                      </ul>
                    )}
                    {item.blockedBy.length > 0 && (
                      <p className={styles.blocked}>
                        Blocked by {item.blockedBy.map((id) => CHECK_LABELS[id]).join(", ")}. It will recheck automatically after that dependency is configured.
                      </p>
                    )}
                    {blockerGuidance(item) && (
                      <p className={styles.blocked}>{blockerGuidance(item)}</p>
                    )}
                  </article>
                );
              })}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
