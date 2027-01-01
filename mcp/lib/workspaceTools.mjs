import { canSaveHostedSignal } from "../../frontend/lib/domain/contentSignals.mjs";
import { signalFlowRequest } from "./httpClient.mjs";

const idField = { type: "string", minLength: 1, maxLength: 240 };
const paging = { limit: { type: "integer", minimum: 1, maximum: 50, default: 20 }, cursor: idField };
const readOnly = { readOnlyHint: true, openWorldHint: true };

function tool(name, description, properties, required = [], annotations = readOnly) {
  return {
    name,
    description,
    inputSchema: { type: "object", properties, required, additionalProperties: false },
    annotations,
  };
}

export const WORKSPACE_TOOLS = [
  tool(
    "signalflow_list_workspace_thoughts",
    "Find manual thoughts already saved to the shared owner workspace. Use the returned signalId for other workspace tools. Supports paging and runs no model.",
    paging,
  ),
  tool(
    "signalflow_save_workspace_thought",
    "Save one new manual thought to the owner workspace after the owner asks to save it there. Runs no model. A repeat creates another thought. After an uncertain result, list workspace thoughts before trying again.",
    {
      headline: { type: "string", minLength: 1, maxLength: 240 },
      summary: { type: "string", minLength: 1, maxLength: 12000 },
      privacyClassification: { type: "string", enum: ["workspace_private", "public"] },
      boundaryNote: { type: "string", maxLength: 4000 },
    },
    ["headline", "summary", "privacyClassification"],
    { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  ),
  tool(
    "signalflow_list_workspace_opportunities",
    "Find existing opportunities that belong to an exact shareable manual workspace thought. Returns saved evaluations only. Supports paging and runs no model.",
    { signalId: idField, ...paging },
    ["signalId"],
  ),
  tool(
    "signalflow_get_workspace_plan",
    "Read the saved plan for an exact workspace thought and one of its existing opportunities. Obtain ContentPiece and variant IDs. Runs no model and changes no approval.",
    { signalId: idField, opportunityId: idField },
    ["signalId", "opportunityId"],
  ),
  tool(
    "signalflow_get_approved_copy",
    "Read only the exact current text already approved by the owner for this thought, ContentPiece, variant, and revision. Rechecks Today. Does not approve, copy to the system clipboard, or publish.",
    { signalId: idField, contentPieceId: idField, platformVariantId: idField, platformVariantRevisionId: idField },
    ["signalId", "contentPieceId", "platformVariantId", "platformVariantRevisionId"],
  ),
];

const definitions = new Map(WORKSPACE_TOOLS.map((tool) => [tool.name, tool.inputSchema]));

export function isWorkspaceTool(name) {
  return definitions.has(name);
}

class WorkspaceError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function inputFor(name, args) {
  const schema = definitions.get(name);
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    throw new WorkspaceError("invalid_arguments", "Provide a JSON object.");
  }
  const input = {};
  for (const [key, value] of Object.entries(args)) {
    const rule = Object.hasOwn(schema.properties, key) ? schema.properties[key] : null;
    if (!rule) throw new WorkspaceError("invalid_arguments", "Use only the arguments in the tool schema.");
    if (rule.type === "integer") {
      if (!Number.isInteger(value) || value < rule.minimum || value > rule.maximum) {
        throw new WorkspaceError("invalid_arguments", "limit must be a whole number between 1 and 50.");
      }
      input[key] = value;
      continue;
    }

    if (typeof value !== "string" || value.length > (rule.maxLength || Infinity)
      || (rule.minLength && value.trim().length < rule.minLength)
      || (rule.enum && !rule.enum.includes(value))
      || (rule === idField && (value !== value.trim() || /[/\\\s]/.test(value)))) {
      throw new WorkspaceError("invalid_arguments", `Check the ${key} value against the tool schema.`);
    }
    input[key] = rule === idField ? value : value.trim();
  }
  for (const key of schema.required) {
    if (!Object.hasOwn(input, key)) throw new WorkspaceError("invalid_arguments", `${key} is required.`);
  }
  return input;
}

function requireResponse(data, valid) {
  if (data?.ok !== true || typeof data.workspaceId !== "string" || !data.workspaceId || !valid) {
    throw new WorkspaceError("workspace_response_invalid", "SignalFlow did not return the expected owner workspace data. Check the connected deployment.");
  }
  return data;
}

function requireSameWorkspace(expected, actual) {
  if (actual !== expected) {
    throw new WorkspaceError("workspace_changed", "The workspace changed during the request. Start again with a fresh workspace list.");
  }
}

function isShareableManualSignal(signal, workspaceId) {
  return signal?.sourceType === "manual" && signal.workspaceId === workspaceId
    && typeof signal.signalId === "string" && canSaveHostedSignal(signal.privacyClassification);
}

function projectedSignal({ signalId, headline, summary, boundaryNote, privacyClassification, status, updatedAt }) {
  return { signalId, headline, summary, boundaryNote, privacyClassification, status, updatedAt };
}

function page(items, key, { limit = 20, cursor }) {
  const after = cursor === undefined ? -1 : items.findIndex((item) => item[key] === cursor);
  if (cursor !== undefined && after < 0) {
    throw new WorkspaceError("workspace_cursor_stale", "The list changed. Refresh it without a cursor.");
  }
  const results = items.slice(after + 1, after + 1 + limit);
  return {
    results,
    nextCursor: after + 1 + results.length < items.length ? results.at(-1)[key] : null,
  };
}

