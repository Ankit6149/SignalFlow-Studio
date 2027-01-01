import { isCarouselBinding } from "../domain/platformVariantRevisions.mjs";
import { sha256Hex } from "../transfer/portableArchive.mjs";
import { BROWSER_LIBRARY_WORKSPACE_ID } from "../transfer/transferState.mjs";
import { normalizeAsset } from "../domain/sourceArtifacts.mjs";
import { createBrowserAssetRepository, createBrowserBlobStorage } from "./transferAdapters.mjs";

export class ExactMediaPreviewError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = "ExactMediaPreviewError";
    this.code = code;
    this.details = { ...details };
  }
}

function required(value, field) {
  const normalized = String(value || "").trim();
  if (!normalized) throw new ExactMediaPreviewError("missing_preview_field", `${field} is required.`, { field });
  return normalized;
}

const CAROUSEL_PNG_LIMIT = 650 * 1024;
const PNG_HEADER = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];

function carouselOwnsAsset(asset, workspaceId) {
  return asset.workspaceId === workspaceId || (workspaceId === "local-personal"
    && asset.workspaceId === BROWSER_LIBRARY_WORKSPACE_ID
    && asset.transferProvenance?.destinationWorkspaceId === BROWSER_LIBRARY_WORKSPACE_ID);
}

function carouselAsset(asset, workspaceId) {
  return carouselOwnsAsset(asset, workspaceId) && asset.mimeType === "image/png"
    && asset.assetType === "image" && asset.storageRef?.provider === "browser" && asset.storageRef?.blobId
    && asset.availability === "available" && asset.deletion?.state !== "deleted"
    && ["public", "workspace_private"].includes(asset.privacy.classification)
    && asset.privacy.exportAllowed && !asset.privacy.containsPersonalData
    && asset.byteSize > 0 && asset.byteSize <= CAROUSEL_PNG_LIMIT;
}

export function createBrowserExactMediaPreviewAdapter({
  getStorage,
  assetKey = "signalflow_assets_v1",
  blobKey = "signalflow_blobs_v1",
  workspaceId = "local-personal",
} = {}) {
  const ownerWorkspaceId = required(workspaceId, "workspaceId");
  const assets = createBrowserAssetRepository({ getStorage, key: assetKey });
  const blobs = createBrowserBlobStorage({ getStorage, key: blobKey });

  async function readExact({ assetId, assetVersionId, role, contentHash, requireCarouselPng = false } = {}) {
    const stored = await assets.get(required(assetId, "assetId"));
    if (!stored || stored.kind !== "Asset") throw new ExactMediaPreviewError("preview_asset_not_found", "The exact review Asset is not available in browser storage.");
    const asset = normalizeAsset(stored, {
      workspaceId: stored.workspaceId || ownerWorkspaceId,
      projectId: stored.projectId || null,
      campaignId: stored.campaignId || null,
      now: stored.updatedAt || stored.createdAt,
    });
    const carousel = requireCarouselPng || isCarouselBinding({ role });
    const owned = carousel ? carouselOwnsAsset(asset, ownerWorkspaceId) : asset.workspaceId === ownerWorkspaceId;
    if (!owned) throw new ExactMediaPreviewError("cross_workspace_preview", "Cross-workspace media preview is forbidden.");
    if (asset.assetVersionId !== required(assetVersionId, "assetVersionId")) {
      throw new ExactMediaPreviewError("stale_preview_asset", "Preview must resolve the exact AssetVersion bound to the review revision.");
    }
    if (asset.assetType !== "image") throw new ExactMediaPreviewError("unsupported_preview_media", "This exact review preview currently supports image Assets only.");
    if (!asset.storageRef?.blobId) throw new ExactMediaPreviewError("preview_blob_missing", "The exact browser Asset has no local blob reference.");
    if (carousel && !carouselAsset(asset, ownerWorkspaceId)) {
      throw new ExactMediaPreviewError("carousel_asset_unavailable", "Choose a stored PNG that can be exported from this browser library.");
    }
    const bytes = await blobs.get(asset.storageRef.blobId);
    if (!(bytes instanceof Uint8Array) || !bytes.byteLength) throw new ExactMediaPreviewError("preview_blob_missing", "The exact browser Asset bytes are unavailable.");
    if (carousel) {
      if (bytes.byteLength !== asset.byteSize || bytes.byteLength < 33 || !PNG_HEADER.every((byte, index) => bytes[index] === byte)) {
        throw new ExactMediaPreviewError("invalid_carousel_png", "A stored carousel page has invalid PNG data.");
      }
      const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const width = header.getUint32(16);
      const height = header.getUint32(20);
      if (!width || !height || width > 4096 || height > 4096) {
        throw new ExactMediaPreviewError("invalid_carousel_png", "Carousel pages must fit within 4096 by 4096 pixels.");
      }
      const sha256 = `sha256:${await sha256Hex(bytes)}`;
      if ((contentHash && contentHash !== sha256) || (asset.contentHash && asset.contentHash !== sha256)) {
        throw new ExactMediaPreviewError("carousel_asset_changed", "The stored image no longer matches the exact carousel page.");
      }
      return { asset, bytes, mimeType: "image/png", width, height, contentHash: sha256 };
    }
    return { asset, bytes, mimeType: asset.mimeType || "image/png" };
  }

  async function listCarouselAssets() {
    return (await assets.list()).filter((asset) => carouselAsset(asset, ownerWorkspaceId))
      .map(({ assetId, assetVersionId, originalName }) => ({ assetId, assetVersionId, originalName }));
  }

  return { readExact, listCarouselAssets };
}
