import test from "node:test";
import assert from "node:assert/strict";
import { analyze, fixture, query, venues } from "../dist/core.js";

test("combines duplicate prices, sorts best first, ignores empty levels and accumulates quote size", () => {
  const book = analyze("binance", query({ bands: [10, 25] }), {
    bids: [
      [99, 10],
      ["99.9", "2"],
      [99.9, 1],
      [100, 0],
    ],
    asks: [
      [100.2, 2],
      [100.1, 1],
    ],
  });
  assert.equal(book.mid, 100);
  assert.ok(Math.abs(book.spreadBps - 20) < 1e-8);
  assert.equal(book.bids[0].size, 3);
  assert.equal(book.bids[1].cumulative, 99.9 * 3 + 990);
  assert.equal(book.bids[1].wall, true);
  assert.equal(book.asks[1].wall, true);
  assert.equal(book.bands[0].bid, 99.9 * 3);
  assert.equal(book.bands[0].ask, 100.1);
  assert.equal(book.bands[1].ask, 100.1 + 200.4);
  assert.equal(
    book.bands[0].imbalance,
    (99.9 * 3 - 100.1) / (99.9 * 3 + 100.1),
  );
});
test("unavailable liquidity and invalid books", () => {
  const q = query();
  const raw = { bids: [[90, 1]], asks: [[110, 1]] };
  assert.equal(analyze("okx", q, raw).bands[0].imbalance, null);
  for (const bids of [
    [],
    [[120, 1]],
    [[110, 1]],
    [[true, 1]],
    [[1, Infinity]],
    [[1, -1]],
  ]) {
    assert.throws(() => analyze("okx", q, { ...raw, bids }));
  }
});
test("validated selections, actual markets and relative mid prices serialize", () => {
  for (const bad of [
    { symbol: "x" },
    { bands: [0] },
    { bands: [] },
    { exchanges: ["other"] },
    { exchanges: [] },
    { unexpected: true },
  ]) {
    assert.throws(() => query(bad));
  }
  const s = fixture({
    symbol: "eth/usdt",
    exchanges: ["coinbase", "coinbase", "hyperliquid"],
  });
  assert.deepEqual(
    s.books.map((b) => b.market),
    ["ETH/USD", "ETH/USD perp"],
  );
  assert.ok(
    Math.abs(s.books[0].divergenceBps + s.books[1].divergenceBps) < 1e-8,
  );
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.equal(fixture().books.length, venues.length);
});
