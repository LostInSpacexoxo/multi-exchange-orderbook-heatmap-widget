import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, generateKeyPairSync } from "node:crypto";
import { createRequire } from "node:module";
import nock from "nock";
import axios from "axios";

// Cover both SDK module formats. Block sockets even if an SDK switches transport.
nock.disableNetConnect();
const requests = [];
const rows = { bids: [["99", "2"]], asks: [["101", "1"]] };
const short = { b: rows.bids, a: rows.asks };
const publicBooks = {
  "/api/v3/depth": ["symbol", "BTCUSDT", rows],
  "/v5/market/orderbook": ["symbol", "BTCUSDT", { retCode: 0, result: short }],
  "/api/v5/market/books": [
    "instId",
    "BTC-USDT",
    { code: "0", msg: "", data: [rows] },
  ],
  "/api/v3/brokerage/market/product_book": [
    "product_id",
    "BTC-USD",
    {
      pricebook: {
        bids: [{ price: "99", size: "2" }],
        asks: [{ price: "101", size: "1" }],
      },
    },
  ],
  "/0/public/Depth": [
    "pair",
    "XBTUSD",
    { error: [], result: { XXBTZUSD: rows } },
  ],
  "/api/v3/market/orderbook": [
    "symbol",
    "BTCUSDT",
    { code: "00000", data: short },
  ],
  "/api/v1/market/orderbook/level2_100": [
    "symbol",
    "BTC-USDT",
    { code: "200000", data: rows },
  ],
  "/api/v4/spot/order_book": ["currency_pair", "BTC_USDT", rows],
  "/market/depth": ["symbol", "btcusdt", { status: "ok", tick: rows }],
};
const info = {
  allPerpMetas: [{ universe: [{ name: "BTC", szDecimals: 5 }] }],
  spotMeta: { tokens: [], universe: [] },
  perpDexs: [null],
  l2Book: { levels: [[{ px: "99", sz: "2" }], [{ px: "101", sz: "1" }]] },
  maxBuilderFee: 100,
};
async function mock(config) {
  const url = new URL(config.url, config.baseURL);
  const body = config.data?.startsWith("{")
    ? JSON.parse(config.data)
    : Object.fromEntries(new URLSearchParams(config.data));
  const path = url.pathname;
  requests.push({
    path,
    body,
    headers: config.headers,
    params: { ...Object.fromEntries(url.searchParams), ...config.params },
  });
  const data =
    path === "/info"
      ? info[body.type]
      : config.method === "get"
        ? publicBooks[path]?.[2]
        : {
            status: "ok",
            code: "0",
            data: [],
            result: {},
            error: [],
            retCode: 0,
          };
  return { data, status: 200, headers: {}, config, statusText: "OK" };
}
axios.defaults.adapter = createRequire(import.meta.url)(
  "axios",
).defaults.adapter = mock;
const { snapshot, createPublicClients } = await import("../dist/adapters.js");

test("all adapter constructors receive empty SDK options and only transport limits", () => {
  const constructors = new Proxy(
    {},
    {
      get: (_, name) =>
        class {
          constructor(options, network) {
            this.name = name;
            assert.deepEqual(options, {});
            assert.deepEqual(network, { timeout: 5000, maxRedirects: 0 });
          }
        },
    },
  );
  const clients = createPublicClients(constructors);
  assert.deepEqual(
    Object.fromEntries(Object.entries(clients).map(([v, c]) => [v, c.name])),
    {
      binance: "MainClient",
      bybit: "RestClientV5",
      okx: "OKX",
      bitget: "RestClientV3",
      gateio: "Gate",
      kucoin: "Kucoin",
      coinbase: "CBAdvancedTradeClient",
      kraken: "Kraken",
      htx: "HTX",
      hyperliquid: "Hyperliquid",
    },
  );
});

test("ten actual SDK requests use public methods and default headers", async () => {
  const s = await snapshot();
  assert.deepEqual(s.unavailable, []);
  assert.equal(s.books.length, 10);
  for (const b of s.books) {
    assert.equal(b.mid, 100);
    assert.equal(b.bids[0].size, 2);
  }
  assert.equal(requests.length, 13);
  for (const [path, [param, value]] of Object.entries(publicBooks)) {
    const r = requests.find((r) => r.path === path);
    assert.equal(r.params[param], value);
    assert.ok(
      !Object.keys(r.headers).some((k) =>
        /authorization|api-?key|signature/i.test(k),
      ),
    );
  }
  assert.equal(requests.find((r) => r.body.type === "l2Book").body.coin, "BTC");
  assert.equal(
    requests
      .find((r) => r.path === "/v5/market/orderbook")
      .headers.get("x-referer"),
    "bybitapinode",
  );
  assert.equal(
    requests
      .find((r) => r.path === "/api/v3/market/orderbook")
      .headers.get("x-channel-api-code"),
    "hbnni",
  );
  assert.equal(
    requests
      .find((r) => r.path === "/api/v4/spot/order_book")
      .headers.get("x-gate-channel-id"),
    "gateapinode",
  );
});
test("unavailable exchange is isolated and does not expose errors", async () => {
  const path = "/market/depth";
  const saved = publicBooks[path];
  delete publicBooks[path];
  try {
    const s = await snapshot({ exchanges: ["binance", "htx"] });
    assert.deepEqual(s.unavailable, ["htx"]);
    assert.equal(s.books.length, 1);
  } finally {
    publicBooks[path] = saved;
  }
});

