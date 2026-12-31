import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const { version } = JSON.parse(readFileSync(path.join(here, "manifest.json"), "utf8")) as { version: string };
const INCLUDED = [
  "package.json",
  "tsconfig.json",
  "build.ts",
  "THIRD_PARTY_NOTICES.txt",
  "licenses",
  "src",
  "shared",
  "test/audio-files.ts",
  "test/decode.test.ts",
  "test/length.test.ts",
  "test/mp3.test.ts",
  "send/README.md",
  "send/BUILD.txt",
  "send/manifest.json",
  "send/package.json",
  "send/tsconfig.json",
  "send/notices.txt",
  "send/build.ts",
  "send/source.ts",
  "send/assets",
  "send/src",
  "send/test/export.test.ts",
  "send/test/fake-page.ts",
  "send/test/fake-site.ts",
  "send/test/local-page.test.ts",
  "send/test/patches.test.ts",
  "send/test/platform.test.ts",
  "send/test/site.test.ts",
  "send/test/windows.test.ts",
];
const SECRETS = /sk_(live|test)_[A-Za-z0-9]{8}|psa[dl]_[A-Za-z0-9_-]{20}|gh[pousr]_[A-Za-z0-9]{30}|AKIA[A-Z0-9]{16}|-----BEGIN [A-Z ]*PRIVATE KEY/;
const HOME_PATH = /(\/Users\/|\/home\/|[A-Za-z]:\\{1,2}Users\\{1,2})(?!someone\b)[\p{L}\p{N}._-]+/u;

const files = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.join(entry.parentPath, entry.name))
    : [];
const hash = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

const staging = mkdtempSync(path.join(tmpdir(), "patch-shelf-source-"));
try {
  for (const name of INCLUDED) {
    cpSync(path.join(root, name), path.join(staging, name), {
      recursive: true,
      filter: (file) => path.basename(file) !== ".DS_Store",
    });
  }
  cpSync(path.join(here, "BUILD.txt"), path.join(staging, "BUILD.txt"));
  mkdirSync(path.join(staging, "sdk"));

  const lock = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8")) as {
    packages: Record<string, { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }>;
  };
  for (const [key, entry] of Object.entries(lock.packages)) {
    if (key.includes("node_modules/@ableton-extensions/")) delete lock.packages[key];
    for (const wanted of [entry.dependencies, entry.devDependencies]) {
      for (const name of Object.keys(wanted ?? {})) if (name.startsWith("@ableton-extensions/")) delete wanted![name];
    }
  }
  const locked = `${JSON.stringify(lock, null, 2)}\n`;
  if (/"file:|ableton-extensions-(sdk|cli)/.test(locked)) throw new Error("The lockfile names a local file or an SDK archive");
  writeFileSync(path.join(staging, "package-lock.json"), locked);

  const sdk = new Set(
    [...files(path.join(root, "sdk")), ...files(path.join(root, "node_modules/@ableton-extensions"))]
      .filter((file) => !file.endsWith("package.json"))
      .map(hash),
  );
  const mine = [root, homedir(), userInfo().username];
  for (const file of files(staging)) {
    const name = path.relative(staging, file);
    if (name.startsWith("sdk") || name.endsWith(".tgz") || sdk.has(hash(file))) throw new Error(`SDK file in the source: ${name}`);
    const text = readFileSync(file, "utf8");
    if (SECRETS.test(text)) throw new Error(`Possible secret in the source: ${name}`);
    if (HOME_PATH.test(text) || mine.some((part) => part.length > 3 && text.includes(part))) {
      throw new Error(`Machine path or user name in the source: ${name}`);
    }
  }

  const zip = path.join(here, `PATCH-SHELF-${version}-source.zip`);
  rmSync(zip, { force: true });
  execFileSync("zip", ["-q", "-X", "-r", zip, "."], { cwd: staging });
  console.log(zip);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
