import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createBrowserExactMediaPreviewAdapter } from "../lib/infrastructure/browserExactMediaPreviewAdapter.mjs";
import { CAROUSEL_PAGE_ROLES, normalizePlatformVariantMediaBindings } from "../lib/domain/platformVariantRevisions.mjs";
import { normalizeAsset } from "../lib/domain/sourceArtifacts.mjs";
import { createBrowserAssetRepository, createBrowserBlobStorage } from "../lib/infrastructure/transferAdapters.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NOW = "2026-08-30T16:00:00.000Z";

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

async function seededPreview() {
  const storage = memoryStorage();
  const getStorage = () => storage;
  const assetRepository = createBrowserAssetRepository({ getStorage });
  const blobStorage = createBrowserBlobStorage({ getStorage });
  const asset = normalizeAsset({
    assetId: "asset-preview-1",
    assetVersionId: "asset-version-preview-1",
    workspaceId: "local-personal",
    assetType: "image",
    lifecycle: "derived",
    originalName: "exact-proof.png",
    mimeType: "image/png",
    byteSize: 8,
    dimensions: { width: 1600, height: 900 },
    storageRef: { provider: "browser", blobId: "blob-preview-1", objectKey: "browser/blob-preview-1", region: null },
    privacy: { classification: "workspace_private", processingAllowed: true, exportAllowed: true, remoteInferenceAllowed: false },
    provenance: [{ eventType: "derived", method: "api", actorType: "worker", occurredAt: NOW }],
    createdAt: NOW,
    updatedAt: NOW,
  }, { workspaceId: "local-personal", now: NOW });
  await assetRepository.upsert(asset);
  await blobStorage.put(asset.storageRef.blobId, new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]));
  return { storage, asset, adapter: createBrowserExactMediaPreviewAdapter({ getStorage, workspaceId: "local-personal" }) };
}

test("browser exact media preview resolves only the bound immutable AssetVersion bytes", async () => {
  const { adapter, asset } = await seededPreview();
  const preview = await adapter.readExact({ assetId: asset.assetId, assetVersionId: asset.assetVersionId });
  assert.equal(preview.asset.assetId, asset.assetId);
  assert.equal(preview.asset.assetVersionId, asset.assetVersionId);
  assert.deepEqual(Array.from(preview.bytes), [137, 80, 78, 71, 13, 10, 26, 10]);
  await assert.rejects(
    () => adapter.readExact({ assetId: asset.assetId, assetVersionId: "asset-version-stale" }),
    (error) => error.code === "stale_preview_asset",
  );
});

test("carousel binding accepts seven ordered, different exact assets and rejects gaps or invented hashes", () => {
  const pages = CAROUSEL_PAGE_ROLES.map((role, index) => ({
    role, assetId: `asset-${index}`, assetVersionId: `version-${index}`, contentHash: `sha256:${"a".repeat(64)}`,
  }));
  assert.deepEqual(normalizePlatformVariantMediaBindings([...pages].reverse()).map(({ role }) => role), CAROUSEL_PAGE_ROLES);
  assert.throws(() => normalizePlatformVariantMediaBindings([pages[0], pages[2]]), /consecutive/);
  assert.throws(() => normalizePlatformVariantMediaBindings([{ ...pages[0], role: " CAROUSEL_PAGE_1 " }]), /two to seven/);
  assert.throws(() => normalizePlatformVariantMediaBindings([pages[0], { ...pages[1], assetId: pages[0].assetId }]), /distinct assets/);
  assert.throws(() => normalizePlatformVariantMediaBindings([pages[0], { ...pages[1], role: "primary_visual" }]), /cannot mix/);
  assert.throws(() => normalizePlatformVariantMediaBindings([pages[0], { ...pages[1], contentHash: "unknown" }]), /pin the hash/);
});

