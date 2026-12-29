import { Buffer } from "node:buffer";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { setImmediate as nextTick } from "node:timers/promises";
import type { ExtensionContext } from "@ableton-extensions/sdk";
import { decodeAudio } from "./decode.ts";
import { UserError } from "./errors.ts";
import { fitLength, MAX_SECONDS } from "./length.ts";
import { encodeMp3, KBPS } from "./mp3.ts";
import { mp3SampleRate, resample } from "./resample.ts";
import type { Source, Step } from "./source.ts";

export interface Result {
  file: string;
  mp3: Uint8Array;
  kind: string;
  seconds: number;
  sampleRate: number;
  renderedRate: number;
  channelCount: number;
  notes: string[];
  timings: [string, number][];
}

export class Cancelled extends Error {}

export type Progress = (text: string, percent: number) => Promise<void>;

export function storageOf(context: ExtensionContext<"1.0.0">): string {
  const { storageDirectory } = context.environment;
  if (!storageDirectory) throw new UserError("Live gave this extension no storage folder, so the MP3 cannot be saved.");
  return storageDirectory;
}

export const withProgress = <T>(
  context: ExtensionContext<"1.0.0">,
  text: string,
  work: (update: Progress, signal: AbortSignal) => Promise<T>,
) => context.ui.withinProgressDialog(text, { progress: 0 }, work) as Promise<T>;

export async function runExport(context: ExtensionContext<"1.0.0">, source: Source): Promise<Result | undefined> {
  const storageDirectory = storageOf(context);
  return withProgress(context, "Exporting for PATCH SHELF…", async (update, signal) => {
    try {
      return await exportAudio(storageDirectory, source, update, signal);
    } catch (error) {
      if (!(error instanceof Cancelled)) throw error;
      console.log("The export was cancelled.");
      return undefined;
    }
  });
}

export async function exportAudio(storageDirectory: string, source: Source, update: Progress, signal: AbortSignal): Promise<Result> {
  const timings: [string, number][] = [];
  let percent = 0;
  const check = () => {
    if (signal.aborted) throw new Cancelled();
  };
  const measure = async <T>(label: string, work: () => T | Promise<T>): Promise<T> => {
    const started = Date.now();
    const value = await work();
    timings.push([label, Date.now() - started]);
    return value;
  };
  const step: Step = Object.assign(
    async <T>(label: string, work: () => T | Promise<T>): Promise<T> => {
      check();
      percent = Math.min(percent + 10, 60);
      await update(label, percent);
      await nextTick();
      return measure(label, work);
    },
    { always: measure },
  );

  const { path: renderPath, notes, capped } = await source.render(step);
  let audio;
  try {
    audio = await step("Read audio", async () => decodeAudio(await readFile(renderPath), MAX_SECONDS + 1));
  } finally {
    await unlink(renderPath).catch((error) => console.warn("The render file stays in the temp folder.", error));
  }
  const fitted = await step("Check length", () => fitLength(audio, source.isLoop));
  if (fitted.repeats > 1) notes.push(`The loop is repeated ${fitted.repeats} times to reach 10 seconds.`);
  if (fitted.cut) notes.push(`The sound is longer than ${MAX_SECONDS} seconds. It was cut there, with a short fade-out.`);
  if (capped && !fitted.cut) notes.push("The tempo changes in this range, so less than 120 seconds of it was rendered.");
  if (fitted.channels.every((channel) => channel.every((value) => Math.abs(value) < 1e-4))) {
    notes.push("The rendered sound is silent.");
  }
  const sampleRate = mp3SampleRate(fitted.sampleRate);
  const channels =
    sampleRate === fitted.sampleRate
      ? fitted.channels
      : await step("Change sample rate", () => resample(fitted.channels, fitted.sampleRate, sampleRate));
  const mp3 = await step("Encode MP3", () =>
    encodeMp3(channels, sampleRate, async (done) => {
      await update("Encode MP3", 60 + Math.round(done * 35));
      await nextTick();
      check();
    }),
  );
  const file = path.join(storageDirectory, "exports", fileName(source.name, new Date()));
  await step("Save", async () => {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, Buffer.from(mp3.buffer, mp3.byteOffset, mp3.byteLength));
  });
  console.log("Saved the MP3", KBPS, timings, notes);
  return {
    file,
    mp3,
    kind: source.kind,
    seconds: channels[0]!.length / sampleRate,
    sampleRate,
    renderedRate: audio.sampleRate,
    channelCount: channels.length,
    notes,
    timings,
  };
}

export function fileName(name: string, now: Date): string {
  const allowed = Array.from(name.replace(/[^\p{L}\p{M}\p{N} _-]+/gu, "").trim());
  const safe = allowed.slice(0, 40).join("").trim() || "clip";
  return `${safe} ${now.toISOString().slice(0, 23).replace(/[:.]/g, "-")}.mp3`;
}
