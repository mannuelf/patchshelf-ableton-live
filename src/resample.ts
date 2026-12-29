const HALF_TAPS = 24;

export function mp3SampleRate(sampleRate: number): number {
  if (sampleRate === 32000 || sampleRate === 44100 || sampleRate === 48000) return sampleRate;
  return sampleRate % 11025 === 0 ? 44100 : 48000;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

export function resample(channels: Float32Array[], from: number, to: number): Float32Array[] {
  if (from === to) return channels;
  const divisor = gcd(from, to);
  const up = to / divisor;
  const down = from / divisor;
  const cutoff = Math.min(1, to / from) * 0.95;
  const half = Math.ceil(HALF_TAPS / cutoff);
  const taps = half * 2;
  const kernels = Array.from({ length: up }, (_, phase) => {
    const kernel = new Float64Array(taps);
    let sum = 0;
    for (let k = 0; k < taps; k++) {
      const x = k - half + 1 - phase / up;
      const window = 0.42 + 0.5 * Math.cos((Math.PI * x) / half) + 0.08 * Math.cos((2 * Math.PI * x) / half);
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * cutoff * x) / (Math.PI * cutoff * x);
      sum += kernel[k] = sinc * window;
    }
    return kernel.map((value) => value / sum);
  });

  return channels.map((input) => {
    const out = new Float32Array(Math.round((input.length * up) / down));
    for (let i = 0; i < out.length; i++) {
      const position = i * down;
      const kernel = kernels[position % up]!;
      const first = Math.floor(position / up) - half + 1;
      let value = 0;
      for (let k = Math.max(0, -first), end = Math.min(taps, input.length - first); k < end; k++) {
        value += input[first + k]! * kernel[k]!;
      }
      out[i] = value;
    }
    return out;
  });
}
