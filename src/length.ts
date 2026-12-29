import type { Audio } from "./decode.ts";
import { UserError } from "./errors.ts";

export const MIN_SECONDS = 10;
export const MAX_SECONDS = 120;
export const FADE_SECONDS = 0.05;
const TOLERANCE_SECONDS = 0.001;
const RENDER_SECONDS = MAX_SECONDS + 1;

export function renderEnd(start: number, end: number, tempo: number): { end: number; capped: boolean } {
  const limit = start + (RENDER_SECONDS * tempo) / 60;
  return tempo > 0 && end > limit ? { end: limit, capped: true } : { end, capped: false };
}

export interface Fitted {
  sampleRate: number;
  channels: Float32Array[];
  repeats: number;
  cut: boolean;
}

export function fitLength({ sampleRate, channels, totalFrames }: Audio, isLoop: boolean): Fitted {
  if (totalFrames === 0) throw new UserError("The rendered sound is empty.");
  const minFrames = Math.floor((MIN_SECONDS - TOLERANCE_SECONDS) * sampleRate);
  const maxFrames = MAX_SECONDS * sampleRate;

  if (totalFrames > maxFrames) {
    const cut = totalFrames > maxFrames + TOLERANCE_SECONDS * sampleRate;
    const trimmed = channels.map((samples) => samples.slice(0, maxFrames));
    if (cut) trimmed.forEach((samples) => fadeOut(samples, sampleRate));
    return { sampleRate, channels: trimmed, repeats: 1, cut };
  }
  if (totalFrames >= minFrames) return { sampleRate, channels, repeats: 1, cut: false };
  if (!isLoop) {
    throw new UserError(
      `This sound is ${(totalFrames / sampleRate).toFixed(1)} seconds long and is not a loop. A sound that is not a loop must be at least ${MIN_SECONDS} seconds long.`,
    );
  }

  const repeats = Math.ceil(minFrames / totalFrames);
  const repeated = channels.map((samples) => {
    const out = new Float32Array(totalFrames * repeats);
    for (let i = 0; i < repeats; i++) out.set(samples, i * totalFrames);
    return out;
  });
  return { sampleRate, channels: repeated, repeats, cut: false };
}

function fadeOut(samples: Float32Array, sampleRate: number): void {
  const fade = Math.min(samples.length, Math.round(FADE_SECONDS * sampleRate));
  const start = samples.length - fade;
  for (let i = 0; i < fade; i++) samples[start + i]! *= (fade - 1 - i) / fade;
}
