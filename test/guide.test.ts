import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { byPlace, isGot, tidyGuide } from "../src/core/guide.ts";

const home = process.env.TRIPS = await mkdtemp(path.join(tmpdir(), "guide-"));
const { addLook, create, fromPlan, guideFrame, open, planShots, setRefs, swapGuide, tickShot } = await import("../server/projects.ts");
after(() => rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
const raw = { summary: "A short reel.", recipe: ["Open on the sea"], setup: [], look: ["Reflections"], shots: [
  { id: "", name: "Sea <wide>", kind: "video", place: "On the beach", what: "Waves.", how: ["Stand still"], light: "Evening", use: "Opening", hold: "tall", seconds: 900, count: 99, must: true, from: { ref: "aa", at: 99, seconds: 9 } },
  { id: "", name: "Food", kind: "photo", place: "Anywhere", what: "A plate.", how: [], light: "", use: "", hold: "sideways", seconds: 5, count: 1, must: false, from: { ref: "gone", at: 1, seconds: 1 } },
  { id: "", name: "", what: "nameless" }, { id: "", name: "Feet", kind: "video", place: "On the beach", what: "Feet in sand." }] };

test("a plan is repaired: limits, unknown references and empty shots", () => {
  const g = tidyGuide(raw, new Map([["aa", 10]]))!;
  assert.deepEqual(g.shots.map((s) => s.name), ["Sea <wide>", "Food", "Feet"]); assert.equal(new Set(g.shots.map((s) => s.id)).size, 3);
  assert.equal(g.shots[0].seconds, 60); assert.equal(g.shots[0].count, 40); assert.ok(g.shots[0].from!.at + g.shots[0].from!.seconds <= 10.001);
  assert.equal(g.shots[1].from, undefined); assert.equal(g.shots[1].seconds, 0); assert.equal(g.shots[1].hold, "tall");
  assert.deepEqual(byPlace(g).map(([p, s]) => [p, s.length]), [["On the beach", 2], ["Anywhere", 1]]);
  assert.equal(tidyGuide({ shots: [] }, new Map()), null); assert.equal(tidyGuide(null, new Map()), null);
});
test("changing a plan keeps ticks on shots that stay, and gives new ones a new id", () => {
  const g = tidyGuide(raw, new Map())!; g.shots[0].clips = ["c1"];
  const next = tidyGuide({ ...raw, shots: [{ ...raw.shots[0], id: g.shots[0].id }, { ...raw.shots[1], id: g.shots[0].id }, { ...raw.shots[3], id: "made-up" }] }, new Map(), g)!;
  assert.ok(isGot(next.shots[0])); assert.ok(!next.shots[1].got && !next.shots[2].got); assert.ok(!g.shots.some((s) => s.id === next.shots[1].id || s.id === next.shots[2].id));
});
test("a trip without footage can hold a plan of its own", async () => {
  const p = await open(await create("Before")); assert.throws(() => planShots(p, " "), /reference/);
  await mkdir(path.join(p.folder, "References")); execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=blue:s=320x240", "-frames:v", "1", path.join(p.folder, "References", "a.jpg")]);
  const ref = await addLook(p, "References/a.jpg"); await setRefs(p, { other: "plan" }, ref.id);
  await assert.rejects(() => tickShot(p, "s1", true)); await assert.rejects(() => swapGuide(p));
  p.guide = tidyGuide({ ...raw, shots: [{ ...raw.shots[0], from: { ref: ref.id, at: 3, seconds: 2 } }] }, new Map([[ref.id, 0]]));
  assert.ok(await guideFrame(p, "s1")); assert.equal(await guideFrame(p, "nope"), null);
  await tickShot(p, "s1", true); assert.ok(p.guide!.shots[0].got);
  assert.deepEqual(Object.keys(p.refs), ["plan"], "the reference belongs to the plan only"); await fromPlan(p); assert.deepEqual(p.refs.new, [ref.id], "until a video is started from it");
});
