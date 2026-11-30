import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, "..");
const repoRoot = path.resolve(frontend, "..");
const readFrontend = (relative) => fs.readFileSync(path.join(frontend, relative), "utf8");
const readRepo = (relative) => fs.readFileSync(path.join(repoRoot, relative), "utf8");

test("service worker serves precached static assets cache-first without caching API traffic", () => {
  const worker = readFrontend("public/sw.js");

  // Exclusions preserved exactly: non-GET, cross-origin, and /api/ are never handled.
  assert.match(worker, /if \(request\.method !== "GET"\) return;/);
  assert.match(worker, /if \(url\.origin !== self\.location\.origin\) return;/);
  assert.match(worker, /url\.pathname\.startsWith\("\/api\/"\)/);

  // Navigations stay network-first with the offline page as the only fallback.
  assert.match(worker, /request\.mode === "navigate"/);
  assert.match(worker, /fetch\(request\)\.catch\(\(\) => caches\.match\("\/offline\.html"\)\)/);

  // Precached same-origin assets (icons, manifest, offline.html) are served
  // cache-first, and that branch runs before the _next/static branch so the
  // offline page icon actually loads while offline.
  assert.match(worker, /PRECACHE\.includes\(url\.pathname\)/);
  assert.match(worker, /caches\.open\(PRECACHE_CACHE\)/);
  const precacheBranch = worker.indexOf("PRECACHE.includes(url.pathname)");
  const nextStaticBranch = worker.indexOf('url.pathname.startsWith("/_next/static/")');
  assert.ok(precacheBranch > -1 && nextStaticBranch > precacheBranch, "precache branch precedes _next/static branch");
  const precacheBlock = worker.slice(precacheBranch, nextStaticBranch);
  assert.match(precacheBlock, /const cached = await cache\.match\(request\);/);
  assert.match(precacheBlock, /if \(cached\) return cached;/);
});

