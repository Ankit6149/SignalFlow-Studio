import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { createInferenceTask } from "../lib/inference/inferenceTasks.mjs";

const frontend = new URL("../", import.meta.url).href;
const recoveryRoute = `${frontend}app/api/gp2/recovery/route.js`;
const runtimeKey = Symbol.for("signalflow.hostedModelRouteIntegration");
const catalogUrl = "https://ai-gateway.vercel.sh/v1/models?include_availability=true";
const gatewayUrl = "https://ai-gateway.vercel.sh/v1/chat/completions";
const directUrl = "https://api.openai.com/v1/chat/completions";
const configuredModel = "fixture/configured-model";
const legacyModel = "fixture/gateway-model";
const defaultEnv = {
  DEFAULT_MODEL_PROVIDER: "vercel_gateway",
  DEFAULT_MODEL_NAME: configuredModel,
  VERCEL_AI_GATEWAY_MODEL: legacyModel,
};

function projectModule(url) {
  return url?.startsWith(`${frontend}app/`) || url?.startsWith(`${frontend}lib/`);
}

function importRoutes() {
  // Use the production route handlers and inference adapters. Only the scheduler
  // and the recovery database/worker factories are replaced here.
  const fakes = new Map([
    ["next/server", `export const after = (run) => globalThis[Symbol.for("${Symbol.keyFor(runtimeKey)}")].scheduled.push(run);`],
    ["../../../../lib/server/signalOpportunityWorkerDependencies.mjs", `
      const fixture = () => globalThis[Symbol.for("${Symbol.keyFor(runtimeKey)}")];
      export const createProductionGp2OpportunityRecoveryApplication = () => ({ requeueBlocked: fixture().requeue });
      export const createProductionSignalOpportunityWorker = () => ({ processNext: fixture().processNext });
    `],
  ]);
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      return nextLoad(url, projectModule(url) && url.endsWith(".js") ? { ...context, format: "module" } : context);
    },
    resolve(specifier, context, nextResolve) {
      if (context.parentURL === recoveryRoute && fakes.has(specifier)) {
        return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(fakes.get(specifier))}` };
      }
      if (projectModule(context.parentURL) && /^\.{1,2}\//.test(specifier) && !/\.\w+$/.test(specifier)) {
        return nextResolve(`${specifier}.js`, context);
      }
      return nextResolve(specifier, context);
    },
  });
  return Promise.all([
    import("../app/api/gp2/readiness/route.js"),
    import("../app/api/gp2/recovery/route.js"),
    import("../app/api/intelligence/opportunity/route.js"),
  ]).finally(() => hooks.deregister());
}

function opportunityRequest({ headers, ...route } = {}) {
  return new Request("http://localhost/api/intelligence/opportunity", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({
      ...route,
      task: createInferenceTask({
        taskId: "fixture-task",
        workspaceId: "fixture-workspace",
        taskType: "opportunity_evaluation",
        dataClassification: "workspace_private",
        inputRefs: ["fixture-signal"],
        createdAt: "2026-08-18T17:15:00.000Z",
      }),
      input: { signal: {
        signalId: "fixture-signal",
        workspaceId: "fixture-workspace",
        headline: "Synthetic thought",
        privacyClassification: "workspace_private",
      } },
    }),
  });
}

test("readiness, recovery and opportunity inference share the same operational route", async (t) => {
  const originalEnv = process.env;
  process.env = {};
  t.after(() => { process.env = originalEnv; });
  const [readiness, recovery, opportunity] = await importRoutes();
  const calls = [];
  const requeued = [];
  const scheduled = [];
  let workerSteps = 0;
  let catalogStatus = 200;
  let eligibleModels = [];
  globalThis[runtimeKey] = {
    scheduled,
    async requeue(options) {
      requeued.push(options);
      return { workspaceId: "owner-fixture", jobIds: ["fixture-recovered"] };
    },
    async processNext() {
      workerSteps += 1;
      return { status: "idle" };
    },
  };
  t.after(() => { delete globalThis[runtimeKey]; });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const authorization = new Headers(options.headers).get("authorization");
    if (url === catalogUrl) {
      calls.push({ url, authorization });
      return Response.json({ data: eligibleModels.map((id) => ({
        id, type: "language", model_eligibility: { status: "eligible" },
      })) }, { status: catalogStatus });
    }
    assert.ok(url === gatewayUrl || url === directUrl, `Unexpected synthetic fetch: ${url}`);
    const { model } = JSON.parse(options.body);
    calls.push({ url, authorization, model });
    return Response.json({ choices: [{ message: { content: JSON.stringify({ recommendation: "hold" }) } }] });
  });

  function scenario(env, { status = 200, models = [configuredModel] } = {}) {
    process.env = { ...defaultEnv, ...env };
    catalogStatus = status;
    eligibleModels = models;
    calls.length = 0;
    requeued.length = 0;
    scheduled.length = 0;
    workerSteps = 0;
  }

  async function checkReadiness(headers) {
    const response = await readiness.GET(new Request("http://localhost/api/gp2/readiness", { headers }));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    const payload = await response.json();
    assert.doesNotMatch(JSON.stringify(payload), /fixture-(gateway|oidc)/);
    return payload.gp2.checks.find((check) => check.id === "inference");
  }

  function recover(headers) {
    return recovery.POST(new Request("http://localhost/api/gp2/recovery", { method: "POST", headers }));
  }

  await t.test("owner denial stops all three handlers before inference or recovery work", async () => {
    scenario({ SIGNALFLOW_ACCESS_KEY: "fixture-lock", AI_GATEWAY_API_KEY: "fixture-gateway" });
    const readinessDenied = await readiness.GET(new Request("http://localhost/api/gp2/readiness"));
    const inferenceDenied = await opportunity.POST(opportunityRequest());
    assert.equal(readinessDenied.status, 401);
    assert.equal(inferenceDenied.status, 401);
    assert.equal((await inferenceDenied.json()).code, "owner_session_required");
    assert.equal((await recover()).status, 401);
    assert.deepEqual([calls, requeued, scheduled], [[], [], []]);
  });

  for (const { name, env, headers, token } of [
    { name: "Gateway key alone", env: { AI_GATEWAY_API_KEY: "fixture-gateway" }, token: "fixture-gateway" },
    { name: "Gateway key ahead of OIDC", env: { AI_GATEWAY_API_KEY: "fixture-gateway", VERCEL_OIDC_TOKEN: "fixture-oidc-env" }, headers: { "x-vercel-oidc-token": "fixture-oidc-header" }, token: "fixture-gateway" },
    { name: "environment OIDC after malformed key", env: { AI_GATEWAY_API_KEY: "bad\nfixture", VERCEL_OIDC_TOKEN: "fixture-oidc-env" }, headers: { "x-vercel-oidc-token": "fixture-oidc-header" }, token: "fixture-oidc-env" },
  ]) {
    await t.test(`selected model and mocked authorization agree across handlers with ${name}`, async () => {
      scenario(env);
      const status = await checkReadiness(headers);
      const generated = await opportunity.POST(opportunityRequest({ headers }));
      const recovered = await recover(headers);
      assert.equal(status.provider, "vercel_gateway");
      assert.equal(status.verification, "gateway_eligible");
      assert.equal(generated.status, 200);
      assert.equal((await generated.json()).provenance.model, configuredModel);
      assert.equal(recovered.status, 202);
      assert.deepEqual(await recovered.json(), { ok: true, recoveredCount: 1, processingStarted: true });
      const authorization = `Bearer ${token}`;
      assert.deepEqual(calls, [
        { url: catalogUrl, authorization },
        { url: catalogUrl, authorization },
        { url: gatewayUrl, authorization, model: configuredModel },
        { url: catalogUrl, authorization },
      ]);
      assert.deepEqual(requeued, [{ limit: 3 }]);
      assert.equal(workerSteps, 0);
      assert.equal(scheduled.length, 1);
      await scheduled[0]();
      assert.equal(workerSteps, 1);
    });
  }

  await t.test("request-only OIDC can draft but cannot authorize durable recovery", async () => {
    const headers = { "x-vercel-oidc-token": "fixture-oidc-header" };
    scenario({});
    assert.equal((await checkReadiness(headers)).verification, "gateway_eligible");
    assert.equal((await opportunity.POST(opportunityRequest({ headers }))).status, 200);
    const recovered = await recover(headers);
    assert.equal(recovered.status, 409);
    assert.equal((await recovered.json()).code, "gp2_inference_not_ready");
    assert.deepEqual(calls.map(({ url }) => url), [catalogUrl, catalogUrl, gatewayUrl]);
    assert.deepEqual([requeued, scheduled], [[], []]);
  });

  await t.test("durable recovery can use its configured direct route despite inbound request-only OIDC", async () => {
    scenario({ OPENAI_API_KEY: "fixture-direct" });
    const recovered = await recover({ "x-vercel-oidc-token": "fixture-oidc-header" });
    assert.equal(recovered.status, 202);
    assert.deepEqual(calls, []);
    assert.deepEqual(requeued, [{ limit: 3 }]);
  });

  await t.test("recovery resumes an interrupted callback without spending its budget on older work", async () => {
    scenario({ OPENAI_API_KEY: "fixture-direct" });
    const fixture = globalThis[runtimeKey];
    const original = { requeue: fixture.requeue, processNext: fixture.processNext };
    const jobs = [
      ...Array.from({ length: 4 }, (_, index) => ({ jobId: `older-${index}`, workspaceId: "another-workspace", status: "pending" })),
      { jobId: "blocked-a", workspaceId: "owner-fixture", status: "dead", recoverable: true },
      { jobId: "blocked-b", workspaceId: "owner-fixture", status: "dead", recoverable: true },
    ];
    const claimed = [];
    fixture.requeue = async () => {
      const recovered = jobs.filter((job) => job.recoverable && ["dead", "pending"].includes(job.status));
      for (const job of recovered) job.status = "pending";
      return { workspaceId: "owner-fixture", jobIds: recovered.map((job) => job.jobId) };
    };
    fixture.processNext = async (target) => {
      const claimedJob = jobs.find((job) => job.status === "pending"
        && (!target || (job.jobId === target.jobId && job.workspaceId === target.workspaceId)));
      if (!claimedJob) return { status: "idle" };
      claimedJob.status = "completed";
      claimed.push(claimedJob.jobId);
      return { status: "completed" };
    };
    try {
      assert.equal((await recover()).status, 202);
      assert.equal(scheduled.length, 1);
      scheduled.shift(); // The host stopped before the first after-response callback ran.
      assert.equal((await recover()).status, 202);
      await scheduled.shift()();
      assert.deepEqual(claimed, ["blocked-a", "blocked-b"]);
      assert.equal(jobs.filter((job) => job.status === "pending" && !job.recoverable).length, 4);
    } finally {
      Object.assign(fixture, original);
    }
  });

  await t.test("another eligible model cannot satisfy readiness or recovery for the configured model", async () => {
    scenario({ AI_GATEWAY_API_KEY: "fixture-gateway" }, { models: [legacyModel] });
    const status = await checkReadiness();
    const generated = await opportunity.POST(opportunityRequest());
    const recovered = await recover();
    assert.equal(status.verification, "unavailable");
    assert.equal(status.gatewayStatus, "model_unavailable");
    assert.equal(generated.status, 503);
    assert.equal((await generated.json()).code, "inference_route_unavailable");
    assert.equal(recovered.status, 409);
    assert.equal((await recovered.json()).code, "gp2_inference_not_ready");
    assert.deepEqual(calls.map(({ url }) => url), [catalogUrl, catalogUrl, catalogUrl]);
    assert.deepEqual([requeued, scheduled], [[], []]);

    const explicit = await opportunity.POST(opportunityRequest({ provider: "vercel_gateway", model: legacyModel }));
    assert.equal(explicit.status, 200);
    assert.equal((await explicit.json()).provenance.model, legacyModel);
    assert.equal(calls.at(-1).model, legacyModel);
  });

  await t.test("automatic fallback uses its own model and keeps explicit requests fail-closed", async () => {
    scenario({ AI_GATEWAY_API_KEY: "fixture-gateway", OPENAI_API_KEY: "fixture-direct" }, { status: 403 });
    const status = await checkReadiness();
    assert.equal(status.provider, "openai");
    assert.equal(status.verification, "configuration_only");
    assert.equal(status.gatewayStatus, "forbidden");
    assert.equal((await recover()).status, 202);
    const generated = await opportunity.POST(opportunityRequest());
    assert.equal(generated.status, 200);
    assert.equal((await generated.json()).provenance.model, "gpt-4o-mini");
    assert.deepEqual(calls.at(-1), { url: directUrl, authorization: "Bearer fixture-direct", model: "gpt-4o-mini" });
    assert.equal((await opportunity.POST(opportunityRequest({ provider: "vercel_gateway" }))).status, 503);
    assert.equal((await opportunity.POST(opportunityRequest({ model: legacyModel }))).status, 503);
    assert.deepEqual(calls.map(({ url }) => url), [catalogUrl, catalogUrl, catalogUrl, directUrl, catalogUrl, catalogUrl]);
  });
});
