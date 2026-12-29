import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeAudio } from "../src/decode.ts";
import { audioFile, sine, type Format } from "./audio-files.ts";

const formats: Omit<Format, "sampleRate">[] = [
  { container: "wav", bits: 16 },
  { container: "wav", bits: 24 },
  { container: "wav", bits: 32 },
  { container: "wav", bits: 32, float: true },
  { container: "wav-extensible", bits: 24 },
  { container: "wav-extensible", bits: 32, float: true },
  { container: "aiff", bits: 16 },
  { container: "aiff", bits: 24 },
  { container: "aiff", bits: 32 },
  { container: "aifc", bits: 16, compression: "NONE" },
  { container: "aifc", bits: 16, compression: "sowt" },
  { container: "aifc", bits: 24, compression: "sowt" },
  { container: "aifc", bits: 32, compression: "sowt" },
  { container: "aifc", bits: 24, compression: "in24" },
  { container: "aifc", bits: 32, compression: "in32" },
  { container: "aifc", bits: 32, float: true, compression: "fl32" },
  { container: "aifc", bits: 32, float: true, compression: "FL32" },
];

for (const format of formats) {
  test(`decodes ${format.container} ${format.bits} bit ${format.compression ?? (format.float ? "float" : "integer")}`, () => {
    for (const sampleRate of [22050, 44100, 48000, 96000, 192000]) {
      for (const channelCount of [1, 2]) {
        const source = [sine(0.01, sampleRate, 0.9), sine(0.01, sampleRate, -0.25, 1000)].slice(0, channelCount);
        const audio = decodeAudio(audioFile(source, { ...format, sampleRate }));
        assert.equal(audio.sampleRate, sampleRate);
        assert.equal(audio.channels.length, channelCount);
        assert.equal(audio.totalFrames, source[0]!.length);
        audio.channels.forEach((channel, c) => {
          assert.equal(channel.length, source[c]!.length);
          channel.forEach((value, i) => assert.ok(Math.abs(value - source[c]![i]!) < 1 / 32000));
        });
      }
    }
  });
}

test("reads only as far as the limit and still reports the full length", () => {
  const audio = decodeAudio(audioFile([sine(2, 8000)], { container: "wav", bits: 16, sampleRate: 8000 }), 0.5);
  assert.equal(audio.channels[0]!.length, 4000);
  assert.equal(audio.totalFrames, 16000);
});

test("refuses other files with a sentence", () => {
  assert.throws(() => decodeAudio(new TextEncoder().encode("ID3 this is not a render file")), /not WAV or AIFF/);
});
