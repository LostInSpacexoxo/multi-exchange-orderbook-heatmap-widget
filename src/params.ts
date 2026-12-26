import { query, type Venue } from "./core.js";
export function parseQuery(params: URLSearchParams) {
  for (const k of params.keys()) {
    if (
      !["symbol", "exchanges", "bands"].includes(k) ||
      params.getAll(k).length !== 1
    )
      throw Error("Unsupported or duplicate parameter");
  }
  return query({
    symbol: params.get("symbol") ?? undefined,
    exchanges: params.get("exchanges")?.split(",") as Venue[] | undefined,
    bands: params.get("bands")?.split(",").map(Number),
  });
}
