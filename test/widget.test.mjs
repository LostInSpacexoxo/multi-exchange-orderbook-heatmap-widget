import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { fixture } from "../dist/core.js";

const script = readFileSync("dist/widget.js", "utf8");
function setup(t) {
  const dom = new JSDOM("<div></div>", {
    runScripts: "outside-only",
    url: "https://example.org/",
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  window.eval(script);
  const el = window.document.querySelector("div");
  return {
    window,
    el,
    root: () => el.firstElementChild.shadowRoot,
    mount: (options) => window.OrderbookHeatmapWidget.mount(el, options),
  };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("standalone iframe loads the bundle and reads display options", () => {
  const html = readFileSync("dist/embed.html", "utf8");
  const dom = new JSDOM(
    html
      .replace('src="./widget.js"', "")
      .replace("</script>", () => script + "</script>"),
    {
      runScripts: "dangerously",
      url: "https://example.org/embed.html?demo=1&exchanges=htx&theme=light",
    },
  );
  const root =
    dom.window.document.getElementById("depth-atlas").firstElementChild
      .shadowRoot;
  assert.equal(root.querySelector("#panel").className, "light");
  assert.equal(root.querySelectorAll(".cell").length, 16);
  dom.window.close();
});

test("demo renders ten columns, walls, tooltips, cumulative ladder and band controls", (t) => {
  const { root, mount, el } = setup(t);
  const api = mount({ demo: true });
  const q = (s) => root().querySelector(s);
  assert.equal(q("#status").textContent, "Demo data");
  assert.equal(root().querySelectorAll("#matrix .wall").length, 20);
  assert.equal(root().querySelectorAll("#compare tbody tr").length, 10);
  const level = q(".cell").textContent;
  q(".cell").focus();
  assert.match(q("#tip").textContent, /Binance.*BTC\/USDT[\s\S]*Cumulative/);
  q("#mode button:last-child").click();
  assert.notEqual(q(".cell").textContent, level);
  q("#band button").click();
  assert.match(q("#stats").textContent, /±10 bps/);
  q("#theme").click();
  assert.equal(q("#panel").className, "light");
  q("#chooser input").click();
  assert.equal(root().querySelectorAll("#matrix .brand").length, 9);
  q("#pause").click();
  assert.equal(q("#status").textContent, "Demo paused");
  q("#expand").click();
  assert.ok(q("#heat").classList.contains("expanded"));
  const next = mount({ demo: true, exchanges: ["bybit"] });
  assert.equal(el.children.length, 1);
  api.destroy();
  assert.equal(q("#chooser input:checked").disabled, true);
  next.destroy();
  assert.equal(el.children.length, 0);
});
test("polling encodes filters, drops stale responses and never injects remote HTML", async (t) => {
  const { window, mount, root } = setup(t);
  const calls = [];
  window.fetch = (url, options) =>
    new Promise((resolve) => calls.push({ url, options, resolve }));
  const api = mount({
    endpoint: "https://public.example.org/api/depth",
    exchanges: ["binance", "bybit"],
    bands: [35, 15],
  });
  const q = (s) => root().querySelector(s);
  assert.equal(
    calls[0].url,
    "https://public.example.org/api/depth?symbol=BTC%2FUSDT&exchanges=binance%2Cbybit&bands=15%2C35",
  );
  assert.equal(calls[0].options.credentials, "omit");
  const pair = q("#pair");
  pair.value = "ETH/USDT";
  pair.dispatchEvent(new window.Event("change"));
  assert.ok(calls[0].options.signal.aborted);
  const data = fixture({ symbol: "ETH/USDT", exchanges: ["bybit"] });
  data.demo = false;
  data.books[0].market = "<img>";
  calls[1].resolve({ ok: true, json: async () => data });
  await tick();
  calls[0].resolve({ ok: false });
  await tick();
  assert.equal(q("#status").textContent, "Live");
  assert.match(q("#warning").textContent, /Binance/);
  assert.equal(q("img"), null);
  assert.match(q("#compare").textContent, /ETH\/USDT/);
  const next = api.refresh();
  calls[2].resolve({ ok: false });
  await next;
  assert.equal(q("#status").textContent, "Stale");
  api.destroy();
});
test("offline fallback is explicit and options reject credentials", async (t) => {
  const { window, mount, root } = setup(t);
  assert.throws(() => mount({ apiKey: "", demo: true }));
  assert.throws(() =>
    mount({ endpoint: "https://example.org/api?key=", demo: true }),
  );
  assert.throws(() => mount({ endpoint: "https://example.org/api?key=" }));
  window.fetch = async () => {
    throw Error();
  };
  const api = mount({});
  await tick();
  assert.equal(root().querySelector("#status").textContent, "Demo data");
  assert.match(
    root().querySelector("#warning").textContent,
    /Feed unavailable/,
  );
  api.destroy();
});
test("polling waits for each read and stops on pause, unmount and remount", async (t) => {
  const { window, mount, root } = setup(t);
  const timers = new Map();
  let i = 0;
  window.setTimeout = (fn, ms) => {
    timers.set(++i, { fn, ms });
    return i;
  };
  window.clearTimeout = (id) => timers.delete(id);
  const calls = [];
  window.fetch = (url, options) =>
    new Promise((resolve) => calls.push({ options, resolve }));
  const first = mount({ intervalMs: 1500 });
  const intervals = () => Array.from(timers.values()).map((t) => t.ms);
  assert.deepEqual(intervals(), [12000]);
  calls[0].resolve({ ok: true, json: async () => fixture() });
  await tick();
  assert.deepEqual(intervals(), [1500]);
  timers.values().next().value.fn();
  assert.equal(calls.length, 2);
  const pause = root().getElementById("pause");
  pause.click();
  assert.equal(calls[1].options.signal.aborted, true);
  calls[1].resolve({ ok: false });
  await tick();
  assert.deepEqual(intervals(), []);
  pause.click();
  assert.equal(calls.length, 3);
  const second = mount({ demo: true });
  assert.ok(calls[2].options.signal.aborted);
  calls[2].resolve({ ok: false });
  await tick();
  first.destroy();
  assert.deepEqual(intervals(), [5000]);
  second.destroy();
  assert.deepEqual(intervals(), []);
});
