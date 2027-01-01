import test from "node:test";
import assert from "node:assert/strict";

import { createCampaignAggregate } from "../lib/domain/campaign.mjs";
import {
  evaluateProviderReadiness,
  getProviderCredentialPlacement,
  isForbiddenGenerationMode,
  pickRecommendedProvider,
} from "../lib/studio/providerReadiness.mjs";
import {
  assertModelGenerationProvider,
  canUseServerProviderConfiguration,
} from "../lib/ai/generationPolicy.mjs";

test("template and prompt-only modes are rejected", () => {
  for (const provider of ["", "template", "offline", "prompt"]) {
    assert.equal(isForbiddenGenerationMode(provider), true);
    assert.throws(() => assertModelGenerationProvider(provider), /real model provider/i);
  }
});

test("configured server providers are ready without exposing a key", () => {
  const result = evaluateProviderReadiness({
    provider: "openai",
    status: { available: true, configured: true },
  });
  assert.equal(result.ready, true);
  assert.equal(result.source, "server");
  assert.equal(
    getProviderCredentialPlacement({
      provider: "openai",
      status: { available: true, configured: true },
    }),
    "advanced",
  );
});

test("first-run cloud providers expose a temporary key in the primary setup", () => {
  for (const provider of ["gemini", "openai", "claude", "openrouter", "groq"]) {
    assert.equal(
      getProviderCredentialPlacement({
        provider,
        status: { available: true, configured: false },
      }),
      "primary",
    );
  }
});

test("custom and local routes keep credential or endpoint overrides advanced", () => {
  assert.equal(
    getProviderCredentialPlacement({
      provider: "custom",
      status: { available: true, configured: false },
    }),
    "advanced",
  );
  assert.equal(
    getProviderCredentialPlacement({
      provider: "ollama",
      status: { available: true, configured: false },
    }),
    "hidden",
  );
  assert.equal(
    getProviderCredentialPlacement({
      provider: "lmstudio",
      status: { available: true, configured: false },
    }),
    "hidden",
  );
});

test("capability-unavailable providers fail closed and expose no credential input", () => {
  const status = {
    available: false,
    reason: "Local model endpoints are owner-only on this hosted deployment.",
  };
  const result = evaluateProviderReadiness({
    provider: "ollama",
    baseUrl: "https://models.example.test",
    status,
  });
  assert.equal(result.ready, false);
  assert.equal(result.source, "unavailable");
  assert.match(result.reason, /owner-only/i);
  assert.equal(getProviderCredentialPlacement({ provider: "ollama", status }), "hidden");
});

test("temporary credentials are excluded from persisted campaign briefs", () => {
  const campaign = createCampaignAggregate({
    title: "Credential safety",
    channels: ["linkedin"],
    posts: { linkedin: "Safe draft" },
    generatedPosts: { linkedin: "Safe draft" },
    brief: {
      projectName: "Credential safety",
      provider: "gemini",
      apiKey: "must-not-persist",
      audience: "Builders",
    },
    updatedAt: "2026-08-01T00:00:00.000Z",
  });

  assert.equal(Object.hasOwn(campaign.brief, "apiKey"), false);
  assert.doesNotMatch(JSON.stringify(campaign), /must-not-persist/);
});

test("hosted server keys remain owner-only", () => {
  assert.equal(
    canUseServerProviderConfiguration({ publicHosted: true, allowServerKey: false }),
    false,
  );
  assert.equal(
    canUseServerProviderConfiguration({ publicHosted: true, allowServerKey: true }),
    true,
  );
  assert.equal(
    canUseServerProviderConfiguration({ publicHosted: false, allowServerKey: false }),
    true,
  );
});

test("cloud providers require server configuration or a temporary key", () => {
  assert.equal(evaluateProviderReadiness({ provider: "gemini" }).ready, false);
  assert.equal(
    evaluateProviderReadiness({ provider: "gemini", apiKey: "temporary-key" }).ready,
    true,
  );
});

test("hosted local providers require a reachable endpoint", () => {
  assert.equal(
    evaluateProviderReadiness({
      provider: "ollama",
      status: { available: true, requiresBaseUrl: true },
    }).ready,
    false,
  );
  assert.equal(
    evaluateProviderReadiness({
      provider: "ollama",
      baseUrl: "https://trusted-model.example/v1",
      status: { available: true, requiresBaseUrl: true },
    }).ready,
    true,
  );
});

test("custom provider requires a base URL", () => {
  assert.equal(evaluateProviderReadiness({ provider: "custom", apiKey: "key" }).ready, false);
  assert.equal(
    evaluateProviderReadiness({ provider: "custom", baseUrl: "https://models.example.com/v1" }).ready,
    true,
  );
});

test("recommended provider prefers configured and available deployment routes", () => {
  assert.equal(
    pickRecommendedProvider({
      defaultProvider: "openai",
      statuses: {
        openai: { available: true, configured: true },
        gemini: { available: true, configured: true },
      },
    }),
    "openai",
  );
  assert.equal(
    pickRecommendedProvider({
      defaultProvider: "openai",
      statuses: {
        openai: { available: false, configured: true },
        groq: { available: true, configured: true },
      },
    }),
    "groq",
  );
});

test("default local routes can be tested without claiming they are connected", () => {
  const reason = "Ollama has an endpoint option. Test its connection before generating.";
  const readiness = evaluateProviderReadiness({
    provider: "ollama",
    status: { available: true, configured: true, isLocal: true, reason },
  });
  assert.equal(readiness.ready, true);
  assert.equal(readiness.reason, reason);
  assert.equal(evaluateProviderReadiness({
    provider: "lmstudio",
    status: { available: true, configured: true, isLocal: true },
  }).reason, "A local endpoint is available to try. Test its connection before generating.");
});
