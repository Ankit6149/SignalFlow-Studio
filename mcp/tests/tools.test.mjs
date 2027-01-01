import test from "node:test";
import assert from "node:assert/strict";

import { createCapabilitySnapshot } from "../../frontend/lib/capabilities/capabilityContract.mjs";
import { campaignInput } from "../../frontend/tests/campaignFixtures.mjs";
import { executeTool, TOOL_DEFINITIONS } from "../lib/tools.mjs";

test("MCP exposes blocking compatibility plus trackable campaign workflow tools", () => {
  assert.deepEqual(
    TOOL_DEFINITIONS.map((tool) => tool.name),
    [
      "signalflow_capabilities",
      "signalflow_provider_status",
      "signalflow_test_provider",
      "signalflow_validate_campaign_input",
      "signalflow_build_strategy",
      "signalflow_generate_destination",
      "signalflow_retry_destination",
      "signalflow_edit_destination",
      "signalflow_get_review_bundle",
      "signalflow_export_campaign",
      "signalflow_start_campaign",
      "signalflow_campaign_status",
      "signalflow_cancel_campaign",
      "signalflow_create_campaign",
      "signalflow_list_workspace_thoughts",
      "signalflow_save_workspace_thought",
      "signalflow_list_workspace_opportunities",
      "signalflow_get_workspace_plan",
      "signalflow_get_approved_copy",
      "signalflow_save_assistant_draft",
    ],
  );
});

test("capability tool consumes the versioned server contract", async () => {
  const snapshot = createCapabilitySnapshot({
    profile: "hosted",
    publicHosted: true,
    session: {
      authenticated: false,
      role: "anonymous",
      canGenerate: true,
    },
    providers: {
      gemini: {
        label: "Gemini",
        available: true,
        supportsTemporaryKey: true,
      },
      ollama: {
        label: "Ollama",
        available: false,
        isLocal: true,
      },
    },
  });
  const fetchImpl = async (url) => {
    assert.equal(url, "https://signalflow.example/api/capabilities");
    return new Response(JSON.stringify(snapshot), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const result = await executeTool("signalflow_capabilities", {}, {
    fetchImpl,
    env: { SIGNALFLOW_BASE_URL: "https://signalflow.example" },
  });

  assert.equal(result.structuredContent.deployment.profile, "hosted");
  assert.equal(result.structuredContent.capabilities.models.providers.gemini.available, true);
  assert.equal(result.structuredContent.capabilities.models.providers.ollama.available, false);
  assert.match(result.content[0].text, /extension delivery unavailable/i);
});

test("capability tool rejects incompatible server schema", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({
    schemaVersion: 99,
    product: "signalflow-studio",
  }), { status: 200, headers: { "Content-Type": "application/json" } });

  await assert.rejects(
    executeTool("signalflow_capabilities", {}, {
      fetchImpl,
      env: { SIGNALFLOW_BASE_URL: "https://signalflow.example" },
    }),
    /unsupported signalflow capability schema/i,
  );
});

test("campaign validation reuses shared limits without calling the backend", async () => {
  let backendCalls = 0;
  const valid = await executeTool("signalflow_validate_campaign_input", {
    projectName: "SignalFlow",
    notes: "Evidence-backed product update.",
    channels: ["linkedin", "x"],
  }, {
    fetchImpl: async () => {
      backendCalls += 1;
      throw new Error("validation must not call the backend");
    },
  });

  assert.equal(valid.isError, false);
  assert.equal(valid.structuredContent.ok, true);
  assert.deepEqual(valid.structuredContent.errors, []);
  assert.equal(backendCalls, 0);

  const tooLarge = await executeTool("signalflow_validate_campaign_input", {
    projectName: "SignalFlow",
    notes: "x".repeat(40_001),
    channels: ["linkedin"],
  });
  assert.equal(tooLarge.isError, true);
  assert.equal(tooLarge.structuredContent.ok, false);
  assert.ok(
    tooLarge.structuredContent.limitIssues.some((issue) =>
      issue.code === "generation_limit.notes_chars" && issue.field === "notes"),
  );
});

test("campaign validation fails safely for cross-workspace source graphs", async () => {
  const result = await executeTool("signalflow_validate_campaign_input", {
    notes: "Evidence",
    channels: ["linkedin"],
    assets: [
      { schemaVersion: 1, assetId: "asset-a", workspaceId: "workspace-a", kind: "file", status: "ready" },
      { schemaVersion: 1, assetId: "asset-b", workspaceId: "workspace-b", kind: "file", status: "ready" },
    ],
  });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.ok, false);
  assert.equal(result.structuredContent.sourceIssue.code, "cross_workspace_reference");
  assert.match(result.structuredContent.sourceIssue.message, /different workspaces/i);
});

