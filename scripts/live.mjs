import { execFileSync } from "node:child_process";
if (process.env.RUN_LIVE_TESTS !== "1") {
  console.error(
    "Public network checks disabled. Set RUN_LIVE_TESTS=1 to opt in.",
  );
  process.exit(1);
}
execFileSync("npm", ["run", "build"], { stdio: "inherit" });
const { snapshot, venues } = await import("../dist/index.js");
const s = await snapshot();
for (const v of venues) {
  const b = s.books.find((book) => book.exchange === v);
  const ok =
    b &&
    b.bid > 0 &&
    b.ask > b.bid &&
    b.bids.some((l) => l.wall) &&
    b.asks.some((l) => l.wall);
  console.log(v, ok ? "ok" : "failed");
  if (!ok) process.exitCode = 1;
}
