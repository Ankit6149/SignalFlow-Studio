import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync, inflateSync } from "node:zlib";
import { buildCarouselReviewPdf } from "../lib/export/carouselReviewPdf.mjs";

test("carousel PDF preserves page order, native pixels and portrait proportions", async () => {
  const pages = [
    { width: 4, height: 5, pixels: Buffer.alloc(60, 17) },
    { width: 4, height: 5, pixels: Buffer.alloc(60, 182) },
  ];
  const result = await buildCarouselReviewPdf({ pages }, ({ pixels }) => deflateSync(pixels));
  assert.equal(result.filename, "linkedin-carousel-review.pdf");
  assert.equal(result.pdf.type, "application/pdf");
  const pdf = Buffer.from(await result.pdf.arrayBuffer());
  const layout = pdf.toString("latin1");
  assert.match(layout, /^%PDF-1\.4\n/);
  assert.match(layout, /\/Kids \[3 0 R 6 0 R\] \/Count 2/);
  assert.equal(Array.from(layout.matchAll(/\/MediaBox \[0 0 432\.0000 540\.0000\]/g)).length, 2);
  const images = Array.from(layout.matchAll(/\/Subtype \/Image \/Width 4 \/Height 5 [^\n]+\/Length (\d+) >>\nstream\n/g));
  assert.equal(images.length, 2);
  for (const [index, entry] of images.entries()) {
    const start = entry.index + entry[0].length;
    assert.deepEqual(inflateSync(pdf.subarray(start, start + Number(entry[1]))), pages[index].pixels);
  }
  const [, xref] = layout.match(/startxref\n(\d+)\n%%EOF/);
  const entries = layout.slice(Number(xref)).split("\n");
  assert.deepEqual(entries.slice(0, 3), ["xref", "0 9", "0000000000 65535 f "]);
  for (const [index, entry] of entries.slice(3, 11).entries()) {
    assert.ok(layout.startsWith(`${index + 1} 0 obj\n`, Number(entry.slice(0, 10))));
  }
});

test("carousel PDF rejects invalid page bounds before rendering", async () => {
  const page = { width: 1080, height: 1350 };
  const render = () => assert.fail("An invalid carousel must never render.");
  await assert.rejects(buildCarouselReviewPdf({ pages: [page] }, render), /two to seven/);
  await assert.rejects(buildCarouselReviewPdf({ pages: Array(8).fill(page) }, render), /two to seven/);
  await assert.rejects(buildCarouselReviewPdf({ pages: [page, { ...page, height: 1351 }] }, render), /matching image dimensions/);
  await assert.rejects(buildCarouselReviewPdf({ pages: Array(2).fill({ width: 1, height: 4097 }) }, render), /matching image dimensions/);
});
