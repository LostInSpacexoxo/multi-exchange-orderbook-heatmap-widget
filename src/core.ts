export const venues = [
  "binance",
  "bybit",
  "okx",
  "coinbase",
  "kraken",
  "bitget",
  "kucoin",
  "gateio",
  "htx",
  "hyperliquid",
] as const;
export type Venue = (typeof venues)[number];
export interface Options {
  symbol?: string;
  exchanges?: readonly Venue[];
  bands?: readonly number[];
}

export function onlyKeys(input: object, allowed: string[]) {
  if (Object.keys(input).some((k) => !allowed.includes(k)))
    throw Error("Unsupported option");
}

export function query(input: Options = {}) {
  onlyKeys(input, ["symbol", "exchanges", "bands"]);
  const symbol = (input.symbol ?? "BTC/USDT").toUpperCase();
  if (!/^[A-Z0-9]{2,12}\/(USDT|USD|USDC)$/.test(symbol))
    throw Error("Expected BASE/USDT, BASE/USD or BASE/USDC");
  const { exchanges = venues, bands = [10, 25, 50] } = input;
  if (
    !Array.isArray(exchanges) ||
    !exchanges.length ||
    exchanges.some((v) => !venues.includes(v))
  )
    throw Error("Invalid exchange selection");
  if (
    !Array.isArray(bands) ||
    !bands.length ||
    bands.length > 8 ||
    bands.some((n) => !Number.isInteger(n) || n < 1 || n > 1000)
  )
    throw Error("Use 1–8 integer bands between 1 and 1000 bps");
  return {
    symbol,
    exchanges: [...new Set<Venue>(exchanges)],
    bands: [...new Set<number>(bands)].sort((a, b) => a - b),
  };
}
export type Query = ReturnType<typeof query>;

export function marketFor(exchange: Venue, symbol: string) {
  const [base, quote] = symbol.split("/");
  if (exchange === "hyperliquid") return base + "/USD perp";
  if (["coinbase", "kraken"].includes(exchange)) return base + "/USD";
  return base + "/" + (quote === "USD" ? "USDT" : quote);
}
export interface RawBook {
  bids: readonly (readonly unknown[])[];
  asks: readonly (readonly unknown[])[];
}
function positive(value: unknown) {
  return typeof value === "string" || typeof value === "number"
    ? Number(value)
    : NaN;
}
function side(rows: RawBook["bids"], direction: number) {
  const byPrice = new Map<number, number>();
  for (const [p, s] of rows) {
    const price = positive(p),
      size = positive(s);
    if (price > 0 && size > 0 && Number.isFinite(price * size))
      byPrice.set(price, (byPrice.get(price) ?? 0) + size);
  }
  let cumulative = 0,
    peak = 0;
  const levels = [...byPrice]
    .sort(([a], [b]) => direction * (a - b))
    .map(([price, size]) => {
      const notional = price * size;
      cumulative += notional;
      peak = Math.max(peak, notional);
      return { price, size, notional, cumulative, wall: false, share: 0 };
    });
  if (!Number.isFinite(cumulative) || !cumulative)
    throw Error("Empty or invalid side");
  for (const level of levels) {
    level.wall = level.notional === peak;
    level.share = level.notional / cumulative;
  }
  return levels;
}

export function analyze(exchange: Venue, q: Query, raw: RawBook) {
  const bids = side(raw.bids, -1),
    asks = side(raw.asks, 1);
  const bid = bids[0].price,
    ask = asks[0].price;
  if (bid >= ask) throw Error("Crossed book");
  const mid = bid + (ask - bid) / 2;
  const within = (levels: typeof bids, bps: number) =>
    levels.reduce(
      (sum, l) =>
        (Math.abs(l.price - mid) / mid) * 10000 <= bps + 1e-8
          ? sum + l.notional
          : sum,
      0,
    );
  const bands = q.bands.map((bps) => {
    const bid = within(bids, bps),
      ask = within(asks, bps);
    return {
      bps,
      bid,
      ask,
      imbalance: bid + ask ? (bid - ask) / (bid + ask) : null,
    };
  });
  return {
    exchange,
    market: marketFor(exchange, q.symbol),
    bid,
    ask,
    mid,
    spreadBps: ((ask - bid) / mid) * 10000,
    divergenceBps: 0,
    bids,
    asks,
    bands,
  };
}
export type Book = ReturnType<typeof analyze>;
export type Level = Book["bids"][number];
export function summarize(q: Query, books: Book[], demo: boolean) {
  const mids = books.map((b) => b.mid).sort((a, b) => a - b);
  const i = Math.floor(mids.length / 2);
  const medianMid = mids.length
    ? (mids[i] + mids[Math.floor((mids.length - 1) / 2)]) / 2
    : null;
  const unavailable = q.exchanges.filter(
    (v) => !books.some((b) => b.exchange === v),
  );
  return {
    ...q,
    demo,
    asOf: new Date().toISOString(),
    medianMid,
    unavailable,
    books: books.map((b) => ({
      ...b,
      divergenceBps: (b.mid / medianMid! - 1) * 10000,
    })),
  };
}
export type Snapshot = ReturnType<typeof summarize>;

export function fixture(options: Options = {}): Snapshot {
  const q = query(options);
  const base = q.symbol.split("/")[0];
  const reference = (
    { BTC: 67432, ETH: 3521, SOL: 148 } as Record<string, number>
  )[base];
  if (!reference) throw Error("Demo supports BTC, ETH and SOL");
  return summarize(
    q,
    q.exchanges.map((v) => {
      const i = venues.indexOf(v);
      const mid =
        reference *
        (1 +
          [0.24, -0.65, 0, 1.34, 0.82, -0.37, 0.52, -1.14, -0.12, 1.02][i] /
            10000);
      const levels = (sign: number) =>
        Array.from({ length: 20 }, (_, k) => {
          const price =
            mid * (1 + (sign * (0.08 + (i % 4) * 0.07 + 2.6 * k)) / 10000);
          const wave =
            Math.sin((i + 1) * 91.73 + (k + 1) * 21.231 + sign * 67.32) *
            43758.5453;
          const wall =
            k === (i * 3 + sign * (i % 3) + 8 + (sign === 1 ? 2 : 0)) % 8;
          const amount =
            (wall
              ? 910000 + 370000 * (wave - Math.floor(wave))
              : 22000 + 650000 * (wave - Math.floor(wave)) ** 2.3) *
            (sign < 0 ? 1.18 : 1);
          return [price, amount / price];
        });
      return analyze(v, q, { bids: levels(-1), asks: levels(1) });
    }),
    true,
  );
}
