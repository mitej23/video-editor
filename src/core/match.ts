// Match a look by finding slider positions, so the result stays editable and explainable.
import { NEUTRAL, clamp, compileGrade, srgbToOklab, zoneWeights, type Grade, type Vec3 } from "./grade.ts";

export const SAMPLE_SIDE = 96; // the server sends square SAMPLE_SIDE frames of RGB bytes

const luma = (p: Uint8Array, i: number) => 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2];

/** Drops black letterbox/pillarbox bars, which would otherwise read as crushed shadows. */
export function samplesToLab(bytes: Uint8Array, side = SAMPLE_SIDE): Vec3[] {
  const frames = Math.floor(bytes.length / (side * side * 3));
  const at = (f: number, x: number, y: number) => ((f * side + y) * side + x) * 3;
  const dark = (row: boolean, k: number) => {
    for (let f = 0; f < frames; f++) for (let j = 0; j < side; j++)
      if (luma(bytes, row ? at(f, j, k) : at(f, k, j)) > 20) return false;
    return true;
  };
  const range = (row: boolean): [number, number] => {
    let lo = 0, hi = side - 1;
    while (lo < side * 0.4 && dark(row, lo)) lo++;
    while (hi > side * 0.6 && dark(row, hi)) hi--;
    // Bars have a blended edge row after scaling; skip it too.
    return [lo ? lo + 1 : 0, hi < side - 1 ? hi - 1 : hi];
  };
  const [y0, y1] = range(true), [x0, x1] = range(false);
  const out: Vec3[] = [];
  for (let f = 0; f < frames; f++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = at(f, x, y);
    out.push(srgbToOklab(bytes[i] / 255, bytes[i + 1] / 255, bytes[i + 2] / 255));
  }
  return out;
}

const MAX_TINT = 0.05; // a reference full of leaves or sky would otherwise tint everything
const QS = [0.01, 0.05, 0.15, 0.3, 0.5, 0.7, 0.85, 0.95, 0.99];

export function stats(px: Vec3[]) {
  const Ls = Float64Array.from(px, (p) => p[0]).sort();
  const quantiles = QS.map((q) => Ls[Math.round(q * (Ls.length - 1))]);
  const zones = [0, 1, 2].map(() => ({ w: 0, a: 0, b: 0 }));
  let chroma = 0;
  for (const [L, a, b] of px) {
    // Every pixel counts equally: favouring near-neutral ones measured worse, because a
    // tint moves pixels in and out of the sample.
    zoneWeights(L).forEach((w, i) => { zones[i].w += w; zones[i].a += w * a; zones[i].b += w * b; });
  }
  const mean = zones.map((z) => ({ a: z.a / (z.w || 1), b: z.b / (z.w || 1), share: z.w / px.length }));
  for (const [L, a, b] of px) {
    const w = zoneWeights(L);
    const ma = w[0] * mean[0].a + w[1] * mean[1].a + w[2] * mean[2].a;
    const mb = w[0] * mean[0].b + w[1] * mean[1].b + w[2] * mean[2].b;
    chroma += Math.hypot(a - ma, b - mb); // colourfulness after removing the overall tint
  }
  return { quantiles, zones: mean, chroma: chroma / px.length };
}

export function lookDistance(a: Vec3[], b: Vec3[]): number {
  const x = stats(a), y = stats(b);
  let d = 0;
  x.quantiles.forEach((q, i) => (d += Math.abs(q - y.quantiles[i]) / QS.length));
  x.zones.forEach((z, i) => {
    const w = Math.min(z.share, y.zones[i].share);
    d += w * Math.hypot(z.a - y.zones[i].a, z.b - y.zones[i].b) * 3;
  });
  return d + Math.abs(x.chroma - y.chroma);
}

function shiftAt(x: number, from: number[], to: number[]): number {
  if (x <= from[0]) return to[0] - from[0];
  for (let i = 1; i < from.length; i++) if (x <= from[i]) {
    const t = (x - from[i - 1]) / Math.max(1e-6, from[i] - from[i - 1]);
    return (to[i - 1] - from[i - 1]) * (1 - t) + (to[i] - from[i]) * t;
  }
  return to[to.length - 1] - from[from.length - 1];
}

export function matchLook(mine: Vec3[], reference: Vec3[]): Grade {
  if (mine.length < 100 || reference.length < 100) throw new Error("Not enough picture to measure.");
  const ref = stats(reference), src = stats(mine);
  // Limits stop a very different scene from forcing an extreme, broken-looking grade.
  const tone = [0, 0.25, 0.5, 0.75, 1].map((x, i) =>
    clamp(shiftAt(x, src.quantiles, ref.quantiles) * 0.85, i === 0 ? 0 : -0.2, i === 4 ? 0 : 0.2)) as Grade["tone"];
  let g: Grade = { ...NEUTRAL, tone, protectSkin: 0.4 };
  const keys = ["shadowTint", "midTint", "highlightTint"] as const;
  for (let pass = 0; pass < 20; pass++) {
    const now = stats(mine.map(compileGrade({ ...g, protectSkin: 0 })));
    const next = { ...g, saturation: clamp(g.saturation * (ref.chroma / Math.max(0.004, now.chroma)) ** 0.5, 0.5, 1.25) };
    keys.forEach((k, i) => {
      // Trust a zone only as far as both pictures contain it.
      const trust = clamp(Math.min(ref.zones[i].share, now.zones[i].share) / 0.05, 0, 1);
      next[k] = {
        a: clamp(g[k].a + (ref.zones[i].a - now.zones[i].a) * 0.6 * trust, -MAX_TINT, MAX_TINT),
        b: clamp(g[k].b + (ref.zones[i].b - now.zones[i].b) * 0.6 * trust, -MAX_TINT, MAX_TINT),
      };
    });
    g = next;
  }
  return g;
}
