import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import readline from "node:readline";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createContentSignalApplication } from "../../frontend/lib/application/contentSignalApplication.mjs";
import { projectOwnerComingUp } from "../../frontend/lib/application/todayDecisionApplication.mjs";
import { createMemoryContentSignalRepository } from "../../frontend/lib/infrastructure/contentSignalAdapters.mjs";
import {
  approveNarrativeStrategy, createNarrativeStrategy, createPlannedPlatformVariant, createPrimaryContentPiece,
} from "../../frontend/lib/domain/contentPlanning.mjs";
import {
  attachPlatformVariantRevision, createPlatformVariantRevision,
} from "../../frontend/lib/domain/platformVariantRevisions.mjs";
import {
  createPlatformVariantApproval, createPlatformVariantReview,
} from "../../frontend/lib/domain/platformVariantReviews.mjs";

const workspaceId = "mcp-owner-fixture";
const NOW = "2026-08-18T17:15:00.000Z";
const LATER = "2026-08-18T17:20:00.000Z";
const inferenceProvenance = { taskId: "fixture", provider: "test", model: "fixture", routeKind: "local" };

function prepareStory(signal) {
  const opportunity = {
    workspaceId, opportunityId: "csv-story", signalIds: [signal.signalId], title: "Quoted CSV field",
  };
  const strategy = approveNarrativeStrategy(createNarrativeStrategy({
    narrativeStrategyId: "csv-strategy",
    workspaceId,
    opportunityId: opportunity.opportunityId,
    inputFingerprint: "csv-source-1",
    selectedAngle: { angleId: "angle-1", title: "Quoted comma", summary: "Name the case covered", approach: "Lead with the fixture." },
    identityContextSnapshotId: "saved-fixture-voice",
    proposal: {
      title: "One new CSV regression test",
      coreIdea: "The open PR adds coverage for quoted fields.",
      audienceTakeaway: "A comma within quotes stays inside the column.",
      narrativeArc: ["Name the case.", "Explain the test."],
      hookDirection: "Use a concrete field.",
      evidencePlan: ["Use the saved thought."],
      factualConstraints: ["Parser logic is unchanged."],
      destinationPlan: [{ destination: "x", decision: "include", reason: "One clear example.", format: "thread" }],
    },
    taskId: "plan-fixture",
    createdAt: NOW,
  }), NOW);
  const piece = createPrimaryContentPiece({ contentPieceId: "csv-piece", strategy, opportunityId: opportunity.opportunityId, createdAt: NOW });
  const planned = createPlannedPlatformVariant({
    platformVariantId: "csv-x", contentPiece: piece, strategy, destination: "x",
    identityContextSnapshotId: "saved-fixture-voice", createdAt: NOW,
  });
  function draft(id, number, segments) {
    return createPlatformVariantRevision({
      platformVariantRevisionId: id,
      workspaceId,
      platformVariantId: planned.platformVariantId,
      contentPieceId: piece.contentPieceId,
      narrativeStrategyId: strategy.narrativeStrategyId,
      destination: "x",
      revisionNumber: number,
      strategyRevision: strategy.strategyRevision,
      output: { format: "thread", segments },
      inputFingerprint: id,
      identityContextSnapshotId: "saved-fixture-voice",
      generationProvenance: { ...inferenceProvenance, generatedAt: NOW },
      createdAt: NOW,
    });
  }
  const revision = draft("csv-revision-1", 1, ['"Lee, Sam" should stay in one CSV cell.', "My open PR adds a regression test. Parser logic is unchanged."]);
  const variant = attachPlatformVariantRevision(planned, revision, NOW);
  const review = createPlatformVariantReview({
    platformVariantReviewId: "csv-review-1",
    workspaceId,
    platformVariantId: variant.platformVariantId,
    platformVariantRevisionId: revision.platformVariantRevisionId,
    contentPieceId: piece.contentPieceId,
    narrativeStrategyId: strategy.narrativeStrategyId,
    sourceSignalId: signal.signalId,
    identityContextSnapshotId: revision.identityContextSnapshotId,
    destination: "x",
    strategyRevision: strategy.strategyRevision,
    boundaryPrecheck: { blocked: [], warnings: [] },
    evidence: { verdict: "pass", summary: "The source supports the claim.", findings: [] },
    authenticity: { verdict: "pass", summary: "The text matches the saved Voice.", findings: [] },
    evidenceProvenance: { ...inferenceProvenance, reviewedAt: NOW },
    authenticityProvenance: { ...inferenceProvenance, reviewedAt: NOW },
    createdAt: NOW,
  });
  const approval = createPlatformVariantApproval({
    platformVariantApprovalId: "csv-approval-1",
    workspaceId,
    platformVariantId: variant.platformVariantId,
    platformVariantRevisionId: revision.platformVariantRevisionId,
    platformVariantReviewId: review.platformVariantReviewId,
    destination: "x",
    decision: "approved",
    decidedBy: "owner",
    decidedAt: LATER,
  });
  const copyArgs = {
    signalId: signal.signalId,
    contentPieceId: piece.contentPieceId,
    platformVariantId: variant.platformVariantId,
    platformVariantRevisionId: revision.platformVariantRevisionId,
  };
  return {
    opportunity, copyArgs, revision,
    plan: { strategy, contentPiece: piece, variants: [variant] },
    today(current = revision) {
      const currentVariant = current === revision ? variant : attachPlatformVariantRevision(variant, current, LATER);
      return projectOwnerComingUp({
        workspaceId,
        planningRecords: [strategy, piece, currentVariant, revision, ...(current === revision ? [] : [current])],
        reviewRecords: [review, approval],
      });
    },
    replacement: draft("csv-revision-2", 2, ["Edited destination draft.", "This revision still needs approval."]),
  };
}

