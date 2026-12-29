import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { decodeAudio } from "../src/decode.ts";
import { encodeMp3 } from "../src/mp3.ts";
import { mp3SampleRate, resample } from "../src/resample.ts";
import { sine } from "./audio-files.ts";

const directory = mkdtempSync(path.join(tmpdir(), "mp3-test-"));
after(() => rmSync(directory, { recursive: true, force: true }));

const decoder = { skip: process.platform !== "darwin" && "needs macOS afconvert" };

function decodeWithSystem(mp3: Uint8Array) {
  const input = path.join(directory, "in.mp3");
  const output = path.join(directory, "out.wav");
  writeFileSync(input, mp3);
  execFileSync("afconvert", ["-f", "WAVE", "-d", "LEF32", input, output]);
  return decodeAudio(readFileSync(output));
}

const rms = (samples: Float32Array) => {
  const middle = samples.subarray(4000, samples.length - 4000);
  return Math.sqrt(middle.reduce((sum, value) => sum + value * value, 0) / middle.length);
};

function assertSound(mp3: Uint8Array, sampleRate: number, seconds: number, amplitudes: number[]) {
  const decoded = decodeWithSystem(mp3);
  assert.equal(decoded.sampleRate, sampleRate);
  assert.equal(decoded.channels.length, amplitudes.length);
  assert.ok(Math.abs(decoded.totalFrames / sampleRate - seconds) < 0.1, `length ${decoded.totalFrames / sampleRate}`);
  decoded.channels.forEach((channel, i) => assert.ok(Math.abs(20 * Math.log10(rms(channel) / (amplitudes[i]! / Math.SQRT2))) < 0.5, `level ${rms(channel)}`));
  assert.ok(Math.abs(mp3.length - (seconds * 192_000) / 8) < 2000, `size ${mp3.length}`);
}

test("encodes stereo that another decoder reads with the right length and level", decoder, async () => {
  const progress: number[] = [];
  const mp3 = await encodeMp3([sine(12, 44100, 0.5), sine(12, 44100, 0.25, 1000)], 44100, async (done) => void progress.push(done));
  assertSound(mp3, 44100, 12, [0.5, 0.25]);
  assert.equal(progress.at(-1), 1);
});

test("encodes mono", decoder, async () => {
  assertSound(await encodeMp3([sine(10, 48000, 0.5)], 48000), 48000, 10, [0.5]);
});

for (const from of [8000, 22050, 88200, 96000, 192000]) {
  test(`converts ${from} Hz to a rate MP3 can hold at 192 kbit/s`, decoder, async () => {
    const to = mp3SampleRate(from);
    assert.ok([44100, 48000].includes(to));
    const channels = resample([sine(10, from, 0.5)], from, to);
    assertSound(await encodeMp3(channels, to), to, 10, [0.5]);
  });
}

test("clips samples above full scale instead of wrapping them", decoder, async () => {
  const decoded = decodeWithSystem(await encodeMp3([sine(1, 44100, 2)], 44100));
  assert.ok(rms(decoded.channels[0]!) > 0.8);
});
