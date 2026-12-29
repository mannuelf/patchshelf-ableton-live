import assert from "node:assert/strict";
import { test } from "node:test";
import { desktopFor, ownAddress, type Run } from "../../shared/desktop.ts";
import { fileName } from "../../src/export.ts";

const SITE = "https://patchshelf.com";
const ADDRESS = "https://patchshelf.com/patches/abc/edit?from=live&x=1|2";

function fake(system: string, fail?: { code: unknown }) {
  const calls: unknown[] = [];
  const run: Run = async (...call) => {
    calls.push(call);
    if (fail) throw Object.assign(new Error("failed"), fail);
  };
  return { calls, desktop: desktopFor(system, SITE, run, "C:\\Windows") };
}

test("macOS opens an address and shows a file with /usr/bin/open", async () => {
  const { calls, desktop } = fake("darwin");
  await desktop.open(ADDRESS);
  await desktop.reveal("/Users/someone/exports/a b.mp3");
  assert.equal(desktop.revealLabel, "Show the MP3 in Finder");
  assert.deepEqual(calls, [
    ["/usr/bin/open", ["https://patchshelf.com/patches/abc/edit?from=live&x=1|2"], {}],
    ["/usr/bin/open", ["-R", "/Users/someone/exports/a b.mp3"], {}],
  ]);
});

test("Windows opens an address with & as one argument, without a shell", async () => {
  const { calls, desktop } = fake("win32");
  await desktop.open(ADDRESS);
  await desktop.reveal("C:\\Users\\someone\\Extensions Data\\a, b.mp3");
  assert.equal(desktop.revealLabel, "Show the MP3 in Explorer");
  assert.deepEqual(calls, [
    ["C:\\Windows\\System32\\rundll32.exe", ["url.dll,FileProtocolHandler", "https://patchshelf.com/patches/abc/edit?from=live&x=1|2"], {}],
    [
      "C:\\Windows\\explorer.exe",
      ['/select,"C:\\Users\\someone\\Extensions Data\\a, b.mp3"'],
      { windowsVerbatimArguments: true },
    ],
  ]);
});

test("exit code 1 of explorer is success, a program that does not start is not", async () => {
  await fake("win32", { code: 1 }).desktop.reveal("C:\\a.mp3");
  await assert.rejects(fake("win32", { code: "ENOENT" }).desktop.reveal("C:\\a.mp3"));
});

for (const system of ["darwin", "win32"]) {
  test(`${system} opens only https addresses of the site`, async () => {
    const { calls, desktop } = fake(system);
    for (const address of [
      "file:///etc/passwd",
      "javascript:alert(1)",
      "http://patchshelf.com/connect",
      "https://patchshelf.com.evil.example/connect",
      "https://evil.example/",
      "https://user@patchshelf.com/",
      "calc.exe",
    ]) {
      await assert.rejects(async () => desktop.open(address), address);
    }
    assert.deepEqual(calls, []);
  });
}

test("a clip name gives a file name that Windows accepts", () => {
  const now = new Date("2026-12-29T10:11:12.345Z");
  for (const name of ["CON", "NUL", "COM1.txt", "dot.", "space ", '<a>:"b"/\\|?*', "..", "", "x".repeat(300), "😀".repeat(100), "𝔸".repeat(100)]) {
    const file = fileName(name, now);
    assert.ok(file.endsWith(" 2026-12-29T10-11-12-345.mp3"), file);
    assert.doesNotMatch(file, /[<>:"/\\|?*\p{Cc}]|^(CON|PRN|AUX|NUL|COM\d|LPT\d) *(\.|$)/iu);
    assert.doesNotMatch(file, /^[ .]|[ .]$/);
    assert.ok(file.length <= 110, file);
    assert.ok(!/\p{Surrogate}/u.test(file), file);
  }
});

test("an address of the site with a user name or password is not the site", () => {
  for (const address of ["https://user@patchshelf.com/a.webp", "https://:secret@patchshelf.com/a.webp", "blob:https://patchshelf.com/1"]) {
    assert.equal(ownAddress(SITE, address), null, address);
  }
  assert.equal(ownAddress(SITE, "https://patchshelf.com/a.webp"), "https://patchshelf.com/a.webp");
});
