import {
  analyze,
  fixture,
  onlyKeys,
  query,
  summarize,
  venues,
  type Options,
  type Query,
  type Snapshot,
  type Level,
} from "../src/core.js";
import { parseQuery } from "../src/params.js";
import { icon, brand, names } from "./icons.js";
import { comparison, matrix, stats } from "./view.js";
import css from "./widget.css";

interface WidgetOptions extends Options {
  endpoint?: string;
  demo?: boolean;
  theme?: "light" | "dark";
  intervalMs?: number;
}

// Recompute display values from numeric levels. Never render remote markup or errors.
function decode(data: Snapshot, q: Query) {
  if (
    data.symbol !== q.symbol ||
    typeof data.demo !== "boolean" ||
    !Array.isArray(data.books) ||
    data.books.length > 10
  )
    throw Error();
  const rows = (side: Level[]) => {
    if (side.length > 1000) throw Error();
    return side.map((l) => [l.price, l.size]);
  };
  const books = q.exchanges.flatMap((v) => {
    const raw = data.books.find((b) => b.exchange === v);
    return raw
      ? [analyze(v, q, { bids: rows(raw.bids), asks: rows(raw.asks) })]
      : [];
  });
  if (!books.length) throw Error();
  return {
    ...summarize(q, books, data.demo),
    asOf: new Date(data.asOf).toISOString(),
  };
}
const button = (id: string, label: string, name: Parameters<typeof icon>[0]) =>
  `<button id="${id}" title="${label}" aria-label="${label}">${icon(name)}</button>`;
