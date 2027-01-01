import { normalizeContentSignal, canSaveHostedSignal } from "../domain/contentSignals.mjs";

export function createBrowserHostedSignalClient({ fetchImpl = globalThis.fetch } = {}) {
  async function request(input) {
    const response = await fetchImpl("/api/signals", {
      method: input ? "POST" : "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: input ? { "content-type": "application/json" } : undefined,
      body: input ? JSON.stringify(input) : undefined,
    });
    const data = await response.json();
    if (response.status === 401) throw Object.assign(new Error("Unlock your owner workspace to access shared thoughts."), { status: 401 });
    if (!response.ok || !data.ok) throw new Error(data.error || "Could not access hosted thoughts.");
    return data;
  }

  return {
    async listSignals() {
      return (await request()).signals.map(normalizeContentSignal);
    },
    async createManualSignal(input) {
      if (!canSaveHostedSignal(input.privacyClassification)) throw new TypeError("Keep this thought on this device.");
      return normalizeContentSignal((await request(input)).signal);
    },
  };
}
