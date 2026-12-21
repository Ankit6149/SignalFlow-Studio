import { githubSourceConnectionConfigurationStatus } from "./githubConnectionDependencies.mjs";
import { hostedAssetStorageConfigurationStatus } from "./hostedAssetPreviewDependencies.mjs";
import { hostedScreenshotConfigurationStatus } from "./hostedScreenshotProductionDependencies.mjs";
import { selectHostedInferenceProvider } from "./hostedInferenceProviderSelection.mjs";
import { ownerAccessConfigurationStatus } from "./ownerAccessPolicy.mjs";
import { resolveMediaPreviewReceiptSecret } from "./runtimeSigningSecrets.mjs";

const UPSTREAM_CONFIGURATION = Object.freeze({
  DATABASE_URL: "database",
  SIGNALFLOW_ACCESS_KEY: "owner_lock",
});

const CAPTURE_RUNTIME_STATUSES = new Set([
  "ready",
  "unreachable",
  "protocol_error",
  "configuration_invalid",
  "unavailable",
]);

function present(env, name) {
  return Boolean(String(env?.[name] || "").trim());
}

function unique(values = []) {
  return [...new Set((Array.isArray(values) ? values : []).map(String).filter(Boolean))].sort();
}

function check(id, label, configured, missing = [], details = {}) {
  return Object.freeze({
    id,
    label,
    configured: Boolean(configured),
    missing: unique(missing),
    ...details,
    blockedBy: unique(details.blockedBy),
  });
}

function splitUpstreamMissing(missing = [], readiness = {}) {
  const directMissing = [];
  const blockedBy = [];
  for (const name of unique(missing)) {
    const upstream = UPSTREAM_CONFIGURATION[name];
    if (upstream && readiness[upstream] === false) blockedBy.push(upstream);
    else directMissing.push(name);
  }
  return Object.freeze({ directMissing: unique(directMissing), blockedBy: unique(blockedBy) });
}

function safeCaptureRuntimeStatus(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return CAPTURE_RUNTIME_STATUSES.has(normalized) ? normalized : "unavailable";
}

