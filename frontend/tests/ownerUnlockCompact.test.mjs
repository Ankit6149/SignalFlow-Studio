import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, "..");
const read = (relative) => fs.readFileSync(path.join(frontend, relative), "utf8");

const panel = read("components/OwnerSessionUnlockPanel.js");
const css = read("components/OwnerSessionUnlockPanel.module.css");

test("owner unlock renders as a compact details bar closed by default", () => {
  assert.match(panel, /<details/);
  assert.match(panel, /<summary/);
  assert.match(panel, /className=\{styles\.details\}/);
  assert.match(panel, /className=\{styles\.summary\}/);
  assert.match(panel, /const \[open, setOpen\] = useState\(knownLocked\)/);
  assert.doesNotMatch(panel, /<details[^>]*\sopen>/);
  assert.doesNotMatch(panel, /const \[open, setOpen\] = useState\(true\)/);
});

test("owner unlock summary names the title and a plain Unlock affordance", () => {
  assert.match(panel, /<strong id="owner-unlock-title">\{title\}<\/strong>/);
  assert.match(panel, /className=\{styles\.unlockAffordance\}>Unlock</);
  assert.match(panel, /saving a Signal works now/);
  assert.match(css, /\.summary\s*\{[^}]*min-height:\s*44px/s);
  assert.match(css, /\.summary:focus-visible\s*\{[^}]*outline:/s);
  assert.match(css, /\.unlockAffordance\s*\{[^}]*color:\s*#7a611c/s);
});

test("owner unlock opens while busy or when an error message is present", () => {
  assert.match(
    panel,
    /open=\{open \|\| state\.status === "unlocking" \|\| Boolean\(message\)\}/,
  );
  assert.match(panel, /onToggle=\{\(event\) => setOpen\(event\.currentTarget\.open\)\}/);
});

test("owner unlock keeps its accessibility hooks and expanded form", () => {
  assert.match(panel, /aria-labelledby="owner-unlock-title"/);
  assert.match(panel, /id="workspace-owner-key"/);
  assert.match(panel, /htmlFor="workspace-owner-key"/);
  assert.match(panel, /\{description\}/);
  assert.match(panel, /onSubmit=\{unlock\}/);
  assert.match(panel, /role="alert"/);
  assert.match(panel, /data-tone="attention"/);
  assert.match(panel, /Unlock & continue/);
  assert.match(panel, /is not saved by this panel/);
});

test("owner unlock keeps its session behaviour functions", () => {
  assert.match(panel, /async function readJson\(response\)/);
  assert.match(panel, /function messageFor\(error\)/);
  assert.match(panel, /async function unlock\(event\)/);
  assert.match(panel, /fetch\("\/api\/session", \{ credentials: "same-origin", cache: "no-store" \}\)/);
  assert.match(panel, /method: "POST"/);
  assert.match(panel, /body: JSON\.stringify\(\{ access_key: accessKey \}\)/);
  assert.match(panel, /window\.location\.reload\(\)/);
  assert.match(panel, /if \(state\.status === "checking" \|\| state\.status === "ready"\) return null;/);
  assert.match(panel, /state\.misconfigured/);
  assert.doesNotMatch(panel, /localStorage\.(setItem|getItem)/);
});
