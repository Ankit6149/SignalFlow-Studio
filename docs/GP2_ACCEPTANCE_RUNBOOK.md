# GP2 Owner Acceptance Runbook

> Status: **operator preparation only. GP2 remains not yet accepted.**
>
> This runbook tells the owner how to execute the live Gate-C acceptance
> run in the correct order and what safe evidence to record. It is not a
> second status document and it does not change any capability claim.
> If this runbook and another document disagree, the authorities win:
> `CURRENT_EXECUTION_STATE.md` for current truth,
> `CAPABILITY_MATRIX.md` for capability truth, and
> `acceptance/GOLDEN_PATH_2_OWNER_ACCEPTANCE.md` for the GP2 evidence
> ledger (sections A–H). This runbook only sequences work those
> documents already own.
>
> Planned ≠ coded ≠ merged ≠ deployed ≠ accepted. Infrastructure
> readiness is not owner acceptance.

## Who runs this

- Operator: the repository owner, with an unlocked owner session in the
  deployed Studio and admin access to the Vercel project environment.
- This runbook changes no code, no GitHub settings, and no production
  data by itself. Steps 0–4 are verification and configuration checks.
  Steps 5–7 are the controlled live acceptance events.
- Do not merge reserved PR #315, replay GitHub history, create manual
  Opportunities, or manually modify blocked jobs while any abort
  condition below is present (ledger rule, preserved verbatim in
  intent).

## Step 0 — Record the exact production identity

Before any production claim or probe result is recorded, identify what
production is actually running.

1. In Vercel, open the Production deployment for the canonical Studio
   URL and record, as safe identifiers only:
   - the full deployed Git SHA;
   - the Vercel deployment ID and its `READY` state;
   - the deployment timestamp.
2. Compare that SHA with the `master` SHA you intend to accept
   against. If they differ, stop and decide explicitly: either accept
   against the deployed SHA, or deploy first and restart this runbook.
   Never describe production as running a branch, a PR number, or a
   merged SHA without a matching deployment identity.
3. Note the canonical production origin used for the run. Do not record
   any credential-bearing URL.

Evidence to keep (step 0): deployed SHA, deployment ID, timestamp,
and the sentence "accepted against SHA `<full sha>`" or "run paused —
deployment identity unresolved". Nothing else in this runbook counts
until step 0 is unambiguous.

## Production environment inventory (names only, never values)

The owner-only readiness surface reports eight checks. Set every value
in the Vercel project Production environment (server-side only).
Never prefix a server secret with `NEXT_PUBLIC_`. Never paste a value
into an issue, a PR, this runbook, or the acceptance ledger. Confirm
presence by name only; confirm correctness through step 1.

| Readiness check | Environment name(s) | Where set | Notes |
| --- | --- | --- | --- |
| Durable database (`database`) | `DATABASE_URL` | Vercel Production env | Server-side Postgres/Neon connection string. |
| Owner access lock (`owner_lock`) | `SIGNALFLOW_ACCESS_KEY` | Vercel Production env | Strong owner root (32+ characters). Other signing secrets can derive from it. |
| GitHub App connection (`github_app`) | Manifest mode: no pasted App keys. Optional explicit overrides: `GITHUB_INSTALL_STATE_SECRET`, `SIGNALFLOW_CREDENTIAL_VAULT_SECRET`. Legacy fallback only: `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` | Vercel Production env | Preferred path is GitHub manifest provisioning; authority is stored encrypted server-side. Keep the legacy group empty in manifest mode. Also requires the database and owner lock above. |
| GitHub webhook verification (`github_webhook`) | `GITHUB_WEBHOOK_SECRET`, or manifest webhook authority from a configured `github_app` | Vercel Production env | Exactly one authority must verify deliveries. |
| Private Asset storage (`private_asset_storage`) | Postgres fallback needs no extra name. Optional S3-compatible group: `SIGNALFLOW_S3_ENDPOINT`, `SIGNALFLOW_S3_BUCKET`, `SIGNALFLOW_S3_REGION`, `SIGNALFLOW_S3_ACCESS_KEY_ID`, `SIGNALFLOW_S3_SECRET_ACCESS_KEY`, optional `SIGNALFLOW_S3_SESSION_TOKEN`, `SIGNALFLOW_S3_PROVIDER` | Vercel Production env | Personal Alpha may use the Postgres private-blob fallback. |
| Bounded screenshot worker (`capture_worker`) | `SIGNALFLOW_CDP_BROWSER_WS_ENDPOINT`, `SIGNALFLOW_CAPTURE_ENVIRONMENT`; plus `SIGNALFLOW_CDP_BROWSER_AUTH_TOKEN` only when the CDP provider requires a Bearer handshake; optional `SIGNALFLOW_CAPTURE_TARGET_ORIGIN` | Vercel Production env | WSS endpoint only; no credentials in URL userinfo; keep the token server-only and never append it to the WebSocket URL. `SIGNALFLOW_CAPTURE_ENVIRONMENT` must match the CaptureRecipe `allowedEnvironment`. |
| Exact media visibility receipts (`exact_media_preview`) | `SIGNALFLOW_MEDIA_PREVIEW_RECEIPT_SECRET`, or derived from a strong `SIGNALFLOW_ACCESS_KEY` | Vercel Production env | Receipt secret must resolve to 32+ characters. |
| Hosted inference route (`inference`) | Vercel AI Gateway via runtime OIDC or `AI_GATEWAY_API_KEY`, with the actual configured model in `VERCEL_AI_GATEWAY_MODEL` (otherwise the Gateway default); or one direct provider key: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or a custom OpenAI-compatible pair | Vercel Production env | Gateway readiness evaluates the actual configured generation model. A direct provider is the explicit fallback boundary only. No fake or template generation path exists. |

