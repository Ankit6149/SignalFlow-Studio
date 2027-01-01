import test from "node:test";
import assert from "node:assert/strict";
import {
  createServerNarrativeStrategyInferenceAdapter,
  createServerOpportunityInferenceAdapter,
  createServerPlatformWorkflowInferenceAdapter,
  createServerProjectContextInferenceAdapter,
} from "../lib/infrastructure/serverInferenceAdapter.mjs";
import { INFERENCE_TASK_TYPES as TASK } from "../lib/inference/inferenceTasks.mjs";

const task = (taskType, dataClassification) => ({
  taskId: "synthetic-task", workspaceId: "synthetic-workspace", taskType, dataClassification,
  createdAt: "2026-08-17T13:00:00.000Z",
});

test("server inference rejects protected tasks before serialization or fetch", async () => {
  const cases = [
    [TASK.PROJECT_CONTEXT_SYNTHESIS, createServerProjectContextInferenceAdapter],
    [TASK.OPPORTUNITY_EVALUATION, createServerOpportunityInferenceAdapter],
    [TASK.NARRATIVE_STRATEGY, createServerNarrativeStrategyInferenceAdapter],
    ...[TASK.PLATFORM_VARIANT, TASK.PLATFORM_VARIANT_REVISION, TASK.EVIDENCE_CRITIQUE, TASK.AUTHENTICITY_CRITIQUE]
      .map((kind) => [kind, createServerPlatformWorkflowInferenceAdapter]),
  ];
  let serializations = 0;
  let requests = 0;
  for (const [kind, createAdapter] of cases) {
    const adapter = createAdapter({
      origin: "http://127.0.0.1",
      fetchImpl() { requests += 1; throw new Error("Synthetic fetch must not run"); },
    });
    for (const classification of ["device_private", "restricted"]) {
      await assert.rejects(adapter.execute({
        task: task(kind, classification),
        input: { toJSON() { serializations += 1; return {}; } },
      }), { code: "inference_privacy_route_denied" });
    }
  }
  assert.equal(serializations, 0);
  assert.equal(requests, 0);
});

test("server inference dispatches an allowed workspace task to the existing critic route", async () => {
  const adapter = createServerPlatformWorkflowInferenceAdapter({
    origin: "http://127.0.0.1",
    async fetchImpl(url, request) {
      assert.equal(url.pathname, "/api/intelligence/critic");
      assert.equal(JSON.parse(request.body).task.dataClassification, "workspace_private");
      return Response.json({ ok: true, output: { verdict: "pass", summary: "Synthetic check", findings: [] } });
    },
  });
  const response = await adapter.execute({ task: task(TASK.EVIDENCE_CRITIQUE, "workspace_private") });
  assert.equal(response.output.verdict, "pass");
});
