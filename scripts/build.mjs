import { build } from "esbuild-wasm";
import { copyFile, chmod } from "node:fs/promises";
await build({
  entryPoints: ["web/widget.ts"],
  outfile: "dist/widget.js",
  bundle: true,
  format: "iife",
  target: "es2020",
  loader: { ".css": "text" },
  minify: true,
});
await Promise.all([
  copyFile("web/widget.html", "dist/widget.html"),
  copyFile("web/widget.html", "dist/embed.html"),
  copyFile("web/widget.css", "dist/widget.css"),
  chmod("dist/cli.js", 0o755),
]);