test("strategy tool delegates to the owner-authorized hosted planning contract", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    return new Response(JSON.stringify({
      ok: true,
      workspaceId: "owner-workspace",
      opportunityId: "opportunity-123",
      strategy: {
        kind: "NarrativeStrategy",
        narrativeStrategyId: "strategy-123",
        strategyRevision: 2,
        status: "proposed",
      },
      plan: {
        strategy: {
          kind: "NarrativeStrategy",
          narrativeStrategyId: "strategy-123",
          strategyRevision: 2,
          status: "proposed",
        },
        contentPiece: null,
        variants: [],
      },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const result = await executeTool("signalflow_build_strategy", {
    opportunityId: "opportunity-123",
    refresh: true,
  }, {
    fetchImpl,
    env: {
      SIGNALFLOW_BASE_URL: "https://signalflow.example",
      SIGNALFLOW_ACCESS_KEY: "owner-workspace-key",
    },
  });

  assert.equal(result.isError, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://signalflow.example/api/planning");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.headers["x-signalflow-access-key"], "owner-workspace-key");
  assert.deepEqual(calls[0].body, {
    action: "build_strategy",
    opportunityId: "opportunity-123",
    refresh: true,
  });
  assert.equal(result.structuredContent.strategy.narrativeStrategyId, "strategy-123");
  assert.match(result.content[0].text, /strategy-123 revision 2/i);
});

test("strategy tool preserves structured owner authorization failures", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({
    ok: false,
    code: "owner_access_required",
    error: "Owner access is required for hosted planning.",
  }), { status: 401, headers: { "Content-Type": "application/json" } });

  const result = await executeTool("signalflow_build_strategy", {
    opportunityId: "opportunity-123",
  }, {
    fetchImpl,
    env: { SIGNALFLOW_BASE_URL: "https://signalflow.example" },
  });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.code, "owner_access_required");
  assert.match(result.content[0].text, /owner access/i);
});

test("destination workflow tools delegate to canonical hosted review actions", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, options, body });
    return new Response(JSON.stringify({
      ok: true,
      revision: {
        kind: "PlatformVariantRevision",
        platformVariantRevisionId: `revision-${calls.length}`,
        platformVariantId: body.platformVariantId,
      },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const options = {
    fetchImpl,
    env: {
      SIGNALFLOW_BASE_URL: "https://signalflow.example",
      SIGNALFLOW_ACCESS_KEY: "owner-workspace-key",
    },
  };

  const generated = await executeTool("signalflow_generate_destination", {
    platformVariantId: "variant-1",
  }, options);
  const retried = await executeTool("signalflow_retry_destination", {
    platformVariantId: "variant-1",
    expectedCurrentRevisionId: "revision-1",
  }, options);
  const edited = await executeTool("signalflow_edit_destination", {
    platformVariantId: "variant-1",
    expectedCurrentRevisionId: "revision-2",
    content: "Owner-edited destination copy.",
    segments: ["Part 1", "Part 2"],
    format: "thread",
  }, options);

  assert.equal(generated.isError, false);
  assert.equal(retried.isError, false);
  assert.equal(edited.isError, false);
  assert.deepEqual(calls.map((item) => item.url), [
    "https://signalflow.example/api/platform-review",
    "https://signalflow.example/api/platform-review",
    "https://signalflow.example/api/platform-review",
  ]);
  assert.deepEqual(calls.map((item) => item.body.action), [
    "generate_variant",
    "regenerate_variant",
    "edit_revision",
  ]);
  assert.equal(calls[1].body.expectedCurrentRevisionId, "revision-1");
  assert.equal(calls[2].body.expectedCurrentRevisionId, "revision-2");
  assert.equal(calls[2].body.content, "Owner-edited destination copy.");
  assert.deepEqual(calls[2].body.segments, ["Part 1", "Part 2"]);
  assert.equal(calls[0].options.headers["x-signalflow-access-key"], "owner-workspace-key");
});

test("destination retry preserves canonical stale-revision failures", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({
    ok: false,
    code: "stale_revision_context",
    error: "This hosted review surface is stale because a newer current revision exists.",
  }), { status: 409, headers: { "Content-Type": "application/json" } });

  const result = await executeTool("signalflow_retry_destination", {
    platformVariantId: "variant-1",
    expectedCurrentRevisionId: "revision-old",
  }, {
    fetchImpl,
    env: { SIGNALFLOW_BASE_URL: "https://signalflow.example" },
  });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.code, "stale_revision_context");
  assert.match(result.content[0].text, /stale/i);
});

