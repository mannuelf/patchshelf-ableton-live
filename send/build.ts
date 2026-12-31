import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const local = process.argv.includes("--local");
const site = local ? "http://localhost:3086" : "https://patchshelf.com";
const manifest = JSON.parse(readFileSync(path.join(here, "manifest.json"), "utf8")) as { name: string; version: string; entry: string };
if (local) manifest.name += " LOCAL TEST";
const out = path.join(here, "build", local ? "local" : "live");

rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, "licenses"), { recursive: true });
writeFileSync(path.join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
cpSync(path.join(root, "licenses"), path.join(out, "licenses"), { recursive: true });
cpSync(path.join(root, "node_modules/uqr/LICENSE"), path.join(out, "licenses/uqr-MIT.txt"));
writeFileSync(
  path.join(out, "THIRD_PARTY_NOTICES.txt"),
  readFileSync(path.join(root, "THIRD_PARTY_NOTICES.txt"), "utf8") + readFileSync(path.join(here, "notices.txt"), "utf8"),
);

const library = path.join(path.dirname(manifest.entry), "lamejs.mjs");
mkdirSync(path.dirname(path.join(out, library)), { recursive: true });
copyFileSync(path.join(root, "node_modules/@breezystack/lamejs/dist/lamejs.js"), path.join(out, library));

await esbuild.build({
  entryPoints: [path.join(here, "src/extension.ts")],
  outfile: path.join(out, manifest.entry),
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node24",
  minify: true,
  loader: { ".html": "text", ".css": "text", ".png": "dataurl" },
  define: { SITE: JSON.stringify(site), LOCAL_TEST: String(local), VERSION: JSON.stringify(manifest.version) },
  plugins: [
    {
      name: "replaceable-lamejs",
      setup: (build) => {
        build.onResolve({ filter: /^@breezystack\/lamejs$/ }, () => ({ path: "./lamejs.mjs", external: true }));
      },
    },
  ],
  logLevel: "info",
  banner: { js: "/* Uses @breezystack/lamejs (LGPL-3.0), loaded from lamejs.mjs beside this file. See THIRD_PARTY_NOTICES.txt. */" },
});

if (process.argv.includes("--package")) {
  const file = path.join(here, `${manifest.name.replaceAll(" ", "-")}-${manifest.version}.ablx`);
  execFileSync(
    path.join(root, "node_modules/.bin/ableton-extensions-cli"),
    ["package", out, "-o", file, "-i", library, "-i", "THIRD_PARTY_NOTICES.txt", "-i", "licenses"],
    { stdio: "inherit", cwd: out },
  );
  console.log(file);
}
