export function lockBrowserStorage(key, operation) {
  return (...args) => {
    const locks = globalThis.navigator?.locks;
    // When Web Locks are unavailable, the repository's read and write still run without yielding.
    return locks ? locks.request(`signalflow:storage:${key}`, () => operation(...args)) : operation(...args);
  };
}
