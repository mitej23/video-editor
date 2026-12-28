// The colour engine. Preview, export and .cube files all come from buildLut().
export type Vec3 = [number, number, number];
export type Zone = { a: number; b: number }; // Oklab offsets: a = green..red, b = blue..yellow

/** Where each named colour sits on the Oklab colour wheel, in degrees. */
export const HUES = { red: 25, orange: 60, yellow: 105, green: 142, aqua: 195, blue: 255, purple: 310 } as const;
export type Hue = keyof typeof HUES;
/** Changes to one colour only: turn in degrees (towards the next colour in HUES), rich and light from -1 to 1. */
export type HueShift = { turn: number; rich: number; light: number };

export type Grade = {
  exposure: number; // stops
  contrast: number; // -1..1
  temperature: number; // -1 cool .. 1 warm
  tint: number; // -1 green .. 1 magenta
  saturation: number; // 0..2, 1 = unchanged
  tone: [number, number, number, number, number]; // blacks, shadows, mids, highlights, whites
  shadowTint: Zone;
  midTint: Zone;
  highlightTint: Zone;
  protectSkin: number; // 0..1
  strength: number; // 0..1
  hues?: Partial<Record<Hue, HueShift>>; // left out when no single colour is changed
};

export const NEUTRAL: Grade = {
  exposure: 0, contrast: 0, temperature: 0, tint: 0, saturation: 1,
  tone: [0, 0, 0, 0, 0],
  shadowTint: { a: 0, b: 0 }, midTint: { a: 0, b: 0 }, highlightTint: { a: 0, b: 0 },
  protectSkin: 0, strength: 1,
};

const within = (v: unknown, lo: number, hi: number, rest: number) => (Number.isFinite(v) ? clamp(v as number, lo, hi) : rest);
/** Makes a grade from outside the app safe to use. */
export function tidyGrade(raw: unknown): Grade {
  const g = (raw ?? {}) as Partial<Grade>, zone = (z?: Partial<Zone>) => ({ a: within(z?.a, -0.1, 0.1, 0), b: within(z?.b, -0.1, 0.1, 0) });
  const hues = Object.fromEntries((Object.keys(HUES) as Hue[]).flatMap((k) => { const h = g.hues?.[k], one = { turn: within(h?.turn, -30, 30, 0), rich: within(h?.rich, -1, 1, 0), light: within(h?.light, -1, 1, 0) }; return one.turn || one.rich || one.light ? [[k, one]] : []; }));
  return {
    exposure: within(g.exposure, -2, 2, 0), contrast: within(g.contrast, -1, 1, 0), temperature: within(g.temperature, -1, 1, 0), tint: within(g.tint, -1, 1, 0),
    saturation: within(g.saturation, 0, 2, 1), tone: [0, 1, 2, 3, 4].map((i) => within(g.tone?.[i], -0.2, 0.2, 0)) as Grade["tone"],
    shadowTint: zone(g.shadowTint), midTint: zone(g.midTint), highlightTint: zone(g.highlightTint),
    protectSkin: within(g.protectSkin, 0, 1, 0), strength: within(g.strength, 0, 1, 1),
    ...(Object.keys(hues).length && { hues }),
  };
}