Full local names and comments: `frontend/.env.example`. Check
implementation: `frontend/lib/server/gp2Readiness.mjs` (exactly eight
checks; `ready` means every check reports configured — it does not
mean the GP2 journey passed).

**Apply the database schema before step 1.** Setting `DATABASE_URL`
only satisfies the readiness presence check; the hosted tables come
from the SQL files in `frontend/db/migrations/`, and nothing applies
them automatically. After the production database exists and
`DATABASE_URL` points at it, run once from a trusted shell:

```sh
DATABASE_URL=<production connection string> npm --prefix frontend run db:migrate
```

Every migration is idempotent, so re-running is safe; use
`npm --prefix frontend run db:migrate -- --dry-run` to preview the
file/statement list without connecting. Never paste the connection
string into an issue, PR, or this runbook.

## Step 1 — Protected readiness: require 8/8 (Gate-C step 1)

1. Unlock the owner session in the deployed Studio.
2. Open `/connections` and use **Recheck** in the GP2 readiness panel.
   (Equivalent owner-only surface: `GET /api/gp2/readiness`.)
3. Require **8/8** checks configured (all eight above) before
   continuing. Read the per-check `missing` names only; fix
   configuration in Vercel, redeploy if required, and Recheck.
4. For the inference check, require more than "a key exists": the
   Gateway must report authorized access **and** the actual
   configured model must be eligible (or an approved direct provider
   must be the selected route). Key presence alone proves nothing.

Abort this run and fix configuration first if inference reports any
of: HTTP `401`, HTTP `403`, HTTP `429`, `model_ineligible`,
`availability_unknown`, or any other blocked/unknown/unreachable
Gateway state. Do not work around an abort state by retrying blocked
work, merging #315 early, or manufacturing acceptance records.

Evidence to keep (step 1): `8/8 configured: yes/no`, the inference
provider ID and gateway status code if shown, and the configured
model ID. Never record key material.

## Step 2 — Live browser-worker probe (Gate-C step 2)

Configuration alone does not prove the screenshot worker runs.

1. Confirm the approved remote CDP authority is configured: a WSS
   `SIGNALFLOW_CDP_BROWSER_WS_ENDPOINT`, the Bearer token name when
   the provider requires one, and `SIGNALFLOW_CAPTURE_ENVIRONMENT`
   matching the active CaptureRecipe. Cloudflare Browser Rendering /
   Browser Run is the preferred authority for the existing transport.
2. In the readiness panel, use **Test browser worker**. This performs
   the live check behind `?capture_probe=1`
   (`GET /api/gp2/readiness?capture_probe=1`). The live CDP probe runs
   only on that explicit request; a plain Recheck does not prove it.
3. Require the capture check to report reachable/ready. If it reports
   unreachable, a protocol error, invalid configuration, or
   unavailable, stop: fix the endpoint/token/environment and probe
   again. Do not claim screenshot capture from code presence alone.

Evidence to keep (step 2): probe attempted `yes`, reported capture
runtime status, and the capture environment label. Never record the
endpoint value or token.

## Step 3 — Retry blocked work (Gate-C step 3)

Only after step 1 passes with genuinely eligible inference:

1. In the readiness panel, use **Retry blocked work**
   (`POST /api/gp2/recovery`). This action is gated on inference
   readiness and requeues only recoverable persisted opportunity work
   through the existing recovery path.