const instances = new WeakMap<HTMLElement, () => void>();
function mount(el: HTMLElement, options: WidgetOptions = {}) {
  onlyKeys(options, [
    "endpoint",
    "symbol",
    "exchanges",
    "theme",
    "demo",
    "intervalMs",
    "bands",
  ]);
  const {
    symbol,
    exchanges,
    bands,
    endpoint = "/api/depth",
    demo = false,
    theme = "dark",
    intervalMs = 5000,
  } = options;
  const q = query({ symbol, exchanges, bands });
  if (
    !["light", "dark"].includes(theme) ||
    typeof demo !== "boolean" ||
    !Number.isInteger(intervalMs) ||
    intervalMs < 1000
  )
    throw Error("Invalid display options");
  let url: URL | undefined;
  if (!demo || options.endpoint !== undefined) {
    try {
      url = new URL(endpoint, location.href);
    } catch {
      throw Error("Invalid endpoint");
    }
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw Error("Expected a public HTTP(S) endpoint without parameters");
  }
  if (demo) url = undefined;
  instances.get(el)?.();
  const host = document.createElement("div");
  el.append(host);
  const root = host.attachShadow({ mode: "open" });
  const get = <T extends HTMLElement = HTMLElement>(id: string) =>
    root.getElementById(id) as T;
  let band = Math.max(0, q.bands.indexOf(25));
  let cumulative = false,
    paused = false,
    closed = false,
    expanded = false,
    stale = false;
  let current: Snapshot | undefined;
  let timer: number | undefined, request: AbortController | undefined;
  const symbols = [...new Set(["BTC/USDT", "ETH/USDT", "SOL/USDT", q.symbol])];
  root.innerHTML = `<style>${css}</style>
 <main id="panel" class="${theme}">
 <header>
 <h1><i>${icon("logo")}</i>Depth Atlas</h1><span class="subtitle">Order book heatmap</span>
 <div class="space"></div><span id="status" role="status">Loading</span><time id="clock"></time>
 <div class="buttons">${button("pause", "Pause updates", "pause")}${button("refresh", "Refresh", "refresh")}${button("theme", "Toggle theme", "sun")}</div>
 </header>
 <article>
 <div class="toolbar">
 <label class="picker pair"><b id="coin"></b><select aria-label="Market" id="pair">${symbols.map((s) => "<option>" + s + "</option>").join("")}</select>${icon("chevron")}</label>
 <details id="chooser"><summary>${icon("layers")}<span id="selected"></span>${icon("chevron")}</summary>
 <div class="menu">${venues.map((v) => `<label><input type="checkbox" value="${v}">${brand(v)}</label>`).join("")}</div></details>
 <div class="space"></div>
 <div class="bands"><span>Depth band</span><div class="toggle" id="band">${q.bands.map((n) => "<button>±" + n + " bps</button>").join("")}</div></div>
 </div>
 <div id="warning" role="alert"></div>
 <div id="content" hidden>
 <section id="stats"></section>
 <section id="heat">
 <div class="head"><h2>Depth heatmap</h2><button class="info" aria-label="How to read the heatmap" data-tip="Rows show levels from each venue’s best price outward. Color measures quote value across all visible cells. A diamond marks the largest individual level on each full side.">${icon("info")}</button>
 <div class="space"></div>
 <div class="toggle" id="mode"><button>${icon("grid")}Level</button><button>${icon("bars")}Cumulative</button></div>
 <label class="picker"><select aria-label="Levels per side" id="count">${[5, 8, 10, 15, 20].map((n) => `<option value="${n}" ${n === 8 ? "selected" : ""}>${n} levels</option>`).join("")}</select>${icon("chevron")}</label>
 ${button("expand", "Expand heatmap", "expand")}</div>
 <div class="scroll"><table id="matrix" aria-label="Depth heatmap"></table></div>
 <footer><span>Low</span><i class="scale"></i><span>High</span><span class="key">◆</span> Liquidity wall<div class="space"></div><span>Notional (USD equiv.)</span></footer>
 </section>
 <section><div class="head"><h2>Exchange comparison</h2><div class="space"></div><span id="comparison-band"></span></div>
 <div class="scroll"><table id="compare" aria-label="Exchange comparison"></table></div></section>
 </div></article><aside id="tip" hidden></aside></main>`;
  const panel = get("panel"),
    pair = get<HTMLSelectElement>("pair"),
    chooser = get<HTMLDetailsElement>("chooser");
  const count = get<HTMLSelectElement>("count"),
    tip = get("tip");
  const checks = Array.from(chooser.querySelectorAll("input"));
  pair.value = q.symbol;
  const updateControls = () => {
    const base = q.symbol.split("/")[0];
    get("coin").textContent =
      base === "BTC" ? "₿" : base === "ETH" ? "♦" : base[0];
    get("coin").className = base;
    get("selected").textContent =
      q.exchanges.length + " exchange" + (q.exchanges.length === 1 ? "" : "s");
    checks.forEach((c, i) => {
      c.checked = q.exchanges.includes(venues[i]);
      c.disabled = c.checked && q.exchanges.length === 1;
    });
    get("theme").innerHTML = icon(
      panel.classList.contains("dark") ? "sun" : "moon",
    );
  };
  const mark = (id: string, index: number) =>
    get(id)
      .querySelectorAll("button")
      .forEach((b, i) => b.setAttribute("aria-pressed", String(i === index)));
  function draw() {
    mark("band", band);
    mark("mode", Number(cumulative));
    get("content").hidden = !current;
    if (!current) return;
    const { books } = current;
    get("stats").innerHTML = stats(current, band);
    get("comparison-band").textContent =
      "Depth within ±" + q.bands[band] + " bps";
    get("compare").innerHTML = comparison(books, band);
    const table = get("matrix");
    table.style.setProperty("--columns", String(books.length));
    const focused = Array.from(table.querySelectorAll("td")).findIndex(
      (td) => td === root.activeElement,
    );
    table.innerHTML = matrix(books, Number(count.value), cumulative);
    tip.hidden = true;
    if (focused >= 0)
      table.querySelectorAll("td")[focused]?.focus({ preventScroll: true });
  }
  function status() {
    const state = paused
      ? "Paused"
      : stale
        ? "Stale"
        : current?.demo
          ? "Demo data"
          : current
            ? "Live"
            : "Offline";
    get("status").textContent = paused && current?.demo ? "Demo paused" : state;
    get("status").classList.toggle("live", state === "Live");
    get("clock").textContent = current
      ? current.asOf.slice(11, 19) + " UTC"
      : "";
  }
  async function refresh() {
    clearTimeout(timer);
    request?.abort();
    const controller = (request = new AbortController());
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    let warning = "";
    try {
      if (url) {
        url.search = new URLSearchParams({
          symbol: q.symbol,
          exchanges: q.exchanges.join(","),
          bands: q.bands.join(","),
        }).toString();
        const res = await fetch(url.href, {
          signal: controller.signal,
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
        });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (controller !== request || closed) return;
        current = decode(data, q);
      } else current = fixture(q);
      stale = false;
      if (current.unavailable.length)
        warning =
          "Unavailable: " + current.unavailable.map((v) => names[v]).join(", ");
    } catch {
      if (controller !== request || closed) return;
      stale = !!current && !current.demo;
      if (stale) warning = "Update failed. Showing the last snapshot.";
      else {
        try {
          current = fixture(q);
          warning = "Feed unavailable. Showing demo data.";
        } catch {
          current = undefined;
          warning = "No data available for this market.";
        }
      }
    } finally {
      clearTimeout(timeout);
    }
    get("warning").textContent = warning;
    status();
    draw();
    if (!paused && !closed) timer = window.setTimeout(refresh, intervalMs);
  }
  function change() {
    current = undefined;
    stale = false;
    get("status").textContent = "Loading";
    get("status").classList.remove("live");
    get("warning").textContent = "";
    get("clock").textContent = "";
    updateControls();
    draw();
    void refresh();
  }
  pair.onchange = () => {
    q.symbol = pair.value;
    change();
  };
  chooser.onchange = () => {
    q.exchanges = venues.filter((_, i) => checks[i].checked);
    change();
  };
  panel.addEventListener("click", (e) => {
    if (!chooser.contains(e.target as Node)) chooser.open = false;
  });
  get("theme").onclick = () => {
    panel.className = panel.classList.contains("dark") ? "light" : "dark";
    updateControls();
  };
  get("pause").onclick = () => {
    paused = !paused;
    const btn = get("pause");
    btn.innerHTML = icon(paused ? "play" : "pause");
    btn.title = paused ? "Resume updates" : "Pause updates";
    btn.setAttribute("aria-label", btn.title);
    if (paused) {
      clearTimeout(timer);
      request?.abort();
      request = undefined;
      status();
    } else void refresh();
  };
  get("refresh").onclick = refresh;
  count.onchange = draw;
  get("band")
    .querySelectorAll("button")
    .forEach(
      (b, i) =>
        (b.onclick = () => {
          band = i;
          draw();
        }),
    );
  get("mode")
    .querySelectorAll("button")
    .forEach(
      (b, i) =>
        (b.onclick = () => {
          cumulative = i === 1;
          draw();
        }),
    );
  function expand() {
    expanded = !expanded;
    get("heat").classList.toggle("expanded", expanded);
    get("expand").innerHTML = icon(expanded ? "collapse" : "expand");
    get("expand").title = expanded ? "Collapse heatmap" : "Expand heatmap";
    get("expand").setAttribute("aria-label", get("expand").title);
  }
  get("expand").onclick = expand;
  panel.onkeydown = (e) => {
    if (e.key === "Escape") {
      chooser.open = false;
      tip.hidden = true;
      if (expanded) expand();
    }
  };
  function tooltip(e: Event) {
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
    if (!cell) return;
    const box = cell.getBoundingClientRect();
    tip.textContent = cell.dataset.tip!;
    tip.hidden = false;
    tip.style.left =
      Math.max(4, Math.min(box.left, innerWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top =
      (box.bottom + tip.offsetHeight + 8 < innerHeight
        ? box.bottom + 6
        : Math.max(4, box.top - tip.offsetHeight - 6)) + "px";
  }
  panel.onmouseover = tooltip;
  panel.addEventListener("focusin", tooltip);
  panel.onmouseout = () => (tip.hidden = true);
  panel.addEventListener("focusout", () => (tip.hidden = true));
  function destroy() {
    closed = true;
    request?.abort();
    clearTimeout(timer);
    host.remove();
    if (instances.get(el) === destroy) instances.delete(el);
  }
  instances.set(el, destroy);
  change();
  return {
    destroy,
    refresh: () => {
      if (!closed) return refresh();
    },
  };
}

Object.assign(window, { OrderbookHeatmapWidget: { mount } });
if (document.currentScript?.hasAttribute("data-widget-page")) {
  const el = document.getElementById("depth-atlas")!;
  try {
    const params = new URLSearchParams(location.search);
    const theme = params.get("theme") === "light" ? "light" : "dark";
    const demo = params.get("demo") === "1" || location.protocol === "file:";
    params.delete("theme");
    params.delete("demo");
    mount(el, { ...parseQuery(params), demo, theme });
  } catch {
    el.textContent = "Invalid widget parameters.";
  }
}
