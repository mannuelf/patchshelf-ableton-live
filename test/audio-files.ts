import { Buffer } from "node:buffer";

export interface Format {
  container: "wav" | "wav-extensible" | "aiff" | "aifc";
  bits: 16 | 24 | 32;
  float?: boolean;
  compression?: string;
  sampleRate: number;
}

export function sine(seconds: number, sampleRate: number, amplitude = 0.5, frequency = 440): Float32Array {
  return Float32Array.from({ length: Math.round(seconds * sampleRate) }, (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / sampleRate));
}

function sampleBytes(channels: Float32Array[], { bits, float }: Format, littleEndian: boolean): Buffer {
  const bytes = bits / 8;
  const frames = channels[0]!.length;
  const out = Buffer.alloc(frames * channels.length * bytes);
  let at = 0;
  for (let i = 0; i < frames; i++) {
    for (const channel of channels) {
      const value = channel[i]!;
      if (float) {
        if (littleEndian) out.writeFloatLE(value, at);
        else out.writeFloatBE(value, at);
      } else {
        const scale = 2 ** (bits - 1);
        const integer = Math.max(-scale, Math.min(scale - 1, Math.round(value * scale)));
        if (littleEndian) out.writeIntLE(integer, at, bytes);
        else out.writeIntBE(integer, at, bytes);
      }
      at += bytes;
    }
  }
  return out;
}

function chunk(id: string, body: Buffer, littleEndian: boolean): Buffer {
  const header = Buffer.alloc(8);
  header.write(id, "latin1");
  if (littleEndian) header.writeUInt32LE(body.length, 4);
  else header.writeUInt32BE(body.length, 4);
  return Buffer.concat([header, body, Buffer.alloc(body.length % 2)]);
}

function wav(channels: Float32Array[], format: Format): Buffer {
  const extensible = format.container === "wav-extensible";
  const code = format.float ? 3 : 1;
  const fmt = Buffer.alloc(extensible ? 40 : 16);
  const frameBytes = (format.bits / 8) * channels.length;
  fmt.writeUInt16LE(extensible ? 0xfffe : code, 0);
  fmt.writeUInt16LE(channels.length, 2);
  fmt.writeUInt32LE(format.sampleRate, 4);
  fmt.writeUInt32LE(format.sampleRate * frameBytes, 8);
  fmt.writeUInt16LE(frameBytes, 12);
  fmt.writeUInt16LE(format.bits, 14);
  if (extensible) {
    fmt.writeUInt16LE(22, 16);
    fmt.writeUInt16LE(code, 24);
  }
  return chunk(
    "RIFF",
    Buffer.concat([
      Buffer.from("WAVE"),
      chunk("JUNK", Buffer.alloc(3), true),
      chunk("fmt ", fmt, true),
      chunk("data", sampleBytes(channels, format, true), true),
    ]),
    true,
  );
}

function aiff(channels: Float32Array[], format: Format): Buffer {
  const compressed = format.container === "aifc";
  const comm = Buffer.alloc(compressed ? 24 : 18);
  comm.writeUInt16BE(channels.length, 0);
  comm.writeUInt32BE(channels[0]!.length, 2);
  comm.writeUInt16BE(format.bits, 6);
  const exponent = Math.floor(Math.log2(format.sampleRate));
  comm.writeUInt16BE(16383 + exponent, 8);
  comm.writeBigUInt64BE(BigInt(format.sampleRate) << BigInt(63 - exponent), 10);
  if (compressed) comm.write(format.compression ?? "NONE", 18, "latin1");
  const data = Buffer.concat([Buffer.alloc(8), sampleBytes(channels, format, format.compression === "sowt")]);
  return chunk(
    "FORM",
    Buffer.concat([Buffer.from(compressed ? "AIFC" : "AIFF"), chunk("COMM", comm, false), chunk("SSND", data, false)]),
    false,
  );
}

export function audioFile(channels: Float32Array[], format: Format): Buffer {
  return format.container.startsWith("wav") ? wav(channels, format) : aiff(channels, format);
}
