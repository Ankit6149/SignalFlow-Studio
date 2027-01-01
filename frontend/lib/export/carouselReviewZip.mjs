export async function buildCarouselReviewZip({ revisionId, pages }) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const manifest = { revisionId, purpose: "review-only", pages: [] };
  for (const [index, page] of pages.entries()) {
    const file = `${String(index + 1).padStart(2, "0")}.png`;
    zip.file(file, page.bytes);
    manifest.pages.push({
      position: index + 1,
      file,
      originalName: page.asset.originalName,
      assetId: page.asset.assetId,
      assetVersionId: page.asset.assetVersionId,
      width: page.width,
      height: page.height,
      contentHash: page.contentHash,
      ...(page.asset.userMetadata?.altText ? { altText: page.asset.userMetadata.altText } : {}),
    });
  }
  zip.file("manifest.json", JSON.stringify(manifest, null, 2) + "\n");
  zip.file("README.txt", "Carousel pages for review\n\nThese exact PNG copies are for review. Follow the owner approval flow before publishing. Page order is recorded in manifest.json.\n");
  return { filename: "carousel-review.zip", bytes: await zip.generateAsync({ type: "uint8array" }) };
}
