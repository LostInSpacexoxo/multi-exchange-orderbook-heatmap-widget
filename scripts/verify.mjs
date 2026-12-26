import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const temp = mkdtempSync(join(tmpdir(), "depth-pack-"));
const name = "multi-exchange-orderbook-heatmap-widget";
try {
  const packed = execFileSync(
    "npm",
    ["pack", "--silent", "--ignore-scripts", "--pack-destination", temp],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n")
    .at(-1);
  assert.equal(packed, name + "-0.1.0.tgz");
  const tarball = join(temp, packed);
  const files = execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" })
    .trim()
    .split("\n");
  const expected = [
    "package.json",
    "README.md",
    "LICENSE",
    ...["adapters", "core", "params", "server", "cli", "index"].flatMap((x) => [
      "dist/" + x + ".js",
      "dist/" + x + ".d.ts",
    ]),
    "dist/widget.js",
    "dist/widget.css",
    "dist/widget.html",
    "dist/embed.html",
  ];
  assert.deepEqual(files.sort(), expected.map((f) => "package/" + f).sort());
  const unsafe =
    /-----BEGIN [A-Z ]*PRIVATE KEY|(?:api[_-]?(?:secret|key)|password|passphrase|private[_-]?key|token)\s*["']?\s*[:=]\s*["'][^"']+|(?:npm_|ghp_)[a-zA-Z0-9]{28,}|\/(?:home|workspace|Users)\/|[A-Z]:\\Users\\|https?:\/\/[^/\s]+:[^/\s]+@/i;
  for (const file of files) {
    const content = execFileSync("tar", ["-xOzf", tarball, file], {
      encoding: "utf8",
    });
    if (unsafe.test(content) || content.includes(process.cwd()))
      throw Error("Sensitive content or local path in " + file);
  }
  console.log("Checked", files.length, "packed files");
  writeFileSync(
    join(temp, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
  );
  const run = (cmd, args) =>
    execFileSync(cmd, args, { cwd: temp, encoding: "utf8" });
  run("npm", [
    "install",
    "--ignore-scripts",
    "--no-fund",
    "--no-audit",
    tarball,
  ]);
  const bin = join(temp, "node_modules", ".bin", name);
  assert.match(run(bin, ["--help"]), /snapshot[\s\S]*serve/);
  assert.equal(
    JSON.parse(run(bin, ["snapshot", "--demo", "--format", "json"])).books
      .length,
    10,
  );
  run(process.execPath, [
    "--input-type=module",
    "-e",
    `
 import {fixture, snapshot, createDepthServer} from '${name}'
 if(fixture().books.length!==10||typeof snapshot!=='function'||typeof createDepthServer!=='function')process.exit(1)
 `,
  ]);
  console.log(
    "Temporary installation, CLI help, fixture and ESM import passed",
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
