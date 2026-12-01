import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

let settings;
let connections;
let github;
let controller;
let settingsPage;

test.before(async () => {
  [settings, connections, github, controller, settingsPage] = await Promise.all([
    read("../components/SettingsWorkspace.js"),
    read("../components/ConnectionsWorkspace.js"),
    read("../components/GithubSourceConnectionPanel.js"),
    read("../lib/studio/useOwnerConnectionsController.js"),
    read("../app/settings/page.js"),
  ]);
});

// P0-1: key-origin copy on both owned unlock surfaces.
test("P0-1 owner key origin is explained in Settings and the GitHub panel", () => {
  for (const source of [settings, github]) {
    assert.match(source, /SIGNALFLOW_ACCESS_KEY/);
    assert.match(source, /not your GitHub password or a model API key/);
    assert.match(source, /cannot be recovered or reset here/);
    assert.match(source, /whoever deployed this SignalFlow instance/);
  }
});

// P0-2: refresh token storage is described truthfully.
test("P0-2 refresh token copy says encrypted browser cookie, never server-side", () => {
  assert.match(connections, /stored encrypted in this browser \(HTTP-only cookie\)/);
  assert.doesNotMatch(connections, /stored server-side/);
});

// P0-3 (option b): provider promise corrected.
test("P0-3 Settings points to per-campaign provider choice instead of promising provider details", () => {
  assert.match(
    settings,
    /Model provider is chosen per campaign in Create → Advanced model settings\. This page controls owner access and local data\./,
  );
  assert.doesNotMatch(settings, /provider details live here/);
});

