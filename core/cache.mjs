// In-process cache with stale-while-revalidate so brief upstream blips
// do not blank the API for the movies app.

const store = new Map();

/**
 * @param {string} key
 * @param {number} ttlMs fresh window
 * @param {() => Promise<any>} load
 * @param {{ staleMs?: number }} [opts] how long past TTL we may still serve on refresh failure
 */
export function cached(key, ttlMs, load, opts = {}) {
  const staleMs = opts.staleMs ?? ttlMs * 4;
  const now = Date.now();
  const hit = store.get(key);

  if (hit?.value && now - hit.at < ttlMs) {
    return hit.value;
  }

  // Fresh expired but still within stale window: kick a refresh, serve stale if we have it.
  if (hit?.resolved !== undefined && now - hit.at < ttlMs + staleMs) {
    if (!hit.refreshing) {
      hit.refreshing = true;
      const pending = Promise.resolve()
        .then(load)
        .then((value) => {
          store.set(key, { at: Date.now(), value: Promise.resolve(value), resolved: value });
          return value;
        })
        .catch((error) => {
          // Keep serving the last good value; only drop if we never resolved.
          hit.refreshing = false;
          if (hit.resolved === undefined) {
            store.delete(key);
            throw error;
          }
          return hit.resolved;
        });
      hit.value = pending;
    }
    return Promise.resolve(hit.resolved);
  }

  const pending = Promise.resolve()
    .then(load)
    .then((value) => {
      store.set(key, { at: Date.now(), value: Promise.resolve(value), resolved: value });
      return value;
    })
    .catch((error) => {
      const previous = store.get(key);
      if (previous?.resolved !== undefined && Date.now() - previous.at < ttlMs + staleMs) {
        return previous.resolved;
      }
      store.delete(key);
      throw error;
    });

  store.set(key, {
    at: hit?.at ?? now,
    value: pending,
    resolved: hit?.resolved,
    refreshing: true,
  });
  return pending;
}

export function cacheStats() {
  return { entries: store.size };
}

export function clearCache() {
  store.clear();
}