test("review bundle retrieval uses the canonical hosted review GET contract", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({
      ok: true,
      contentPieceId: "content-piece-1",
      bundle: {
        contentPiece: { contentPieceId: "content-piece-1" },
        variants: [
          { platformVariantId: "variant-linkedin", destination: "linkedin" },
          { platformVariantId: "variant-x", destination: "x" },
        ],
      },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const result = await executeTool("signalflow_get_review_bundle", {
    contentPieceId: "content-piece-1",
  }, {
    fetchImpl,
    env: {
      SIGNALFLOW_BASE_URL: "https://signalflow.example",
      SIGNALFLOW_ACCESS_KEY: "owner-workspace-key",
    },
  });

  assert.equal(result.isError, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://signalflow.example/api/platform-review?contentPieceId=content-piece-1");
  assert.equal(calls[0].options.headers["x-signalflow-access-key"], "owner-workspace-key");
  assert.equal(result.structuredContent.bundle.variants.length, 2);
  assert.match(result.content[0].text, /2 destination variants/i);
});

test("campaign export reuses the canonical deterministic export application", async () => {
  const campaign = campaignInput({ title: "SignalFlow export" });

  const markdown = await executeTool("signalflow_export_campaign", {
    format: "markdown",
    campaign,
  });
  assert.equal(markdown.isError, false);
  assert.equal(markdown.structuredContent.filename, "signalflow-export.md");
  assert.equal(markdown.structuredContent.mimeType, "text/markdown");
  assert.match(markdown.content[0].text, /Edited LinkedIn draft — authoritative/);

  const json = await executeTool("signalflow_export_campaign", {
    format: "json",
    campaign,
  });
  assert.equal(json.isError, false);
  assert.equal(json.structuredContent.filename, "signalflow-export.json");
  assert.equal(
    json.structuredContent.projection.campaign.currentDrafts.linkedin.content,
    "Edited LinkedIn draft — authoritative.",
  );
  assert.match(json.content[0].text, /Edited LinkedIn draft — authoritative/);
});

test("campaign tool refuses template generation", async () => {
  await assert.rejects(
    executeTool("signalflow_create_campaign", {
      projectName: "SignalFlow",
      notes: "Evidence",
      provider: "template",
      channels: ["linkedin"],
    }),
    /unsupported model provider/i,
  );
});

test("campaign tool forwards provider secrets from environment, not tool arguments", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    return new Response(JSON.stringify({
      ok: true,
      providerUsed: "gemini",
      generation_status: { linkedin: { status: "generated" } },
      posts: { linkedin: "A generated draft" },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const result = await executeTool("signalflow_create_campaign", {
    projectName: "SignalFlow",
    notes: "A real product brief",
    provider: "gemini",
    channels: ["linkedin"],
  }, {
    fetchImpl,
    env: {
      SIGNALFLOW_BASE_URL: "https://signalflow.example",
      SIGNALFLOW_ACCESS_KEY: "workspace-secret",
      SIGNALFLOW_GEMINI_API_KEY: "provider-secret",
    },
  });

  assert.equal(result.isError, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://signalflow.example/api/launch_kit");
  assert.equal(calls[0].options.headers["x-signalflow-access-key"], "workspace-secret");
  assert.equal(calls[0].body.providerApiKey, "provider-secret");
  assert.equal(calls[0].body.generator, "gemini");
});

test("API failures become structured MCP errors instead of fake campaign output", async () => {
  const providerError = {
    code: "provider_invalid_credentials",
    message: "OpenAI rejected or is missing the configured credentials.",
    retryable: false,
    recoveryAction: "replace_key",
    httpStatus: 401,
    provider: "openai",
    model: "gpt-test",
    correlationId: "provider-test-1",
  };
  const fetchImpl = async () => new Response(
    JSON.stringify({
      ok: false,
      error: providerError.message,
      providerError,
      warnings: [providerError.message],
    }),
    { status: 401, headers: { "Content-Type": "application/json" } },
  );

  const result = await executeTool("signalflow_create_campaign", {
    projectName: "SignalFlow",
    notes: "A real product brief",
    provider: "openai",
    channels: ["blog"],
  }, { fetchImpl, env: { SIGNALFLOW_BASE_URL: "https://signalflow.example" } });

  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /rejected or is missing/i);
  assert.deepEqual(result.structuredContent.providerError, providerError);
  assert.equal(result.structuredContent.ok, false);
  assert.equal("posts" in result.structuredContent, false);
});


test("trackable campaign tools start, inspect, and cancel through the shared execution registry", async () => {
  const calls = [];
  const fakeRegistry = {
    start(run, options) {
      calls.push({ type: "start", run, options });
      return {
        id: "campaign-123",
        status: "queued",
        phase: "queued",
        metadata: options.metadata,
      };
    },
    get(jobId) {
      calls.push({ type: "get", jobId });
      return {
        id: jobId,
        status: "running",
        phase: "generating",
        progress: { completedDestinations: 1, totalDestinations: 2 },
      };
    },
    cancel(jobId) {
      calls.push({ type: "cancel", jobId });
      return {
        id: jobId,
        status: "running",
        phase: "cancelling",
        cancellationRequested: true,
      };
    },
  };

  const started = await executeTool("signalflow_start_campaign", {
    projectName: "SignalFlow",
    notes: "Evidence",
    provider: "gemini",
    channels: ["linkedin", "x"],
  }, { executionRegistry: fakeRegistry });

  assert.equal(started.isError, false);
  assert.equal(started.structuredContent.job.id, "campaign-123");
  assert.equal(calls[0].options.executionKey, "project:signalflow");
  assert.deepEqual(calls[0].options.metadata.channels, ["linkedin", "x"]);

  const status = await executeTool("signalflow_campaign_status", {
    jobId: "campaign-123",
  }, { executionRegistry: fakeRegistry });
  assert.equal(status.structuredContent.job.status, "running");
  assert.equal(status.structuredContent.job.progress.completedDestinations, 1);

  const cancelled = await executeTool("signalflow_cancel_campaign", {
    jobId: "campaign-123",
  }, { executionRegistry: fakeRegistry });
  assert.equal(cancelled.structuredContent.job.phase, "cancelling");
  assert.equal(cancelled.structuredContent.job.cancellationRequested, true);
});

test("trackable campaign status fails safely for unknown job IDs", async () => {
  const result = await executeTool("signalflow_campaign_status", {
    jobId: "missing",
  }, {
    executionRegistry: {
      get() { return null; },
      cancel() { return null; },
      start() { throw new Error("not used"); },
    },
  });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.code, "campaign_job_not_found");
});

test("MCP previews an assistant source and saves one exact unapproved draft through the owner review API", async () => {
  const calls = [];
  const previewToken = "a".repeat(64);
  const options = {
    env: { SIGNALFLOW_BASE_URL: "http://127.0.0.1:8372" },
    async fetchImpl(url, request) {
      calls.push({ url, method: request.method, body: request.body ? JSON.parse(request.body) : null });
      const body = calls.length === 1
        ? { ok: true, assistantDraft: { destination: "x", previewToken } }
        : calls.length === 2
          ? { ok: true, revision: { platformVariantRevisionId: "revision-assistant", status: "review", origin: "assistant_supplied" } }
          : { ok: false, code: "owner_session_required", error: "Unlock owner access." };
      return new Response(JSON.stringify(body), { status: calls.length <= 2 ? 200 : 401 });
    },
  };
  const preview = await executeTool("signalflow_get_review_bundle", {
    contentPieceId: "piece-safe", assistantDraftVariantId: "variant-x",
  }, options);
  assert.equal(preview.structuredContent.assistantDraft.previewToken, previewToken);
  assert.equal(calls[0].url, "http://127.0.0.1:8372/api/platform-review?contentPieceId=piece-safe&assistantDraftVariantId=variant-x");
  const args = { contentPieceId: "piece-safe", platformVariantId: "variant-x", previewToken, content: "The supplied draft." };
  const saved = await executeTool("signalflow_save_assistant_draft", args, options);
  assert.equal(saved.structuredContent.revision.origin, "assistant_supplied");
  assert.match(saved.content[0].text, /saved unapproved revision/);
  assert.deepEqual(calls[1], {
    url: "http://127.0.0.1:8372/api/platform-review",
    method: "POST",
    body: { action: "save_assistant_draft", ...args },
  });
  const denied = await executeTool("signalflow_save_assistant_draft", args, options);
  assert.equal(denied.isError, true);
  assert.equal(denied.structuredContent.code, "owner_session_required");
});
