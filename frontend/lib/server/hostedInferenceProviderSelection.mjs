import { DEFAULT_VERCEL_GATEWAY_MODEL, PROVIDERS } from "../ai/types.js";
import { assertModelGenerationProvider } from "../ai/generationPolicy.mjs";
import { probeVercelGatewayAccess } from "./vercelGatewayAccess.mjs";

export const HOSTED_DIRECT_PROVIDER_ORDER = Object.freeze([
  "gemini",
  "openai",
  "claude",
  "openrouter",
  "groq",
  "custom",
]);

function text(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeSupported(value) {
  const candidate = text(value);
  if (!candidate) return "";
  try {
    return assertModelGenerationProvider(candidate);
  } catch {
    return "";
  }
}

function directConfigured(providerId, env = process.env) {
  switch (providerId) {
    case "gemini": return Boolean(String(env?.GEMINI_API_KEY || "").trim());
    case "openai": return Boolean(String(env?.OPENAI_API_KEY || "").trim());
    case "claude": return Boolean(String(env?.ANTHROPIC_API_KEY || env?.CLAUDE_API_KEY || "").trim());
    case "openrouter": return Boolean(String(env?.OPENROUTER_API_KEY || "").trim());
    case "groq": return Boolean(String(env?.GROQ_API_KEY || "").trim());
    case "custom": return Boolean(
      String(env?.CUSTOM_OPENAI_BASE_URL || "").trim()
      && String(env?.CUSTOM_OPENAI_API_KEY || "").trim()
    );
    default: return false;
  }
}

function selection(providerId, reason, gatewayAccess = null) {
  const meta = PROVIDERS[providerId];
  return meta ? Object.freeze({ providerId, meta, reason, gatewayAccess }) : null;
}

/**
 * Pure hosted/remote provider selection. Explicit requests remain exact: an
 * unavailable explicit provider returns null instead of being replaced by an
 * unrelated provider. Automatic selection never crosses into local inference.
 */
export function selectHostedInferenceProvider({
  requestedProvider = "",
  env = process.env,
  gatewayCredential = "",
  gatewayOperational = true,
  gatewayAccess = null,
} = {}) {
  const requested = normalizeSupported(requestedProvider);
  if (text(requestedProvider)) {
    if (!requested) return null;
    if (requested === "vercel_gateway") {
      return gatewayCredential && gatewayOperational ? selection(requested, "requested", gatewayAccess) : null;
    }
    if (!HOSTED_DIRECT_PROVIDER_ORDER.includes(requested)) return null;
    return directConfigured(requested, env) ? selection(requested, "requested", gatewayAccess) : null;
  }

  const preferred = normalizeSupported(env?.DEFAULT_MODEL_PROVIDER);
  if (preferred) {
    if (preferred === "vercel_gateway") {
      if (gatewayCredential && gatewayOperational) return selection(preferred, "default", gatewayAccess);
    } else if (HOSTED_DIRECT_PROVIDER_ORDER.includes(preferred) && directConfigured(preferred, env)) {
      return selection(preferred, "default", gatewayAccess);
    }
  }

  if (gatewayCredential && gatewayOperational) {
    return selection("vercel_gateway", "gateway", gatewayAccess);
  }

  for (const providerId of HOSTED_DIRECT_PROVIDER_ORDER) {
    if (directConfigured(providerId, env)) return selection(providerId, "direct_fallback", gatewayAccess);
  }

  return null;
}

/**
 * Runtime selector used by hosted inference routes. It avoids a Gateway probe
 * when an explicit/configured direct provider already wins. Otherwise the
 * authenticated model-availability endpoint is probed once before choosing
 * Gateway, so an ineligible/forbidden Gateway cannot mask a configured direct
 * remote fallback.
 */
function selectedModel(providerId, requestedModel, env) {
  const override = String(requestedModel || "").trim();
  if (override) return override;
  const preferred = normalizeSupported(env?.DEFAULT_MODEL_PROVIDER);
  const defaultModel = String(env?.DEFAULT_MODEL_NAME || "").trim();
  if (defaultModel && (!preferred || preferred === providerId)) return defaultModel;
  if (providerId === "vercel_gateway") {
    return String(env?.VERCEL_AI_GATEWAY_MODEL || "").trim() || DEFAULT_VERCEL_GATEWAY_MODEL;
  }
  return PROVIDERS[providerId].defaultModel;
}

export async function inspectHostedInferenceRoute({
  requestedProvider = "",
  requestedModel = "",
  env = process.env,
  gatewayCredential = "",
  probeGatewayAccess = probeVercelGatewayAccess,
} = {}) {
  const options = { requestedProvider, env, gatewayCredential };
  const candidate = selectHostedInferenceProvider(options);
  if (!candidate) return { selected: null, gatewayAccess: null };
  const preferred = normalizeSupported(env?.DEFAULT_MODEL_PROVIDER);
  const hasRequestedModel = Boolean(String(requestedModel || "").trim());
  if (hasRequestedModel && !text(requestedProvider) && preferred && preferred !== candidate.providerId) {
    return { selected: null, gatewayAccess: null };
  }
  const model = selectedModel(candidate.providerId, requestedModel, env);
  if (candidate.providerId !== "vercel_gateway") {
    return { selected: { ...candidate, model }, gatewayAccess: null };
  }

  const gatewayAccess = await probeGatewayAccess({ credential: gatewayCredential, modelId: model });
  if (gatewayAccess?.available === true) {
    return { selected: { ...candidate, model, gatewayAccess }, gatewayAccess };
  }
  if (hasRequestedModel) return { selected: null, gatewayAccess };

  const fallback = selectHostedInferenceProvider({
    ...options,
    gatewayOperational: false,
    gatewayAccess,
  });
  return {
    selected: fallback ? { ...fallback, model: fallback.meta.defaultModel } : null,
    gatewayAccess,
  };
}

export async function selectOperationalHostedInferenceProvider(options) {
  return (await inspectHostedInferenceRoute(options)).selected;
}

export function hostedDirectInferenceConfigured(env = process.env) {
  return HOSTED_DIRECT_PROVIDER_ORDER.some((providerId) => directConfigured(providerId, env));
}