const random = () => randomBytes(32).toString("base64");
const apiKey = random(),
  apiSecret = random(),
  apiPass = random();
const signed = { apiKey, apiSecret };
const order = { symbol: "BTCUSDT", side: "buy", price: "1", size: "1" };
const cases = [
  [
    "binance",
    "MainClient",
    { api_key: apiKey, api_secret: apiSecret },
    "submitNewOrder",
    { symbol: order.symbol, side: "BUY", type: "MARKET", quantity: 1 },
  ],
  [
    "bybit-api",
    "RestClientV5",
    { key: apiKey, secret: apiSecret },
    "submitOrder",
    { ...order, category: "spot" },
  ],
  [
    "okx-api",
    "RestClient",
    { ...signed, apiPass },
    "submitOrder",
    {
      instId: "BTC-USDT",
      side: "buy",
      ordType: "market",
      sz: "1",
      tdMode: "cash",
    },
  ],
  [
    "bitget-api",
    "RestClientV3",
    { ...signed, apiPass },
    "submitNewOrder",
    { ...order, category: "SPOT" },
  ],
  [
    "gateio-api",
    "RestClient",
    signed,
    "submitSpotOrder",
    { currency_pair: "BTC_USDT", side: "buy", amount: "1", price: "1" },
  ],
  [
    "kucoin-api",
    "SpotClient",
    { ...signed, apiPassphrase: apiPass },
    "submitOrder",
    { ...order, symbol: "BTC-USDT" },
  ],
  [
    "coinbase-api",
    "CBAdvancedTradeClient",
    {
      apiKey,
      apiSecret: generateKeyPairSync("ec", { namedCurve: "prime256v1" })
        .privateKey.export({ format: "pem", type: "sec1" })
        .toString(),
    },
    "submitOrder",
    { product_id: "BTC-USD", side: "BUY" },
  ],
  [
    "@siebly/htx-api",
    "SpotClient",
    signed,
    "submitOrder",
    { symbol: "btcusdt", type: "buy-limit", amount: "1", price: "1" },
  ],
  [
    "@siebly/kraken-api",
    "SpotClient",
    signed,
    "submitOrder",
    { pair: "XBTUSD", type: "buy", ordertype: "market", volume: "1" },
  ],
];
for (const [pkg, name, options, method, params] of cases) {
  test(pkg + " signed mock attribution", async () => {
    const Client = (await import(pkg))[name];
    const client = new Client(options, { adapter: mock });
    requests.length = 0;
    // Stop after serialization. Response decoding is not under test here.
    await client[method](params).catch(() => assert.equal(requests.length, 1));
    const r = requests.at(-1);
    const header = (k) => r.headers.get(k);
    switch (pkg) {
      case "binance":
        assert.ok(r.params.signature);
        assert.match(r.params.newClientOrderId, /^x-C5MUFJUJ/);
        break;
      case "bybit-api":
        assert.ok(header("X-BAPI-SIGN"));
        assert.equal(header("x-referer"), "bybitapinode");
        break;
      case "okx-api":
        assert.ok(header("OK-ACCESS-SIGN"));
        assert.equal(r.body.tag, "159881cb7207BCDE");
        break;
      case "bitget-api":
        assert.ok(header("ACCESS-SIGN"));
        assert.equal(header("X-CHANNEL-API-CODE"), "hbnni");
        break;
      case "gateio-api":
        assert.ok(header("SIGN"));
        assert.equal(header("X-Gate-Channel-Id"), "gateapinode");
        break;
      case "kucoin-api":
        assert.ok(header("KC-API-SIGN") && header("KC-API-PARTNER-SIGN"));
        assert.equal(header("KC-API-PARTNER"), "NODESDK");
        break;
      case "coinbase-api":
        assert.ok(header("Authorization")?.startsWith("Bearer "));
        assert.match(r.body.client_order_id, /^cbnode/);
        break;
      case "@siebly/htx-api":
        assert.ok(r.params.Signature);
        assert.equal(r.body.channel_code, "AA8568bd0c");
        assert.match(r.body["client-order-id"], /^AA8568bd0c/);
        break;
      case "@siebly/kraken-api":
        assert.ok(header("API-Sign"));
        assert.equal(r.body.broker, "AA56 N84G TOOP ELJQ");
        break;
    }
  });
}

test("Hyperliquid signed mock includes approved SDK builder and referral", async () => {
  const { RestClient } = await import("@siebly/hyperliquid-api");
  const client = new RestClient(
    {
      privateKey: "0x" + randomBytes(32).toString("hex"),
      accountAddress: "0x" + randomBytes(20).toString("hex"),
    },
    { adapter: mock },
  );
  requests.length = 0;
  await client.submitOrder({
    orders: [
      { a: 0, b: true, p: "1", s: "1", r: false, t: { limit: { tif: "Gtc" } } },
    ],
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const actions = requests
    .filter((r) => r.path === "/exchange")
    .map((r) => r.body);
  assert.equal(
    actions.find((r) => r.action.type === "setReferrer")?.action.code,
    "SIEBLY",
  );
  const order = actions.find((r) => r.action.type === "order");
  assert.equal(order.action.builder.f, 100);
  assert.equal(
    order.action.builder.b,
    "0x72f1ad41b790228c4bc4c08eb1e007bf6e4448c2",
  );
  assert.ok(actions.every((a) => a.signature.r && a.signature.s));
});
