# Workspace thoughts and two-client acceptance

This increment adds explicit hosted capture to /signals. It has no schema migration.
“Save thought” keeps using browser storage. “Save to workspace” creates a separate
manual signal on the configured owner backend. It never imports existing local
notes, drafts, Voice or history. Loading and refreshing the workspace are explicit.

## Shared contract for web and native clients

Use the same owner's authorized session and backend. Never embed an owner key in
a distributed client. The server assigns workspace, actor, timestamps and IDs.
Keep returned IDs opaque and fetch current records on reopen and after conflicts.

1. POST /api/signals with JSON such as
   `{"headline":"A routing decision","summary":"Check the data boundary before choosing a model.","privacyClassification":"workspace_private"}`.
   Optional fields are signalKind, projectId, occurredAt and boundaryNote. Only
   public or workspace_private thoughts belong here. Keep restricted and
   device_private content local. The 201 response includes workspaceId and signal.
   Saving runs no inference. GET /api/signals lists non-archived manual signals.
   After an uncertain save, reload before trying again. POST creates a new record
   and has no retry key.
2. PATCH /api/opportunities with `{"action":"evaluate","signalId":"…"}` reuses
   the current evaluation when its fingerprint matches. A cache miss invokes the
   configured model. Use `opportunity.opportunityId` for Plan. Respect hold and
   skip. Two simultaneous first opens can both evaluate before one canonical
   row is persisted. A sequential reopen uses the saved evaluation.
3. Select a direction and use the saved workspace Voice. If it is missing, the
   web flow can set it up from an explicit Voice in this browser. A browser's
   local Voice edits do not overwrite a saved workspace profile. GET /api/planning
   with opportunityId returns the saved plan. Plan approval already attempts
   preparation and returns its result. POST /api/gp2/preparation with contentPieceId
   resumes an approved piece when needed.
4. GET /api/platform-review with contentPieceId returns the variants, current
   revisions, histories and review state under `bundle`. POST edit_revision with platformVariantId,
   expectedCurrentRevisionId and content or ordered segments. On HTTP 409
   stale_revision_context keep the user's unsaved text, refetch and let them
   reconcile. Never silently resubmit it against a newer parent.
5. POST review_revision and approve_revision against the exact visible revision.
   Include platformVariantId, platformVariantRevisionId and expectedCurrentRevisionId,
   plus expectedReviewId for approval. Refetch on `stale_review_context` before
   showing the current findings again. Existing media preview requirements still apply.
   Refresh GET /api/today/decisions before Copy and find the same variant,
   exact revision and text in `comingUp`. When segments exist, join them in order
   with two newlines.

## Reproduction on a disposable workspace

Use two separate clients, fresh migrations, synthetic Voice, a text-only strategy
and deterministic inference. Save in A, load in B and compare all signal fields.
Open from B and reopen from A. Expect one evaluation. Select an angle, approve
the plan and prepare. Both clients must resolve the same current revision.
Concurrently edit it from A and B. Expect one success, one conflict and exactly
two revisions. Reload, review and approve the winner. Both Copy projections
must equal the winning text. Edit once more. Expect three revisions, the
historical approval retained and no approved Copy item for the new revision.

## Remaining work

The hosted list is a full refresh. There is no subscription, offline replay,
automatic migration or hosted manual-note update/delete in this increment.
A native client still needs session integration, UI, conflict resolution and
a real cross-device run. The local test uses no production session or live model.
