import type { Venue } from "../src/core.js";

export const names: Record<Venue, string> = {
  binance: "Binance",
  bybit: "Bybit",
  okx: "OKX",
  coinbase: "Coinbase",
  kraken: "Kraken",
  bitget: "Bitget",
  kucoin: "KuCoin",
  gateio: "Gate.io",
  htx: "HTX",
  hyperliquid: "Hyperliquid",
};
const paths = {
  logo: "M2 5h12v3H2zM2 11h20v3H2zM2 17h8v3H2z",
  chevron: "M6 9l6 6 6-6",
  layers: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  pause: "M8 5v14M16 5v14",
  play: "M6 4l13 8-13 8z",
  refresh: "M21 5v6h-6M3 19v-6h6M4 8a9 9 0 0 1 17 3M3 13a9 9 0 0 0 17 3",
  sun: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M19 19l-1.5-1.5M5 19l1.5-1.5M19 5l-1.5 1.5",
  moon: "M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12z",
  expand: "M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6",
  collapse: "M9 3v6H3M21 9h-6V3M15 21v-6h6M3 15h6v6",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v5M12 7v.5",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  bars: "M4 6h16M4 12h11M4 18h6",
};
export function icon(name: keyof typeof paths) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${name === "logo" ? "currentColor" : "none"}" stroke="currentColor" stroke-width="${name === "pause" ? 3 : 1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
const marks = {
  binance:
    '<path fill="#f3bc18" d="M12 0l7 7-2.7 2.7L12 5.4 7.7 9.7 5 7zM12 24l-7-7 2.7-2.7 4.3 4.3 4.3-4.3L19 17zM0 12l3-3 3 3-3 3zM18 12l3-3 3 3-3 3zM8.8 12l3.2-3.2 3.2 3.2-3.2 3.2z"/>',
  bybit:
    '<rect width="24" height="24" rx="5" fill="#222630"/><path fill="#ffb629" d="M14 3h3v8h-3z"/><path fill="white" fill-rule="evenodd" d="M5 5h5a4 4 0 0 1 2 7 4 4 0 0 1-1 8H5zM8 8v3h2a1.5 1.5 0 0 0 0-3zM8 14v3h3a1.5 1.5 0 0 0 0-3z"/>',
  okx: '<path fill="currentColor" d="M1 1h7v7H1zM16 1h7v7h-7zM8.5 8.5h7v7h-7zM1 16h7v7H1zM16 16h7v7h-7z"/>',
  coinbase:
    '<circle cx="12" cy="12" r="12" fill="#2864ff"/><path stroke="white" stroke-width="4" fill="none" d="M18 10a6 6 0 1 0 0 4"/>',
  kraken:
    '<path fill="#9264ff" d="M1 12a11 11 0 0 1 22 0v7a2 2 0 0 1-4 0v-5a1 1 0 0 0-2 0v5a2 2 0 0 1-4 0v-5a1 1 0 0 0-2 0v5a2 2 0 0 1-4 0v-5a1 1 0 0 0-2 0v5a2 2 0 0 1-4 0z"/>',
  bitget:
    '<path fill="#12d9eb" d="M2 7h12L9 2h6l9 9H2zM22 17H10l5 5H9l-9-9h22z"/>',
  kucoin:
    '<path fill="none" stroke="#23cf9c" stroke-width="3" d="M2 3v18M2 12l10-10 4 4M2 12l10 10 10-10-4-4M7 12l9 9"/><circle fill="#23cf9c" cx="12" cy="12" r="2"/>',
  gateio:
    '<path stroke="#397bff" stroke-width="5" fill="none" d="M20 9a9 9 0 1 0 0 6h-8"/><path fill="#32d899" d="M12 9h11v6H12z"/>',
  htx: '<path fill="#3789ff" d="M12 0C14 9-4 13 9 23 6 15 23 11 12 0Z"/><path fill="#46cffd" d="M18 9c6 8 2 14-6 15-2-5 6-8 6-15"/>',
  hyperliquid:
    '<path fill="#54eac6" d="M1 12C1 5 7 1 11 6c2 4 3 4 6 1 8-5 9 16-1 11C10 10 12 21 6 20q-5-1-5-8"/>',
};
export function brand(v: Venue) {
  return `<span class="brand"><svg aria-hidden="true" viewBox="0 0 24 24">${marks[v]}</svg>${names[v]}</span>`;
}
