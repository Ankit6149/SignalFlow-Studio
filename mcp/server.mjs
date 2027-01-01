#!/usr/bin/env node

import readline from "node:readline";
import { readFile } from "node:fs/promises";
import { executeTool, TOOL_DEFINITIONS } from "./lib/tools.mjs";
import { campaignExecutionRegistry } from "./lib/executionRegistry.mjs";

const SERVER_INFO = { name: "signalflow-studio", version: "0.1.0" };
const SUPPORTED_PROTOCOLS = new Set([
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
]);
const LATEST_PROTOCOL = "2025-11-25";
const TOOL_NAMES = new Set(TOOL_DEFINITIONS.map((tool) => tool.name));
const WORKSPACE_GUIDE = {
  uri: "signalflow://guide/workspace",
  name: "Owner workspace guide",
  description: "Connect the MCP client and follow source, plan, review, and approved Copy through the shared web workspace.",
  mimeType: "text/markdown",
};

let initializeCompleted = false;
let initialized = false;

function writeMessage(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function result(id, payload) {
  writeMessage({ jsonrpc: "2.0", id, result: payload });
}

function error(id, code, message, data) {
  writeMessage({
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code, message, ...(data === undefined ? {} : { data }) },
  });
}

async function handleRequest(message, { signal = null } = {}) {
  if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    error(message?.id, -32600, "Invalid JSON-RPC request.");
    return;
  }

  const { id, method, params = {} } = message;
  const notification = id === undefined;

  if (notification) {
    if (method === "notifications/initialized" && initializeCompleted) initialized = true;
    return;
  }

  if (!params || typeof params !== "object" || Array.isArray(params)) {
    error(id, -32602, "Request parameters must be a JSON object.");
    return;
  }

  if (method === "initialize") {
    const requested = String(params.protocolVersion || "");
    const protocolVersion = SUPPORTED_PROTOCOLS.has(requested) ? requested : LATEST_PROTOCOL;
    initializeCompleted = true;
    initialized = false;
    result(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } },
      serverInfo: SERVER_INFO,
      instructions:
        "Use the owner workspace guide to find existing thoughts, plans and exact approvals. Save or start model work only when the owner requests it. Keep workspace and provider access keys in private process configuration.",
    });
    return;
  }

  if (!initialized) {
    error(id, -32002, "SignalFlow MCP is not initialized. Send initialize and notifications/initialized first.");
    return;
  }

  if (method === "ping") {
    result(id, {});
    return;
  }

  if (method === "tools/list") {
    result(id, { tools: TOOL_DEFINITIONS });
    return;
  }

  if (method === "resources/list") {
    result(id, { resources: [WORKSPACE_GUIDE] });
    return;
  }

  if (method === "resources/templates/list") {
    result(id, { resourceTemplates: [] });
    return;
  }

  if (method === "resources/read") {
    if (params.uri !== WORKSPACE_GUIDE.uri) {
      error(id, -32002, "SignalFlow resource not found.");
      return;
    }
    try {
      const guide = await readFile(new URL("./workspace-guide.md", import.meta.url), "utf8");
      result(id, { contents: [{ uri: WORKSPACE_GUIDE.uri, mimeType: WORKSPACE_GUIDE.mimeType, text: guide }] });
    } catch {
      error(id, -32603, "The SignalFlow workspace guide is unavailable.");
    }
    return;
  }

  if (method === "tools/call") {
    if (!TOOL_NAMES.has(params.name)) {
      error(id, -32602, `Unknown tool: ${String(params.name || "missing tool name")}`);
      return;
    }
    if (params.arguments !== undefined && (!params.arguments || typeof params.arguments !== "object" || Array.isArray(params.arguments))) {
      error(id, -32602, "Tool arguments must be a JSON object.");
      return;
    }
    try {
      const toolResult = await executeTool(params.name, params.arguments || {}, { signal });
      result(id, toolResult);
    } catch (toolError) {
      result(id, {
        content: [{ type: "text", text: toolError.message || "SignalFlow MCP tool failed." }],
        isError: true,
      });
    }
    return;
  }

  error(id, -32601, `Method not found: ${method}`);
}

const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const activeRequests = new Set();
const requestControllers = new Set();
let shutdownStarted = false;

input.on("line", (line) => {
  if (!line.trim()) return;

  let message;
  try {
    message = JSON.parse(line);
  } catch {
    error(null, -32700, "Parse error.");
    return;
  }

  const controller = new AbortController();
  requestControllers.add(controller);
  let request;
  request = handleRequest(message, { signal: controller.signal }).catch((unexpectedError) => {
    console.error("SignalFlow MCP request failure:", unexpectedError);
  }).finally(() => {
    activeRequests.delete(request);
    requestControllers.delete(controller);
  });
  activeRequests.add(request);
});

async function shutdown() {
  if (shutdownStarted) return;
  shutdownStarted = true;

  for (const controller of requestControllers) controller.abort();

  try {
    await Promise.all([
      campaignExecutionRegistry.shutdown({ timeoutMs: 2000 }),
      Promise.allSettled([...activeRequests]),
    ]);
  } catch (shutdownError) {
    console.error("SignalFlow MCP shutdown cleanup failed:", shutdownError);
  } finally {
    process.exit(0);
  }
}

input.on("close", () => {
  void shutdown();
});

process.on("SIGINT", () => input.close());
process.on("SIGTERM", () => input.close());
console.error("SignalFlow MCP server listening on stdio");
