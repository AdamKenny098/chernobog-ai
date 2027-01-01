/** Staged owner-only Unix transport. No listener is opened by import. */
import { createServer, request as httpRequest } from "node:http";
import { Readable } from "node:stream";
import { createGenesisOwnerHttpHandler } from "./owner-control-http.mjs";

export const GENESIS_OWNER_SOCKET = "/run/chernobog-genesis-owner.sock";
const MAX_BODY = 4096, MAX_REPLY = 32768;
const routes = new Set(["challenge", "confirm"]);
const authPattern = /^Bearer [A-Za-z0-9._~+/-]{32,256}={0,2}$/i;
const contentPattern = /^application\/json(?:\s*;\s*charset=utf-8)?$/i;
const fail = (status, error) => Response.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store" } });

async function readBytes(stream, limit, ms) {
  if (!stream) throw new Error("missing body");
  const reader = stream.getReader(), chunks = [];
  let size = 0, timer, complete = false;
  try {
    await Promise.race([(async () => {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        size += value.byteLength;
        if (size > limit) throw new Error("body limit");
        chunks.push(Buffer.from(value));
      }
    })(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("body timeout")), ms);
    })]);
    complete = true;
    return Buffer.concat(chunks);
  } finally {
    clearTimeout(timer);
    if (!complete) void reader.cancel().catch(() => {});
    try { reader.releaseLock(); } catch {}
  }
}
function headerCount(req, name) {
  let count = 0;
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    if (req.rawHeaders[i].toLowerCase() === name) count++;
  }
  return count;
}
export function createGenesisOwnerUnixServer({ controlPlane, enabled = false } = {}) {
  const handle = createGenesisOwnerHttpHandler({ controlPlane, enabled });
  const server = createServer({ maxHeaderSize: 8192, headersTimeout: 3000, requestTimeout: 8000 }, async (req, res) => {
    let reply;
    try {
      if (!["/internal/genesis/owner/challenge", "/internal/genesis/owner/confirm"].includes(req.url)) {
        reply = fail(404, "not_found");
      } else if (req.method !== "POST") {
        reply = fail(405, "method_not_allowed");
      } else if (enabled !== true) {
        reply = fail(503, "genesis_owner_disabled");
      } else if (headerCount(req, "authorization") !== 1 || !authPattern.test(req.headers.authorization ?? "")) {
        reply = fail(401, "unauthorized");
      } else if (headerCount(req, "content-type") !== 1 || !contentPattern.test(req.headers["content-type"] ?? "")) {
        reply = fail(400, "invalid_request");
      } else {
        const body = await readBytes(Readable.toWeb(req), MAX_BODY, 3000);
        reply = await handle(new Request("http://localhost" + req.url, {
          method: "POST", headers: { Authorization: req.headers.authorization,
            "Content-Type": req.headers["content-type"] }, body,
        }));
      }
    } catch { reply = fail(400, "invalid_request"); }
    try {
      const body = Buffer.from(await reply.arrayBuffer());
      if (body.length > MAX_REPLY) throw new Error("reply limit");
      res.writeHead(reply.status, { "Content-Type": "application/json", "Cache-Control": "no-store",
        "Content-Length": body.length, Connection: "close" });
      res.end(body);
    } catch { res.destroy(); }
  });
  server.maxConnections = 16;
  server.on("connection", socket => {
    const timer = setTimeout(() => socket.destroy(), 10000);
    socket.once("close", () => clearTimeout(timer));
  });
  // This interface deliberately has no TCP or generic upgrade handler.
  server.on("upgrade", (_req, socket) => socket.destroy());
  server.on("connect", (_req, socket) => socket.destroy());
  return server;
}

// Only the already-authenticated gateway may call this function. The original
// bearer is forwarded, never replaced by a service token or a caller role.
export async function relayGenesisOwner(request, segments, device, env = process.env,
  { socketPath = GENESIS_OWNER_SOCKET } = {}) {
  if (segments.length !== 2 || segments[0] !== "owner" || !routes.has(segments[1])) return fail(404, "not_found");
  if (env.CHERNOBOG_GENESIS_GATEWAY_ENABLED !== "1") return fail(503, "genesis_gateway_disabled");
  const allowed = value => String(value ?? "").split(",").map(x => x.trim());
  if (!device?.deviceId || !allowed(env.CHERNOBOG_UNIFICATION_OWNER_DEVICES).includes(device.deviceId) ||
      !allowed(env.CHERNOBOG_GENESIS_OWNER_DEVICES).includes(device.deviceId)) return fail(403, "owner_device_required");
  if (request.method !== "POST") return fail(405, "method_not_allowed");
  const authorization = request.headers.get("authorization") ?? "";
  const type = request.headers.get("content-type") ?? "";
  if (!authPattern.test(authorization)) return fail(401, "unauthorized");
  if (!contentPattern.test(type) || new URL(request.url).search || new URL(request.url).hash) return fail(400, "invalid_request");
  let body;
  try { body = await readBytes(request.body, MAX_BODY, 3000); }
  catch { return fail(400, "invalid_request"); }
  try {
    return await new Promise((resolve, reject) => {
      const upstream = httpRequest({ socketPath, path: "/internal/genesis/owner/" + segments[1], method: "POST",
        agent: false, signal: AbortSignal.timeout(8000), headers: { Authorization: authorization,
          "Content-Type": type, "Content-Length": body.length, Connection: "close" } },
      async response => {
        try {
          if (![200, 400, 401, 403, 404, 405, 503].includes(response.statusCode) ||
              response.headers["content-type"] !== "application/json") throw new Error("bad response");
          const bytes = await readBytes(Readable.toWeb(response), MAX_REPLY, 5000);
          const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
          resolve(Response.json(data, { status: response.statusCode, headers: { "Cache-Control": "no-store" } }));
        } catch (error) { response.destroy(); reject(error); }
      });
      upstream.on("error", reject);
      upstream.end(body);
    });
  } catch { return fail(503, "genesis_unavailable"); }
}