function success(data) {
  const result = { ok: true, ...data };
  return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false };
}

function workspaceFailure(error, mutation) {
  let code = "workspace_request_failed";
  let message = mutation
    ? "Could not confirm the save. List workspace thoughts before trying again."
    : "Could not read the workspace. Check the configured SignalFlow origin and retry the read.";

  if (error instanceof WorkspaceError) {
    ({ code, message } = error);
  } else if ([401, 403].includes(error?.httpStatus)) {
    code = "workspace_owner_access_required";
    message = "Owner access is required. Configure the existing workspace access key privately in the MCP process and reconnect.";
  } else if (error?.httpStatus === 503) {
    code = "workspace_unavailable";
    message = mutation
      ? "Workspace storage is unavailable. List workspace thoughts when it recovers before trying the save again."
      : "Workspace storage is unavailable. Check the owner workspace’s database setup and retry the read.";
  } else if ([400, 413, 415].includes(error?.httpStatus)) {
    code = "workspace_request_invalid";
    message = "The workspace rejected the request. Check the tool arguments and deployment version.";
  }
  return {
    content: [{ type: "text", text: message }],
    structuredContent: { ok: false, code, message, ...(error?.httpStatus ? { httpStatus: error.httpStatus } : {}) },
    isError: true,
  };
}

async function readSignals(request) {
  const data = await request("/api/signals");
  requireResponse(data, Array.isArray(data.signals));
  return { workspaceId: data.workspaceId, signals: data.signals.filter((signal) => isShareableManualSignal(signal, data.workspaceId)) };
}

async function readOpportunities(request, workspace) {
  const data = await request("/api/opportunities");
  requireResponse(data, Array.isArray(data.opportunities));
  requireSameWorkspace(workspace.workspaceId, data.workspaceId);
  const allowed = new Set(workspace.signals.map((signal) => signal.signalId));
  return data.opportunities.filter((item) => (
    item?.workspaceId === data.workspaceId && typeof item.opportunityId === "string"
    && Array.isArray(item.signalIds) && item.signalIds.length > 0 && item.signalIds.every((id) => allowed.has(id))
  ));
}

export async function executeWorkspaceTool(name, args, options) {
  const mutation = name === "signalflow_save_workspace_thought";
  const request = (path, init = {}) => signalFlowRequest(path, {
    ...options, timeoutMs: 30000, redirect: "error", ...init,
  });
  try {
    const input = inputFor(name, args);
    if (mutation) {
      const data = await request("/api/signals", { method: "POST", body: input });
      requireResponse(data, isShareableManualSignal(data?.signal, data?.workspaceId));
      return success({ workspaceId: data.workspaceId, signal: projectedSignal(data.signal) });
    }

    const workspace = await readSignals(request);
    const { workspaceId, signals } = workspace;
    if (name === "signalflow_list_workspace_thoughts") {
      const { results, nextCursor } = page(signals, "signalId", input);
      return success({ workspaceId, signals: results.map(projectedSignal), nextCursor });
    }
    if (!signals.some(({ signalId }) => signalId === input.signalId)) {
      throw new WorkspaceError("workspace_thought_unavailable", "This manual thought is unavailable in the connected workspace. List workspace thoughts again.");
    }

    if (name === "signalflow_get_approved_copy") {
      const data = await request("/api/today/decisions");
      requireResponse(data, Array.isArray(data.comingUp));
      requireSameWorkspace(workspaceId, data.workspaceId);
      const bundle = data.comingUp.find((item) => (
        item?.workspaceId === workspaceId && item.contentPieceId === input.contentPieceId
      ));
      const exact = bundle?.destinations?.find((item) => (
        item?.sourceSignalId === input.signalId && item.platformVariantId === input.platformVariantId
        && item.platformVariantRevisionId === input.platformVariantRevisionId
      ));
      const text = exact?.segments?.length ? exact.segments.join("\n\n") : exact?.content;
      if (typeof text !== "string" || !text.trim()) {
        throw new WorkspaceError("approved_copy_unavailable", "That exact revision is no longer ready to copy. Refresh Review in SignalFlow and check the current approval.");
      }
      return success({ workspaceId, ...input, destination: exact.destination, text });
    }

    const opportunities = (await readOpportunities(request, workspace))
      .filter((item) => item.signalIds.includes(input.signalId));
    if (name === "signalflow_list_workspace_opportunities") {
      const { results, nextCursor } = page(opportunities, "opportunityId", input);
      return success({ workspaceId, opportunities: results, nextCursor });
    }
    if (!opportunities.some(({ opportunityId }) => opportunityId === input.opportunityId)) {
      throw new WorkspaceError("workspace_opportunity_unavailable", "The selected opportunity is unavailable for this thought. List its saved opportunities again.");
    }
    const data = await request(`/api/planning?opportunityId=${encodeURIComponent(input.opportunityId)}`);
    requireResponse(data, data?.opportunityId === input.opportunityId
      && data?.plan && typeof data.plan === "object" && !Array.isArray(data.plan));
    requireSameWorkspace(workspaceId, data.workspaceId);
    return success({ workspaceId, opportunityId: input.opportunityId, plan: data.plan });
  } catch (error) {
    return workspaceFailure(error, mutation);
  }
}
