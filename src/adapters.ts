import { MainClient } from "binance";
import { RestClientV5 } from "bybit-api";
import { RestClient as OKX } from "okx-api";
import { RestClientV3 } from "bitget-api";
import { RestClient as Gate } from "gateio-api";
import { SpotClient as Kucoin } from "kucoin-api";
import { CBAdvancedTradeClient } from "coinbase-api";
import { SpotClient as Kraken } from "@siebly/kraken-api";
import { SpotClient as HTX } from "@siebly/htx-api";
import { RestClient as Hyperliquid } from "@siebly/hyperliquid-api";
import {
  analyze,
  marketFor,
  query,
  summarize,
  type Venue,
  type RawBook,
  type Options,
} from "./core.js";

// Network limits only. Leave SDK request signing and attribution at their defaults.
const network = { timeout: 5000, maxRedirects: 0 };
/** @internal */
export function createPublicClients(
  sdk = {
    MainClient,
    RestClientV5,
    OKX,
    RestClientV3,
    Gate,
    Kucoin,
    CBAdvancedTradeClient,
    Kraken,
    HTX,
    Hyperliquid,
  },
) {
  return {
    binance: new sdk.MainClient({}, network),
    bybit: new sdk.RestClientV5({}, network),
    okx: new sdk.OKX({}, network),
    bitget: new sdk.RestClientV3({}, network),
    gateio: new sdk.Gate({}, network),
    kucoin: new sdk.Kucoin({}, network),
    coinbase: new sdk.CBAdvancedTradeClient({}, network),
    kraken: new sdk.Kraken({}, network),
    htx: new sdk.HTX({}, network),
    hyperliquid: new sdk.Hyperliquid({}, network),
  };
}

const clients = createPublicClients();

async function read(exchange: Venue, symbol: string): Promise<RawBook> {
  const market = marketFor(exchange, symbol);
  const [base, quote] = market.split("/");
  const joined = base + quote;
  const pair = base + "-" + quote;
  switch (exchange) {
    case "binance":
      return clients.binance.getOrderBook({ symbol: joined, limit: 100 });
    case "bybit": {
      const { result } = await clients.bybit.getOrderbook({
        category: "spot",
        symbol: joined,
        limit: 100,
      });
      return { bids: result.b, asks: result.a };
    }
    case "okx":
      return (await clients.okx.getOrderBook({ instId: pair, sz: "100" }))[0];
    case "bitget": {
      const { data } = await clients.bitget.getOrderBook({
        category: "SPOT",
        symbol: joined,
        limit: "100",
      });
      return { bids: data.b, asks: data.a };
    }
    case "gateio":
      return clients.gateio.getSpotOrderBook({
        currency_pair: base + "_" + quote,
        limit: 100,
      });
    case "kucoin":
      return (await clients.kucoin.getOrderBookLevel100({ symbol: pair })).data;
    case "coinbase": {
      const { pricebook } = await clients.coinbase.getPublicProductBook({
        product_id: pair,
        limit: 100,
      });
      const convert = (rows: typeof pricebook.bids) =>
        rows.map((l) => [l.price, l.size]);
      return { bids: convert(pricebook.bids), asks: convert(pricebook.asks) };
    }
    case "kraken": {
      const { result } = await clients.kraken.getOrderBook({
        pair: (base === "BTC" ? "XBT" : base) + quote,
        count: 100,
      });
      return Object.values(result)[0];
    }
    case "htx":
      return (
        await clients.htx.getMarketDepth({
          symbol: joined.toLowerCase(),
          type: "step0",
        })
      ).tick;
    case "hyperliquid": {
      const { levels } = await clients.hyperliquid.getOrderBook({ coin: base });
      const [bids, asks] = levels.map((rows) => rows.map((l) => [l.px, l.sz]));
      return { bids, asks };
    }
  }
}

export async function snapshot(options: Options = {}) {
  const q = query(options);
  const results = await Promise.allSettled(
    q.exchanges.map(async (v) => analyze(v, q, await read(v, q.symbol))),
  );
  // SDK errors can include transport configuration. Return only venue names.
  return summarize(
    q,
    results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
    false,
  );
}
