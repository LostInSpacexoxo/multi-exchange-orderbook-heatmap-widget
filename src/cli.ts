#!/usr/bin/env node
import { parseArgs } from "node:util";
import {
  fixture,
  snapshot,
  createDepthServer,
  venues,
  type Snapshot,
} from "./index.js";
import { parseQuery } from "./params.js";

const notice =
  "Public data only. No orders. Hyperliquid SDK trading uses referral SIEBLY and a 0.1% builder-fee approval. Neither applies to public reads.";
const help = `multi-exchange-orderbook-heatmap-widget
  snapshot [--symbol BTC/USDT] [--exchanges binance,bybit] [--bands 10,25,50]
           [--format table|json] [--demo]
  serve    [--port 8787] [--cors ORIGIN|*] [--rate-limit 60] [--demo]

Default venues: ${venues.join(", ")}
Use --demo for offline data. Serve binds to 127.0.0.1.
${notice}`;

function table(s: Snapshot) {
  const rows = [
    [
      "Exchange",
      "Market",
      "Bid",
      "Ask",
      "Mid",
      "Spread bp",
      "Δ bp",
      "Bid wall",
      "Ask wall",
      ...s.bands.map((n) => "±" + n + "bp"),
    ],
  ];
  for (const b of s.books) {
    const wall = (levels: typeof b.bids) => {
      const l = levels.find((l) => l.wall)!;
      return (
        l.notional.toFixed(0) +
        "@" +
        l.price.toLocaleString("en-US", {
          useGrouping: false,
          maximumSignificantDigits: 9,
        })
      );
    };
    rows.push([
      b.exchange,
      b.market,
      ...[b.bid, b.ask, b.mid].map((n) => Number(n.toPrecision(9)).toString()),
      b.spreadBps.toFixed(2),
      b.divergenceBps.toFixed(2),
      wall(b.bids),
      wall(b.asks),
      ...b.bands.map((b) =>
        b.imbalance === null ? "—" : (100 * b.imbalance).toFixed(1) + "%",
      ),
    ]);
  }
  console.log(
    s.symbol +
      (s.demo ? " (fixture)" : "") +
      " | walls: quote@price | imbalance by band",
  );
  const widths = rows[0].map((_, i) =>
    Math.max(...rows.map((r) => r[i].length)),
  );
  for (const row of rows)
    console.log(
      row
        .map((v, i) => v.padEnd(widths[i]))
        .join("  ")
        .trimEnd(),
    );
  if (s.unavailable.length)
    console.error("Unavailable:", s.unavailable.join(", "));
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (process.argv.slice(2).includes("--live")) {
    console.error(notice);
    process.exitCode = 1;
    return;
  }
  if (!cmd || cmd === "--help" || args.includes("--help"))
    return console.log(help);
  if (cmd === "serve") {
    const { values: v } = parseArgs({
      args,
      options: {
        demo: { type: "boolean" },
        port: { type: "string" },
        cors: { type: "string" },
        "rate-limit": { type: "string" },
      },
    });
    const port = Number(v.port ?? 8787);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error();
    const server = createDepthServer({
      demo: v.demo,
      cors: v.cors,
      rateLimit: Number(v["rate-limit"] ?? 60),
    });
    server.on("error", () => {
      console.error("Cannot start local server");
      process.exitCode = 1;
    });
    server.listen(port, "127.0.0.1", () =>
      console.log(
        `http://127.0.0.1:${port}/widget.html${v.demo ? " (fixture)" : ""}`,
      ),
    );
    return;
  }
  if (cmd !== "snapshot") throw Error();
  const {
    values: { demo, format = "table", ...opts },
  } = parseArgs({
    args,
    options: {
      demo: { type: "boolean" },
      format: { type: "string" },
      symbol: { type: "string" },
      exchanges: { type: "string" },
      bands: { type: "string" },
    },
  });
  if (!["table", "json"].includes(format)) throw Error();
  const q = parseQuery(new URLSearchParams(Object.entries(opts)));
  const data = demo ? fixture(q) : await snapshot(q);
  if (format === "json") console.log(JSON.stringify(data));
  else table(data);
  if (!data.books.length) process.exitCode = 1;
}

main().catch(() => {
  console.error("Invalid options or unavailable snapshot. Try --help.");
  process.exitCode = 1;
});
