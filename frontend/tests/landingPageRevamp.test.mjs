import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, "..");
const read = (relativePath) => fs.readFileSync(path.join(frontend, relativePath), "utf8");

const page = read("app/page.js");
const landing = read("components/LandingPage.js");
const styles = read("components/LandingPage.module.css");
const globals = read("app/globals.css");
const layout = read("app/layout.js");
const openGraphStaticPath = path.join(frontend, "public/opengraph-static.jpg");
const manifest = read("public/manifest.webmanifest");
const structuredDataText = read("public/schema.jsonld");
const structuredData = JSON.parse(structuredDataText);

test("the landing route has one component owner and uses the shared BrandMark", () => {
  assert.match(page, /import LandingPage from "\.\.\/components\/LandingPage";/);
  assert.match(page, /return <LandingPage \/>/);
  assert.doesNotMatch(page, /StudioRootController|useCampaignEditorSession|generateStudioCampaign/);
  assert.match(landing, /import BrandMark from "\.\/BrandMark"/);
  assert.match(landing, /export default function LandingPage\(\)/);
  assert.match(landing, /<BrandMark tone="dark"/);
  assert.doesNotMatch(landing, /function SignalFlowLogo|logoMark|logoCopy|brand-mark__glyph/);
});

test("the landing explains the canonical work to judgment loop instead of a generic post generator", () => {
  assert.match(landing, /Turn one thing you learned this week/);
  assert.match(landing, /For builders who ship more than they post/);
  assert.match(landing, /Content should come from the work/);
  assert.match(landing, /Nothing copyable until you approve the exact words/);
  assert.match(landing, /SignalFlow does the middle work\. You make the call\./);
  for (const stage of ["Capture", "Shape", "Create", "Review", "Copy"]) {
    assert.ok(landing.includes(`\"${stage}\"`), `missing canonical flow stage: ${stage}`);
  }
  assert.doesNotMatch(landing, /"Publish"|Exact revision/);
  assert.match(landing, /exact words/);
  assert.match(landing, /Approve/);
  assert.match(landing, /ask for a change/);
});

test("landing entry points lead to the canonical SignalFlow workspaces", () => {
  assert.match(landing, /href="\/signals"/);
  assert.match(landing, /href="\/today"/);
  assert.doesNotMatch(landing, /href="\/plan"/);
  assert.doesNotMatch(landing, /Create your posting package|Turn one product story into a campaign built for every channel/);
});

test("landing product theatre preserves source evidence voice and exact-review truth", () => {
  assert.match(landing, /Real work/);
  assert.match(landing, /Story opportunity/);
  assert.match(landing, /Your judgment/);
  assert.match(landing, /Written from the Signal on the left/);
  assert.match(landing, /In your Voice/);
  assert.match(landing, /Changes require approval again/);
  assert.match(landing, /Silence remains a valid outcome/);
});

test("public discovery metadata matches the content operating system positioning", () => {
  const manifestData = JSON.parse(manifest);
  const serializedSchema = JSON.stringify(structuredData);
  const retiredPositioning = /One Brief, Every Channel|ONE BRIEF · EVERY CHANNEL|twelve editable destinations|complete review-ready campaign/i;
  assert.match(layout, /SignalFlow Studio — Content Operating System/);
  assert.match(layout, /approval-first content operating system/i);
  assert.match(layout, /\/opengraph-static\.jpg/);
  assert.equal(fs.existsSync(openGraphStaticPath), true);
  assert.match(manifestData.description, /approve LinkedIn and X drafts in your voice/i);
  assert.match(serializedSchema, /content operating system/i);
  for (const surface of [layout, manifest, structuredDataText]) assert.doesNotMatch(surface, retiredPositioning);
});

test("the landing design remains component-scoped and keeps its current narrative sections", () => {
  assert.doesNotMatch(globals, /\.landing-shell|\.landing-hero|\.landing-nav|\.landing-editorial/);
  assert.doesNotMatch(styles, /\.app-shell|\.studio-page|\.secondary-page/);
  for (const selector of ["hero", "theatre", "statementSection", "flowSection", "systemSection", "controlSection", "finalSection"]) {
    assert.match(styles, new RegExp(`\\.${selector}\\s*[,\\{]`));
  }
});

test("the landing protects responsive and reduced-motion behavior", () => {
  assert.match(styles, /@media\(max-width:1120px\)/);
  assert.match(styles, /@media\(max-width:900px\)/);
  assert.match(styles, /@media\(max-width:620px\)/);
  assert.match(styles, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(styles, /\.theatreBody\{[^}]*grid-template-columns:1fr/);
  assert.match(styles, /\.flowRail\{grid-template-columns:1fr/);
  assert.match(styles, /animation:none/);
});
