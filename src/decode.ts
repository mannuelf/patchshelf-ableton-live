import { UserError } from "./errors.ts";

export interface Audio {
  sampleRate: number;
  channels: Float32Array[];
  totalFrames: number;
}

interface Layout {
  sampleRate: number;
  channelCount: number;
  bits: number;
  float: boolean;
  littleEndian: boolean;
  offset: number;
  length: number;
}

const unsupported = (what: string) => new UserError(`The rendered audio file has ${what}, which this extension cannot read.`);

export function decodeAudio(bytes: Uint8Array, maxSeconds = Infinity): Audio {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = view.byteLength >= 12 ? fourCC(view, 0) + fourCC(view, 8) : "";
  if (tag === "RIFFWAVE") return readSamples(view, wavLayout(view), maxSeconds);
  if (tag === "FORMAIFF" || tag === "FORMAIFC") return readSamples(view, aiffLayout(view, tag === "FORMAIFC"), maxSeconds);
  throw unsupported("a format that is not WAV or AIFF");
}

function fourCC(view: DataView, at: number): string {
  return String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
}

function* chunks(view: DataView, littleEndian: boolean) {
  for (let at = 12; at + 8 <= view.byteLength; ) {
    const size = view.getUint32(at + 4, littleEndian);
    yield { id: fourCC(view, at), start: at + 8, size: Math.min(size, view.byteLength - at - 8) };
    at += 8 + size + (size % 2);
  }
}

function wavLayout(view: DataView): Layout {
  let format: Omit<Layout, "offset" | "length"> | undefined;
  let data: { start: number; size: number } | undefined;
  for (const chunk of chunks(view, true)) {
    if (chunk.id === "fmt ") {
      let code = view.getUint16(chunk.start, true);
      if (code === 0xfffe) code = view.getUint16(chunk.start + 24, true);
      if (code !== 1 && code !== 3) throw unsupported("a compressed sample format");
      format = {
        channelCount: view.getUint16(chunk.start + 2, true),
        sampleRate: view.getUint32(chunk.start + 4, true),
        bits: view.getUint16(chunk.start + 14, true),
        float: code === 3,
        littleEndian: true,
      };
    } else if (chunk.id === "data") {
      data = chunk;
    }
  }
  if (!format || !data) throw unsupported("no audio data");
  return { ...format, offset: data.start, length: data.size };
}

function aiffLayout(view: DataView, compressed: boolean): Layout {
  let format: Omit<Layout, "offset" | "length"> | undefined;
  let frames = 0;
  let data: { offset: number; length: number } | undefined;
  for (const chunk of chunks(view, false)) {
    if (chunk.id === "COMM") {
      const compression = compressed ? fourCC(view, chunk.start + 18) : "NONE";
      const float = compression.toLowerCase() === "fl32";
      if (!float && !["NONE", "twos", "sowt", "in24", "in32"].includes(compression)) {
        throw unsupported(`the compression "${compression}"`);
      }
      frames = view.getUint32(chunk.start + 2);
      format = {
        channelCount: view.getUint16(chunk.start),
        bits: view.getUint16(chunk.start + 6),
        sampleRate: Math.round(extended80(view, chunk.start + 8)),
        float,
        littleEndian: compression === "sowt",
      };
    } else if (chunk.id === "SSND") {
      const skip = view.getUint32(chunk.start);
      data = { offset: chunk.start + 8 + skip, length: chunk.size - 8 - skip };
    }
  }
  if (!format || !data) throw unsupported("no audio data");
  const declared = frames * format.channelCount * Math.ceil(format.bits / 8);
  return { ...format, offset: data.offset, length: Math.min(data.length, declared) };
}

function extended80(view: DataView, at: number): number {
  const exponent = view.getUint16(at) & 0x7fff;
  const mantissa = view.getUint32(at + 2) * 2 ** 32 + view.getUint32(at + 6);
  return mantissa * 2 ** (exponent - 16383 - 63);
}

function sampleReader(view: DataView, { bits, float, littleEndian }: Layout): (at: number) => number {
  if (float && bits === 32) return (at) => view.getFloat32(at, littleEndian);
  if (!float && bits === 16) return (at) => view.getInt16(at, littleEndian) / 0x8000;
  if (!float && bits === 32) return (at) => view.getInt32(at, littleEndian) / 0x80000000;
  if (!float && bits === 24) {
    const [high, middle, low] = littleEndian ? [2, 1, 0] : [0, 1, 2];
    return (at) => ((view.getInt8(at + high) << 16) | (view.getUint8(at + middle) << 8) | view.getUint8(at + low)) / 0x800000;
  }
  throw unsupported(`${bits} bit ${float ? "float" : "integer"} samples`);
}

function readSamples(view: DataView, layout: Layout, maxSeconds: number): Audio {
  const { channelCount, sampleRate, bits, offset, length } = layout;
  if (channelCount < 1 || channelCount > 2) throw unsupported(`${channelCount} channels`);
  if (!(sampleRate > 0)) throw unsupported("no sample rate");
  const read = sampleReader(view, layout);
  const bytesPerSample = bits / 8;
  const frameBytes = bytesPerSample * channelCount;
  const totalFrames = Math.floor(length / frameBytes);
  const frames = Math.min(totalFrames, Math.ceil(maxSeconds * sampleRate));
  const channels = Array.from({ length: channelCount }, (_, channel) => {
    const samples = new Float32Array(frames);
    for (let i = 0, at = offset + channel * bytesPerSample; i < frames; i++, at += frameBytes) samples[i] = read(at);
    return samples;
  });
  return { sampleRate, channels, totalFrames };
}