// P1-1: 401 is explained and a locked Unlock CTA links to /settings.
test("P1-1 refreshConnections explains 401 and Connections renders an Unlock CTA when locked", () => {
  assert.match(controller, /error\?\.status === 401/);
  assert.match(controller, /Connector status is hidden while the owner session is locked/);
  assert.match(connections, /!ownerSessionActive && \(/);
  assert.match(connections, /href="\/settings">Unlock owner session</);
});

// P1-2: locked readiness grid collapses until inspected.
test("P1-2 readiness grid collapses to Unlock to see connector status until inspected", () => {
  assert.match(connections, /\{!inspected \? \(/);
  assert.match(connections, /Unlock to see connector status\./);
});

// P1-3: misconfigured threads GET /api/session -> controller -> Settings card 01.
test("P1-3 misconfigured is threaded from the session payload into Settings", () => {
  assert.match(controller, /setMisconfigured\(Boolean\(data\.misconfigured\)\)/);
  assert.match(controller, /misconfigured,\s+setOwnerKey/);
  assert.match(settingsPage, /misconfigured=\{misconfigured\}/);
  assert.match(settings, /misconfigured \? \(/);
  assert.match(settings, /Owner access needs deployment setup\./);
  assert.match(settings, /cannot open private connected work until its owner access lock is configured/);
});

// P1-4: form onSubmit, disabled when empty, mapped wrong-key error.
test("P1-4 Settings unlock is a submittable form disabled when empty with a mapped wrong-key error", () => {
  assert.match(settings, /<form className="settings-form" onSubmit=\{submitUnlock\}>/);
  assert.match(settings, /event\.preventDefault\(\)/);
  assert.match(settings, /disabled=\{busy \|\| !ownerKey\.trim\(\)\}/);
  assert.match(settings, /type="submit"/);
  assert.match(
    controller,
    /That owner key was not accepted\. Check the private workspace key and try again\./,
  );
});

// P2 parity for the Settings key input.
test("P2 Settings key input has label, id, autoComplete, and show/hide parity", () => {
  assert.match(settings, /<label htmlFor="settings-owner-key">Owner access key<\/label>/);
  assert.match(settings, /id="settings-owner-key"/);
  assert.match(settings, /autoComplete="current-password"/);
  assert.match(settings, /showOwnerKey \? "text" : "password"/);
  assert.match(settings, /aria-label=\{showOwnerKey \? "Hide owner access key" : "Show owner access key"\}/);
});

// P1-5: active state offers a next step; lock is demoted and explained.
test("P1-5 active Settings state continues to Connections and demotes locking", () => {
  assert.match(settings, /href="\/connections">Continue to Connections/);
  assert.match(settings, />Lock this browser</);
  assert.match(settings, /Connections stay as they are; disconnect them in Connections\./);
  assert.doesNotMatch(settings, /Close session/);
});

// P1-6: unconfigured OAuth card shows setup recovery from the status payload where available.
test("P1-6 unconfigured OAuth card renders env keys, callback URL, setup steps, and setup link from status", () => {
  assert.match(connections, /status\.clientEnvKey/);
  assert.match(connections, /status\.secretEnvKey/);
  assert.match(connections, /Register this callback URL:/);
  assert.match(connections, /status\.setupUrl/);
  assert.match(connections, /status\.setupSteps/);
  assert.match(connections, /!status\.configured/);
});

// P1-7: GitHub missing[] is rendered; check failure is distinct from configured:false.
test("P1-7 GitHub panel renders missing prerequisites and distinguishes a failed check", () => {
  assert.match(github, /body\.missing/);
  assert.match(github, /missingPrerequisites\.map/);
  assert.match(github, /Missing deployment prerequisites:/);
  assert.match(github, /"check_failed"/);
  assert.match(github, /Couldn't check GitHub connection status — try Recheck\./);
  assert.match(github, /configured === "check_failed"/);
  assert.doesNotMatch(github, /setConfigured\(error\?\.status === 401 \? "locked" : false\)/);
});

// P1-8: Clear library is gated behind the owner session with the audit confirm copy.
test("P1-8 Clear library is gated behind ownerSessionActive with export-first confirm copy", () => {
  assert.match(settings, /onClick=\{onClearLibrary\} disabled=\{!ownerSessionActive\}/);
  assert.match(settings, /Unlock the owner session to clear the local library\./);
  assert.match(settingsPage, /if \(!accessToken\)/);
  assert.match(
    settingsPage,
    /This deletes saved campaigns in this browser and can't be undone\. Export first if you need them\./,
  );
});

// P1-9: anti-paste-wrong-secret plus key-not-saved copy in Settings.
test("P1-9 Settings warns against pasting the wrong secret and states the key is not saved", () => {
  assert.match(settings, /Never paste this key into chat, GitHub, or a third-party form\./);
  assert.match(settings, /Do not paste a GitHub, OAuth, webhook, or model-provider secret here\./);
  assert.match(settings, /The key is exchanged for the secure owner session and is not saved by this panel\./);
});

// P2 quick wins.
test("P2 temporary-key wording, GitHub fallback recovery, and vanity stat are fixed", () => {
  assert.match(settings, /used only for connection testing and generation in this browser session/);
  assert.match(
    github,
    /could not complete that GitHub connection action\. Try again, or restart installation from the Connect GitHub button\./,
  );
  assert.doesNotMatch(connections, /<strong>100%<\/strong>/);
});

test("connections page has one h1 and the injected GitHub panel adds no earlier heading", () => {
  assert.equal((connections.match(/<h1>/g) || []).length, 1);
  assert.doesNotMatch(github, /<h[12][ >]/);
  assert.match(github, /<p className=\{styles\.panelTitle\} id="github-source-title">Connect shipped work to SignalFlow\.<\/p>/);
  assert.match(connections, /GitHub above feeds work in; these destinations are where approved words go out\./);
});

test("controller exports a connections error state so Create can label failures honestly", () => {
  assert.match(controller, /const \[connectionsError, setConnectionsError\] = useState\(""\)/);
  assert.match(controller, /setConnectionsError\(error\?\.status === 401 \? "locked" : "failed"\)/);
  assert.match(controller, /setConnectionsError\(""\)/);
  assert.match(controller, /connectionsError,/);
});
