import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { sentenceFor } from "../../src/errors.ts";
import { Cancelled, exportAudio } from "../../src/export.ts";
import { renderEnd } from "../../src/length.ts";
import type { Source } from "../../src/source.ts";
import { audioFile, sine } from "../../test/audio-files.ts";

function setup(t: TestContext, bytes?: Uint8Array, rendered: { capped?: boolean } = {}) {
  const directory = mkdtempSync(path.join(tmpdir(), "export-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const lines: string[] = [];
  for (const method of ["log", "warn", "error"] as const) t.mock.method(console, method, (...line: unknown[]) => lines.push(JSON.stringify(line)));
  const file = path.join(directory, "render.aif");
  const abort = new AbortController();
  const source = (afterRender = () => {}): Source => ({
    kind: "test",
    name: "Secret Song",
    isLoop: true,
    async render() {
      writeFileSync(file, bytes ?? audioFile([sine(11, 44100)], { container: "aiff", bits: 16, sampleRate: 44100 }));
      afterRender();
      return { path: file, notes: [], ...rendered };
    },
  });
  const run = (afterRender?: () => void) => exportAudio(path.join(directory, "storage"), source(afterRender), async () => {}, abort.signal);
  return { directory, file, abort, lines, run };
}

test("a cancel between the render and the read deletes the render file", async (t) => {
  const context = setup(t);
  await assert.rejects(context.run(() => context.abort.abort()), Cancelled);
  assert.equal(existsSync(context.file), false);
});

test("a render file that cannot be read is deleted", async (t) => {
  const context = setup(t, new Uint8Array(100));
  await assert.rejects(context.run());
  assert.equal(existsSync(context.file), false);
});

test("a successful export writes no clip name and no path to the log", async (t) => {
  const context = setup(t);
  await context.run();
  assert.equal(readdirSync(path.join(context.directory, "storage", "exports")).length, 1);
  assert.doesNotMatch(context.lines.join("\n"), /Secret Song|\.mp3|export-/);
});

test("a capped range that gives a short sound says why", async (t) => {
  const context = setup(t, undefined, { capped: true });
  assert.match((await context.run()).notes.join(), /tempo changes/);
});

test("only 121 seconds of a long range are rendered", () => {
  assert.deepEqual(renderEnd(8, 8 + 7200, 120), { end: 250, capped: true });
  assert.deepEqual(renderEnd(8, 208, 120), { end: 208, capped: false });
});

test("a system error never reaches the window", async (t) => {
  const context = setup(t);
  writeFileSync(path.join(context.directory, "storage"), "a file, not a folder");
  const failure = await context.run().then(() => assert.fail("no failure"), (error: unknown) => error);
  assert.match(String(failure), /ENOTDIR|EEXIST|ENOENT/);
  assert.equal(sentenceFor(failure), "The export failed. Live's log has the details.");
});
