# SignalFlow MCP server

This local stdio MCP server connects compatible clients to the same owner workspace as the web app. It also supports the existing Studio campaign workflow through `/api/launch_kit`.

No tool publishes or schedules; the owner approves the exact revision and posts manually.

## First connection

1. Open your owner deployment in the browser. In **Capture**, use **Save to
   workspace** to create one shared thought.
2. Register the stdio server in your MCP client. Point it to the final origin
   you use in the browser. Use HTTPS for a hosted deployment.
3. Ask the client to call `signalflow_list_workspace_thoughts`. Look for the
   thought you just saved. This check needs workspace storage and owner access.

The server uses standard input/output for MCP JSON-RPC. It sends logs to
standard error. The client discovers the tools and the read-only
[Owner workspace guide](workspace-guide.md) at `signalflow://guide/workspace`.

## Client configuration example

```json
{
  "mcpServers": {
    "signalflow": {
      "command": "node",
      "args": ["/absolute/path/to/SignalFlow-Studio/mcp/server.mjs"],
      "env": {
        "SIGNALFLOW_BASE_URL": "http://localhost:3000"
      }
    }
  }
}
```

For an owner-locked server, provide the existing `SIGNALFLOW_ACCESS_KEY` in
the MCP client's private environment. The browser signs in separately and
keeps its own session. For a client that accepts command arguments, Node 22
can also load private variables from a local file outside the repository:

```bash
node --env-file=/absolute/path/to/private/signalflow-mcp.env /absolute/path/to/SignalFlow-Studio/mcp/server.mjs
```

Put `SIGNALFLOW_BASE_URL` and, when required, `SIGNALFLOW_ACCESS_KEY` in that
file. With those variables already exported, `npm start` from the `mcp`
directory launches the same server. Successful startup means stdio is ready.
Listing workspace thoughts confirms connectivity to the web service. Use the
[shared workspace setup](../README.md#use-one-workspace-from-the-browser-and-mcp)
if the service reports that storage is unavailable.

Provider variables are optional for workspace tools. Configure only what the
model tools you use require:

```bash
export SIGNALFLOW_GEMINI_API_KEY=...
export SIGNALFLOW_OPENAI_API_KEY=...
export SIGNALFLOW_ANTHROPIC_API_KEY=...
export SIGNALFLOW_OPENROUTER_API_KEY=...
export SIGNALFLOW_GROQ_API_KEY=...
export SIGNALFLOW_CUSTOM_API_KEY=...
export SIGNALFLOW_CUSTOM_BASE_URL=https://provider.example/v1
```

## Tools

Start with `signalflow_capabilities`, then `signalflow_list_workspace_thoughts` to confirm the owner workspace is reachable.

- `signalflow_list_workspace_thoughts` — list shareable manual workspace thoughts with a continuation cursor.
- `signalflow_save_workspace_thought` — save a new thought after explicit owner instruction. Runs no inference. A new request creates a new record.
- `signalflow_list_workspace_opportunities` — list existing saved evaluations for one thought. Runs no inference.
- `signalflow_get_workspace_plan` — read the exact thought’s saved plan, pieces, and variants.
- `signalflow_get_approved_copy` — retrieve text for the exact currently approved revision after a fresh Today read.

The existing Studio and review tools remain available.

- `signalflow_capabilities` — inspect deployment/session capability truth.
- `signalflow_provider_status` — inspect configured model routes.
- `signalflow_test_provider` — verify one configured model route.
- `signalflow_validate_campaign_input` — validate shared generation limits and source relationships without model spend.
- `signalflow_build_strategy` — build or refresh the canonical hosted NarrativeStrategy for an existing opportunity through the owner-authorized planning service.
- `signalflow_generate_destination` — generate one canonical hosted destination revision.
- `signalflow_retry_destination` — regenerate one destination while guarding the exact current revision ID.
- `signalflow_edit_destination` — edit the exact current destination revision through the hosted review service.
- `signalflow_get_review_bundle` — retrieve canonical hosted review state for a ContentPiece. With `assistantDraftVariantId`, preview the exact source for an eligible empty destination.
- `signalflow_save_assistant_draft` — with explicit owner confirmation, save assistant-written text in that destination using the returned preview token. Saves one unapproved workspace revision and runs no model.
- `signalflow_export_campaign` — create deterministic Markdown or JSON from supplied canonical Campaign/package state.
- `signalflow_start_campaign` — start trackable campaign generation and return a job ID.
- `signalflow_campaign_status` — inspect trackable campaign work.
- `signalflow_cancel_campaign` — request cancellation of queued or active campaign work.
- `signalflow_create_campaign` — blocking compatibility path for campaign generation.

Campaign creation requires a real model provider. Validation does not call a model. The MCP server does not expose or request the retired local template route.