export const LUT_SIZE = 33;
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const smooth = (lo: number, hi: number, x: number) => {
  const t = clamp((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function linearToOklab(r: number, g: number, b: number): Vec3 {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinear(L: number, a: number, b: number): Vec3 {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export const srgbToOklab = (r: number, g: number, b: number) =>
  linearToOklab(toLinear(r), toLinear(g), toLinear(b));

const inGamut = (c: Vec3) => c.every((v) => v >= -1e-4 && v <= 1.0001);

/** Out-of-range colours lose saturation, not brightness, so hues do not twist. */
function oklabToSrgb(L: number, a: number, b: number): Vec3 {
  L = clamp(L, 0, 1);
  let rgb = oklabToLinear(L, a, b);
  if (!inGamut(rgb)) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 10; i++) {
      const k = (lo + hi) / 2;
      if (inGamut(oklabToLinear(L, a * k, b * k))) lo = k; else hi = k;
    }
    rgb = oklabToLinear(L, a * lo, b * lo);
  }
  return rgb.map((v) => toSrgb(clamp(v, 0, 1))) as Vec3;
}

/** Monotone cubic through five evenly spaced knots: never inverts brightness. */
export function toneCurve(g: Pick<Grade, "tone" | "contrast">): (x: number) => number {
  const c = g.contrast * 0.1;
  const push = [0, -c, 0, c, 0];
  const y: number[] = [];
  for (let i = 0; i < 5; i++) {
    const v = clamp(i / 4 + g.tone[i] + push[i], 0, 1);
    y.push(i ? Math.max(v, y[i - 1]) : v);
  }
  const d = [0, 1, 2, 3].map((i) => (y[i + 1] - y[i]) * 4);
  const m = [d[0], 0, 0, 0, d[3]];
  for (let i = 1; i < 4; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (x) => {
    x = clamp(x, 0, 1);
    const i = Math.min(3, Math.floor(x * 4));
    const t = x * 4 - i, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + ((t3 - 2 * t2 + t) * m[i]) / 4 +
      (3 * t2 - 2 * t3) * y[i + 1] + ((t3 - t2) * m[i + 1]) / 4;
  };
}

/** How much a brightness belongs to shadows / midtones / highlights. Sums to 1. */
export function zoneWeights(L: number): Vec3 {
  const s = 1 - smooth(0, 0.5, L), h = smooth(0.5, 1, L);
  return [s, 1 - s - h, h];
}

const SKIN_HUE = 0.87; // radians in Oklab; shared closely across skin tones
export function skinWeight(L: number, a: number, b: number): number {
  const chroma = Math.hypot(a, b);
  const hue = Math.abs(Math.atan2(b, a) - SKIN_HUE);
  return (1 - smooth(0.25, 0.6, hue)) * smooth(0.02, 0.05, chroma) *
    (1 - smooth(0.15, 0.21, chroma)) * smooth(0.15, 0.3, L);
}

const WHEEL = Object.entries(HUES) as [Hue, number][];
/** What a grade does to one colour, blended smoothly between the two named colours it lies between. */
export function hueShift(hues: NonNullable<Grade["hues"]>, a: number, b: number): HueShift {
  const at = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, next = WHEEL.findIndex(([, d]) => d > at), hi = next < 0 ? 0 : next, lo = (hi + WHEEL.length - 1) % WHEEL.length;
  const from = WHEEL[lo][1], gap = (WHEEL[hi][1] - from + 360) % 360, t = smooth(0, 1, ((at - from + 360) % 360) / gap), x = hues[WHEEL[lo][0]], y = hues[WHEEL[hi][0]];
  const mix = (k: keyof HueShift) => (x?.[k] ?? 0) * (1 - t) + (y?.[k] ?? 0) * t;
  return { turn: mix("turn"), rich: mix("rich"), light: mix("light") };
}

/** Compiles a grade to a function on Oklab colours. */
export function compileGrade(g: Grade): (lab: Vec3) => Vec3 {
  const curve = toneCurve(g);
  const gain = Math.cbrt(2 ** g.exposure); // Oklab scales with the cube root of light
  return ([L0, a0, b0]) => {
    let L = curve(L0 * gain);
    const keep = g.protectSkin * skinWeight(L0, a0, b0);
    const [s, m, h] = zoneWeights(L);
    const fade = smooth(0, 0.12, L); // keep true black neutral
    let a = a0 * gain * g.saturation, b = b0 * gain * g.saturation;
    if (g.hues) {
      const sure = smooth(0.01, 0.06, Math.hypot(a0, b0)), h = hueShift(g.hues, a0, b0), turn = (h.turn * sure * Math.PI) / 180, k = 1 + h.rich * sure, c = Math.cos(turn), n = Math.sin(turn); // greys have no colour to change
      [a, b] = [(a * c - b * n) * k, (a * n + b * c) * k];
      L = clamp(L * (1 + 0.25 * h.light * sure * (1 - keep)), 0, 1);
    }
    a += fade * (g.tint * 0.06 + s * g.shadowTint.a + m * g.midTint.a + h * g.highlightTint.a);
    b += fade * (g.temperature * 0.08 + s * g.shadowTint.b + m * g.midTint.b + h * g.highlightTint.b);
    a += (a0 - a) * keep;
    b += (b0 - b) * keep;
    const k = g.strength;
    return [L0 + (L - L0) * k, a0 + (a - a0) * k, b0 + (b - b0) * k];
  };
}

/** size^3 RGB triplets, red fastest: the layout of both .cube files and GL 3D textures. */
export function buildLut(g: Grade, size = LUT_SIZE): Float32Array {
  const out = new Float32Array(size ** 3 * 3);
  const f = compileGrade(g), n = size - 1;
  let i = 0;
  for (let b = 0; b < size; b++) for (let gr = 0; gr < size; gr++) for (let r = 0; r < size; r++) {
    out.set(oklabToSrgb(...f(srgbToOklab(r / n, gr / n, b / n))), i);
    i += 3;
  }
  return out;
}

export function toCube(g: Grade, title: string): string {
  const lut = buildLut(g);
  const rows = [`TITLE "${title.replace(/["\r\n]/g, "")}"`, `LUT_3D_SIZE ${LUT_SIZE}`,
    "DOMAIN_MIN 0.0 0.0 0.0", "DOMAIN_MAX 1.0 1.0 1.0"];
  for (let i = 0; i < lut.length; i += 3)
    rows.push(`${lut[i].toFixed(6)} ${lut[i + 1].toFixed(6)} ${lut[i + 2].toFixed(6)}`);
  return rows.join("\n") + "\n";
}
