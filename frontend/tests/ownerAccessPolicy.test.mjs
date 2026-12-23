import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ownerIntelligenceError } from "../app/api/_auth.js";

import {
  ownerAccessConfigurationStatus,
  verifyConfiguredOwnerAccessKey,
} from "../lib/server/ownerAccessPolicy.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(here, "..");
const read = (relative) => fs.readFileSync(path.join(frontendRoot, relative), "utf8");

test("public hosted deployments fail closed when the owner access key is missing", () => {
  for (const enabled of ["true", "1", "yes", "on", " TRUE "]) {
    const status = ownerAccessConfigurationStatus({ SIGNALFLOW_PUBLIC_HOSTED: enabled });
    assert.equal(status.publicHosted, true);
    assert.equal(status.configured, false);
    assert.equal(status.locked, true);
  }

  const vercel = ownerAccessConfigurationStatus({ VERCEL: "1" });
  assert.deepEqual(vercel, { publicHosted: true, configured: false, locked: true });
  assert.equal(verifyConfiguredOwnerAccessKey("anything", { SIGNALFLOW_PUBLIC_HOSTED: "true" }), false);
});

test("local and self-hosted deployments can intentionally remain unlocked without an owner key", () => {
  const local = ownerAccessConfigurationStatus({});
  assert.deepEqual(local, { publicHosted: false, configured: false, locked: false });

  const selfHosted = ownerAccessConfigurationStatus({ SIGNALFLOW_SELF_HOSTED: "true" });
  assert.deepEqual(selfHosted, { publicHosted: false, configured: false, locked: false });
});

test("configured owner keys are verified exactly through the constant-time policy path", () => {
  const env = {
    SIGNALFLOW_PUBLIC_HOSTED: "true",
    SIGNALFLOW_ACCESS_KEY: "correct-owner-key",
  };
  const status = ownerAccessConfigurationStatus(env);
  assert.deepEqual(status, { publicHosted: true, configured: true, locked: true });
  assert.equal(verifyConfiguredOwnerAccessKey("correct-owner-key", env), true);
  assert.equal(verifyConfiguredOwnerAccessKey("wrong-owner-key", env), false);
  assert.equal(verifyConfiguredOwnerAccessKey("correct-owner-key ", env), false);
});

test("shared owner auth adapter uses fail-closed policy and constant-time key verification", () => {
  const auth = read("app/api/_auth.js");
  assert.match(auth, /ownerAccessConfigurationStatus\(process\.env\)/);
  assert.match(auth, /verifyConfiguredOwnerAccessKey\(value, process\.env\)/);
  assert.match(auth, /configuration\.publicHosted \? ownerAccessUnavailableResponse\(\) : null/);
  assert.match(auth, /code: "owner_access_unconfigured"/);
  assert.match(auth, /verifyOwnerAccessKey\(provided\)/);
  assert.doesNotMatch(auth, /provided\s*===\s*expected/);
});

test("owner session route reports hosted lock misconfiguration instead of authenticating anonymously", () => {
  const session = read("app/api/session/route.js");
  assert.match(session, /getOwnerAccessConfiguration/);
  assert.match(session, /misconfigured: configuration\.publicHosted && !configuration\.configured/);
  assert.match(session, /configuration\.publicHosted/);
  assert.match(session, /code: "owner_access_unconfigured"/);
  assert.match(session, /\}, 503\)/);
  assert.match(session, /verifyOwnerAccessKey\(body\?\.access_key\)/);
  assert.match(session, /local or self-hosted deployment/);
  assert.doesNotMatch(session, /body\?\.access_key\s*===/);
});

test("GP2 and GitHub readiness reuse the same owner access policy", () => {
  const gp2 = read("lib/server/gp2Readiness.mjs");
  const github = read("lib/server/githubConnectionDependencies.mjs");
  assert.match(gp2, /ownerAccessConfigurationStatus\(env\)/);
  assert.match(github, /ownerAccessConfigurationStatus\(env\)/);
  assert.doesNotMatch(github, /enabledFlag\(env\.SIGNALFLOW_PUBLIC_HOSTED\)/);
});

test("protected draft routes can distinguish deployment setup from a locked owner session", async () => {
  const unconfigured = Response.json({ code: "owner_access_unconfigured" }, { status: 503 });
  assert.equal(ownerIntelligenceError(unconfigured), unconfigured);

  const locked = ownerIntelligenceError(new Response(null, { status: 401 }));
  assert.equal(locked.status, 401);
  assert.equal((await locked.json()).code, "owner_session_required");
  assert.match(locked.headers.get("Cache-Control"), /no-store/);
});
