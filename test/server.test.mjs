import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawnSync } from "node:child_process";
import { createDepthServer } from "../dist/index.js";

async function start(t, options = {}) {
  const server = createDepthServer({ demo: true, ...options }).listen(
    0,
    "127.0.0.1",
  );
  await once(server, "listening");
  t.after(() => server.close());
  return (path, options) =>
    fetch("http://127.0.0.1:" + server.address().port + path, options);
}
test("demo API validates, caches, allows configured CORS, and limits even cached reads", async (t) => {
  const get = await start(t, { cors: "https://example.org", rateLimit: 3 });
  const url = "/api/depth?symbol=BTC%2FUSDT&exchanges=okx&bands=15,75";
  assert.equal((await get(url, { method: "OPTIONS" })).status, 204);
  const res = await get(url);
  assert.equal(
    res.headers.get("access-control-allow-origin"),
    "https://example.org",
  );
  const s = await res.json();
  assert.deepEqual(s.bands, [15, 75]);
  assert.equal(s.books.length, 1);
  assert.equal(s.demo, true);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(await (await get(url)).json(), s);
  assert.equal((await get("/api/depth?exchanges=unknown")).status, 400);
  const limited = await get(url);
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.has("retry-after"));
});
test("only allowlisted resources and query options are served", async (t) => {
  assert.throws(() => createDepthServer({ cors: "https://example.org/path" }));
  assert.throws(() => createDepthServer({ rateLimit: 0 }));
  const get = await start(t);
  for (const path of ["/package.json", "/index.js", "/api/other"])
    assert.equal((await get(path)).status, 404);
  for (const query of [
    "key=x",
    "bands=",
    "symbol=x",
    "symbol=BTC/USD&symbol=ETH/USD",
  ])
    assert.equal((await get("/api/depth?" + query)).status, 400);
  assert.equal((await get("/api/depth", { method: "POST" })).status, 405);
  assert.equal(
    (await get("/api/depth")).headers.has("access-control-allow-origin"),
    false,
  );
});
const cli = (...args) =>
  spawnSync(process.execPath, ["dist/cli.js", ...args], { encoding: "utf8" });
test("CLI demo JSON and table, rejects sensitive or trading flags without echoing input", () => {
  const json = cli(
    "snapshot",
    "--demo",
    "--exchanges",
    "htx",
    "--format",
    "json",
  );
  assert.equal(json.status, 0);
  assert.equal(JSON.parse(json.stdout).books[0].exchange, "htx");
  const table = cli("snapshot", "--demo", "--bands", "45");
  assert.match(table.stdout, /Bid wall.*Ask wall.*±45bp/);
  const unknown = cli("snapshot", "--demo", "--key", "unsupported-value");
  assert.equal(unknown.status, 1);
  assert.doesNotMatch(unknown.stderr, /unsupported-value/);
  const live = cli("snapshot", "--live");
  assert.equal(live.status, 1);
  assert.match(live.stderr, /SIEBLY.*0.1%/);
});
test("widget assets served with correct content types", async (t) => {
  const get = await start(t);
  for (const [path, type] of [
    ["/", "html"],
    ["/widget.html", "html"],
    ["/embed.html", "html"],
    ["/widget.css", "css"],
    ["/widget.js", "javascript"],
  ]) {
    const res = await get(path);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get("content-type").includes("text/" + type));
    assert.ok((await res.text()).length > 100);
  }
});
