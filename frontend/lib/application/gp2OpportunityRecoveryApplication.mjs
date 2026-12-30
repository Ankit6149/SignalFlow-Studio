import { assertPort, createSystemClock } from "../domain/ports.mjs";
import { PROVIDER_ERROR_CODES } from "../ai/providerErrors.mjs";

export const GP2_RECOVERABLE_OPPORTUNITY_ERROR_CODES = Object.freeze([
  "inference_route_unavailable",
  "vercel_gateway_http_401",
  "vercel_gateway_http_403",
  PROVIDER_ERROR_CODES.INVALID_CREDENTIALS,
  PROVIDER_ERROR_CODES.AUTHORIZATION,
]);

function requiredOpaque(value, field) {
  const normalized = String(value || "").trim();
  if (!normalized || normalized.length > 240 || /[/\\]|^[a-zA-Z]:/.test(normalized)) {
    throw new TypeError(`${field} must be an opaque identifier.`);
  }
  return normalized;
}

function requireRecoveryRepository(value) {
  if (!value || typeof value !== "object" || typeof value.requeueRecoverable !== "function") {
    throw new TypeError("GP2 opportunity recovery requires opportunityJobRepository.requeueRecoverable().");
  }
  return value;
}

export function createGp2OpportunityRecoveryApplication({
  workspaceId,
  opportunityJobRepository,
  clock = createSystemClock(),
} = {}) {
  const ownerWorkspaceId = requiredOpaque(workspaceId, "workspaceId");
  const jobs = requireRecoveryRepository(opportunityJobRepository);
  const time = assertPort("clock", clock);

  async function requeueBlocked({ limit = 3 } = {}) {
    const boundedLimit = Math.max(1, Math.min(5, Math.round(Number(limit) || 3)));
    const recovered = await jobs.requeueRecoverable({
      workspaceId: ownerWorkspaceId,
      errorCodes: GP2_RECOVERABLE_OPPORTUNITY_ERROR_CODES,
      now: time.now(),
      limit: boundedLimit,
    });
    return Object.freeze({
      workspaceId: ownerWorkspaceId,
      jobIds: Object.freeze(recovered.slice(0, boundedLimit).map((job) => job.jobId)),
    });
  }

  return Object.freeze({ requeueBlocked });
}
