import { requireOwnerAccess } from "../_auth";
import { createProductionHostedOpportunityApplications } from "../../../lib/server/hostedOpportunityDependencies.mjs";
import { CONTENT_SIGNAL_SOURCE_TYPES, canSaveHostedSignal } from "../../../lib/domain/contentSignals.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function applications(request) {
  return createProductionHostedOpportunityApplications({ origin: new URL(request.url).origin });
}

function unavailable() {
  return json({ ok: false, error: "Could not reach your hosted thoughts. Refresh the list before retrying." }, 503);
}

export async function GET(request) {
  const denied = requireOwnerAccess(request);
  if (denied) return denied;
  try {
    const { workspaceId, signalApplication } = applications(request);
    const signals = (await signalApplication.listSignals()).filter(signal => signal.sourceType === CONTENT_SIGNAL_SOURCE_TYPES.MANUAL);
    return json({ ok: true, workspaceId, signals });
  } catch {
    return unavailable();
  }
}

export async function POST(request) {
  const denied = requireOwnerAccess(request);
  if (denied) return denied;
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ ok: false, error: "Use a JSON thought." }, 415);
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 96 * 1024) return json({ ok: false, error: "Thought too large." }, 413);
  try {
    const { headline, summary, signalKind, projectId, occurredAt, privacyClassification, boundaryNote } = JSON.parse(raw);
    if (!canSaveHostedSignal(privacyClassification)) throw new TypeError("Local only");
    const { workspaceId, signalApplication } = applications(request);
    const signal = await signalApplication.createManualSignal({
      headline, summary, signalKind, projectId, occurredAt, privacyClassification, boundaryNote,
    });
    return json({ ok: true, workspaceId, signal }, 201);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) {
      return json({ ok: false, error: "Check the thought and its privacy setting before saving to the workspace." }, 400);
    }
    return unavailable();
  }
}
