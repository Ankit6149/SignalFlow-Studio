# Workspace thoughts and two-client acceptance

This increment adds explicit hosted capture to /signals. It has no schema migration.
“Save thought” keeps using browser storage. “Save to workspace” creates a separate
manual signal on the configured owner backend. It never imports existing local
notes, drafts, Voice or history. Loading and refreshing the workspace are explicit.

## Start with public GitHub evidence

- **Create** accepts a public **GitHub repository** URL in the Campaign brief.
  Add the observation you want the draft to explain, choose destinations, and
  continue to Review. A `/tree/<commit>` URL pins the source. If the selected
  revision cannot be read, correct the link or provide your own evidence.
  Review has Markdown, JSON, and ZIP downloads for the Campaign. These files
  can contain working drafts, so check each destination's approval before
  using its text.
- **Capture** is the entry point for a saved opportunity. Write one verified
  observation and include the permanent GitHub link, then use **Save thought**
  and **Prepare for review**. Set up Voice if prompted. In **Review drafts**,
  open **Checks and source** to see the saved context. Use **Open full plan**
  to edit a destination. Save the new revision, run its checks, and approve
  that exact revision. Today places the approved version under **Ready to
  copy**. **View approved text** lets you select the text for a manual export.
  Reopen Plan to see both versions in **Revision history**.
- For shared storage, use **Save to workspace** and later **Open in Plan**.
  Shared thoughts and plans use the configured database and are available
  through the [owner MCP workspace tools](../mcp/README.md). Browser-local
  thoughts, drafts, and history stay in that browser profile.

A missing model route still lets you save a browser thought and read public
repository evidence. Preparing new copy needs an authorized provider that can
serve the selected model. Automatic GitHub-event ingestion uses the separately
configured GitHub App and hosted workspace. See the
[connected-source acceptance runbook](GP2_ACCEPTANCE_RUNBOOK.md) for its media
and recovery requirements.

## Add assistant-written text to a shared plan

Start with **Open in Plan** on a saved workspace opportunity. Choose its
direction and open **Use a draft from Codex**. You can also reopen that
opportunity directly at `/plan?opportunity=<id>&draft=assistant`. This view
opens saved work without starting automatic preparation. If the plan is missing
or out of date, explicitly build it with the configured model. Review the plan
and choose **Approve plan for assistant drafts**.

Choose **Check source** for an empty LinkedIn or X destination. Read the source
and selected plan angle, then paste the assistant-written text for that
destination and choose **Save unapproved draft**. Repeat independently for the
other destination if needed. This creates the first revision of a text-only
destination on an owner-approved plan. It supports eligible saved workspace
thoughts and GitHub signals with a pinned source revision. Existing drafts
and in-progress generation are preserved. Saving, reopening and manually
editing the supplied text use no model.

To approve it, **Run exact checks** using the configured model route, review
the findings, and approve the current revision. Today then offers that approved
text for manual Copy. If checks cannot run, the text remains an unapproved
draft you can reopen and edit. If the bound source changes, the saved text
remains visible for reference and must be reconsidered against current
evidence before approval or Copy.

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
   with opportunityId returns the saved plan. Ordinary plan approval attempts
   preparation. For supplied drafts use the same exact approval with
   `draftMode: "assistant"` to skip automatic preparation. POST /api/gp2/preparation with contentPieceId
   resumes an approved piece when needed.
4. GET /api/platform-review with contentPieceId returns the variants, current
   revisions, histories and review state under `bundle`. To add an initial
   assistant draft, first GET the same endpoint with `assistantDraftVariantId`
   for an eligible empty destination. Review its returned source and use the
   `previewToken` with the same `contentPieceId`, `platformVariantId`, and
   `content` in POST `save_assistant_draft`. Reopen before retrying an uncertain
   save. A conflict requires a fresh preview and owner confirmation.
   POST edit_revision with platformVariantId,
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
The [Android prototype](../android/README.md) has a local build and synthetic
contract tests. A physical-device session and cross-device acceptance still
need a separate run. The local web and MCP acceptance used synthetic owner
access and model responses. For assistant intake, run the targeted real
PostgreSQL gate with two concurrent first saves and a source change
during save, then verify exactly one current revision or no attached revision
respectively. Hosted owner access, persistence, model checks and approved
Copy still require acceptance on the intended owner deployment.
