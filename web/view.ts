import { type Snapshot, type Level, type Book } from "../src/core.js";
import { brand, names } from "./icons.js";

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const number = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const price = (n: number) => (n < 1 ? n.toPrecision(5) : number.format(n));
const percent = (n: number) => (n * 100).toFixed(1) + "%";
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const signed = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2);
const bar = (bid: number) =>
  `<div class="ratio"><i style="width:${bid * 100}%"></i></div>`;

export function stats({ books, medianMid, bands }: Snapshot, band: number) {
  const high = books.reduce((a, b) => (a.bid > b.bid ? a : b));
  const low = books.reduce((a, b) => (a.ask < b.ask ? a : b));
  const delta = books.map((b) => b.divergenceBps);
  const divergence = Math.max(...delta) - Math.min(...delta);
  const bid = sum(books.map((b) => b.bands[band].bid));
  const ask = sum(books.map((b) => b.bands[band].ask));
  const balance = bid / (bid + ask);
  const stat = (label: string, value: string, sub: string, tone = "") =>
    `<div><span>${label}</span><strong class="${tone}">${value}</strong><small>${sub}</small></div>`;
  return (
    stat(
      "Median mid",
      "$" + price(medianMid!),
      books.length + " exchange" + (books.length === 1 ? "" : "s"),
    ) +
    stat("Best bid", "$" + price(high.bid), brand(high.exchange), "bid") +
    stat("Best ask", "$" + price(low.ask), brand(low.exchange), "ask") +
    stat(
      "Mid divergence",
      divergence.toFixed(2) + " <em>bps</em>",
      "High to low",
    ) +
    stat(
      "Bid / ask balance · ±" + bands[band] + " bps",
      bid + ask
        ? `<span class="bid">${percent(balance)}</span><span class="ask">${percent(1 - balance)}</span>`
        : "—",
      bid + ask ? bar(balance) : "No levels in band",
      "balance",
    )
  );
}

export function matrix(books: Book[], count: number, cumulative: boolean) {
  const value = (l: Level) => (cumulative ? l.cumulative : l.notional);
  const sides = ["asks", "bids"] as const;
  const peak = Math.max(
    ...books.flatMap((b) =>
      sides.flatMap((s) => b[s].slice(0, count).map(value)),
    ),
  );
  const half = (side: (typeof sides)[number]) =>
    Array.from({ length: count }, (_, i) => {
      const index = side === "asks" ? count - 1 - i : i;
      const label = side === "asks" ? "Ask" : "Bid";
      const cells = books
        .map((b) => {
          const l = b[side][index];
          if (!l) return "<td>—</td>";
          const description = [
            names[b.exchange] +
              " · " +
              b.market +
              " · " +
              label +
              " " +
              (index + 1),
            "Price  $" + price(l.price),
            "Size  " + Number(l.size.toPrecision(7)),
            "Notional  $" + number.format(l.notional),
            "Cumulative  $" + number.format(l.cumulative),
            "Side share  " + percent(l.share) + (l.wall ? "  ◆ Wall" : ""),
          ].join("&#10;");
          const heat = Math.round(8 + 90 * Math.pow(value(l) / peak, 0.7));
          return `<td class="cell${l.wall ? " wall" : ""}" tabindex="0" data-tip="${description}" aria-label="${description}" style="--heat:${heat}%">${compact.format(value(l))}</td>`;
        })
        .join("");
      return `<tr class="${side}"><th scope="row">${label} ${index + 1}</th>${cells}</tr>`;
    }).join("");
  return `<thead><tr><th>Level</th>${books.map((b) => `<th title="${b.market}">${brand(b.exchange)}</th>`).join("")}</tr></thead>
 <tbody>${half("asks")}<tr class="mid"><th scope="row">Mid price</th>${books.map((b) => `<td>${price(b.mid)}</td>`).join("")}</tr>${half("bids")}</tbody>`;
}

export function comparison(books: Book[], band: number) {
  return `<thead><tr>${["Exchange", "Market", "Best bid", "Best ask", "Spread (bps)", "Mid Δ (bps)", "Bid depth", "Ask depth", "Imbalance"].map((l) => "<th>" + l + "</th>").join("")}</tr></thead><tbody>${books
    .map((b) => {
      const { bid, ask, imbalance } = b.bands[band];
      return `<tr><th scope="row">${brand(b.exchange)}</th><td>${b.market}</td><td class="bid">${price(b.bid)}</td><td class="ask">${price(b.ask)}</td><td>${b.spreadBps.toFixed(2)}</td><td>${signed(b.divergenceBps)}</td><td>$${compact.format(bid)}</td><td>$${compact.format(ask)}</td><td>${imbalance === null ? "—" : bar((1 + imbalance) / 2) + `<span class="${imbalance >= 0 ? "bid" : "ask"}">${signed(imbalance * 100)}%</span>`}</td></tr>`;
    })
    .join("")}</tbody>`;
}
