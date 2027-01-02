/** Read-only, bounded local Ollama model inventory for owner-confirmed profiles. */
const URL = "http://127.0.0.1:11434/api/tags";
const MAX_BYTES = 262144;
const valid = name => typeof name === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(name);
export function createGenesisModelInventory({ enabled = false, fetchImpl = fetch, now = Date.now } = {}) {
  let snapshot = [], observedAt = -Infinity, pending = null;
  const getInstalledModels = () => enabled === true && now() - observedAt <= 5000 && now() >= observedAt
    ? [...snapshot] : [];
  async function load() {
    snapshot = []; observedAt = -Infinity;
    if (enabled !== true) return [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetchImpl(URL, { method: "GET", signal: controller.signal,
        redirect: "error", cache: "no-store", headers: { Accept: "application/json" } });
      if (!response.ok || !response.body || !response.headers.get("content-type")?.includes("application/json") ||
          Number(response.headers.get("content-length")) > MAX_BYTES) throw new Error("inventory unavailable");
      const reader = response.body.getReader(), chunks = [];
      let size = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_BYTES) throw new Error("inventory too large");
          chunks.push(Buffer.from(value));
        }
      } finally { reader.releaseLock(); }
      const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
      if (!Array.isArray(value.models) || value.models.length > 256) throw new Error("invalid inventory");
      const names = value.models.map(row => {
        if (!row || !valid(row.name) || (row.model !== undefined && row.model !== row.name)) throw new Error("invalid model");
        return row.name;
      });
      if (new Set(names).size !== names.length) throw new Error("duplicate model");
      snapshot = names; observedAt = now();
      return [...snapshot];
    } catch { controller.abort(); return []; }
    finally { clearTimeout(timer); }
  }
  async function refresh() {
    if (!pending) pending = load().finally(() => { pending = null; });
    return pending;
  }
  return Object.freeze({ refresh, getInstalledModels });
}
