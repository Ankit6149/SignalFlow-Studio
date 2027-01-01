import { CAROUSEL_PAGE_ROLES } from "../domain/platformVariantRevisions.mjs";

const MAX_PDF_BYTES = 100_000_000;
const MAX_PAGE_EDGE = 4096;
const MAX_PAGE_SCALE = 540;

async function compressRgb({ bytes, width, height }) {
  if (typeof globalThis.createImageBitmap !== "function" || typeof globalThis.CompressionStream !== "function") {
    throw new Error("This browser cannot create a carousel PDF. You can still download the review PNGs.");
  }
  const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const canvas = document.createElement("canvas");
  let rgb;
  try {
    if (image.width !== width || image.height !== height) throw new Error("The carousel image dimensions changed.");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!context) throw new Error("This browser cannot render the carousel PDF. You can still download the review PNGs.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    rgb = new Uint8Array(width * height * 3);
    for (let pixel = 0, sample = 0; pixel < data.length; pixel += 4, sample += 3) {
      rgb[sample] = data[pixel];
      rgb[sample + 1] = data[pixel + 1];
      rgb[sample + 2] = data[pixel + 2];
    }
  } finally {
    image.close();
    canvas.width = 0;
    canvas.height = 0;
  }
  const compressed = new Blob([rgb]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(compressed).arrayBuffer());
}

export async function buildCarouselReviewPdf({ pages }, render = compressRgb) {
  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  let length = 0;

  function append(part) {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    length += bytes.byteLength;
    if (length > MAX_PDF_BYTES) throw new Error("The carousel PDF exceeds LinkedIn’s 100 MB document limit.");
    chunks.push(bytes);
  }

  function object(...parts) {
    offsets.push(length);
    append(`${offsets.length - 1} 0 obj\n`);
    for (const part of parts) append(part);
    append("\nendobj\n");
  }

  if (!Array.isArray(pages) || pages.length < 2 || pages.length > CAROUSEL_PAGE_ROLES.length) {
    throw new Error("A carousel PDF requires two to seven reviewed pages.");
  }
  const { width, height } = pages[0];
  if (![width, height].every((value) => Number.isInteger(value) && value > 0 && value <= MAX_PAGE_EDGE)
    || pages.some((page) => page.width !== width || page.height !== height)) {
    throw new Error("A carousel PDF requires matching image dimensions.");
  }
  const scale = MAX_PAGE_SCALE / Math.max(width, height);
  const pointWidth = (width * scale).toFixed(4);
  const pointHeight = (height * scale).toFixed(4);
  append("%PDF-1.4\n");
  append(new Uint8Array([37, 226, 227, 207, 211, 10]));
  object("<< /Type /Catalog /Pages 2 0 R >>");
  const pageRefs = pages.map((_, index) => `${3 + index * 3} 0 R`).join(" ");
  object(`<< /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >>`);
  const paint = `q\n${pointWidth} 0 0 ${pointHeight} 0 0 cm\n/Slide Do\nQ\n`;
  for (const [index, page] of pages.entries()) {
    const imageId = 4 + index * 3;
    const rgb = await render(page);
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pointWidth} ${pointHeight}] /Resources << /XObject << /Slide ${imageId} 0 R >> >> /Contents ${imageId + 1} 0 R >>`);
    object(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${rgb.byteLength} >>\nstream\n`, rgb, "\nendstream");
    object(`<< /Length ${paint.length} >>\nstream\n`, paint, "endstream");
  }
  const xrefOffset = length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) append(`${String(offset).padStart(10, "0")} 00000 n \n`);
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return { filename: "linkedin-carousel-review.pdf", pdf: new Blob(chunks, { type: "application/pdf" }) };
}