function openMcp(t, baseUrl) {
  const child = spawn(process.execPath, [fileURLToPath(new URL("../server.mjs", import.meta.url))], {
    env: { SIGNALFLOW_BASE_URL: baseUrl },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const output = readline.createInterface({ input: child.stdout });
  const pending = new Map();
  let id = 0;
  t.after(() => {
    output.close();
    child.kill("SIGTERM");
  });
  output.on("line", (line) => {
    const message = JSON.parse(line);
    pending.get(message.id)?.(message);
  });
  function rpc(method, params = {}) {
    const requestId = ++id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error(`Timed out waiting for ${method}`));
      }, 5000);
      pending.set(requestId, (message) => {
        pending.delete(requestId);
        clearTimeout(timer);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: requestId, method, params }) + "\n");
    });
  }
  return {
    async initialize() {
      await rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "fixture-client", version: "1" } });
      child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    },
    tool: (name, args = {}) => rpc("tools/call", { name: `signalflow_${name}`, arguments: args }),
  };
}

test("stdio workspace tools share the signal service and re-read the exact approved Today projection", async (t) => {
  const signals = createContentSignalApplication({ contentSignalRepository: createMemoryContentSignalRepository(), workspaceId });
  await signals.createManualSignal({ headline: "Protected fixture", privacyClassification: "device_private" });
  const unrelated = await signals.createManualSignal({ headline: "Another saved thought", privacyClassification: "workspace_private" });
  let story;
  let nextRevision = false;
  let outage = 0;
  const calls = [];
  const backend = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url, "http://localhost");
    calls.push(`${request.method} ${pathname}`);
    const reply = (status, data) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(data));
    };
    try {
      if (outage) return reply(outage, { ok: false, error: "Internal fixture detail." });
      if (request.method === "POST" && pathname === "/api/signals") {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const body = JSON.parse(Buffer.concat(chunks));
        assert.equal(body.privacyClassification, "workspace_private");
        const signal = await signals.createManualSignal(body);
        story = prepareStory(signal);
        return reply(201, { ok: true, workspaceId, signal });
      }
      if (request.method !== "GET") return reply(405, { ok: false });
      if (pathname === "/api/signals") return reply(200, { ok: true, workspaceId, signals: await signals.listSignals() });
      if (pathname === "/api/opportunities") return reply(200, {
        ok: true, workspaceId, opportunities: [
          { workspaceId, opportunityId: "unrelated-story", signalIds: [unrelated.signalId] },
          story.opportunity,
        ],
      });
      if (pathname === "/api/planning") {
        assert.equal(searchParams.get("opportunityId"), story.opportunity.opportunityId);
        return reply(200, { ok: true, workspaceId, opportunityId: story.opportunity.opportunityId, plan: story.plan });
      }
      if (pathname === "/api/today/decisions") {
        return reply(200, {
          ok: true, workspaceId, comingUp: story.today(nextRevision ? story.replacement : story.revision),
        });
      }
      return reply(404, { ok: false });
    } catch (error) {
      t.diagnostic(String(error));
      reply(500, { ok: false });
    }
  });
  backend.listen(0, "127.0.0.1");
  await once(backend, "listening");
  t.after(() => backend.close());
  const client = openMcp(t, `http://127.0.0.1:${backend.address().port}`);
  await client.initialize();

  const privateAttempt = await client.tool("save_workspace_thought", {
    headline: "Do not send", summary: "A local note", privacyClassification: "restricted",
  });
  assert.equal(privateAttempt.structuredContent.code, "invalid_arguments");
  assert.deepEqual(calls, []);

  const saved = await client.tool("save_workspace_thought", {
    headline: "Quoted CSV fields",
    summary: "My open PR adds a regression test. Parser logic is unchanged.",
    privacyClassification: "workspace_private",
  });
  assert.equal(saved.isError, false);
  const signalId = saved.structuredContent.signal.signalId;
  const first = await client.tool("list_workspace_thoughts", { limit: 1 });
  const second = await client.tool("list_workspace_thoughts", { limit: 1, cursor: first.structuredContent.nextCursor });
  assert.deepEqual(new Set([first.structuredContent.signals[0].signalId, second.structuredContent.signals[0].signalId]),
    new Set([signalId, unrelated.signalId]));
  assert.equal(second.structuredContent.nextCursor, null);

  const opportunities = await client.tool("list_workspace_opportunities", { signalId });
  assert.deepEqual(opportunities.structuredContent.opportunities.map(({ opportunityId }) => opportunityId), ["csv-story"]);
  const mismatched = await client.tool("get_workspace_plan", { signalId, opportunityId: "unrelated-story" });
  assert.equal(mismatched.structuredContent.code, "workspace_opportunity_unavailable");
  const plan = await client.tool("get_workspace_plan", { signalId, opportunityId: "csv-story" });
  assert.equal(plan.structuredContent.plan.contentPiece.contentPieceId, "csv-piece");

  const copy = await client.tool("get_approved_copy", story.copyArgs);
  assert.equal(copy.structuredContent.text, story.revision.segments.join("\n\n"));
  nextRevision = true;
  const staleCopy = await client.tool("get_approved_copy", story.copyArgs);
  assert.equal(staleCopy.isError, true);
  assert.equal(staleCopy.structuredContent.code, "approved_copy_unavailable");
  assert.ok(!JSON.stringify(staleCopy).includes(story.revision.segments[0]));

  outage = 401;
  const denied = await client.tool("list_workspace_thoughts");
  assert.equal(denied.structuredContent.code, "workspace_owner_access_required");
  assert.equal(denied.structuredContent.httpStatus, 401);
  assert.ok(!JSON.stringify(denied).includes("Internal fixture detail"));
  outage = 503;
  const unavailable = await client.tool("list_workspace_thoughts");
  assert.equal(unavailable.structuredContent.code, "workspace_unavailable");
  outage = 0;
  assert.equal((await client.tool("list_workspace_thoughts")).isError, false);

  assert.equal(calls.filter((call) => call.startsWith("POST ")).length, 1);
  assert.equal(calls.filter((call) => call === "GET /api/planning").length, 1);
  assert.equal(calls.filter((call) => call === "GET /api/today/decisions").length, 2);
  assert.ok(calls.every((call) => /^GET \/api\/(signals|opportunities|planning|today\/decisions)$|^POST \/api\/signals$/.test(call)));
});
