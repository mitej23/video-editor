import test from "node:test";
import assert from "node:assert/strict";
import { NEUTRAL, buildLut, compileGrade, srgbToOklab, tidyGrade, toCube, toneCurve, type Grade, type Vec3 } from "../src/core/grade.ts";
import { lookDistance, matchLook, samplesToLab } from "../src/core/match.ts";
import { explain, upToMove } from "../src/core/explain.ts";

// Seeded scene: greys, skin, foliage and sky, so runs are repeatable.
function scene(seed: number, n = 6000): Vec3[] {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const bases = [[.5, .5, .5], [.8, .6, .5], [.3, .45, .2], [.45, .6, .85]];
  return Array.from({ length: n }, () => {
    const b = bases[Math.floor(r() * 4)], k = 0.1 + r() * 1.1;
    return srgbToOklab(...(b.map((v) => Math.min(1, v * k + r() * 0.04)) as Vec3));
  });
}
const LOOK: Grade = { ...NEUTRAL, tone: [.06, .03, 0, -.04, -.05], saturation: .8,
  shadowTint: { a: -.02, b: -.03 }, highlightTint: { a: .01, b: .035 } };

test("neutral grade leaves every colour alone", () => {
  const lut = buildLut(NEUTRAL, 17);
  let i = 0, worst = 0;
  for (let b = 0; b < 17; b++) for (let g = 0; g < 17; g++) for (let r = 0; r < 17; r++)
    for (const v of [r, g, b]) worst = Math.max(worst, Math.abs(lut[i++] - v / 16));
  assert.ok(worst < 0.5 / 255, `worst error ${worst}`);
});

test("extreme settings stay in range and never invert brightness", () => {
  for (const sign of [-1, 1]) {
    const g: Grade = { ...NEUTRAL, exposure: 2 * sign, contrast: sign, saturation: 2, temperature: sign, tone: [.2, -.2, .2, -.2, 0] };
    assert.ok(buildLut(g, 17).every((v) => v >= 0 && v <= 1));
    const f = toneCurve(g);
    for (let x = 0.01; x <= 1; x += 0.01) assert.ok(f(x) >= f(x - 0.01) - 1e-9);
  }
});

test("zero strength is the original", () => {
  const f = compileGrade({ ...LOOK, strength: 0 });
  for (const p of scene(1, 100)) f(p).forEach((v, i) => assert.ok(Math.abs(v - p[i]) < 1e-9));
});

test("recovers a known look on the same scene", () => {
  const mine = scene(7), ref = mine.map(compileGrade(LOOK));
  const g = matchLook(mine, ref);
  const before = lookDistance(mine, ref), after = lookDistance(mine.map(compileGrade(g)), ref);
  assert.ok(after < before * 0.35, `${before} -> ${after}`);
  assert.ok(g.tone[0] > 0.02 && g.saturation < 0.95 && g.shadowTint.b < -0.01 && g.highlightTint.b > 0.01, JSON.stringify(g));
});

test("matching a picture to itself does almost nothing", () => {
  const px = scene(3), g = matchLook(px, px);
  assert.ok(g.tone.every((t) => Math.abs(t) < 0.001) && Math.abs(g.saturation - 1) < 0.001);
  assert.equal(explain(g).length, 0);
});

test("letterbox bars are ignored", () => {
  const side = 20, p = new Uint8Array(side * side * 3).fill(128);
  p.fill(0, 0, side * 3 * 3); p.fill(0, side * 17 * 3);
  assert.ok(samplesToLab(p, side).every(([L]) => L > 0.4));
});

test("playing every explained move rebuilds the grade", () => {
  const moves = explain(LOOK);
  assert.deepEqual(upToMove(LOOK, moves, moves.length), LOOK);
});

test("cube file has header and 33^3 rows", () => {
  const lines = toCube(NEUTRAL, 'a"b').trim().split("\n");
  assert.equal(lines.length, 4 + 33 ** 3);
  assert.equal(lines[0], 'TITLE "ab"');
  assert.equal(lines[5], "0.031250 0.000000 0.000000");
});

test("one colour can change while greys and the other colours stay", () => {
  const g = tidyGrade({ hues: { blue: { turn: -20, rich: -0.5, light: -0.3 }, red: { turn: 0, rich: 0, light: 0 } } }), f = compileGrade(g);
  assert.deepEqual(Object.keys(g.hues!), ["blue"]); assert.equal("hues" in tidyGrade(NEUTRAL), false);
  for (const same of [[.5, .5, .5], [.8, .3, .2], [.3, .6, .25]] as Vec3[]) { const p = srgbToOklab(...same); f(p).forEach((v, i) => assert.ok(Math.abs(v - p[i]) < 1e-6)); }
  const sky = srgbToOklab(.25, .5, .9), out = f(sky); assert.ok(out[0] < sky[0] && Math.hypot(out[1], out[2]) < Math.hypot(sky[1], sky[2]) && out[1] < 0);
  assert.equal(tidyGrade({ hues: { blue: { turn: 900, rich: 9, light: -9 } } }).hues!.blue!.turn, 30);
});

test("changes to single colours have no sudden steps around the colour wheel", () => {
  const f = compileGrade(tidyGrade({ hues: { blue: { turn: -30, rich: 1, light: -1 }, orange: { turn: 30, rich: -1, light: 1 } } }));
  let last = f([.6, .12, 0]);
  for (let d = 0.5; d <= 360; d += 0.5) { const r = (d * Math.PI) / 180, now = f([.6, .12 * Math.cos(r), .12 * Math.sin(r)]); assert.ok(Math.hypot(...now.map((v, i) => v - last[i])) < 0.01, `step at ${d}`); last = now; }
});
