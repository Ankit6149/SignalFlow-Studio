import test from "node:test";
import assert from "node:assert/strict";

import {
  inspectHostedInferenceRoute,
  selectHostedInferenceProvider,
  selectOperationalHostedInferenceProvider,
} from "../lib/server/hostedInferenceProviderSelection.mjs";
import { gp2ReadinessStatus } from "../lib/server/gp2Readiness.mjs";
import { readVercelGatewayCredential } from "../lib/server/vercelRuntimeOidc.mjs";

test("forbidden Gateway falls back to configured Gemini without probing generation", async () => {
  let probes = 0;
  const selected = await selectOperationalHostedInferenceProvider({
    env: {
      VERCEL_OIDC_TOKEN: "opaque-oidc",
      GEMINI_API_KEY: "opaque-gemini",
    },
    gatewayCredential: "opaque-oidc",
    probeGatewayAccess: async ({ credential }) => {
      probes += 1;
      assert.equal(credential, "opaque-oidc");
      return { available: false, status: "forbidden", statusCode: 403 };
    },
  });

  assert.equal(probes, 1);
  assert.equal(selected.providerId, "gemini");
  assert.equal(selected.reason, "direct_fallback");
  assert.equal(selected.gatewayAccess.statusCode, 403);
  assert.doesNotMatch(JSON.stringify(selected.gatewayAccess), /opaque-/);
});

test("healthy Gateway remains the automatic hosted route when no direct preference exists", async () => {
  const selected = await selectOperationalHostedInferenceProvider({
    env: { VERCEL_OIDC_TOKEN: "opaque-oidc", OPENAI_API_KEY: "opaque-openai" },
    gatewayCredential: "opaque-oidc",
    probeGatewayAccess: async () => ({ available: true, status: "authorized", statusCode: 200 }),
  });

  assert.equal(selected.providerId, "vercel_gateway");
  assert.equal(selected.reason, "gateway");
});

test("explicit configured direct provider wins without probing Gateway", async () => {
  let probed = false;
  const selected = await selectOperationalHostedInferenceProvider({
    requestedProvider: "openai",
    env: { OPENAI_API_KEY: "opaque-openai", VERCEL_OIDC_TOKEN: "opaque-oidc" },
    gatewayCredential: "opaque-oidc",
    probeGatewayAccess: async () => {
      probed = true;
      return { available: true, status: "authorized", statusCode: 200 };
    },
  });

  assert.equal(probed, false);
  assert.equal(selected.providerId, "openai");
  assert.equal(selected.reason, "requested");
});

test("configured direct DEFAULT_MODEL_PROVIDER wins without probing Gateway", async () => {
  let probed = false;
  const selected = await selectOperationalHostedInferenceProvider({
    env: {
      DEFAULT_MODEL_PROVIDER: "gemini",
      GEMINI_API_KEY: "opaque-gemini",
      VERCEL_OIDC_TOKEN: "opaque-oidc",
    },
    gatewayCredential: "opaque-oidc",
    probeGatewayAccess: async () => {
      probed = true;
      return { available: true, status: "authorized", statusCode: 200 };
    },
  });

  assert.equal(probed, false);
  assert.equal(selected.providerId, "gemini");
  assert.equal(selected.reason, "default");
});

test("unavailable explicit provider fails closed instead of falling back", async () => {
  let probed = false;
  const selected = await selectOperationalHostedInferenceProvider({
    requestedProvider: "openai",
    env: { GEMINI_API_KEY: "opaque-gemini", VERCEL_OIDC_TOKEN: "opaque-oidc" },
    gatewayCredential: "opaque-oidc",
    probeGatewayAccess: async () => {
      probed = true;
      return { available: true, status: "authorized", statusCode: 200 };
    },
  });

  assert.equal(probed, false);
  assert.equal(selected, null);
});

test("local providers are never selected by hosted automatic fallback", () => {
  const selected = selectHostedInferenceProvider({
    env: {
      DEFAULT_MODEL_PROVIDER: "ollama",
      OLLAMA_BASE_URL: "http://127.0.0.1:11434",
    },
    gatewayCredential: "",
    gatewayOperational: false,
  });

  assert.equal(selected, null);
});

test("no configured allowed hosted route fails closed", async () => {
  const selected = await selectOperationalHostedInferenceProvider({
    env: { VERCEL_OIDC_TOKEN: "opaque-oidc" },
    gatewayCredential: "opaque-oidc",
    probeGatewayAccess: async () => ({ available: false, status: "forbidden", statusCode: 403 }),
  });

  assert.equal(selected, null);
});

test("an API-key-only Gateway uses the same credential and model in readiness and drafting", async () => {
  const env = {
    AI_GATEWAY_API_KEY: "gateway-test-fixture",
    DEFAULT_MODEL_PROVIDER: "vercel_gateway",
    DEFAULT_MODEL_NAME: "google/default-selected-model",
    VERCEL_AI_GATEWAY_MODEL: "google/older-configured-model",
  };
  const gatewayCredential = readVercelGatewayCredential(new Request("https://example.test"), env);
  const probed = [];
  const options = {
    env,
    gatewayCredential,
    probeGatewayAccess: async ({ credential, modelId }) => {
      assert.equal(credential, "gateway-test-fixture");
      probed.push(modelId);
      return { available: true, status: "authorized", statusCode: 200 };
    },
  };

  const inferenceRoute = await inspectHostedInferenceRoute(options);
  const draftRoute = await selectOperationalHostedInferenceProvider(options);
  const readiness = gp2ReadinessStatus(env, { inferenceRoute });
  const inference = readiness.checks.find((check) => check.id === "inference");
  assert.equal(inference.provider, draftRoute.providerId);
  assert.equal(inference.verification, "gateway_eligible");
  assert.equal(draftRoute.model, "google/default-selected-model");
  assert.deepEqual(probed, [draftRoute.model, draftRoute.model]);
  assert.doesNotMatch(JSON.stringify(readiness), /gateway-test-fixture/);
});

