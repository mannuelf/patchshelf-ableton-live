import { Mp3Encoder } from "@breezystack/lamejs";

export const KBPS = 192;
const BLOCK = 1152 * 100;

export async function encodeMp3(
  channels: Float32Array[],
  sampleRate: number,
  onBlock: (done: number) => Promise<void> = async () => {},
): Promise<Uint8Array> {
  const encoder = new Mp3Encoder(channels.length, sampleRate, KBPS);
  const length = channels[0]!.length;
  const parts: Uint8Array[] = [];
  const pcm = channels.map(() => new Int16Array(BLOCK));

  for (let start = 0; start < length; start += BLOCK) {
    const count = Math.min(BLOCK, length - start);
    channels.forEach((samples, channel) => {
      const out = pcm[channel]!;
      for (let i = 0; i < count; i++) {
        out[i] = Math.max(-32768, Math.min(32767, Math.round(samples[start + i]! * 32768)));
      }
    });
    const [left, right] = pcm.map((block) => block.subarray(0, count));
    parts.push(new Uint8Array(encoder.encodeBuffer(left!, right)));
    await onBlock((start + count) / length);
  }
  parts.push(new Uint8Array(encoder.flush()));

  const mp3 = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    mp3.set(part, at);
    at += part.length;
  }
  return mp3;
}