2. Do not edit jobs by hand and do not run manual production SQL.
   If recovery refuses because inference is still unhealthy, return
   to step 1 — the refusal is the correct behavior.
3. Allow retried work to settle, then recheck counts before step 4.

Evidence to keep (step 3): counts only — jobs retried, jobs still
blocked, and any stable safe error codes. No payloads.

### Local PostgreSQL acceptance for recovery and review

The [GP2 preflight](../frontend/package.json) uses synthetic fixtures and SQL
query doubles. To verify database behavior, apply the repository migrations to a
fresh disposable local PostgreSQL database and use two independent connections
with synthetic records. Keep provider and capture requests stubbed.

1. Seed an older job backlog, a due recoverable job, an active lease, and a job in
   another workspace. Run two recovery workers against the same eligible job.
   Verify a single claim and confirm the intended workspace and job IDs were
   processed while unrelated jobs stayed queued.
2. Stop a worker after it claims a job. Verify the lease prevents an immediate
   duplicate claim. Advance the fixture time past expiration and reclaim it.
   Verify that completion and failure from the old lease both affect zero rows.
3. Race hosted approval with a revision change and with a fresh review. Require
   Copy to follow the exact current revision and findings. Also interrupt the
   variant-status write after the approval insert and inspect both Today queues
   after reload. In a separate case, move the current revision between the
   hosted edit request's precheck and its write and verify the stale edit is refused.

Record database row counts, selected IDs, and stable result codes. Keep this
evidence separate from live owner, provider, and deployment acceptance.

## Step 4 — Verify snapshot and ranked Opportunity (Gate-C step 4)

1. Verify `ProjectContextSnapshot` count is greater than zero for the
   connected project. Zero means the run has not crossed the
   inference boundary; stop and diagnose from safe error codes.
2. Verify a ranked `ContentOpportunity` exists in Today/Plan for the
   GitHub-origin work, and that it pins the exact
   `projectContextSnapshotId` used during evaluation. The pinned
   snapshot must resolve to immutable SourceArtifact IDs at the exact
   GitHub repository revision.
3. Confirm the Opportunity explains what changed, why now, evidence
   readiness, narrative fit, and repetition risk, and that the owner
   can choose an offered angle or write "Something else".

Evidence to keep (step 4): safe IDs and counts only — project ID,
snapshot ID, opportunity ID, source revision SHA, and counts. No
private repository content.

## Step 5 — Refresh reserved PR #315 and run local gates (Gate-C step 5)

PR #315 is the reserved controlled positive acceptance event. It must
not enter the normal merge flow.

1. Immediately before this step, recheck #315 divergence against
   then-current `master` (branch-only versus master-only counts are
   live evidence; any earlier snapshot is stale).
2. Refresh #315 from then-current `master` while preserving its
   exact intended diff (the two loading-surface files:
   `frontend/app/loading.js` and `frontend/app/state.module.css`).
   If the diff is no longer exactly that intent, stop and resolve
   the divergence explicitly before continuing.
3. Run the full local gates on the refreshed branch and record
   pass/fail with counts. Do not rely on a hosted check mark alone.

```bash
cd frontend
npm test
npm audit --omit=dev --audit-level=high
npm run build

cd ../mcp
npm test

cd ..
pytest -q
```

4. Confirm the #315 Vercel preview for the refreshed head is `READY`.
   Preview readiness is a gate input, not acceptance.

Evidence to keep (step 5): refreshed #315 head SHA, divergence counts
at refresh time, gate results with counts, preview state.

## Step 6 — Positive event and noise control (Gate-C step 6)

Run these only with steps 0–5 green. Order inside this step matters:
prove the meaningful path and the refusal path in the same run.

1. **Positive event:** merge #315 as the controlled meaningful
   GitHub event (exact `merge_commit_sha`). Follow the resulting
   chain end to end: signature-verified delivery → one canonical
   ContentSignal at the immutable revision → durable continuation →
   ranked Opportunity in Today → owner angle decision. Duplicate or
   burst delivery must converge on one Signal/job chain and must not
   reopen completed work.
2. **Noise control:** exercise one explicit dependency-only /
   routine low-value event. The Signal may remain auditable, but the
   outcome must stay non-promotional: no manufactured high-priority
   Opportunity merely because a webhook arrived. If noise gets
   promoted, the run fails even if the positive path looked good.
3. Record both outcomes. A run with only the positive case is
   incomplete; the negative control is part of acceptance
   (see also `acceptance/GP2_RUNTIME_NEGATIVE_CONTROL_2026-09-14.md`).

