import { createContentSignalApplication } from "../application/contentSignalApplication.mjs";
import { createSystemClock, createSystemIdService } from "../domain/ports.mjs";
import { resolveOwnerWorkspaceId } from "./githubConnectionDependencies.mjs";
import { createHostedOpportunityCore } from "./hostedOpportunityCore.mjs";

export function createProductionHostedOpportunityApplications({
  origin,
  env = process.env,
  fetchImpl = globalThis.fetch,
  clock = createSystemClock(),
  idService = createSystemIdService("signalflow"),
} = {}) {
  const workspaceId = resolveOwnerWorkspaceId(env);
  const core = createHostedOpportunityCore({
    workspaceId,
    origin,
    env,
    fetchImpl,
    clock,
    idService,
  });

  return Object.freeze({
    workspaceId,
    signalApplication: createContentSignalApplication({
      workspaceId, clock, idService, actorRef: "owner", contentSignalRepository: core.contentSignalRepository,
    }),
    opportunityApplication: core.opportunityApplication,
    continuationApplication: core.continuationApplication,
  });
}
