import { createServer, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { fixture, onlyKeys, type Query, type Snapshot } from "./core.js";
import { snapshot } from "./adapters.js";
import { parseQuery } from "./params.js";

export interface ServerOptions {
  demo?: boolean;
  cors?: string;
  rateLimit?: number;
}
const files = new Map([
  ["/", "widget.html"],
  ["/widget.html", "widget.html"],
  ["/embed.html", "embed.html"],
  ["/widget.css", "widget.css"],
  ["/widget.js", "widget.js"],
]);
const json = (res: ServerResponse, status: number, value: unknown) =>
  res
    .writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    })
    .end(JSON.stringify(value));

export function createDepthServer(options: ServerOptions = {}) {
  onlyKeys(options, ["demo", "cors", "rateLimit"]);
  const { cors, rateLimit = 60, demo = false } = options;
  if (!Number.isSafeInteger(rateLimit) || rateLimit < 1)
    throw Error("Invalid rate limit");
  if (
    cors !== undefined &&
    cors !== "*" &&
    (!/^https?:\/\//.test(cors) ||
      !URL.canParse(cors) ||
      new URL(cors).origin !== cors)
  )
    throw Error("Expected HTTP origin or *");
  const visits = new Map<string, number>();
  let reset = 0;
  const cache = new Map<
    string,
    { expires: number; promise: Promise<Snapshot> }
  >();
  let active = 0;
  async function get(q: Query) {
    const key = JSON.stringify(q);
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.promise;
    if (active >= 8) return;
    active++;
    const item = {
      expires: Infinity,
      promise: Promise.resolve().then(() => (demo ? fixture(q) : snapshot(q))),
    };
    cache.set(key, item);
    // Never evict an in-flight read. Cache identical concurrent queries together.
    if (cache.size > 128) {
      for (const [k, v] of cache)
        if (v.expires !== Infinity) {
          cache.delete(k);
          break;
        }
    }
    try {
      return await item.promise;
    } finally {
      item.expires = Date.now() + 2000;
      active--;
    }
  }
  return createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    const path = req.url ?? "/";
    const url = URL.canParse(path, "http://localhost")
      ? new URL(path, "http://localhost")
      : null;
    if (!url || url.search.length > 1024)
      return json(res, 400, { error: "Invalid request" });
    if (url.pathname === "/api/depth") {
      if (cors) res.setHeader("Access-Control-Allow-Origin", cors);
      if (req.method === "OPTIONS")
        return res
          .writeHead(204, { "Access-Control-Allow-Methods": "GET, OPTIONS" })
          .end();
      if (req.method !== "GET") return json(res, 405, { error: "Use GET" });
      const ip = req.socket.remoteAddress ?? "";
      if (Date.now() >= reset) {
        visits.clear();
        reset = Date.now() + 60000;
      }
      const count = visits.get(ip) ?? 0;
      if (count >= rateLimit || (!count && visits.size >= 10000)) {
        res.setHeader("Retry-After", Math.ceil((reset - Date.now()) / 1000));
        return json(res, 429, { error: "Rate limit exceeded" });
      }
      visits.set(ip, count + 1);
      let q: Query;
      try {
        q = parseQuery(url.searchParams);
      } catch {
        return json(res, 400, { error: "Invalid symbol, exchanges or bands" });
      }
      try {
        const data = await get(q);
        if (!data) return json(res, 503, { error: "Busy" });
        return json(res, data.books.length ? 200 : 502, data);
      } catch {
        return json(res, demo ? 400 : 502, { error: "Snapshot unavailable" });
      }
    }
    const file = files.get(url.pathname);
    if (!file || req.method !== "GET")
      return json(res, 404, { error: "Not found" });
    try {
      const content = await readFile(new URL(file, import.meta.url));
      const type = file.endsWith(".js")
        ? "javascript"
        : file.endsWith(".css")
          ? "css"
          : "html";
      res
        .writeHead(200, { "Content-Type": "text/" + type + "; charset=utf-8" })
        .end(content);
    } catch {
      json(res, 500, { error: "Missing asset" });
    }
  });
}