Evidence to keep (step 6): safe event/Signal/Opportunity IDs, the
merge SHA, the noise event class, and each decision state
(`promotional` versus `non_promotional`). No raw webhook bodies.

## Step 7 — Visual case: exact screenshot binding (Gate-C step 7)

Complete the visual proof only for a story that genuinely needs a
screenshot. Do not force a screenshot onto a non-visual event.

1. From the exact current PlatformVariantRevision, request screenshot
   production. Require: one durable CaptureJob claimed by exact ID,
   the privacy gate passing immediately before capture, and real PNG
   bytes stored privately as an immutable canonical AssetVersion.
2. Require screenshot quality `ready`. Uncertainty stays
   `needs_review` and blocking quality fails closed. Render the
   required derivative with lineage back to the AssetVersion.
3. Require the new media-bound revision to preserve the exact text of
   its parent revision, for both the LinkedIn and X revisions under
   review. Repeating a stale request must not duplicate capture,
   derivative, or bound revisions.
4. In exact review, require a valid short-lived visibility receipt
   for the exact AssetVersion before any media-bound approval.
   Changing media must create a new revision and must not silently
   preserve the old media approval; changing text must not replace
   the selected exact media unless explicitly requested.
5. Finish with owner judgment on the exact visible text plus media:
   approve, reject, edit, restore, or request a targeted change,
   using the stale-current guards. Approval binds the exact revision
   shown — never "latest".

Evidence to keep (step 7): CaptureJob ID, AssetVersion ID, derivative
lineage IDs, exact revision IDs, quality state, and the judgment
outcome. Bound private media is viewed only through the protected
exact-preview route; never paste signed URLs into evidence.

## Evidence rules (every step)

- Record evidence **only** in
  `docs/acceptance/GOLDEN_PATH_2_OWNER_ACCEPTANCE.md`, filling the
  matching sections A–H. This runbook collects no evidence itself.
- Safe evidence means: IDs, counts, SHAs, deployment IDs, timestamps,
  check names, and stable safe error codes. Nothing else.
- Never record: secret values, tokens, webhook secrets, cookies,
  signed URLs, raw webhook or provider payloads, private source
  bodies, or raw private repository content.
- Mark a ledger item passed only when the credential-backed hosted
  run or deterministic recovery proof actually satisfies it. A green
  local test proves the local claim only.
- Preserve historical checkpoints in the ledger as historical
  evidence. Do not rewrite them to look current.

## Abort and stop rules

Stop the run, record the safe blocker code in the ledger, and fix the
prerequisite before resuming if any of these occur:

- production deployment identity is unknown or does not match the SHA
  under acceptance (step 0);
- readiness is below 8/8, or inference reports `401`, `403`, `429`,
  `model_ineligible`, or `availability_unknown` (step 1);
- the `?capture_probe=1` live probe does not report the worker
  reachable (step 2);
- recovery refuses, or snapshot/Opportunity counts stay at zero
  (steps 3–4);
- #315 no longer carries exactly its intended two-file diff, or any
  local gate fails (step 5);
- the noise event is promoted, or duplicate delivery forks the chain
  (step 6);
- screenshot quality blocks, lineage breaks, or approval would bind
  anything other than the exact visible revision (step 7).

While stopped: do not merge #315 (unless the stop occurs after its
controlled merge in step 6), do not replay history, do not create
manual Opportunities, and do not hand-edit blocked work.

## After the run — status updates last

1. First, complete the ledger sections A–H with the safe evidence
   above, including the final post-merge `master` gate results, the
   final Vercel Production `READY` deployment on the exact Gate-C
   merged SHA, and a clean-or-understood post-deploy runtime/data
   inspection.
2. Only after the ledger supports it, update
   `CURRENT_EXECUTION_STATE.md` and `CAPABILITY_MATRIX.md`, then any
   public copy that depends on them (`README.md`, `llms.txt` and
   `frontend/public/llms.txt` as an identical pair). Never update
   status or marketing copy ahead of evidence.
3. Close #161, #163, and #167 only to the extent their individual
   Definitions of Done are evidenced in the ledger.
4. Repository About/topics and branch-protection changes are separate
   owner-admin actions (see `CURRENT_EXECUTION_STATE.md` and
   `DISCOVERABILITY.md`). Verify them live after a manual change;
   never mark them done from documentation alone.

Until every step above is evidenced in the ledger, the only truthful
summary is: GP2 remains in owner acceptance, and the accepted
browser-local GP1 loop is the demonstrated product (see
`LAUNCH_KIT.md`).
