import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createHostedMediaPreviewReceiptService } from "../lib/server/hostedMediaPreviewReceipt.mjs";
import { createBrowserHostedExactMediaPreviewAdapter } from "../lib/infrastructure/browserHostedExactMediaPreviewAdapter.mjs";
import { createBrowserHostedPlatformReviewClient } from "../lib/infrastructure/browserHostedPlatformReviewClient.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECRET = "signalflow-test-preview-receipt-secret-2026";
const START = "2026-08-31T05:00:00.000Z";

function source(...parts) {
  return fs.readFileSync(path.join(ROOT, ...parts), "utf8");
}

test("hosted exact-media receipt is short-lived and pinned to workspace + exact AssetVersion", () => {
  let now = START;
  const receipts = createHostedMediaPreviewReceiptService({
    signingSecret: SECRET,
    ttlMs: 60_000,
    clock: { now: () => now },
  });
  const receipt = receipts.issue({ workspaceId: "workspace-1", assetId: "asset-1", assetVersionId: "version-1" });
  const claims = receipts.verify(receipt, { workspaceId: "workspace-1", assetId: "asset-1", assetVersionId: "version-1" });
  assert.equal(claims.workspaceId, "workspace-1");
  assert.equal(claims.assetId, "asset-1");
  assert.equal(claims.assetVersionId, "version-1");

  assert.throws(
    () => receipts.verify(receipt, { workspaceId: "workspace-2", assetId: "asset-1", assetVersionId: "version-1" }),
    (error) => error.code === "preview_receipt_identity_mismatch",
  );
  assert.throws(
    () => receipts.verify(receipt, { workspaceId: "workspace-1", assetId: "asset-1", assetVersionId: "version-2" }),
    (error) => error.code === "preview_receipt_identity_mismatch",
  );

  now = "2026-08-31T05:02:00.000Z";
  assert.throws(() => receipts.verify(receipt), (error) => error.code === "preview_receipt_expired");
});

test("hosted exact-media receipt rejects weak secrets and tampering", () => {
  assert.throws(
    () => createHostedMediaPreviewReceiptService({ signingSecret: "too-short" }),
    (error) => error.code === "preview_receipt_secret_unconfigured" && error.status === 503,
  );
  const receipts = createHostedMediaPreviewReceiptService({ signingSecret: SECRET, clock: { now: () => START } });
  const receipt = receipts.issue({ workspaceId: "workspace-1", assetId: "asset-1", assetVersionId: "version-1" });
  const [payload, signature] = receipt.split(".");
  const tampered = `${payload}.${signature.slice(0, -1)}${signature.endsWith("a") ? "b" : "a"}`;
  assert.throws(() => receipts.verify(tampered), (error) => error.code === "preview_receipt_invalid");
});

test("hosted browser preview requires exact response identity, image bytes and signed visibility receipt", async () => {
  const calls = [];
  const adapter = createBrowserHostedExactMediaPreviewAdapter({
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: {
          "content-type": "image/png",
          "x-signalflow-asset-id": "asset-1",
          "x-signalflow-asset-version": "version-1",
          "x-signalflow-preview-receipt": "signed-receipt-1",
        },
      });
    },
  });
  const result = await adapter.readExact({ assetId: "asset-1", assetVersionId: "version-1" });
  assert.equal(result.previewReceipt, "signed-receipt-1");
  assert.deepEqual(Array.from(result.bytes), [137, 80, 78, 71]);
  assert.equal(calls[0].options.credentials, "same-origin");
  assert.equal(calls[0].options.cache, "no-store");
  assert.match(calls[0].url, /^\/api\/assets\/preview\?/);

  const missingReceipt = createBrowserHostedExactMediaPreviewAdapter({
    fetchImpl: async () => new Response(new Uint8Array([1]), {
      status: 200,
      headers: {
        "content-type": "image/png",
        "x-signalflow-asset-id": "asset-1",
        "x-signalflow-asset-version": "version-1",
      },
    }),
  });
  await assert.rejects(
    () => missingReceipt.readExact({ assetId: "asset-1", assetVersionId: "version-1" }),
    (error) => error.code === "hosted_preview_receipt_missing",
  );
});

test("exact preview component carries role + exact AssetVersion + receipt without inventing a hosted proof", () => {
  const preview = source("components", "ExactMediaRevisionPreview.js");
  assert.match(preview, /function visibleMedia\(items = \[\]\)/);
  assert.match(preview, /role: binding\.role/);
  assert.match(preview, /assetId: binding\.assetId/);
  assert.match(preview, /assetVersionId: binding\.assetVersionId/);
  assert.match(preview, /previewReceipt: previewReceipt \|\| null/);
  assert.match(preview, /visibleMedia: visibleMedia\(items\)/);
});

