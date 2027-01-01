import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(testDir, "..");
const read = (relative) => fs.readFileSync(path.join(frontendRoot, relative), "utf8");

test("workspace shell represents the current product map without hiding the real Create surface", () => {
  const shell = read("components/WorkspaceShell.js");
  for (const label of ["Today", "Signals", "Plan", "Create", "Library", "Connections", "Voice", "Settings"]) {
    assert.match(shell, new RegExp(`label: "${label}"`));
  }
  for (const [id, href] of [["today", "/today"], ["signals", "/signals"], ["plan", "/plan"], ["voice", "/voice"], ["connections", "/connections"], ["settings", "/settings"]]) {
    assert.match(shell, new RegExp(`id: "${id}", label: "[^"]+", href: "${href.replace("/", "\\/")}", status: "available"`));
  }
  assert.match(shell, /id: "create", label: "Create", href: "\/studio", status: "available"/);
  assert.doesNotMatch(shell, /flowActive|id: "calendar"/);
  assert.doesNotMatch(shell, /label: "Publish", status: "planned"/);
  assert.doesNotMatch(shell, /id: "calendar"[^\n]+href:/);
});

test("no stage-tracker flow bar exists on any surface", () => {
  const shell = read("components/WorkspaceShell.js");
  for (const stage of ["Capture", "Shape", "Publish"]) {
    assert.doesNotMatch(shell, new RegExp(`label: "${stage}"`));
  }
  assert.doesNotMatch(shell, /step\.status === "available"/);
  assert.doesNotMatch(shell, /styles\.flowStepLocked|flowBar/);
  assert.doesNotMatch(shell, /<small>later<\/small>/);
});

test("no surface renders a global flow bar or its visibility plumbing", () => {
  const shell = read("components/WorkspaceShell.js");
  const css = read("components/WorkspaceShell.module.css");
  assert.doesNotMatch(shell, /FLOW_SURFACES/);
  assert.doesNotMatch(shell, /showFlow/);
  assert.doesNotMatch(shell, /\{showFlow && \(/);
  assert.doesNotMatch(shell, /data-flow-visible/);
});

test("Today exposes the reusable in-place owner unlock before connected decisions", () => {
  const shell = read("components/WorkspaceShell.js");
  const unlock = read("components/OwnerSessionUnlockPanel.js");
  assert.match(shell, /OwnerSessionUnlockPanel/);
  assert.match(shell, /activeItem === "today"/);
  assert.match(shell, /Unlock Today to see connected work/);
  assert.match(unlock, /fetch\("\/api\/session"/);
  assert.match(unlock, /method: "POST"/);
  assert.match(unlock, /body: JSON\.stringify\(\{ access_key: accessKey \}\)/);
  assert.match(unlock, /Unlock & continue/);
  assert.match(unlock, /window\.location\.reload\(\)/);
  assert.doesNotMatch(unlock, /localStorage\.(setItem|getItem)/);
});

test("real current surfaces share the canonical shell", () => {
  const today = read("components/TodayWorkspace.js");
  const signals = read("components/SignalsWorkspace.js");
  const plan = read("components/PlanWorkspace.js");
  assert.match(today, /<WorkspaceShell activeItem="today"/);
  assert.match(signals, /<WorkspaceShell activeItem="signals"/);
  assert.match(plan, /<WorkspaceShell activeItem="plan"/);
  assert.doesNotMatch(today, /className=\{styles\.topbar\}/);
  assert.doesNotMatch(signals, /className=\{styles\.topbar\}/);
});

test("workspace shell uses the neutral signal-to-sentence tokens rather than the discarded light-indigo shell", () => {
  const shell = read("components/WorkspaceShell.module.css");
  assert.match(shell, /--canvas:\s*#fafaf9/);
  assert.match(shell, /--paper:\s*#ffffff/);
  assert.match(shell, /--ink:\s*#16181d/);
  assert.match(shell, /--champagne:\s*#9a7b24/);
  assert.match(shell, /font-family:\s*"DM Sans"/);
  assert.doesNotMatch(shell, /#5267d9|#dfe4ec/i);
});

test("workspace shell has an intentional mobile drawer and accessibility states", () => {
  const shell = read("components/WorkspaceShell.js");
  const css = read("components/WorkspaceShell.module.css");
  assert.match(shell, /aria-expanded=\{open\}/);
  assert.match(shell, /aria-controls="workspace-primary-navigation"/);
  assert.match(shell, /id="workspace-primary-navigation"/);
  assert.match(shell, /event\.key === "Escape"/);
  assert.match(shell, /href="#workspace-content"/);
  assert.match(shell, /id="workspace-content"/);
  assert.match(shell, /tabIndex=\{-1\}/);
  assert.match(shell, /onClick=\{closeNavigation\}>Close navigation<\/button>/);
  assert.match(shell, /aria-modal=\{open \|\| undefined\}/);
  assert.match(shell, /menuButtonRef\.current\?\.focus\(\)/);
  assert.match(shell, /closeButtonRef\.current\?\.focus\(\)/);
  assert.match(shell, /aria-label="Menu, workspace navigation"/);
  assert.match(shell, /aria-current=\{active \? "page" : undefined\}/);
  assert.match(css, /@media \(max-width: 980px\)/);
  assert.match(css, /transform:\s*translateX\(-105%\)/);
  assert.match(css, /\.railOpen\s*\{\s*transform:\s*none;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});
