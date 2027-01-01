import test from "node:test";
import assert from "node:assert/strict";
import { createManualContentSignal } from "../lib/domain/contentSignals.mjs";
import { createBrowserHostedSignalClient } from "../lib/infrastructure/browserHostedSignalClient.mjs";
import { createBrowserHostedContentOpportunityClient } from "../lib/infrastructure/browserHostedContentOpportunityClient.mjs";

test("manual workspace capture and reopen use the same canonical server record without evaluation", async () => {
  const input = { headline: "A routing decision", summary: "Choose the data boundary first.", privacyClassification: "workspace_private" };
  const saved = createManualContentSignal({ ...input, workspaceId: "owner", signalId: "s1", observedAt: "2026-01-01T00:00:00Z" });
  const calls = [];
  const fetchImpl = async (path, request) => {
    assert.equal(path, "/api/signals");
    assert.equal(request.cache, "no-store");
    assert.equal(request.credentials, "same-origin");
    calls.push(request.method);
    if (request.method === "POST") {
      assert.deepEqual(JSON.parse(request.body), input);
      return Response.json({ ok: true, signal: saved }, { status: 201 });
    }
    return Response.json({ ok: true, signals: [saved] });
  };
  const first = await createBrowserHostedSignalClient({ fetchImpl }).createManualSignal(input);
  assert.deepEqual(await createBrowserHostedSignalClient({ fetchImpl }).listSignals(), [first]);
  assert.deepEqual(calls, ["POST", "GET"]);
});

test("local-only thoughts never request workspace storage", async () => {
  const client = createBrowserHostedSignalClient({ fetchImpl: () => assert.fail("unexpected request") });
  for (const privacyClassification of ["device_private", "restricted"]) {
    await assert.rejects(client.createManualSignal({ privacyClassification }), /this device/);
  }
});

test("open in Plan requests a cached evaluation and reports a normal service failure", async () => {
  const client = createBrowserHostedContentOpportunityClient({
    async fetchImpl(path, request) {
      assert.equal(path, "/api/opportunities");
      assert.equal(request.method, "PATCH");
      assert.deepEqual(JSON.parse(request.body), { action: "evaluate", signalId: "s1" });
      return Response.json({ ok: false, error: "Model unavailable." }, { status: 503 });
    },
  });
  await assert.rejects(client.evaluateSignal("s1"), /Model unavailable/);
});
