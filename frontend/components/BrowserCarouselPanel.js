"use client";

import Link from "next/link";
import { useState } from "react";
import { CAROUSEL_PAGE_ROLES, isCarouselBinding } from "../lib/domain/platformVariantRevisions.mjs";
import { downloadBinary } from "../lib/browser/browserDownload.mjs";
import styles from "./PlatformReviewPanel.module.css";

export default function BrowserCarouselPanel({ variant, revision, application, onChanged, previewReady, pdfReviewId, rejected, disabled }) {
  const [available, setAvailable] = useState(null);
  const [selected, setSelected] = useState([]);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const carousel = revision.mediaBindings.some(isCarouselBinding);
  if (variant.destination !== "linkedin" || (revision.mediaBindings.length && !carousel)) return null;
  const downloadDisabled = disabled || working || Boolean(available) || !previewReady;
  const pdfNote = rejected ? "Save a new revision before downloading a PDF for this rejected draft."
    : pdfReviewId ? "Image-only PDF for LinkedIn. Approval is a separate step."
      : "Run checks on this revision and resolve any blockers to download the LinkedIn PDF.";

  async function choose() {
    setWorking(true);
    setNotice("");
    try {
      const assets = await application.listCarouselAssets();
      const named = assets.sort((a, b) => a.originalName.localeCompare(b.originalName, undefined, { numeric: true }));
      setSelected(revision.mediaBindings.flatMap((page) => named.filter(({ assetId, assetVersionId }) => (
        assetId === page.assetId && assetVersionId === page.assetVersionId
      ))));
      setAvailable(named);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setWorking(false);
    }
  }

  function move(index, offset) {
    setSelected((current) => {
      const next = [...current];
      [next[index], next[index + offset]] = [next[index + offset], next[index]];
      return next;
    });
  }

  async function attach() {
    setWorking(true);
    setNotice("");
    try {
      await application.bindCurrentCarousel(variant.platformVariantId, {
        expectedCurrentRevisionId: revision.platformVariantRevisionId,
        assets: selected,
      });
      await onChanged?.();
      setAvailable(null);
      setNotice("Carousel saved for review with the current draft.");
    } catch (error) {
      setNotice(error.message);
    } finally {
      setWorking(false);
    }
  }

  async function download(format) {
    setWorking(true);
    setNotice("");
    try {
      if (format === "pdf") {
        const result = await application.exportCheckedCarouselPdf(variant.platformVariantId, revision.platformVariantRevisionId, pdfReviewId);
        downloadBinary(result.filename, result.pdf, "application/pdf");
      } else {
        const archive = await application.exportCurrentCarousel(variant.platformVariantId, revision.platformVariantRevisionId);
        downloadBinary(archive.filename, archive.bytes, "application/zip");
      }
    } catch (error) {
      setNotice(error.message);
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className={styles.carouselEditor} aria-label="Browser carousel">
      {notice && <p role="status">{notice}</p>}
      <div className={styles.carouselActions}>
        <button type="button" onClick={choose} aria-expanded={Boolean(available)} disabled={disabled || working}>
          {carousel ? "Change carousel pages" : "Choose carousel pages"}
        </button>
        {carousel && (
          <>
            <button type="button" onClick={() => download("pdf")} disabled={downloadDisabled || !pdfReviewId}>Download review PDF</button>
            <button type="button" onClick={() => download("png")} disabled={downloadDisabled}>Download review PNGs</button>
          </>
        )}
      </div>
      {carousel && <p>{pdfNote}</p>}
      {available && (
        <>
          <p>Choose two to seven PNGs of the same size. Arrange them in posting order before saving.</p>
          {!available.length && <p>No eligible PNGs are stored here. Restore a backup with image files in the <Link href="/library">Library</Link>.</p>}
          <ul className={styles.carouselFiles}>
            {available.filter((item) => !selected.some(({ assetId }) => assetId === item.assetId)).map((asset) => (
              <li key={asset.assetId}>
                <button type="button" disabled={working || selected.length === CAROUSEL_PAGE_ROLES.length} onClick={() => setSelected((current) => [...current, asset])}>Add {asset.originalName}</button>
              </li>
            ))}
          </ul>
          {selected.length > 0 && (
            <ol className={styles.carouselFiles} aria-label="Selected page order">
              {selected.map((asset, index) => (
                <li key={asset.assetId} className={styles.carouselFileRow}>
                  <span>{asset.originalName}</span>
                  <div className={styles.carouselActions}>
                    <button type="button" aria-label={`Move ${asset.originalName} earlier`} disabled={working || index === 0} onClick={() => move(index, -1)}>Earlier</button>
                    <button type="button" aria-label={`Move ${asset.originalName} later`} disabled={working || index === selected.length - 1} onClick={() => move(index, 1)}>Later</button>
                    <button type="button" aria-label={`Remove ${asset.originalName}`} disabled={working} onClick={() => setSelected((current) => current.filter(({ assetId }) => assetId !== asset.assetId))}>Remove</button>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <div className={styles.carouselActions}>
            <button type="button" disabled={working || disabled || selected.length < 2} onClick={attach}>Save carousel for review</button>
            <button type="button" disabled={working} onClick={() => setAvailable(null)}>Cancel</button>
          </div>
        </>
      )}
    </section>
  );
}
