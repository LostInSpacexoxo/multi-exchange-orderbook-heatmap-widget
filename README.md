# multi-exchange-orderbook-heatmap-widget

```sh
npm install multi-exchange-orderbook-heatmap-widget
npx multi-exchange-orderbook-heatmap-widget serve --demo
```

Open [the local widget](http://127.0.0.1:8787/widget.html) to compare ten L2 books using offline fixtures. Requires Node.js 20+ for the server, CLI and ESM library. The browser widget runs on plain HTML, CSS and JavaScript.

**Public data only.** No accounts, credentials, orders, cancellations, telemetry or trading mode. The CLI rejects `--live` and prints the following disclosure. Public market reads work without that flag.

> **Hyperliquid SDK disclosure** — If you later trade directly with `@siebly/hyperliquid-api`, the SDK attempts to set referral code **SIEBLY** on the first trading action. Its builder-fee approval limit is **0.1%**. The SDK can attempt approval with a configured main wallet and includes the builder on orders after confirmation. This widget only reads public books and never requests approval or sets a referral. See the [SDK disclosure](https://github.com/sieblyio/hyperliquid-api#referral--builder-codes-4-fee-discount).

### Install from GitHub

For a source installation before the npm release, use Git and npm with development dependencies enabled. The prepare script builds the distribution.

```sh
npm install github:LostInSpacexoxo/multi-exchange-orderbook-heatmap-widget
npx multi-exchange-orderbook-heatmap-widget --help
```

## Read a snapshot

```sh
npx multi-exchange-orderbook-heatmap-widget snapshot --demo --exchanges binance,kraken --bands 25
```

Actual **fixture output** from v0.1.0

```text
BTC/USDT (fixture) | walls: quote@price | imbalance by band
Exchange  Market    Bid         Ask         Mid         Spread bp  Δ bp   Bid wall            Ask wall            ±25bp
binance   BTC/USDT  67433.0789  67434.1578  67433.6184  0.16       -0.29  1327389@67433.0789  980103@67469.2233   36.3%
kraken    BTC/USD   67436.9899  67438.0689  67437.5294  0.16       0.29   1118235@67384.3887  1023436@67560.8052  20.0%
```

Omit `--demo` for current public snapshots. The default table summarizes each venue. JSON includes every returned price level, cumulative value, share, wall flag and band.

```sh
npx multi-exchange-orderbook-heatmap-widget snapshot --symbol BTC/USDT --format table
npx multi-exchange-orderbook-heatmap-widget snapshot --symbol ETH/USDT --exchanges bybit,okx,bitget --bands 10,25,50 --format json
npx multi-exchange-orderbook-heatmap-widget serve --port 8787
```

In a second terminal

```sh
curl 'http://127.0.0.1:8787/api/depth?symbol=BTC%2FUSDT&exchanges=binance,kraken&bands=10,25,50'
```

The server binds to `127.0.0.1`. It serves `/`, `/widget.html`, `/embed.html`, `/widget.js`, `/widget.css` and `GET /api/depth`. Add `--demo` to serve only fixtures. For cross-origin scripts, allow the **embedding page's origin** with e.g. `--cors https://example.org`. The default sends no CORS header. Use `--cors '*'` only if all origins should be able to read the public response.

The API coalesces identical requests, caches up to 128 snapshots for two seconds and permits eight simultaneous cache misses. The default limit is 60 requests per socket IP per minute, including cache hits. Change it with `--rate-limit 120`. Behind a reverse proxy the proxy's IP counts as one client. Use HTTPS for remote embedding.

Invalid options return 400, throttling returns 429 with `Retry-After`, and busy servers return 503. Partial results return 200 with missing venue IDs in `unavailable`. If all upstream reads fail, HTTP returns 502 and the snapshot CLI exits nonzero. Exchange outages, geography and pair availability can affect coverage.

## Embed

Serve the script from the local CLI or copy `dist/widget.js` from the package to your site. The script includes the styles and mounts in a shadow root. The CSS is also distributed separately. No framework, SDK bundle or external fonts are required in the browser.

```html
<div id="book"></div>
<script src="http://127.0.0.1:8787/widget.js"></script>
<script>
  const widget = window.OrderbookHeatmapWidget.mount(
    document.getElementById("book"),
    {
      demo: true,
      symbol: "BTC/USDT",
      exchanges: ["binance", "okx", "coinbase", "hyperliquid"],
      bands: [10, 25, 50],
      theme: "dark",
      intervalMs: 5000
    }
  )
  // widget.refresh() requests an immediate update.
  // widget.destroy() aborts the request, stops polling and removes the view.
</script>
```

For polling, remove `demo: true` and set `endpoint` to a public HTTP(S) URL such as `http://127.0.0.1:8787/api/depth`. The default is `/api/depth` relative to the embedding page. The widget adds query parameters itself, omits credentials and rejects unknown options, URL credentials, URL parameters and fragments. The minimum interval is 1,000 ms. It waits for the previous read to finish before starting the timer.

For an iframe, the API lives on the frame's origin. The frame accepts `symbol`, `exchanges`, `bands`, `theme=light|dark` and `demo=1`. Remove `demo=1` for polling.

```html
<iframe
  title="L2 depth comparison"
  src="http://127.0.0.1:8787/embed.html?symbol=BTC%2FUSDT&amp;theme=light&amp;demo=1"
  width="100%" height="980" style="border:0">
</iframe>
```

Open `dist/widget.html` directly from disk for a network-free preview. Fixtures cover BTC, ETH and SOL. An initial feed failure shows labeled demo data for these assets and retries automatically. A failure after a successful live read retains the last snapshot with a stale warning. Each widget can pause, refresh, change theme and filter exchanges independently.

## TypeScript ESM

```ts
import {
  createDepthServer, fixture, snapshot, type Options
} from "multi-exchange-orderbook-heatmap-widget"

const options: Options = {
  symbol: "BTC/USDT",
  exchanges: ["binance", "kraken"],
  bands: [10, 25, 50]
}
const preview = fixture(options)
console.log(preview.books[0].bids[0].cumulative)
const result = await snapshot(options)
console.log(result.medianMid, result.unavailable)

const server = createDepthServer({ demo: true, rateLimit: 60 })
server.listen(8787, "127.0.0.1")
// Call server.close() when finished.
```

## Reading the heatmap

- Columns compare venues by **rank**. Ask 1 and Bid 1 are the best prices. Hover or focus a cell for its price, base size, quote value, cumulative value and share of the whole returned side. Scroll horizontally on small screens.
- **Level** displays price × base size. **Cumulative** adds quote value from the best price outwards. Color intensity scales to the largest visible value. A diamond marks the maximum individual notional on each returned side, including ties. A wall outside the visible ranks stays off screen.
- The mid is the average of best bid and ask. Spread in basis points is `10000 × (ask − bid) / mid`. Each venue's mid deviation is relative to the median mid. The summary shows the difference between the highest and lowest deviations.
- **Depth band** sets the distance on either side of each venue's own mid. For bid and ask notionals B and A in that band, signed imbalance is `(B − A) / (B + A)`. An empty band gives `null`. The balance bar shows the two shares of combined notional. Choose up to eight whole-number bands from 1 to 1,000 bps. Defaults are 10, 25 and 50.
- The default is BTC/USDT across all ten venues. Use `BASE/USDT`, `BASE/USD` or `BASE/USDC`. Coinbase and Kraken read USD spot. Hyperliquid reads the base asset's USD perpetual. Other venues read USDT or USDC spot, mapping USD to USDT. The comparison table labels each market.
- The comparison treats USD, USDT and USDC at parity. Venues can have different price increments, snapshot times and depth limits. Wide bands may extend beyond the returned book. A cross-venue best bid can exceed the lowest ask. These figures describe sampled liquidity and do not account for fees, slippage or currency conversion.

## Exchange SDKs

The Siebly SDKs are easy to use because typed REST methods describe request options and response fields. The SDKs also provide signing for private operations and WebSocket reconnect handling. This reader uses public REST polling and leaves SDK attribution defaults intact.

| Venue ID | npm | GitHub |
| --- | --- | --- |
| `htx` | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) |
| `hyperliquid` | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) |
| `kraken` | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) |
| `binance` | [binance](https://www.npmjs.com/package/binance) | [sieblyio/binance](https://github.com/sieblyio/binance) |
| `bitget` | [bitget-api](https://www.npmjs.com/package/bitget-api) | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) |
| `bybit` | [bybit-api](https://www.npmjs.com/package/bybit-api) | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) |
| `coinbase` | [coinbase-api](https://www.npmjs.com/package/coinbase-api) | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) |
| `gateio` | [gateio-api](https://www.npmjs.com/package/gateio-api) | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) |
| `kucoin` | [kucoin-api](https://www.npmjs.com/package/kucoin-api) | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) |
| `okx` | [okx-api](https://www.npmjs.com/package/okx-api) | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) |

## Develop and verify

```sh
npm ci
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

The offline suite mocks all ten SDK transports, including isolated signed serialization checks using disposable values generated in memory. It also exercises the DOM, CLI and loopback server. Package verification packs, checks the file list and contents, installs into a temporary directory and runs CLI and ESM smoke tests.

`npm run test:live` exits nonzero unless explicitly enabled. Only in an environment where real public exchange reads are permitted, use `RUN_LIVE_TESTS=1 npm run test:live`. The check requires a valid BTC book from each of the ten venues. It uses no credentials and sends no orders.

MIT licensed.
