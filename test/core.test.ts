import { cleanLink } from "../server/link.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { findBeat } from "../src/core/beats.ts";
import { compose } from "../src/core/compose.ts";
import { framing, layout, lengthOf, tidyPlan, tidyVideo } from "../src/core/plan.ts";
import type { Clip, Shot, Song, Video } from "../src/core/types.ts";

const clip = (id: string, x: Partial<Clip> = {}): Clip => ({ id, file: `${id}.mov`, kind: "video", seconds: 10, width: 1080, height: 1920, rotation: 0, hdr: false, audio: true, fps: 60, taken: null, place: null, ...x });
const shot = (id: string, x: Partial<Shot> = {}): Shot => ({ clip: id, start: 0, seconds: 2, speed: 1, focusX: .5, focusY: .5, fit: "fill", move: "none", sound: 0, transition: "cut", effect: "none", zoom: 1, caption: "", ...x });
const video = (shots: Shot[], x: Partial<Video> = {}) => ({ title: "Sea days", shots, ...x }) as Partial<Video>;

test("impossible shots are repaired or dropped", () => {
  const v = tidyVideo(video([shot("a", { start: 9, seconds: 8 }), shot("ghost"), shot("a", { start: -5, seconds: NaN }), shot("b", { speed: .5 })]),
    [clip("a"), clip("b", { fps: 30 })], [], "x")!;
  assert.equal(v.shots.length, 3);
  for (const s of v.shots) assert.ok(s.start >= 0 && s.start + s.seconds * s.speed <= 10, JSON.stringify(s));
  assert.equal(v.shots[2].speed, 1, "30 fps footage is never slowed down");
});

test("a plan needs at least one buildable video, and ids are unique", () => {
  assert.throws(() => tidyPlan({ videos: [video([shot("nope")]) as Video] }, [clip("a")], []));
  const p = tidyPlan({ videos: [video([shot("a")]), video([shot("a")])] as Video[] }, [clip("a")], []);
  assert.deepEqual(p.videos.map((v) => v.id), ["sea-days", "sea-days-2"]);
});

test("dissolves overlap and shorten the video", () => {
  const s = [shot("a"), shot("a", { transition: "dissolve" }), shot("a")];
  assert.deepEqual(layout(s).map((x) => x.start), [0, 1.5, 3.5]);
  assert.equal(lengthOf(s), 5.5);
});

test("cuts land on the beat", () => {
  const song: Song = { file: "s.mp3", seconds: 60, bpm: 120, first: 0.2 };
  const v = tidyVideo(video([shot("a", { seconds: 1.9 }), shot("a", { seconds: 2.2 }), shot("a", { seconds: 1.1 })], { music: "s.mp3", musicStart: 0 }), [clip("a")], [song], "x")!;
  let t = 0;
  for (const s of v.shots) { t += s.seconds; const off = ((t - 0.2) / 0.5) % 1; assert.ok(Math.min(off, 1 - off) < 0.08, `cut at ${t}`); }
});

test("finds tempo in a click track and none in noise", () => {
  const rate = 11025, pcm = new Float32Array(rate * 30);
  let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < pcm.length; i++) pcm[i] = r() * 0.01;
  assert.equal(findBeat(pcm, rate).bpm, 0);
  for (let t = 0.3; t < 29.9; t += 60 / 100) for (let i = 0; i < 400; i++) pcm[Math.round(t * rate) + i] += r() * Math.exp(-i / 90);
  const b = findBeat(pcm, rate);
  assert.ok(Math.abs(b.bpm - 100) < 1 && Math.abs(b.first - 0.3) < 0.03, JSON.stringify(b));
});

test("titles cannot inject markup", () => {
  const v = tidyVideo(video([shot("a", { caption: "<img src=x>" })], { title: "</h1><script>alert(1)" }), [clip("a")], [], "x")!;
  const html = compose(v, [{ lead: 0, tail: 0.25 }]);
  assert.ok(!html.includes("<img") && !html.includes("<script>alert"));
});

test("tidying an edit twice changes nothing, so saving never shaves frames off", () => {
  const shots = Array.from({ length: 40 }, (_, i) => shot("a", { start: i * 0.13, seconds: (13 + i) / 30, transition: i % 3 ? "cut" : "wipe" }));
  const once = tidyVideo(video(shots, { texts: [{ words: " hello  there ", kind: "marker", start: 3.33, seconds: 2.2, x: 2, y: 0.4, size: 1, colour: "sun", detail: "" }] }), [clip("a")], [], "x", false)!;
  assert.deepEqual(once.shots.map((s) => Math.round(s.seconds * 30)), shots.map((s) => Math.round(s.seconds * 30)));
  assert.deepEqual(tidyVideo(once, [clip("a")], [], "x", false), once);
});