test("carousel accepts a restored Library PNG but denies other workspace reads and substituted bytes", async () => {
  const { storage, asset, adapter } = await seededPreview();
  const getStorage = () => storage;
  const assets = createBrowserAssetRepository({ getStorage });
  const blobs = createBrowserBlobStorage({ getStorage });
  const png = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aKSUAAAAASUVORK5CYII=", "base64"));
  const restored = await assets.upsert(normalizeAsset({
    ...asset, assetId: "restored", assetVersionId: "restored-version", byteSize: png.length,
    workspaceId: "local-browser", transferProvenance: { destinationWorkspaceId: "local-browser" },
    privacy: { classification: "public", exportAllowed: true },
    storageRef: { provider: "browser", blobId: "restored-blob" },
  }));
  await blobs.put(restored.blobId, png);
  assert.equal((await adapter.listCarouselAssets()).some(({ assetId }) => assetId === restored.assetId), true);
  const binding = { assetId: restored.assetId, assetVersionId: restored.assetVersionId };
  await assert.rejects(adapter.readExact(binding), { code: "cross_workspace_preview" });
  const page = await adapter.readExact({ ...binding, requireCarouselPng: true });
  assert.deepEqual([page.width, page.height], [1, 1]);
  const exact = { ...binding, role: CAROUSEL_PAGE_ROLES[0], contentHash: page.contentHash };
  assert.deepEqual((await adapter.readExact(exact)).bytes, png);
  await assert.rejects(
    createBrowserExactMediaPreviewAdapter({ getStorage, workspaceId: "other" }).readExact(exact),
    { code: "cross_workspace_preview" },
  );
  const changed = png.slice();
  changed[changed.length - 1] ^= 1;
  await blobs.put(restored.blobId, changed);
  await assert.rejects(adapter.readExact(exact), { code: "carousel_asset_changed" });
  await assets.upsert(normalizeAsset({ ...restored, privacy: { classification: "device_private", exportAllowed: false } }));
  assert.equal((await adapter.listCarouselAssets()).some(({ assetId }) => assetId === restored.assetId), false);
  await assert.rejects(adapter.readExact(exact), { code: "carousel_asset_unavailable" });
});

test("Plan exact review renders bound media and blocks approval when exact preview is unresolved", () => {
  const source = fs.readFileSync(path.join(ROOT, "components", "PlatformReviewPanel.js"), "utf8");
  assert.match(source, /ExactMediaRevisionPreview/);
  assert.match(source, /mediaApprovalBlocked/);
  assert.match(source, /Approve exact text \+ media/);
  assert.match(source, /Resolve exact media preview/);
  assert.match(source, /revision\.mediaBindings/);
});

test("exact media preview accepts an injected runtime adapter while preserving the local fallback", () => {
  const preview = fs.readFileSync(path.join(ROOT, "components", "ExactMediaRevisionPreview.js"), "utf8");
  assert.match(preview, /previewAdapter = null/);
  assert.match(preview, /const localAdapter = useMemo\(\(\) => createBrowserExactMediaPreviewAdapter/);
  assert.match(preview, /const adapter = previewAdapter \? assertPreviewAdapter\(previewAdapter\) : localAdapter/);
  assert.match(preview, /typeof adapter\.readExact !== "function"/);
  assert.doesNotMatch(preview, /SIGNALFLOW_PUBLIC_HOSTED|NEXT_PUBLIC_/);
});

test("exact media review withholds visibility receipts until all images decode", () => {
  const preview = fs.readFileSync(path.join(ROOT, "components", "ExactMediaRevisionPreview.js"), "utf8");
  assert.match(preview, /for \(const binding of mediaBindings\)[\s\S]*?await image\.decode\(\)[\s\S]*?items\.push[\s\S]*?ready: true, status: "ready", visibleMedia: visibleMedia\(items\)/);
  assert.match(preview, /code: "preview_image_decode_failed"/);
  assert.match(preview, /ready: false, status: "unavailable"[\s\S]*visibleMedia: \[\]/);
});

test("text-only Plan review keeps the empty media input referentially stable", () => {
  const preview = fs.readFileSync(path.join(ROOT, "components", "ExactMediaRevisionPreview.js"), "utf8");
  const plan = fs.readFileSync(path.join(ROOT, "components", "PlatformReviewPanel.js"), "utf8");
  assert.match(preview, /const EMPTY_MEDIA_BINDINGS = Object\.freeze\(\[\]\)/);
  assert.match(preview, /mediaBindings = EMPTY_MEDIA_BINDINGS/);
  assert.match(plan, /<ExactMediaRevisionPreview mediaBindings=\{revision\.mediaBindings\}/);
  assert.doesNotMatch(plan, /mediaBindings=\{revision\.mediaBindings \|\| \[\]\}/);
});

test("Today carries exact media into the owner decision and cannot approve unseen media", () => {
  const today = fs.readFileSync(path.join(ROOT, "components", "TodayWorkspace.js"), "utf8");
  const projection = fs.readFileSync(path.join(ROOT, "lib", "application", "todayDecisionApplication.mjs"), "utf8");
  assert.match(projection, /mediaBindings: revision\.mediaBindings/);
  assert.match(today, /TodayExactMediaPreview/);
  assert.match(today, /mediaApprovalBlocked/);
  assert.match(today, /Approve text \+ media/);
  assert.match(today, /cannot approve this media-bound revision/);
});

test("exact media preview remains a restrained reusable surface with responsive containment", () => {
  const css = fs.readFileSync(path.join(ROOT, "components", "ExactMediaRevisionPreview.module.css"), "utf8");
  assert.match(css, /object-fit:\s*contain/);
  assert.match(css, /overflow-wrap:\s*anywhere/);
  assert.match(css, /@media \(max-width: 640px\)/);
  assert.doesNotMatch(css, /position:\s*fixed|100vh|100vw/);
});
