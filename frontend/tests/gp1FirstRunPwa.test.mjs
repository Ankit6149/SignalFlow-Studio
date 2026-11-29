import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, "..");
const read = (relative) => fs.readFileSync(path.join(frontend, relative), "utf8");

test("a non-owner request never receives the owner's server provider key", async () => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "owner-test-key";
  try {
    const { getProviderApiKey } = await import("../lib/ai/types.js");
    assert.equal(getProviderApiKey("gemini", { allowServerKey: false }), "");
    assert.equal(getProviderApiKey("gemini", { allowServerKey: true }), "owner-test-key");
    assert.equal(getProviderApiKey("gemini", { allowServerKey: false, apiKey: "visitor-key" }), "visitor-key");
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  }
});

test("each provider keeps its own default model instead of inheriting the global default", async () => {
  const { PROVIDERS } = await import("../lib/ai/types.js");
  const defaults = new Set([
    PROVIDERS.openai.defaultModel,
    PROVIDERS.claude.defaultModel,
    PROVIDERS.gemini.defaultModel,
    PROVIDERS.groq.defaultModel,
  ]);
  assert.equal(defaults.size, 4, "provider default models must not collapse to one global name");
  const source = read("lib/ai/types.js");
  assert.match(source, /defaultModelFor\("openai"/);
  assert.match(source, /isPublicHostedMode\(\)/);
});

test("Gemini JSON calls bound thinking tokens so answers are not truncated", () => {
  const generateJSON = read("lib/ai/generateJSON.js");
  assert.match(generateJSON, /thinkingBudget: 0/);
  const gemini = read("lib/ai/providers/gemini.js");
  assert.match(gemini, /thinkingConfig = \{ thinkingBudget: Number\(thinkingBudget\) \}/);
  assert.match(gemini, /String\(model\)\.includes\("2\.5"\)/);
  assert.match(gemini, /finishReason === "MAX_TOKENS"/);
  assert.match(gemini, /filter\(\(part\) => !part\?\.thought\)/);
});

test("GP1 intelligence routes name the owner-unlock recovery instead of a credential error", () => {
  for (const route of ["opportunity", "strategy", "platform-variant", "platform-revision", "critic", "project-context"]) {
    const source = read(`app/api/intelligence/${route}/route.js`);
    assert.match(source, /owner_session_required/, route);
    assert.match(source, /Unlock owner access/, route);
  }
  const shell = read("components/WorkspaceShell.js");
  assert.match(shell, /activeItem === "signals"/);
  assert.match(shell, /Unlock to let SignalFlow prepare work for you/);
});

test("approved GP1 drafts carry copyable exact text into Coming up", () => {
  const application = read("lib/application/todayDecisionApplication.mjs");
  assert.match(application, /revisions\.get\(variant\.currentRevisionId\)\?\.content/);
  const today = read("components/TodayWorkspace.js");
  assert.match(today, /Copy \{destinationLabel\(destination\.destination\)\} text/);
  assert.match(today, /navigator\.clipboard\.writeText/);
  assert.match(today, /Find it under Coming up to copy and post it/);
});

test("the web app is installable as a PWA without caching API traffic", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/today");
  const png = (size, purpose) => manifest.icons.some(
    (icon) => icon.sizes === size && icon.type === "image/png" && icon.purpose === purpose,
  );
  assert.ok(png("192x192", "any"), "192px PNG icon");
  assert.ok(png("512x512", "any"), "512px PNG icon");
  assert.ok(png("512x512", "maskable"), "maskable PNG icon");
  for (const icon of ["icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"]) {
    assert.equal(fs.existsSync(path.join(frontend, "public", "icons", icon)), true, icon);
  }
  const worker = read("public/sw.js");
  assert.match(worker, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(worker, /offline\.html/);
  const layout = read("app/layout.js");
  assert.match(layout, /ServiceWorkerRegistration/);
  assert.match(layout, /apple: "\/icons\/apple-touch-icon\.png"/);
});
