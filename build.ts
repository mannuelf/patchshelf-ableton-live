import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

const manifest = JSON.parse(readFileSync("manifest.json", "utf8")) as { entry: string };
const production = process.argv.includes("--production");

await esbuild.build({
  entryPoints: ["src/extension.ts"],
  outfile: manifest.entry,
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node24",
  minify: production,
  sourcemap: !production,
  sourcesContent: false,
  logLevel: "info",
  banner: {
    js: "/* Contains @breezystack/lamejs (LGPL-3.0), a JavaScript port of LAME. See THIRD_PARTY_NOTICES.txt. */",
  },
});
