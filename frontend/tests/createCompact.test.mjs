import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, "..");
const read = (relative) => fs.readFileSync(path.join(frontend, relative), "utf8");

const sourceStage = read("components/SourceStage.js");
const sourceCss = read("components/SourceStage.module.css");
const destinationsStage = read("components/DestinationsStage.js");
const reviewStage = read("components/ReviewStage.js");
const reviewCss = read("components/ReviewStage.module.css");
const controller = read("app/StudioRootController.js");

const compactBlock = (css) => {
  const marker = css.indexOf("Work-first compaction (Operate)");
  assert.notEqual(marker, -1, "compaction block must exist");
  return css.slice(marker);
};

test("source stage compacts the brief to tool scale", () => {
  const block = compactBlock(sourceCss);
  // Appended at file end, after the canonical file-chip rules.
  assert.ok(sourceCss.indexOf("Work-first compaction") > sourceCss.indexOf(".source-state-badge.is-failed"));
  assert.match(block, /\.root\.root\.root:global\(\.panel\.composer-panel\)\s*\{[^}]*padding:\s*1rem 1\.25rem/s);
  assert.match(block, /\.root\.root\.root\.root :global\(\.field\.field--large\)\s*\{[^}]*grid-template-rows:\s*auto minmax\(0, auto\) auto/s);
  assert.match(block, /\.root\.root\.root :global\(\.field\.field--large\) textarea\s*\{[^}]*min-height:\s*10rem/s);
  assert.match(block, /:global\(\.compact-textarea\)\s*\{[^}]*min-height:\s*4rem/s);
  assert.match(block, /:global\(\.upload-zone\)\s*\{[^}]*min-height:\s*4rem[^}]*padding:\s*0\.65rem 0\.8rem/s);
  assert.match(block, /:global\(\.source-proceed-reason\)\s*\{[^}]*font-size:\s*0\.75rem/s);
  assert.doesNotMatch(block, /clamp\(/);
  assert.doesNotMatch(block, /font-size:\s*(1\.[5-9]|[2-9])rem/);
});

test("source stage keeps its form contract and proceed reason", () => {
  assert.match(sourceStage, /import styles from "\.\/SourceStage\.module\.css"/);
  assert.match(sourceStage, /id="source-proceed-reason"/);
  assert.match(sourceStage, /Add a short note about what happened, a link, a repo, or a file to continue\./);
  assert.match(sourceStage, /value=\{form\.notes\}/);
  assert.match(sourceStage, /onChange=\{\(event\) => onUpdateForm\("notes", event\.target\.value\)\}/);
  assert.doesNotMatch(sourceStage, /style=\{\{/);
});

test("review stage compacts chrome around the editor to tool scale", () => {
  const block = compactBlock(reviewCss);
  assert.ok(reviewCss.indexOf("Work-first compaction") > reviewCss.indexOf(".save-action-group"));
  assert.match(block, /\.root\.root\.root\.root :global\(\.native-preview\) textarea\s*\{[^}]*min-height:\s*20rem[^}]*padding:\s*1rem[^}]*font-size:\s*0\.875rem/s);
  assert.match(block, /:global\(\.native-preview\) header\s*\{[^}]*padding:\s*0\.6rem 0\.8rem/s);
  assert.match(block, /:global\(\.review-inspector\) h3\s*\{[^}]*font-size:\s*1rem[^}]*font-weight:\s*600/s);
  assert.match(block, /:global\(\.review-inspector\)\s*\{[^}]*padding:\s*0\.75rem/s);
  assert.match(block, /\.staleBanner\s*\{[^}]*padding:\s*0\.75rem 0\.9rem/s);
  assert.match(block, /:global\(\.export-row\)\s*\{[^}]*padding:\s*0\.7rem 0\.8rem/s);
  assert.doesNotMatch(block, /clamp\(/);
  assert.doesNotMatch(block, /font-size:\s*(1\.[5-9]|[2-9])rem/);
});

test("destinations stage has no CSS module and keeps provider gating", () => {
  assert.doesNotMatch(destinationsStage, /\.module\.css/);
  assert.doesNotMatch(destinationsStage, /style=\{\{/);
  assert.match(destinationsStage, /Which AI writes the drafts/);
  assert.match(destinationsStage, /providerReadiness\.ready/);
  assert.match(destinationsStage, /disabled=\{providerTest\.status === "testing" \|\| !providerReadiness\.ready\}/);
  assert.match(destinationsStage, /aria-pressed=\{selected\}/);
});

test("review stage keeps its export and approval copy", () => {
  assert.match(reviewStage, /import styles from "\.\/ReviewStage\.module\.css"/);
  assert.match(reviewStage, /Take the full campaign with you/);
  assert.doesNotMatch(reviewStage, /style=\{\{[^}]*fontSize/);
});

test("studio controller keeps pinned copy and the proceed-reason wiring", () => {
  assert.match(controller, /Turn one update into a ready-to-post draft for each platform\. Start with what happened/);
  assert.match(controller, /What are we telling the world\?/);
  assert.match(controller, /Where should this story travel\?/);
  assert.match(controller, /Shape every draft before it leaves\./);
  assert.match(controller, /Choose only the formats you need, then select the AI model that will shape them\./);
  assert.match(controller, /Edit the words, watch platform guidance, then publish or export deliberately\./);
  const describedBy = controller.match(/aria-describedby=\{!sourceCanProceed \? "source-proceed-reason" : undefined\}/g) || [];
  assert.equal(describedBy.length, 2, "both step-2 nav and Continue must reference the blocked reason");
  assert.match(controller, /Continue to destinations/);
  assert.doesNotMatch(controller, /style=\{\{[^}]*fontSize/);
});