test("an eligible catalog model cannot mask an unavailable generation model", async () => {
  const env = {
    AI_GATEWAY_API_KEY: "gateway-test-fixture",
    DEFAULT_MODEL_NAME: "google/unavailable-model",
    VERCEL_AI_GATEWAY_MODEL: "google/available-model",
  };
  const options = {
    env,
    gatewayCredential: readVercelGatewayCredential(null, env),
    probeGatewayAccess: async ({ modelId }) => modelId === env.VERCEL_AI_GATEWAY_MODEL
      ? { available: true, status: "authorized", statusCode: 200 }
      : { available: false, status: "model_unavailable", statusCode: 200 },
  };
  const inferenceRoute = await inspectHostedInferenceRoute(options);
  const readiness = gp2ReadinessStatus(env, { inferenceRoute });
  const inference = readiness.checks.find((check) => check.id === "inference");
  assert.equal(inference.configured, false);
  assert.equal(inference.gatewayStatus, "model_unavailable");
  assert.equal(await selectOperationalHostedInferenceProvider(options), null);
  const explicit = await selectOperationalHostedInferenceProvider({ ...options, requestedModel: env.VERCEL_AI_GATEWAY_MODEL });
  assert.equal(explicit.model, env.VERCEL_AI_GATEWAY_MODEL);
});

test("a configured direct fallback does not inherit the unavailable Gateway's model", async () => {
  const env = {
    DEFAULT_MODEL_PROVIDER: "vercel_gateway",
    DEFAULT_MODEL_NAME: "google/unavailable-model",
    OPENAI_API_KEY: "direct-test-fixture",
  };
  const inferenceRoute = await inspectHostedInferenceRoute({
    env,
    gatewayCredential: "gateway-test-fixture",
    probeGatewayAccess: async () => ({ available: false, status: "model_unavailable", statusCode: 200 }),
  });
  assert.equal(inferenceRoute.selected.providerId, "openai");
  assert.equal(inferenceRoute.selected.model, "gpt-4o-mini");
  const readiness = gp2ReadinessStatus(env, { inferenceRoute });
  const inference = readiness.checks.find((check) => check.id === "inference");
  assert.equal(inference.configured, true);
  assert.equal(inference.verification, "configuration_only");
});

test("a Gateway fallback uses its own model when the configured model has no explicit provider", async () => {
  const route = {
    env: { DEFAULT_MODEL_NAME: "openai/gpt-4o-mini", GEMINI_API_KEY: "fixture" },
    gatewayCredential: "fixture",
    probeGatewayAccess: async ({ modelId }) => {
      assert.equal(modelId, "openai/gpt-4o-mini");
      return { available: false, status: "model_unavailable" };
    },
  };
  const selected = await selectOperationalHostedInferenceProvider(route);
  assert.equal(selected.providerId, "gemini");
  assert.equal(selected.model, selected.meta.defaultModel);
  assert.notEqual(selected.model, route.env.DEFAULT_MODEL_NAME);
  assert.equal(await selectOperationalHostedInferenceProvider({ ...route, requestedModel: "openai/gpt-4o-mini" }), null);
});

test("an explicit model cannot follow a different provider when the preferred route has no credential", async () => {
  const env = { DEFAULT_MODEL_PROVIDER: "vercel_gateway", OPENAI_API_KEY: "fixture-direct" };
  const probeGatewayAccess = () => assert.fail("An unconfigured Gateway should not be probed.");
  const selected = await selectOperationalHostedInferenceProvider({ env, requestedModel: "fixture/gateway-only", probeGatewayAccess });
  assert.equal(selected, null);
  const explicitDirect = await selectOperationalHostedInferenceProvider({
    env, requestedProvider: "openai", requestedModel: "fixture/direct-model", probeGatewayAccess,
  });
  assert.equal(explicitDirect.model, "fixture/direct-model");
  const automatic = await selectOperationalHostedInferenceProvider({ env, probeGatewayAccess });
  assert.equal(automatic.providerId, "openai");
  assert.equal(automatic.model, automatic.meta.defaultModel);
});

test("Gateway model precedence preserves the exact model admitted by the probe", async () => {
  const bothDefaults = {
    DEFAULT_MODEL_PROVIDER: "vercel_gateway",
    DEFAULT_MODEL_NAME: "fixture/configured-default",
    VERCEL_AI_GATEWAY_MODEL: "fixture/gateway-default",
  };
  const cases = [
    { env: bothDefaults, requestedModel: " fixture/explicit ", expected: "fixture/explicit" },
    { env: bothDefaults, expected: "fixture/configured-default" },
    { env: { ...bothDefaults, DEFAULT_MODEL_PROVIDER: "" }, expected: "fixture/configured-default" },
    { env: { ...bothDefaults, DEFAULT_MODEL_PROVIDER: "openai" }, expected: "fixture/gateway-default" },
    { env: { VERCEL_AI_GATEWAY_MODEL: "   " }, expected: "google/gemini-2.5-flash-lite" },
  ];
  for (const { env, requestedModel, expected } of cases) {
    const probes = [];
    const selected = await selectOperationalHostedInferenceProvider({
      env: { ...env },
      requestedModel,
      gatewayCredential: "fixture-gateway",
      probeGatewayAccess: async ({ modelId }) => {
        probes.push(modelId);
        return { available: true, status: "authorized" };
      },
    });
    assert.deepEqual(probes, [expected]);
    assert.equal(selected.model, expected);
  }
});