test("no gap is left at any cut", () => {
  const v = tidyVideo(video(Array.from({ length: 30 }, (_, i) => shot("a", { seconds: (37 + (i * 7) % 50) / 30, transition: i % 5 ? "cut" : "dissolve" }))), [clip("a")], [], "x")!;
  const html = compose(v, v.shots.map(() => null));
  const at = [...html.matchAll(/<video id="shot\d+"[^>]*data-start="([\d.]+)" data-duration="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[1]) + Number(m[2])]);
  assert.equal(at.length, 30);
  for (let i = 1; i < at.length; i++) assert.ok(at[i - 1][1] - at[i][0] > 0.06, `gap before shot ${i + 1}`);
});

test("unknown styles fall back, older films still open, and text cannot inject markup", () => {
  const raw = { ...shot("a"), transition: undefined, dissolve: true, effect: "explode" } as unknown as Shot;
  const v = tidyVideo(video([shot("a"), raw], { texts: [{ words: "<img src=x onerror=1>", kind: "globe", start: 99, seconds: 99, colour: "url(x)" } as never, { words: "  " } as never] }), [clip("a")], [], "x")!;
  assert.equal(v.shots[1].transition, "dissolve"); assert.equal(v.shots[1].effect, "none");
  assert.equal(v.texts.length, 1); assert.equal(v.texts[0].kind, "plain"); assert.equal(v.texts[0].colour, "white");
  assert.ok(v.texts[0].start + v.texts[0].seconds <= lengthOf(v.shots) + 1e-6);
  assert.ok(!compose(v, [null, null]).includes("<img"));
});

test("layers stay inside the film, never collide on a row, and survive a second tidy", () => {
  const layer = { clip: "a", start: 1, seconds: 3, speed: 1, at: 2, track: 0, x: 0.7, y: 0.2, w: 0.4, h: 0.3, round: 0.1, opacity: 1, enter: "pop", sound: 0.5, zoom: 9, focusX: 0.5, focusY: 0.5 };
  const v = tidyVideo(video([shot("a"), shot("a", { seconds: 3 })], { layers: [layer, layer, { ...layer, at: 99 }, { ...layer, clip: "ghost" }, { ...layer, enter: "url(x)", w: -4 }] as never }), [clip("a")], [], "x", false)!;
  assert.deepEqual(v.layers.map((l) => l.track), [0, 1, 2, 3]);
  for (const l of v.layers) assert.ok(l.at >= 0 && l.at + l.seconds <= lengthOf(v.shots) + 1e-6 && l.zoom === 4 && l.w >= 0.1);
  assert.equal(v.layers[3].enter, "cut");
  assert.deepEqual(tidyVideo(v, [clip("a")], [], "x", false), v);
  const html = compose(v, [null, null], v.layers.map(() => ({ lead: 0, tail: 0 })));
  assert.equal(html.match(/<video id="layer/g)!.length, 4);
  const ids = [...html.matchAll(/data-track-index="(1\d\d)"/g)].map((m) => m[1]); assert.equal(new Set(ids).size, 4);
});

test("framing fills the box, keeps the picture's shape, and holds its focus", () => {
  for (const [pic, box, zoom] of [[16 / 9, 9 / 16, 1], [9 / 16, 9 / 16, 2], [4 / 3, 1.2, 1.5]]) {
    const f = framing(pic, box, { zoom, focusX: 1, focusY: 0 });
    assert.ok(f.w >= zoom - 1e-9 && f.h >= zoom - 1e-9); assert.ok(Math.abs((f.w * box) / f.h - pic) < 1e-9);
    assert.ok(Math.abs(f.x + f.w - 1) < 1e-9 && Math.abs(f.y) < 1e-9);
  }
  const whole = framing(16 / 9, 9 / 16, { fit: "blur", zoom: 1, focusX: 0, focusY: 0 });
  assert.ok(whole.w === 1 && Math.abs(whole.y - (1 - whole.h) / 2) < 1e-9);
});

test("links are cleaned of tracking, and odd ones are refused", () => {
  assert.equal(cleanLink(" https://www.instagram.com/reel/DeCdWsJC-yc/?fqnt=abc "), "https://www.instagram.com/reel/DeCdWsJC-yc/");
  assert.equal(cleanLink("https://www.youtube.com/watch?v=a_b-1&si=x"), "https://www.youtube.com/watch?v=a_b-1");
  for (const bad of ["http://a.com/x", "file:///etc/passwd", "https://127.0.0.1/x", "https://localhost/x", "https://u:p@a.com/", "--exec rm", ""]) assert.equal(cleanLink(bad), null);
});
