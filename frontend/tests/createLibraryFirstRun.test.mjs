import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("step 1 Continue explains why it is disabled, wired with aria-describedby", async () => {
  const [root, source] = await Promise.all([
    read("../app/StudioRootController.js"),
    read("../components/SourceStage.js"),
  ]);
  assert.match(source, /Add a short note about what happened, a link, a repo, or a file to continue\./);
  assert.match(source, /id="source-proceed-reason"/);
  assert.match(source, /\{!canProceed && \(/);
  assert.match(source, /sourceCanProceed/);
  assert.match(root, /sourceCanProceed=\{sourceCanProceed\}/);
  assert.match(root, /aria-describedby=\{!sourceCanProceed \? "source-proceed-reason" : undefined\}/);
  assert.match(root, /disabled=\{!sourceCanProceed\}/);
});

test("Create explains itself in one glance and checks the model honestly", async () => {
  const root = await read("../app/StudioRootController.js");
  assert.match(
    root,
    /Turn one update into a ready-to-post draft for each platform\. Start with what happened/,
  );
  assert.match(root, /review every draft before anything is copied or posted/);
  assert.match(root, /providerStatusLoading \? "Checking model…"/);
});

test("first-run Create copy drops route, credential, and diagnostics jargon", async () => {
  const [root, source, destinations, review, persistence, generation, publishing] = await Promise.all([
    read("../app/StudioRootController.js"),
    read("../components/SourceStage.js"),
    read("../components/DestinationsStage.js"),
    read("../components/ReviewStage.js"),
    read("../lib/studio/useCampaignPersistenceController.js"),
    read("../lib/studio/useCampaignGenerationController.js"),
    read("../lib/studio/useCampaignPublishingController.js"),
  ]);
  const combined = [root, source, destinations, review, generation].join("\n");
  assert.doesNotMatch(combined, /model route/i);
  assert.doesNotMatch(combined, /Model generation route/);
  assert.doesNotMatch(combined, /credential-bearing/);
  assert.doesNotMatch(combined, /honest asset references/);
  assert.doesNotMatch(combined, /source signals/);
  assert.doesNotMatch(combined, /Generation run/);
  assert.doesNotMatch(combined, /inspect provider diagnostics/);
  assert.doesNotMatch(combined, /owner\/server diagnostics/);
  assert.doesNotMatch(combined, /response contract still fails/);
  assert.doesNotMatch(destinations, /No server credential is available/);
  assert.doesNotMatch(persistence, /could not project/);

  assert.match(destinations, /Which AI writes the drafts/);
  assert.match(destinations, /This workspace's model isn't available to you right now/);
  assert.match(destinations, /Add something to write from, and pick at least one platform\./);
  assert.match(source, /Remove links that contain passwords or keys, and fix any broken links\./);
  assert.match(source, /Images add source references only/);
  assert.match(review, /Export draft text and campaign details\. Keep image files separately\./);
  assert.match(review, /things? to write from|thing\{sourceSignals/);
  assert.match(review, /Try again once\. If it keeps failing, switch model in step 2\./);
  assert.match(review, /Details for support/);
  assert.match(persistence, /couldn't create the Markdown file\. Your drafts are unchanged\./);
  assert.match(publishing, /Unlock to see connected accounts/);
  assert.match(publishing, /Couldn't check connected accounts/);
});

test("Review and strategy panels show human messages, not raw codes in primary copy", async () => {
  const [destinations, review] = await Promise.all([
    read("../components/DestinationsStage.js"),
    read("../components/ReviewStage.js"),
  ]);
  assert.match(destinations, /The plan for these drafts didn't check out\./);
  assert.doesNotMatch(destinations, /<code>\{item\.code/);
  assert.doesNotMatch(review, /<code>\{channelStates\[activeChannel\]\.issueCodes/);
  assert.doesNotMatch(review, /generationRunId \|\| "Not tracked"/);
  assert.doesNotMatch(review, /Reference \$\{channelStates\[activeChannel\]\.providerError\.correlationId\}/);
});

test("Library is tri-state and load failure never claims the library is empty", async () => {
  const [page, workspace] = await Promise.all([
    read("../app/library/page.js"),
    read("../components/LibraryWorkspace.js"),
  ]);
  assert.match(page, /useState\("loading"\)/);
  assert.match(page, /setLibraryState\("ready"\)/);
  assert.match(page, /setLibraryState\("error"\)/);
  assert.match(page, /libraryState=\{libraryState\}/);
  assert.match(page, /Library couldn't load/);
  assert.match(page, /libraryState === "error" \? "attention"/);
  assert.doesNotMatch(page, /migrat/);
  assert.match(page, /We couldn't read your saved campaigns in this browser\./);
  assert.match(page, /This saved campaign couldn't be opened\. It hasn't been changed\./);

  assert.match(workspace, /Loading your saved campaigns…/);
  assert.match(
    workspace,
    /We couldn't read your saved campaigns in this browser\. They may still be there/,
  );
  assert.match(workspace, />\s*Reload\s*</);
  assert.ok(
    workspace.indexOf('libraryState === "loading"') < workspace.indexOf('libraryState === "error"'),
  );
  assert.ok(
    workspace.indexOf('libraryState === "error"') < workspace.indexOf("campaigns.length === 0"),
    "error state is checked before the empty state",
  );
  const errorBranch = workspace.slice(
    workspace.indexOf('libraryState === "error"'),
    workspace.indexOf("campaigns.length === 0"),
  );
  assert.doesNotMatch(errorBranch, /Nothing saved yet|No saved campaigns yet/);
});

test("empty Library offers its first campaign inside the empty box", async () => {
  const workspace = await read("../components/LibraryWorkspace.js");
  const emptyStart = workspace.indexOf("Nothing saved yet.");
  const emptyEnd = workspace.indexOf("<PortableTransferPanel", emptyStart);
  assert.ok(emptyStart > -1 && emptyEnd > emptyStart);
  const emptyBox = workspace.slice(emptyStart, emptyEnd);
  assert.match(emptyBox, /Campaigns you save in Create \(step 3, 'Save locally'\) will show up here\./);
  assert.match(emptyBox, /Saving works\s+without unlocking — everything stays in this browser\./);
  assert.match(emptyBox, /Create your first campaign/);
  assert.match(emptyBox, /onClick=\{onNewCampaign\}/);
  assert.match(workspace, /No preview text saved\./);
  assert.doesNotMatch(workspace, /Saved campaign package/);
});

test("transfer panel collapses for an empty library and reports load failure honestly", async () => {
  const panel = await read("../components/PortableTransferPanel.js");
  assert.match(
    panel,
    /showCollapsedTransfer = campaigns\.length === 0 && reports\.length === 0/,
  );
  assert.match(panel, /Have a SignalFlow backup file\? Restore it here\./);
  assert.ok(
    panel.indexOf("showCollapsedTransfer") < panel.indexOf("Prepare backup"),
    "collapsed restore line replaces the full panel for empty libraries",
  );
  assert.match(panel, /Prepare backup/, "full panel remains for libraries with campaigns or reports");
  assert.match(panel, /Couldn't load restore history\./);
  assert.match(panel, /reportsLoadFailed \? \(/);
  assert.ok(
    panel.indexOf("reportsLoadFailed ? (") < panel.indexOf("No restore reports are stored"),
    "load failure is shown instead of claiming no reports exist",
  );
  assert.doesNotMatch(panel, /Backup format v/);
  assert.doesNotMatch(panel, /asset payload/);
  assert.doesNotMatch(panel, /Personal Alpha currently restores/);
  assert.match(panel, /This version of SignalFlow restores into this browser's library\./);
});