test("hosted review API verifies every visible media binding and guards stale edit/regenerate mutations", () => {
  const route = source("app", "api", "platform-review", "route.js");
  assert.match(route, /createHostedMediaPreviewReceiptService/);
  assert.match(route, /SIGNALFLOW_MEDIA_PREVIEW_RECEIPT_SECRET/);
  assert.match(route, /receipts\.verify\(confirmation\.previewReceipt/);
  assert.match(route, /target\.role !== confirmation\.role/);
  assert.match(route, /target\.assetId !== confirmation\.assetId/);
  assert.match(route, /target\.assetVersionId !== confirmation\.assetVersionId/);
  assert.match(route, /visible\.length !== expected\.length/);
  assert.match(route, /regenerateVariant\(platformVariantId, \{ expectedCurrentRevisionId \}\)/);
  assert.match(route, /action === "edit_revision"/);
  assert.match(route, /editCurrentVariant/);
  assert.match(route, /action === "regenerate_variant"/);
  assert.match(route, /action === "produce_screenshot"/);
  assert.match(route, /createProductionHostedScreenshotProductionApplication/);
  assert.match(route, /safeScreenshotResult/);
  assert.match(route, /safeAssetIdentity/);
  assert.match(route, /preparationReviewApplication\.ensureContentPieceReviewed/);
  assert.match(route, /automaticallyReviewRevision/);
  assert.match(route, /result\.status === "bound" && result\.boundRevision/);
  assert.match(route, /deferredCount/);
  assert.match(route, /required_media_pending/);
  assert.match(route, /requireRequiredMediaBound/);
  assert.match(route, /"stale_review_context",/);
  assert.match(route, /const expectedReviewId = opaque\(body\.expectedReviewId, "expectedReviewId"\);[\s\S]*?expectedCurrentRevisionId,\s*expectedReviewId,/);
  assert.doesNotMatch(route, /presign|signedUrl|objectKey|storageRef/);
});

test("hosted approval sends the visible review ID and carries a stale review conflict to the UI", async () => {
  const client = createBrowserHostedPlatformReviewClient({
    fetchImpl: async (url, options) => {
      assert.equal(url, "/api/platform-review");
      assert.deepEqual(JSON.parse(options.body), {
        action: "approve_revision",
        platformVariantId: "variant-1",
        platformVariantRevisionId: "revision-1",
        expectedCurrentRevisionId: "revision-1",
        expectedReviewId: "review-on-screen",
        visibleMedia: [],
        note: "",
      });
      return Response.json({ ok: false, code: "stale_review_context", error: "Checks changed." }, { status: 409 });
    },
  });
  await assert.rejects(() => client.approveRevision("variant-1", "revision-1", {
    expectedCurrentRevisionId: "revision-1",
    expectedReviewId: "review-on-screen",
  }), { code: "stale_review_context", status: 409 });
});

test("hosted edit and approval pass the exact visible context to the application", async () => {
  const routeUrl = new URL("../app/api/platform-review/route.js", import.meta.url);
  const modules = new Map([
    ["../_auth", `
      export function requireOwnerAccess(request) {
        return new URL(request.url).searchParams.has('locked') ? new Response(null, { status: 401 }) : null;
      }
    `],
    ["../../../lib/server/hostedPlatformReviewDependencies.mjs", `
      export function createProductionHostedPlatformReviewApplications() {
        return {
          workspaceId: 'fixture',
          contentPlanningRepository: { async get() { return null; } },
          generationApplication: {
            async previewAssistantDraft(piece, variant) { return { piece, variant, previewToken: 'preview-pinned' }; },
            async saveAssistantDraft(piece, variant, { previewToken, content }) {
              return { piece, variant, previewToken, content, origin: 'assistant_supplied', status: 'review' };
            },
            async regenerateVariant(variantId, { expectedCurrentRevisionId }) {
              if (expectedCurrentRevisionId !== 'competing-revision') {
                throw Object.assign(new Error('Draft changed while generation was requested.'), { code: 'stale_generation_context' });
              }
              return { platformVariantId: variantId, platformVariantRevisionId: 'regenerated-revision' };
            },
            async getGenerationBundle(contentPieceId) {
              return {
                contentPiece: { contentPieceId },
                variants: [{
                  variant: { platformVariantId: 'fixture-variant' },
                  currentRevision: { platformVariantRevisionId: contentPieceId === 'piece-raced' ? 'old-revision' : 'current-revision' },
                }],
              };
            },
          },
          preparationReviewApplication: {
            async reviewExactRevision() { return { status: 'reviewed' }; },
          },
          reviewApplication: {
            async reviewRevision() {
              throw Object.assign(new Error('provider internal fixture details'), { status: 503, code: 'inference_route_unavailable' });
            },
            async getReviewBundle() {
              return { revision: { platformVariantRevisionId: 'current-revision' }, isCurrent: true, approvalValid: true };
            },
            async editCurrentVariant(variantId, { expectedCurrentRevisionId }) {
              if (expectedCurrentRevisionId && expectedCurrentRevisionId !== 'competing-revision') {
                throw Object.assign(new Error('A newer revision exists.'), { code: 'stale_revision_context' });
              }
              return { platformVariantId: variantId, parentRevisionId: 'competing-revision' };
            },
            async getReviewBundleForRevision(variantId, revisionId) {
              if (revisionId === 'old-revision' || revisionId === 'current-revision') {
                return {
                  variant: { platformVariantId: variantId, currentRevisionId: 'current-revision' },
                  revision: { platformVariantRevisionId: revisionId, narrativeStrategyId: 'fixture-strategy', mediaBindings: [] },
                  isCurrent: revisionId === 'current-revision',
                  approvalValid: revisionId === 'current-revision',
                };
              }
              return { revision: { narrativeStrategyId: 'fixture-strategy', mediaBindings: [] } };
            },
            async approveRevision(variantId, revisionId, { expectedReviewId }) {
              if (expectedReviewId !== 'visible-review') throw Object.assign(new Error('Checks changed.'), { code: 'stale_review_context' });
              return { platformVariantId: variantId, platformVariantRevisionId: revisionId, platformVariantReviewId: expectedReviewId };
            },
          },
        };
      }`],
  ]);
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      return nextLoad(url, url === routeUrl.href ? { ...context, format: "module" } : context);
    },
    resolve(specifier, context, nextResolve) {
      if (context.parentURL === routeUrl.href && modules.has(specifier)) {
        return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(modules.get(specifier))}` };
      }
      return nextResolve(specifier, context);
    },
  });
  let GET, POST;
  try {
    ({ GET, POST } = await import(routeUrl));
  } finally {
    hooks.deregister();
  }
  const request = (overrides, suffix = "") => POST(new Request("http://localhost/api/platform-review" + suffix, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      action: "approve_revision",
      platformVariantId: "fixture-variant",
      platformVariantRevisionId: "current-revision",
      expectedCurrentRevisionId: "current-revision",
      expectedReviewId: "visible-review",
      ...overrides,
    }),
  }));

  const draftPreview = "/api/platform-review?contentPieceId=piece-current&assistantDraftVariantId=fixture-variant";
  assert.equal((await GET(new Request("http://localhost" + draftPreview + "&locked=1"))).status, 401);
  const preview = await GET(new Request("http://localhost" + draftPreview));
  assert.deepEqual((await preview.json()).assistantDraft, { piece: "piece-current", variant: "fixture-variant", previewToken: "preview-pinned" });

  const draft = { action: "save_assistant_draft", contentPieceId: "piece-current", previewToken: "preview-pinned", content: "Assistant-supplied fixture." };
  assert.equal((await request(draft, "?locked=1")).status, 401);
  const saved = await request(draft);
  assert.equal(saved.status, 200);
  const savedDraft = await saved.json();
  assert.equal(savedDraft.revision.origin, "assistant_supplied");
  assert.equal(savedDraft.revision.status, "review");
  assert.equal(savedDraft.revision.previewToken, "preview-pinned");
  assert.equal("autoReview" in savedDraft, false);
  assert.equal("approval" in savedDraft, false);

  const unavailable = await request({ action: "review_revision" });
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), {
    ok: false, code: "inference_route_unavailable",
    error: "Configure a model route in Settings to run checks or prepare drafts, then try again.",
  });

  const mismatched = await request({ platformVariantRevisionId: "historical-revision" });
  assert.equal(mismatched.status, 409);
  assert.equal((await mismatched.json()).code, "stale_revision_context");
  const missing = await request({ expectedReviewId: undefined });
  assert.equal(missing.status, 400);
  const stale = await request({ expectedReviewId: "old-review" });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).code, "stale_review_context");
  const exact = await request();
  assert.equal(exact.status, 200);
  assert.equal((await exact.json()).approval.platformVariantReviewId, "visible-review");

  const staleEdit = await request({ action: "edit_revision", content: "Edit the original visible text." });
  assert.equal(staleEdit.status, 409);
  assert.equal((await staleEdit.json()).code, "stale_revision_context");

  const currentEdit = await request({ action: "edit_revision", expectedCurrentRevisionId: "competing-revision", content: "Edit the current visible text." });
  assert.equal(currentEdit.status, 200);
  assert.equal((await currentEdit.json()).revision.parentRevisionId, "competing-revision");

  const staleRegeneration = await request({ action: "regenerate_variant" });
  assert.equal(staleRegeneration.status, 409);
  assert.equal((await staleRegeneration.json()).code, "stale_generation_context");
  const currentRegeneration = await request({ action: "regenerate_variant", expectedCurrentRevisionId: "competing-revision" });
  assert.equal(currentRegeneration.status, 200);
  assert.equal((await currentRegeneration.json()).revision.platformVariantRevisionId, "regenerated-revision");

  const racedBundle = await GET(new Request("http://localhost/api/platform-review?contentPieceId=piece-raced"));
  assert.equal(racedBundle.status, 409);
  assert.equal((await racedBundle.json()).code, "stale_revision_context");
  const currentBundle = await GET(new Request("http://localhost/api/platform-review?contentPieceId=piece-current"));
  assert.equal(currentBundle.status, 200);
  const [entry] = (await currentBundle.json()).bundle.variants;
  assert.equal(entry.review.revision.platformVariantRevisionId, entry.currentRevision.platformVariantRevisionId);
  assert.equal(entry.review.approvalValid, true);
});

test("hosted review GET reconstructs canonical review state while generation keeps its persisted success bundle", () => {
  const route = source("app", "api", "platform-review", "route.js");
  const getStart = route.indexOf("export async function GET");
  const postStart = route.indexOf("export async function POST");
  assert.ok(getStart >= 0 && postStart > getStart);
  const getSection = route.slice(getStart, postStart);
  assert.match(getSection, /bundle: await responseBundle\(apps, contentPieceId\)/);
  assert.doesNotMatch(getSection, /bundle: result\.bundle/);

  const generationStart = route.indexOf('if (action === "generate_ready")', postStart);
  const generationEnd = route.indexOf("const platformVariantId = opaque", generationStart);
  assert.ok(generationStart >= 0 && generationEnd > generationStart);
  const generationSection = route.slice(generationStart, generationEnd);
  assert.match(generationSection, /bundle: result\.bundle/);
  assert.doesNotMatch(generationSection, /bundle: await responseBundle/);
});

test("connected-source Plan uses durable hosted review clients, automatic preparation, automatic screenshot production and protected exact-media preview only", () => {
  const plan = source("components", "HostedCampaignPlanPanel.js");
  const drafts = source("components", "HostedPlatformDraftsPanel.js");
  const revision = source("components", "HostedPlatformRevisionReviewPanel.js");
  const client = source("lib", "infrastructure", "browserHostedPlatformReviewClient.mjs");
  const preparationClient = source("lib", "infrastructure", "browserHostedGp2PreparationClient.mjs");
  const changeRequestClient = source("lib", "infrastructure", "browserHostedChangeRequestClient.mjs");

  assert.match(plan, /HostedPlatformDraftsPanel/);
  assert.match(plan, /strategy=\{strategy\}/);
  assert.match(drafts, /createBrowserHostedGp2PreparationClient/);
  assert.match(drafts, /preparationClient\.prepareContentPiece\(contentPieceId\)/);
  assert.match(drafts, /createBrowserHostedPlatformReviewClient/);
  assert.match(drafts, /client\.getBundle\(contentPieceId\)/);
  assert.match(drafts, /screenshotRequirement\(strategy\)/);
  assert.match(drafts, /client\.produceScreenshot\(variant\.platformVariantId/);
  assert.match(drafts, /expectedCurrentRevisionId: currentRevision\.platformVariantRevisionId/);
  assert.match(drafts, /!currentRevision\.mediaBindings\?\.length/);
  assert.match(drafts, /Retry visual proof/);
  assert.match(drafts, /Retry available drafts/);
  assert.match(drafts, /HostedPlatformRevisionReviewPanel/);
  assert.match(drafts, /reviewPreparation/);
  assert.match(drafts, /result\.autoReview\?\.status/);
  assert.match(drafts, /requiredMediaPending/);
  assert.doesNotMatch(drafts, />Prepare visual proof</);
  assert.doesNotMatch(drafts, />Generate available drafts</);
  assert.doesNotMatch(drafts, /localStorage|createBrowserPlatformReviewApplication|createBrowserPlatformGenerationApplication/);

  assert.match(preparationClient, /\/api\/gp2\/preparation/);
  assert.match(preparationClient, /credentials: "same-origin"/);
  assert.match(preparationClient, /cache: "no-store"/);

  assert.match(revision, /createBrowserHostedExactMediaPreviewAdapter/);
  assert.match(revision, /createBrowserHostedChangeRequestClient/);
  assert.match(revision, /previewAdapter=\{previewAdapter\}/);
  assert.match(revision, /mediaPreviewState\.visibleMedia/);
  assert.match(revision, /previewBelongsToRevision = mediaPreviewState\.revisionId === revisionId/);
  assert.match(revision, /!previewBelongsToRevision/);
  assert.match(revision, /expectedCurrentRevisionId: revisionId/);
  assert.match(revision, /editCurrentVariant/);
  assert.match(revision, /regenerateVariant/);
  assert.match(revision, /approveRevision/);
  assert.match(revision, /restoreRevision/);
  assert.match(revision, /requiredMediaPending/);
  assert.match(revision, /Retry exact checks/);
  assert.match(revision, /mediaApprovalBlocked = Boolean\(requiredMediaPending/);
  assert.doesNotMatch(revision, /localStorage|createBrowserPlatformReviewApplication/);

  assert.match(client, /credentials: "same-origin"/);
  assert.match(client, /cache: "no-store"/);
  assert.match(client, /visibleMedia: normalizeVisibleMedia\(visibleMedia\)/);
  assert.match(client, /action: "edit_revision"/);
  assert.match(client, /action: "regenerate_variant"/);
  assert.match(client, /action: "produce_screenshot"/);
  assert.match(client, /normalizeReviewPreparation/);
  assert.match(client, /autoReview: normalizeAutoReview/);

  assert.match(changeRequestClient, /credentials: "same-origin"/);
  assert.match(changeRequestClient, /cache: "no-store"/);
  assert.match(changeRequestClient, /changeRequest: required\(changeRequest, "changeRequest", 2000\)/);
});

test("hosted exact review exposes bounded natural-language change requests on the exact current revision", () => {
  const revision = source("components", "HostedPlatformRevisionReviewPanel.js");
  const client = source("lib", "infrastructure", "browserHostedChangeRequestClient.mjs");
  const route = source("app", "api", "platform-review", "change-request", "route.js");

  assert.match(revision, /createBrowserHostedChangeRequestClient/);
  assert.match(revision, /MAX_CHANGE_REQUEST_LENGTH = 2000/);
  assert.match(revision, /changeRequestClient\.requestChange\(variant\.platformVariantId, instruction/);
  assert.match(revision, /expectedCurrentRevisionId: revisionId/);
  assert.match(revision, /REQUEST A CHANGE TO THIS EXACT HOSTED REVISION/);
  assert.match(revision, /Request change/);
  assert.match(revision, /exact media binding and immutable revision history/);
  assert.match(revision, /prior checks and approval remain historical/);

  assert.match(client, /\/api\/platform-review\/change-request/);
  assert.match(client, /credentials: "same-origin"/);
  assert.match(client, /cache: "no-store"/);
  assert.match(client, /expectedCurrentRevisionId/);
  assert.match(client, /normalizePlatformVariantRevision/);

  assert.match(route, /requireOwnerAccess/);
  assert.match(route, /expectedCurrentRevisionId/);
  assert.match(route, /apps\.changeApplication\.requestChange\(platformVariantId, changeRequest, \{ expectedCurrentRevisionId \}\)/);
  assert.doesNotMatch(revision, /publishNow|autoPublish|approveCurrentVariant/);
});

test("hosted preview and screenshot worker configuration remain server-only", () => {
  const env = source(".env.example");
  assert.match(env, /SIGNALFLOW_MEDIA_PREVIEW_RECEIPT_SECRET=/);
  assert.match(env, /SIGNALFLOW_CDP_BROWSER_WS_ENDPOINT=/);
  assert.match(env, /SIGNALFLOW_CAPTURE_ENVIRONMENT=preview/);
  assert.doesNotMatch(env, /NEXT_PUBLIC_SIGNALFLOW_MEDIA_PREVIEW_RECEIPT_SECRET/);
  assert.doesNotMatch(env, /NEXT_PUBLIC_SIGNALFLOW_CDP_BROWSER_WS_ENDPOINT/);
});
