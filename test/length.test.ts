import assert from "node:assert/strict";
import { test } from "node:test";
import { fitLength } from "../src/length.ts";

const audio = (frames: number, value = 1) => ({
  sampleRate: 1000,
  totalFrames: frames,
  channels: [new Float32Array(Math.min(frames, 121_000)).fill(value)],
});

test("a short loop repeats as whole loops until it is at least 10 seconds", () => {
  const input = audio(3000);
  input.channels[0]![0] = 0.5;
  const fitted = fitLength(input, true);
  assert.equal(fitted.repeats, 4);
  assert.equal(fitted.channels[0]!.length, 12_000);
  assert.deepEqual([0, 3000, 6000, 9000].map((i) => fitted.channels[0]![i]), [0.5, 0.5, 0.5, 0.5]);
});

test("a loop that fits exactly is not repeated once too often", () => {
  assert.equal(fitLength(audio(2000), true).channels[0]!.length, 10_000);
  assert.equal(fitLength(audio(10_000), true).repeats, 1);
});

test("a short sound that is not a loop is refused, and 10 seconds is accepted", () => {
  assert.throws(() => fitLength(audio(9900), false), /9\.9 seconds long and is not a loop/);
  assert.equal(fitLength(audio(10_000), false).channels[0]!.length, 10_000);
  assert.throws(() => fitLength(audio(0), true), /empty/);
});

test("a long sound is cut at 120 seconds with a fade-out", () => {
  const fitted = fitLength(audio(200_000), false);
  const samples = fitted.channels[0]!;
  assert.equal(fitted.cut, true);
  assert.equal(samples.length, 120_000);
  assert.equal(samples[119_900], 1);
  assert.ok(samples[119_975]! > 0.4 && samples[119_975]! < 0.6);
  assert.equal(samples.at(-1), 0);
});

test("120 seconds is not cut or faded", () => {
  const fitted = fitLength(audio(120_000), false);
  assert.equal(fitted.cut, false);
  assert.equal(fitted.channels[0]!.at(-1), 1);
});