test("service worker derives both cache names from one version and cleans old SignalFlow caches", () => {
  const worker = readFrontend("public/sw.js");
  assert.match(worker, /const CACHE_VERSION = "signalflow-v2";/);
  assert.match(worker, /const PRECACHE_CACHE = `\$\{CACHE_VERSION\}-precache`;/);
  assert.match(worker, /const RUNTIME_CACHE = `\$\{CACHE_VERSION\}-runtime`;/);
  assert.match(worker, /caches\.open\(RUNTIME_CACHE\)/);
  assert.match(worker, /key\.startsWith\("signalflow-"\) && key !== PRECACHE_CACHE && key !== RUNTIME_CACHE/);
  assert.match(worker, /caches\.delete\(key\)/);
  assert.doesNotMatch(worker, /signalflow-v1/);
  // Maintainers must know to bump the version with precached content.
  assert.match(worker, /Bump CACHE_VERSION whenever any precached file's content changes/);
});

test("precache is resilient so one missing asset cannot kill service worker install", () => {
  const worker = readFrontend("public/sw.js");
  assert.match(worker, /Promise\.allSettled\(PRECACHE\.map\(\(url\) => cache\.add\(url\)\)\)/);
  assert.doesNotMatch(worker, /cache\.addAll/);
  // /icon.svg is a real public file, not only a Next metadata route.
  const publicIcon = path.join(frontend, "public", "icon.svg");
  assert.equal(fs.existsSync(publicIcon), true, "frontend/public/icon.svg exists");
  assert.equal(
    fs.readFileSync(publicIcon, "utf8"),
    readFrontend("app/icon.svg"),
    "public icon matches app/icon.svg",
  );
});

test("manifest and offline page backgrounds match the app paper color", () => {
  const manifest = JSON.parse(readFrontend("public/manifest.webmanifest"));
  assert.equal(manifest.background_color, "#fafaf9");
  const offline = readFrontend("public/offline.html");
  assert.match(offline, /background: #fafaf9;/);
  assert.doesNotMatch(offline, /#f3efe5/);
});

test("layout FAQ ends the usable-today list at GP1 and marks GP2 as unaccepted", () => {
  const layout = readFrontend("app/layout.js");
  assert.match(
    layout,
    /The GitHub-connected journey \(GP2\) is built and in owner acceptance; it is not yet accepted as working\./,
  );
  // The old unqualified "today" claim chained GitHub hosting into the usable list.
  assert.doesNotMatch(layout, /capture manual ContentSignals, connect verified GitHub repository context/);
  assert.doesNotMatch(layout, /GitHub-connected source and planning spine are implemented today/);
  assert.doesNotMatch(layout, /are being moved into the hosted relational path/);
  assert.match(layout, /are built in the hosted relational path \(in owner acceptance; not yet accepted as working\)/);
});

test("layout schema qualifies every GP2 feature as in owner acceptance", () => {
  const layout = readFrontend("app/layout.js");
  for (const feature of [
    "Connect verified GitHub repositories with bounded exact-revision context (in owner acceptance)",
    "Create durable hosted ProjectContext, Signals, and Opportunities from connected repository work (in owner acceptance)",
    "Continue connected Opportunities into durable Voice, NarrativeStrategy, and ContentPiece planning (in owner acceptance)",
  ]) {
    assert.ok(layout.includes(feature), `qualified feature: ${feature}`);
  }
  assert.match(layout, /GitHub-connected source and planning spine \(in owner acceptance\) is built but not yet accepted as working/);
});

test("layout never implies SignalFlow publishes for the user", () => {
  const layout = readFrontend("app/layout.js");
  assert.match(layout, /SignalFlow does not publish today; you copy the exact approved text and post it yourself\./);
  assert.doesNotMatch(layout, /publication is kept separate from preparation until the external outcome is confirmed/);
  assert.doesNotMatch(layout, /approval-first publishing/);
  assert.equal(
    (layout.match(/approval-first content workflow/g) ?? []).length,
    2,
    "both keyword lists use the softened workflow wording",
  );
});

test("READMEs state the shipping loop and the no-publishing boundary", () => {
  const readme = readRepo("README.md");
  const banner = "Target experience shown below. Shipping today: the GP1 capture → prepare → approve → copy loop for LinkedIn and X — see Current implemented foundation.";
  assert.ok(readme.includes(banner), "README carries the status banner");
  assert.ok(
    readme.indexOf(banner) < readme.indexOf("Work normally or tell SignalFlow directly"),
    "banner sits above the intended-experience diagram",
  );
  assert.match(readme, /### Current implemented foundation/);
  assert.match(
    readme,
    /official connector code paths for LinkedIn, X, and Reddit where genuinely configured and verified — code paths only; no production posting is accepted\./,
  );

  const mcpReadme = readRepo("mcp/README.md");
  assert.match(mcpReadme, /No tool publishes or schedules; the owner approves the exact revision and posts manually\./);
});

test("manifest screenshots exist on disk at their declared sizes", () => {
  const manifestData = JSON.parse(readFrontend("public/manifest.webmanifest"));
  assert.ok(Array.isArray(manifestData.screenshots) && manifestData.screenshots.length >= 2, "manifest declares install screenshots");
  for (const shot of manifestData.screenshots) {
    const filePath = path.join(frontend, "public", shot.src.replace(/^\//, ""));
    const bytes = fs.readFileSync(filePath);
    const dims = `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
    assert.equal(dims, shot.sizes, `${shot.src} declared ${shot.sizes} but is ${dims}`);
    assert.equal(shot.form_factor, "wide");
    assert.ok(shot.label, `${shot.src} has a label`);
  }
  assert.match(manifestData.description, /approve LinkedIn and X drafts in your voice/i);
});

test("launch kit claim-check covers its own first-person usage claims", () => {
  const kit = readRepo("docs/LAUNCH_KIT.md");
  assert.match(kit, /First-person usage claims in the drafts are literally true\s+or deleted/);
  assert.match(kit, /only if\s+that exact thread was produced through SignalFlow/);
});

test("standalone schema.jsonld qualifies GP2 the same way as layout metadata", () => {
  const schemaText = readFrontend("public/schema.jsonld");
  JSON.parse(schemaText);
  assert.match(schemaText, /The GitHub-connected journey \(GP2\) is built and in owner acceptance; it is not yet accepted as working/);
  assert.match(schemaText, /SignalFlow does not publish today; you copy the exact approved text and post it yourself/);
  assert.doesNotMatch(schemaText, /approval-first publishing/);
  assert.doesNotMatch(schemaText, /are implemented today/);
});
