"use client";

import { useEffect, useMemo, useState } from "react";
import { createBrowserExactMediaPreviewAdapter } from "../lib/infrastructure/browserExactMediaPreviewAdapter.mjs";
import { isCarouselBinding } from "../lib/domain/platformVariantRevisions.mjs";
import styles from "./ExactMediaRevisionPreview.module.css";

const LOCAL_WORKSPACE_ID = "local-personal";
const EMPTY_MEDIA_BINDINGS = Object.freeze([]);

function shortId(value) {
  const text = String(value || "");
  return text.length > 18 ? `…${text.slice(-16)}` : text;
}

function assertPreviewAdapter(adapter) {
  if (!adapter || typeof adapter.readExact !== "function") {
    throw new TypeError("Exact media preview requires an adapter with readExact().");
  }
  return adapter;
}

function visibleMedia(items = []) {
  return items.map(({ binding, previewReceipt }) => ({
    role: binding.role,
    assetId: binding.assetId,
    assetVersionId: binding.assetVersionId,
    previewReceipt: previewReceipt || null,
  }));
}

export default function ExactMediaRevisionPreview({
  mediaBindings = EMPTY_MEDIA_BINDINGS,
  onPreviewState = null,
  previewAdapter = null,
}) {
  const [state, setState] = useState({ status: mediaBindings.length ? "loading" : "not_required", items: [], message: "" });
  const [page, setPage] = useState(0);
  const carousel = mediaBindings.some(isCarouselBinding);
  const localAdapter = useMemo(() => createBrowserExactMediaPreviewAdapter({
    getStorage: () => window.localStorage,
    workspaceId: LOCAL_WORKSPACE_ID,
  }), []);
  const adapter = previewAdapter ? assertPreviewAdapter(previewAdapter) : localAdapter;

  useEffect(() => {
    setPage(0);
    let active = true;
    const urls = [];
    async function load() {
      if (!mediaBindings.length) {
        if (active) {
          setState({ status: "not_required", items: [], message: "" });
          onPreviewState?.({ required: false, ready: true, status: "not_required", visibleMedia: [] });
        }
        return;
      }
      setState({ status: "loading", items: [], message: "" });
      onPreviewState?.({ required: true, ready: false, status: "loading", visibleMedia: [] });
      try {
        const items = [];
        for (const binding of mediaBindings) {
          const resolved = await adapter.readExact(binding);
          if (!active) return;
          const url = URL.createObjectURL(new Blob([resolved.bytes], { type: resolved.mimeType }));
          urls.push(url);
          const image = new Image();
          image.src = url;
          try {
            await image.decode();
          } catch {
            throw Object.assign(new Error("The exact bound image could not be displayed. Check the attachment and try again."), {
              code: "preview_image_decode_failed",
            });
          }
          if (!active) return;
          items.push({ binding, asset: resolved.asset, url, previewReceipt: resolved.previewReceipt || null });
        }
        if (!active) return;
        setState({ status: "ready", items, message: "" });
        onPreviewState?.({ required: true, ready: true, status: "ready", visibleMedia: visibleMedia(items) });
      } catch (error) {
        if (!active) return;
        setState({
          status: "unavailable",
          items: [],
          message: error?.message || "The exact bound media cannot be previewed in this runtime.",
        });
        onPreviewState?.({ required: true, ready: false, status: "unavailable", code: error?.code || "preview_unavailable", visibleMedia: [] });
      }
    }
    void load();
    return () => {
      active = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [adapter, mediaBindings, onPreviewState]);

  if (!mediaBindings.length) return null;

  if (state.status === "loading") {
    return (
      <section className={styles.frame} aria-label="Exact media revision" aria-busy="true">
        <div className={styles.heading}><span>EXACT MEDIA · LOADING</span><p>Resolving the immutable AssetVersion bound to this revision.</p></div>
      </section>
    );
  }

  if (state.status === "unavailable") {
    return (
      <section className={`${styles.frame} ${styles.blocked}`} aria-label="Exact media revision">
        <div className={styles.heading}>
          <span>EXACT MEDIA · PREVIEW REQUIRED</span>
          <strong>Approval is blocked until this exact AssetVersion can be shown.</strong>
          <p>{state.message}</p>
        </div>
        <div className={styles.bindingList}>
          {mediaBindings.map((binding) => (
            <div key={`${binding.role}-${binding.assetVersionId}`}>
              <span>{binding.role.replace(/_/g, " ")}</span>
              <code>{shortId(binding.assetVersionId)}</code>
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className={styles.frame} aria-label="Exact media revision">
      <div className={styles.heading}>
        <span>EXACT MEDIA · VERIFIED PREVIEW</span>
        <strong>{carousel ? "Review the pages in posting order." : "This is the visual attached to the revision you are judging."}</strong>
        <p>{carousel ? "Changing a page or its order creates a new revision for review." : "Changing this visual creates a new immutable revision and requires a new approval."}</p>
      </div>
      {carousel && (
        <nav className={styles.pageNavigation} aria-label="Carousel pages">
          <button type="button" onClick={() => setPage(page - 1)} disabled={page === 0}>Previous page</button>
          <span aria-live="polite">Page {page + 1} of {state.items.length}</span>
          <button type="button" onClick={() => setPage(page + 1)} disabled={page === state.items.length - 1}>Next page</button>
        </nav>
      )}
      <div className={styles.previewGrid}>
        {(carousel ? state.items.slice(page, page + 1) : state.items).map(({ binding, asset, url }) => (
          <figure key={`${binding.role}-${binding.assetVersionId}`} className={styles.previewItem}>
            <img src={url} alt={asset.userMetadata?.altText || asset.originalName || "Exact review media"} data-carousel={carousel || undefined} />
            <figcaption>
              <div><span>{carousel ? `Page ${page + 1}` : binding.role.replace(/_/g, " ")}</span><strong>{asset.originalName}</strong></div>
              <dl>
                <div><dt>AssetVersion</dt><dd>{shortId(binding.assetVersionId)}</dd></div>
                {binding.imageDerivativeVariantId && <div><dt>Derivative</dt><dd>{shortId(binding.imageDerivativeVariantId)}</dd></div>}
              </dl>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

export { assertPreviewAdapter, visibleMedia };