export function gp2ReadinessStatus(env = process.env, {
  vercelOidcAvailable = false,
  vercelGatewayAccess = null,
  captureWorkerAccess = null,
  inferenceRoute = null,
} = {}) {
  const github = githubSourceConnectionConfigurationStatus(env);
  const storage = hostedAssetStorageConfigurationStatus(env);
  const ownerAccess = ownerAccessConfigurationStatus(env);
  let capture;
  try {
    capture = hostedScreenshotConfigurationStatus(env);
  } catch {
    capture = { configured: false, missing: ["SIGNALFLOW_CAPTURE_ENVIRONMENT"] };
  }

  const databaseReady = present(env, "DATABASE_URL");
  const database = check("database", "Durable database", databaseReady, databaseReady ? [] : ["DATABASE_URL"]);

  const ownerLockReady = !ownerAccess.publicHosted || ownerAccess.configured;
  const ownerLock = check(
    "owner_lock",
    "Owner access lock",
    ownerLockReady,
    ownerLockReady ? [] : ["SIGNALFLOW_ACCESS_KEY"],
  );

  const upstreamReadiness = { database: databaseReady, owner_lock: ownerLockReady };
  const githubRequirements = splitUpstreamMissing(github.missing, upstreamReadiness);
  const githubApp = check(
    "github_app",
    "GitHub App connection",
    github.configured && githubRequirements.blockedBy.length === 0,
    githubRequirements.directMissing,
    { blockedBy: githubRequirements.blockedBy },
  );

  const staticWebhookSecret = present(env, "GITHUB_WEBHOOK_SECRET");
  const manifestWebhookAuthority = github.mode === "manifest" && github.configured;
  const manifestWebhookBlocked = !staticWebhookSecret
    && !manifestWebhookAuthority
    && github.mode !== "legacy_app"
    && !githubApp.configured;
  const webhookReady = staticWebhookSecret || manifestWebhookAuthority;
  const webhook = check(
    "github_webhook",
    "GitHub webhook verification",
    webhookReady,
    webhookReady || manifestWebhookBlocked ? [] : ["GITHUB_WEBHOOK_SECRET"],
    {
      provider: manifestWebhookAuthority ? "github_manifest" : staticWebhookSecret ? "static_env" : null,
      blockedBy: manifestWebhookBlocked ? ["github_app"] : [],
    },
  );

  const storageRequirements = splitUpstreamMissing(storage.missing, upstreamReadiness);
  const privateStorage = check(
    "private_asset_storage",
    "Private Asset storage",
    storage.configured && storageRequirements.blockedBy.length === 0,
    storageRequirements.directMissing,
    { provider: storage.provider || null, blockedBy: storageRequirements.blockedBy },
  );

  const captureAccessKnown = Boolean(captureWorkerAccess)
    && typeof captureWorkerAccess.available === "boolean";
  const captureRuntimeReady = !captureAccessKnown || captureWorkerAccess.available === true;
  const captureConfigured = capture.configured && captureRuntimeReady;
  const captureMissing = capture.configured && captureAccessKnown && !captureRuntimeReady
    ? ["SIGNALFLOW_CDP_BROWSER_ACCESS"]
    : capture.missing;
  const captureWorker = check(
    "capture_worker",
    "Bounded screenshot worker",
    captureConfigured,
    captureMissing,
    {
      environment: capture.environment || null,
      liveChecked: captureAccessKnown,
      runtimeStatus: captureAccessKnown ? safeCaptureRuntimeStatus(captureWorkerAccess.status) : null,
    },
  );

  const previewSecretReady = resolveMediaPreviewReceiptSecret(env).length >= 32;
  const exactPreview = check(
    "exact_media_preview",
    "Exact media visibility receipts",
    previewSecretReady,
    previewSecretReady ? [] : ["SIGNALFLOW_MEDIA_PREVIEW_RECEIPT_SECRET|SIGNALFLOW_ACCESS_KEY"],
  );

  const gatewayCredential = Boolean(vercelOidcAvailable)
    || present(env, "VERCEL_OIDC_TOKEN")
    || present(env, "AI_GATEWAY_API_KEY")
    ? String(env?.AI_GATEWAY_API_KEY || env?.VERCEL_OIDC_TOKEN || "request-scoped-vercel-oidc")
    : "";
  const gatewayAccess = inferenceRoute ? inferenceRoute.gatewayAccess : vercelGatewayAccess;
  const gatewayAccessKnown = typeof gatewayAccess?.available === "boolean";
  const gatewayOperational = !gatewayAccessKnown || gatewayAccess.available === true;
  const selectedInference = inferenceRoute ? inferenceRoute.selected : selectHostedInferenceProvider({
    env,
    gatewayCredential,
    gatewayOperational,
  });
  const inferenceReady = Boolean(selectedInference);
  const gatewayBlockedWithoutFallback = gatewayAccessKnown
    && gatewayAccess.available === false
    && !inferenceReady;
  const inferenceMissing = inferenceReady
    ? []
    : gatewayBlockedWithoutFallback
      ? ["VERCEL_AI_GATEWAY_ACCESS"]
      : ["VERCEL_RUNTIME_OIDC|AI_GATEWAY_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|GEMINI_API_KEY|GROQ_API_KEY|OPENROUTER_API_KEY|CUSTOM_OPENAI_BASE_URL+CUSTOM_OPENAI_API_KEY"];
  const inference = check(
    "inference",
    "Hosted inference route",
    inferenceReady,
    inferenceMissing,
    {
      provider: selectedInference?.providerId || (gatewayBlockedWithoutFallback ? "vercel_gateway" : null),
      selectionReason: selectedInference?.reason || null,
      verification: inferenceReady
        ? (selectedInference.providerId === "vercel_gateway" && gatewayAccess?.available ? "gateway_eligible" : "configuration_only")
        : "unavailable",
      gatewayStatus: gatewayAccessKnown ? String(gatewayAccess.status || "unknown") : null,
      gatewayStatusCode: gatewayAccessKnown && Number.isInteger(gatewayAccess.statusCode)
        ? gatewayAccess.statusCode
        : null,
    },
  );

  const checks = Object.freeze([
    database,
    ownerLock,
    githubApp,
    webhook,
    privateStorage,
    captureWorker,
    exactPreview,
    inference,
  ]);
  const missing = unique(checks.flatMap((item) => item.missing));

  return Object.freeze({
    ready: checks.every((item) => item.configured),
    checks,
    missing,
  });
}
