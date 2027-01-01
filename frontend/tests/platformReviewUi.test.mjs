import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function source(path) {
  return readFile(new URL(path, import.meta.url), "utf8");
}

test("exact revision review UI uses application services and exposes the intended owner decisions", async () => {
  const component = await source("../components/PlatformReviewPanel.js");
  assert.match(component, /createBrowserPlatformReviewApplication/);
  assert.match(component, /createBrowserPlatformGenerationApplication/);
  assert.match(component, /createBrowserPlatformChangeRequestApplication/);
  assert.match(component, /QUALITY GATE/);
  assert.match(component, /EXACT REVISION REVIEW/);
  assert.match(component, /Run checks/);
  assert.match(component, /Save as new revision/);
  assert.match(component, /Request change/);
  assert.match(component, /Approve exact revision/);
  assert.match(component, /Reject exact revision/);
  assert.match(component, /reviewRevision\(variant\.platformVariantId, revision\.platformVariantRevisionId/);
  assert.match(component, /editCurrentVariant\(variant\.platformVariantId, \{[^}]*expectedCurrentRevisionId: revision\.platformVariantRevisionId/);
  assert.match(component, /requestChange\(variant\.platformVariantId, instruction, \{\s*expectedCurrentRevisionId: revision\.platformVariantRevisionId/);
  assert.match(component, /approveRevision\(variant\.platformVariantId, revision\.platformVariantRevisionId/);
  assert.match(component, /rejectRevision\(variant\.platformVariantId, revision\.platformVariantRevisionId/);
  assert.match(component, /expectedCurrentRevisionId:\s*revision\.platformVariantRevisionId/);
  assert.match(component, /regenerateVariant/);
  assert.doesNotMatch(component, /\/api\/launch_kit|\/api\/intelligence\/platform-revision|generateJSON|OPENAI_API_KEY|GEMINI_API_KEY|ANTHROPIC_API_KEY/);
});

test("natural-language change request is bounded and explicitly invalidates old review and approval", async () => {
  const component = await source("../components/PlatformReviewPanel.js");
  assert.match(component, /MAX_CHANGE_REQUEST_LENGTH = 2000/);
  assert.match(component, /REQUEST A CHANGE TO THIS EXACT REVISION/);
  assert.match(component, /maxLength=\{MAX_CHANGE_REQUEST_LENGTH\}/);
  assert.match(component, /preserve the destination, approved story plan, Voice snapshot, exact media binding and revision history/i);
  assert.match(component, /previous review\/approval is historical; run checks again before approval/i);
  assert.match(component, /A later edit, requested change, or regeneration will require a new review and approval/i);
});

test("stale Plan judgment refreshes instead of acting on a newer unseen revision", async () => {
  const component = await source("../components/PlatformReviewPanel.js");
  assert.match(component, /error\?\.code === "stale_revision_context"/);
  assert.match(component, /newer revision became current/i);
  assert.match(component, /unseen content/i);
  assert.match(component, /await onChanged\?\.\(\)/);
});

test("blocking review or unresolved exact media prevents approval while an unreviewed revision cannot be approved from the UI", async () => {
  const component = await source("../components/PlatformReviewPanel.js");
  assert.match(component, /const blocked = review\?\.overallVerdict === "block"/);
  assert.match(component, /const previewReady = mediaPreviewState\.revisionId === revisionId && mediaPreviewState\.ready/);
  assert.match(component, /const mediaApprovalBlocked = Boolean\(revision\.mediaBindings\?\.length && !previewReady\)/);
  assert.match(component, /if \(mediaApprovalBlocked\)/);
  assert.match(component, /disabled=\{Boolean\(busy\) \|\| !review \|\| blocked \|\| mediaApprovalBlocked \|\| sourceChanged\}/);
  assert.match(component, /mediaApprovalBlocked \? "Resolve exact media preview" : blocked \? "Resolve blockers first" : revision\.mediaBindings\?\.length \? "Approve exact text \+ media" : "Approve exact revision"/);
});

test("approved revision may still be edited, requested to change, or regenerated so a newer revision can invalidate approval", async () => {
  const component = await source("../components/PlatformReviewPanel.js");
  assert.match(component, /onClick=\{\(\) => setEditing\(true\)\} disabled=\{Boolean\(busy\)\}>Edit/);
  assert.match(component, /onClick=\{\(\) => setRequestingChange\(true\)\} disabled=\{Boolean\(busy\)\}>Request change/);
  assert.match(component, /onClick=\{regenerate\} disabled=\{Boolean\(busy\)\}/);
  assert.doesNotMatch(component, /disabled=\{Boolean\(busy\) \|\| approved\}/);
  assert.match(component, /previous review\/approval is historical/i);
});

test("review styling stays compact, responsive, focus-visible, and consistent with the shared visual system", async () => {
  const css = await source("../components/PlatformReviewPanel.module.css");
  assert.match(css, /\.criticGrid\s*\{/);
  assert.match(css, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.changeRequestForm/);
  assert.match(css, /@media \(max-width: 720px\)/);
  assert.match(css, /\.criticGrid\s*\{\s*grid-template-columns:\s*1fr/);
  assert.match(css, /:focus-visible/);
  assert.doesNotMatch(css, /box-shadow:\s*0\s+\d+px\s+\d+px/);
});
