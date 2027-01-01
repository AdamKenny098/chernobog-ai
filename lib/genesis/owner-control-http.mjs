/**
 * Staged bounded request interface for the Genesis owner control plane.
 * No server, listener or gateway registration is installed by this module.
 */
const MAX_BYTES = 4096;
const MAX_READ_MS = 3000;
const paths = new Set(["/internal/genesis/owner/challenge", "/internal/genesis/owner/confirm"]);
const reply = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (status, error) => reply(status, { ok: false, error });
const bad = () => { throw new Error("invalid_request"); };
function exactKeys(value, keys) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype ||
      Object.keys(value).length !== keys.length || keys.some(k => !Object.hasOwn(value, k))) bad();
}
async function bodyOf(request) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("content-type") ?? "")) bad();
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_BYTES)) bad();
  if (!request.body) bad();
  const reader = request.body.getReader(), chunks = [];
  let bytes = 0, timer, complete = false;
  try {
    const read = async () => {
      while (true) {
        const { done, value } = await reader.read();
        if (done) return;
        bytes += value.byteLength;
        if (bytes > MAX_BYTES) bad();
        chunks.push(Buffer.from(value));
      }
    };
    await Promise.race([read(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("request_timeout")), MAX_READ_MS);
    })]);
    complete = true;
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } finally {
    clearTimeout(timer);
    if (!complete) { void reader.cancel().catch(() => {}); }
    try { reader.releaseLock(); } catch { /* cancellation will settle pending reads */ }
  }
}

export function createGenesisOwnerHttpHandler({ controlPlane, enabled = false } = {}) {
  if (!controlPlane || typeof controlPlane.challenge !== "function" ||
      typeof controlPlane.confirm !== "function") throw new Error("Owner control plane required");
  return async function handle(request) {
    let path;
    try {
      const url = new URL(request.url);
      if (url.search || url.hash) return fail(400, "invalid_request");
      path = url.pathname;
    } catch { return fail(400, "invalid_request"); }
    if (!paths.has(path)) return fail(404, "not_found");
    if (enabled !== true) return fail(503, "genesis_owner_disabled");
    if (request.method !== "POST") return fail(405, "method_not_allowed");
    // Early format rejection only; the control plane authenticates against the
    // real identity service and checks both allowlists before any decision.
    if (!/^Bearer [A-Za-z0-9._~+/-]{32,256}={0,2}$/i.test(request.headers.get("authorization") ?? "")) return fail(401, "unauthorized");
    let input;
    try {
      input = await bodyOf(request);
      if (path.endsWith("/challenge")) exactKeys(input, ["command"]);
      else {
        exactKeys(input, ["challengeId", "command"]);
        if (typeof input.challengeId !== "string" ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.challengeId)) bad();
      }
    } catch { return fail(400, "invalid_request"); }
    try {
      const result = path.endsWith("/challenge")
        ? await controlPlane.challenge(request, input.command)
        : await controlPlane.confirm(request, input.challengeId, input.command);
      return reply(200, { ok: true, data: result });
    } catch { return fail(403, "genesis_operation_rejected"); }
  };
}
