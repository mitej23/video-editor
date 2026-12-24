// Small sound effects, made from scratch so they are free to use anywhere. The preview plays the same samples the film gets.
import type { Sound } from "./types.ts";

export const SOUNDS = {
  tick: { name: "Tick", use: "one small tick, for a cut or a letter", seconds: 0.06, long: false },
  ticks: { name: "Ticking", use: "a run of ticks, one every `every` seconds, under quick flashes or scrambling letters", seconds: 1, long: true },
  click: { name: "Click", use: "a firm click, for something landing", seconds: 0.12, long: false },
  pop: { name: "Pop", use: "a soft pop, for something small appearing", seconds: 0.14, long: false },
  shutter: { name: "Camera", use: "a camera shutter, for a still or a flash of white", seconds: 0.22, long: false },
  whoosh: { name: "Whoosh", use: "air moving past, for a wipe, a squeeze or an opening slit", seconds: 0.8, long: true },
  rise: { name: "Rise", use: "noise building up to a cut", seconds: 1.5, long: true },
  hit: { name: "Deep hit", use: "a low thump, for a title or a big reveal", seconds: 1.1, long: false },
} as const;
export type SoundKind = keyof typeof SOUNDS;
export const RATE = 44100;

const noise = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
/** A band of noise whose pitch moves over time. */
function band(n: number, pitch: (k: number) => number, loud: (k: number) => number, narrow: number, seed = 7) {
  const out = new Float32Array(n), r = noise(seed); let low = 0, mid = 0;
  for (let i = 0; i < n; i++) { const k = i / n, f = 2 * Math.sin((Math.PI * Math.min(9000, pitch(k))) / RATE); low += f * mid; mid += f * (r() - low - narrow * mid); out[i] = mid * loud(k); }
  return out;
}
const add = (to: Float32Array, from: Float32Array, at: number, gain = 1) => { const o = Math.round(at * RATE); for (let i = 0; i < from.length && o + i < to.length; i++) to[o + i] += from[i] * gain; };
const tone = (seconds: number, pitch: (t: number) => number, fall: number) => { const out = new Float32Array(Math.round(seconds * RATE)); let phase = 0; for (let i = 0; i < out.length; i++) { const t = i / RATE; phase += (2 * Math.PI * pitch(t)) / RATE; out[i] = Math.sin(phase) * Math.exp(-t / fall) * Math.min(1, t / 0.0008); } return out; };
const burst = (seconds: number, pitch: number, fall: number, seed: number) => band(Math.round(seconds * RATE), () => pitch, (k) => Math.exp((-k * seconds) / fall), 0.6, seed);

/** One sound as samples from -1 to 1. The same settings always give the same sound. */
export function play({ kind, seconds, every }: Pick<Sound, "kind" | "seconds" | "every">): Float32Array {
  const out = new Float32Array(Math.max(1, Math.round((seconds + 0.02) * RATE)));
  const tick = (at: number, gain = 1) => { add(out, burst(0.03, 5200, 0.004, 11), at, gain); add(out, tone(0.03, () => 3100, 0.006), at, gain * 0.35); };
  if (kind === "tick") tick(0);
  else if (kind === "ticks") for (let i = 0; i * every < seconds - 0.01; i++) tick(i * every, i % 4 ? 0.7 : 1);
  else if (kind === "click") { add(out, burst(0.05, 2600, 0.007, 5), 0); add(out, tone(0.08, () => 720, 0.016), 0, 0.8); add(out, burst(0.03, 4200, 0.004, 9), 0.045, 0.45); }
  else if (kind === "pop") add(out, tone(0.12, (t) => 380 + t * 6500, 0.03), 0);
  else if (kind === "shutter") { add(out, burst(0.06, 3400, 0.012, 3), 0); add(out, burst(0.08, 2100, 0.02, 21), 0.085, 0.8); }
  else if (kind === "whoosh") add(out, band(out.length, (k) => 260 + 2600 * Math.sin(Math.PI * k) ** 2, (k) => Math.sin(Math.PI * Math.min(1, k * 1.02)) ** 2, 0.55), 0);
  else if (kind === "rise") add(out, band(out.length, (k) => 300 * 14 ** k, (k) => k ** 2.2 * Math.min(1, (1 - k) * 60), 0.4), 0);
  else { add(out, tone(seconds, (t) => 44 + 90 * Math.exp(-t / 0.05), 0.28), 0); add(out, burst(0.05, 900, 0.01, 17), 0, 0.5); }
  let peak = 1e-6; for (const x of out) peak = Math.max(peak, Math.abs(x));
  const fade = Math.min(out.length, 200);
  for (let i = 0; i < out.length; i++) out[i] *= (0.89 / peak) * Math.min(1, (out.length - i) / fade);
  return out;
}
/** The same as a 16-bit WAV file. */
export function wav(samples: Float32Array): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2), d = new DataView(bytes.buffer), word = (at: number, s: string) => [...s].forEach((c, i) => d.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF"); d.setUint32(4, bytes.length - 8, true); word(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
  word(36, "data"); d.setUint32(40, samples.length * 2, true); samples.forEach((x, i) => d.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, x)) * 32767), true));
  return bytes;
}
