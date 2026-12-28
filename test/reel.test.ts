import test from "node:test";
import assert from "node:assert/strict";
import { compose } from "../src/core/compose.ts";
import { pose } from "../src/core/overlay.ts";
import { clipsOf, flashes, lengthOf, pickFlashes, pictureSize, tidyVideo } from "../src/core/plan.ts";
import { RATE, SOUNDS, play, wav, type SoundKind } from "../src/core/sounds.ts";
import type { Clip, Layer, Video } from "../src/core/types.ts";

const clip = (id: string, x: Partial<Clip> = {}): Clip => ({ id, file: `${id}.mov`, kind: "video", seconds: 5, width: 1920, height: 1080, rotation: 0, hdr: false, audio: true, fps: 30, taken: null, place: null, ...x });
const clips = ["a", "b", "c", "d"].map((id) => clip(id)), piece = (id: string, start = 0) => ({ clip: id, start, focusX: 0.5, focusY: 0.5 });
const film = (x: object) => tidyVideo({ title: "Reel", shots: [{ clip: "a", seconds: 4 }], ...x } as never, clips, [], "x", false)!;

test("a flash sequence fills its shot exactly, without drifting off the beat", () => {
  for (const each of [1 / 6, 0.113, 60 / 128 / 4, 0.5]) for (const seconds of [0.1, 1, 7.7]) {
    const all = flashes({ run: [piece("a"), piece("b"), piece("c")], each, seconds });
    assert.equal(all[0].from, 0); assert.equal(all.at(-1)!.to, Math.round(seconds * 30));
    all.forEach((x, i) => { assert.ok(x.to > x.from); if (i) assert.equal(x.from, all[i - 1].to); assert.ok(Math.abs(x.from / 30 - i * each) <= 0.5 / 30 + 1e-9); });
  }
});

test("flash sequences, cut-outs, sounds and bars survive tidying twice, and nonsense is dropped", () => {
  const v = film({ bars: true, untitled: true, shots: [{ clip: "a", seconds: 2 }, { clip: "ghost", run: [piece("ghost"), piece("b", 99), piece("c", 1)], each: 0.001, seconds: 3, sound: 1, speed: 3 }],
    layers: [{ clip: "a", start: 0, seconds: 2, at: 0, w: 1, h: 1, person: true, enter: "open", leave: "squeeze", come: 9, go: 1 }, { clip: "b", run: [piece("b")], each: 0.2, at: 1, seconds: 2, person: true }],
    sounds: [{ kind: "whoosh", at: 1, seconds: 99, volume: 4 }, { kind: "scream", at: 1 }, null, { kind: "tick", at: 99 }], texts: [{ words: "Krabi", kind: "scramble", above: " six  days ", start: 0, seconds: 2 }] });
  assert.equal(v.shots[1].run!.length, 2); assert.equal(v.shots[1].clip, "b"); assert.equal(v.shots[1].sound, 0); assert.equal(v.shots[1].speed, 1); assert.ok(v.shots[1].each! > 0.06); assert.equal(v.shots[1].seconds, 3);
  assert.ok(v.shots[1].run![0].start < 5); assert.equal(v.layers[0].person, true); assert.equal(v.layers[1].person, undefined); assert.ok(v.layers[0].come <= 2);
  assert.deepEqual(v.sounds.map((s) => s.kind), ["whoosh", "tick"]); assert.ok(v.sounds[1].at < lengthOf(v.shots)); assert.equal(v.texts[0].above, "six days");
  assert.deepEqual(tidyVideo(v, clips, [], "x", false), v); assert.deepEqual(clipsOf(v).sort(), ["a", "b", "c"]); assert.deepEqual(pictureSize(v), [1080, 608]);
  const html = compose(v, [null, null], [null, null]);
  assert.ok(html.includes("assets/layer1.webm") && html.includes("assets/layer2.mp4") && html.includes("assets/sound2.wav") && !html.includes("<h1>")); assert.ok(/#pic\{[^}]*top:656px;width:1080px;height:608px/.test(html));
});

test("ordinary films carry none of the new settings", () => {
  const v = film({}); assert.ok(!("bars" in v) && !("untitled" in v) && !("run" in v.shots[0])); assert.deepEqual(pictureSize(v), [1080, 1920]); assert.ok(compose(v, [null]).includes("<h1>"));
});

test("a scrambling title never drops a letter it has already shown", () => {
  for (const seconds of [1.5, 2.4, 3.1]) { const html = compose(film({ texts: [{ words: "Thailand", kind: "scramble", above: "x", start: 0, seconds }] }), [null]);
    for (const cell of html.match(/<i><s style="--a.*?<\/i>/g)!) { const spans = [...cell.matchAll(/--a:([\d.]+);--b:([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]), on = (k: number) => spans.filter(([a, b]) => k > a - 0.5 && k < b - 0.5).length, first = Math.min(...spans.map((x) => x[0]));
      for (let k = first; k < seconds * 30; k++) assert.equal(on(k), 1, `frame ${k}`); } }
});

test("scrambled titles cannot inject markup", () => {
  const html = compose(film({ texts: [{ words: "<img>", kind: "scramble", above: "<b x>", detail: "</div>", start: 0, seconds: 3 }] }), [null]);
  assert.ok(!html.includes("<img") && !html.includes("<b x") && html.includes("&#60;"));
});

test("a layer opens, holds and closes", () => {
  const l = { enter: "open", leave: "squeeze", come: 1, go: 1, seconds: 4 } as Layer, cut = (t: number) => Number(/inset\(([\d.]+)%/.exec(pose(l, t).clipPath ?? "")?.[1] ?? NaN);
  assert.equal(cut(0), 46.5); assert.equal(cut(1), 0); assert.equal(cut(2), 0); assert.ok(cut(3.5) > 20); assert.equal(cut(4), 49.7);
  const f = { ...l, enter: "cut", leave: "flash" } as Layer; assert.equal(pose(f, 2).filter, undefined); assert.equal(pose(f, 4).opacity, 0);
});

test("chosen flashes differ from their neighbours and fit their clips", () => {
  const many = Array.from({ length: 20 }, (_, i) => clip(`c${i}`, { seconds: 1 + (i % 4) })), run = pickFlashes(many, {}, 45);
  assert.equal(run.length, 45); run.forEach((x, i) => { if (i) assert.notEqual(x.clip, run[i - 1].clip); assert.ok(x.start >= 0 && x.start <= many.find((c) => c.id === x.clip)!.seconds - 0.4); });
});

test("every sound is audible, finite, ends in silence and makes a valid file", () => {
  for (const kind of Object.keys(SOUNDS) as SoundKind[]) {
    const x = play({ kind, seconds: SOUNDS[kind].seconds, every: 1 / 15 }), peak = x.reduce((m, y) => Math.max(m, Math.abs(y)), 0);
    assert.ok(x.every(Number.isFinite) && peak > 0.5 && peak <= 0.9, `${kind} ${peak}`); assert.ok(Math.abs(x.at(-1)!) < 0.02, kind);
    assert.ok(Math.abs(x.length / RATE - SOUNDS[kind].seconds - 0.02) < 0.001); const w = wav(x); assert.equal(w.length, 44 + x.length * 2); assert.equal(String.fromCharCode(...w.slice(0, 4)), "RIFF");
  }
});

test("a dive zooms into the next picture without a jump, and a loop ends where it began", async () => {
  const { dive, growth, loops, diving } = await import("../src/core/dive.ts"), { layout, lengthOf } = await import("../src/core/plan.ts");
  const shots = [[.8, .2], [.2, .3], [.7, .8], [.3, .6], [.5, .5]].map(([x, y]) => ({ transition: "dive" as const, spot: { x, y, size: .13 }, seconds: 2.2 }));
  assert.ok(loops(shots) && shots.every((_, i) => diving(shots, i))); assert.equal(lengthOf(shots as never), 11); assert.ok(layout(shots as never).every((p) => p.overlap === 0));
  for (let i = 0; i < 5; i++) {
    const end = dive(shots, i, 1).slice(1), next = dive(shots, (i + 1) % 5, 0);
    assert.ok(Math.abs(growth(shots, i) - 1 / .13) < 1e-9); assert.equal(new Set(end.map((o) => o.i)).size, end.length);
    end.forEach((o, d) => { assert.equal(o.i, next[d].i); for (const k of ["x", "y", "s"] as const) assert.ok(Math.abs(o[k] - next[d][k]) < 1e-6, `${k} jumps after shot ${i}`); });
  }
  const { drawText } = await import("../src/core/overlay.ts"), { typeOf } = await import("../src/core/compose.ts"), all = { words: "Thailand", detail: "", kind: "plain", start: 0, seconds: 11, x: .5, y: .5, size: 1, colour: "white" } as const, face = typeOf({ style: "clean" } as never);
  const moves = (t: object) => drawText({ ...all, ...t }, "x", { aspect: "1:1", shots: shots as never }, face).tweens.length; assert.equal(moves({}), 0); assert.ok(moves({ seconds: 5 }) > 0);
  const plain = [{ transition: "cut" as const }, { transition: "dive" as const }, { transition: "cut" as const }];
  assert.deepEqual([0, 1, 2].map((i) => diving(plain, i)), [true, true, false]); assert.deepEqual(dive(plain, 1, 0.5), [{ i: 1, x: 0, y: 0, s: 1 }]);
});
test("a zoom in jumps stands still between them, rests on each whole picture, and the film moves as the preview does", async () => {
  const { dive, growth, hops } = await import("../src/core/dive.ts"), { compose } = await import("../src/core/compose.ts");
  const shots = [[.8, .2], [.2, .3], [.7, .8], [.3, .6]].map(([x, y]) => ({ transition: "dive" as const, spot: { x, y, size: .13, jumps: 8 }, seconds: 2.25 })), sizes = Array.from({ length: 68 }, (_, f) => dive(shots, 0, f / 67.5)[0].s);
  assert.equal(hops(shots, 0), 18); assert.equal(new Set(sizes).size, 18); assert.equal(sizes[3], 1); assert.ok(Math.abs(sizes[67] - 1 / .13) < 1e-9);
  const steps = [...new Set(sizes)]; for (let i = 2; i < steps.length; i++) assert.ok(Math.abs(steps[i] / steps[i - 1] - steps[1]) < 1e-9);
  const v = film({ aspect: "1:1", untitled: true, shots: shots.map((s) => ({ ...s, clip: "a", start: 0 })) }), html = compose(v, []), src = /ease:(\(k\)=>.+?),immediateRender/.exec(html)![1].replace(/\}$/, ""), ease = new Function(`return ${src}`)() as (k: number) => number, r = growth(shots, 0);
  for (let f = 0; f < 68; f++) assert.ok(Math.abs(1 + ease(f / 67.5) * (r - 1) - sizes[f]) < 1e-3, `frame ${f}`);
  assert.equal(v.shots[1].spot!.jumps, 8); assert.ok(!("jumps" in film({ shots: shots.map((s) => ({ ...s, clip: "a", start: 0, spot: { x: .5, y: .5, size: .2, jumps: 0 } })) }).shots[1].spot!));
});
test("a wall of pictures ends with its first picture filling the screen, and nothing covers it before", async () => {
  const { camera, cameraEase, drawWall, reach, seen, wall } = await import("../src/core/wall.ts");
  for (const ratio of [16 / 9, 1, 9 / 16]) {
    const S = 7.1, cards = wall(36, S, ratio), tall = 1 / ratio; assert.ok(cards.length > 35, `${cards.length}`); assert.deepEqual(cards, wall(36, S, ratio));
    const end = seen(cards[0], 1)!; assert.ok(Math.abs(end.w - 1) < 1e-6 && end.x === 0 && end.y === 0);
    for (let k = 0; k <= 1; k += 0.02) { const a = seen(cards[0], k)!; assert.ok(Math.abs(a.w - reach(k)) < 1e-9);
      for (const c of cards.slice(1)) { const b = seen(c, k); if (!b || c.z < 0 || c.shows[0].at > k * S) continue; assert.ok(Math.abs(b.x) > (a.w + b.w) / 2 - 1e-6 || Math.abs(b.y) > ((a.w + b.w) / 2) * tall - 1e-6, `covered at ${k}`); } }
  }
  const ease = eval(cameraEase()) as (k: number) => number; for (const k of [0, 0.4, 0.9, 1]) assert.ok(Math.abs(camera(0) + (camera(1) - camera(0)) * ease(k) - camera(k)) < 1e-9);
  assert.ok(drawWall(["a.jpg", "b.jpg"], 5, [1920, 1080]).includes("b.jpg"));
});
test("matching the beat never changes how long a film is by more than a beat, and leaves dives alone", async () => {
  const { snapToBeat, lengthOf } = await import("../src/core/plan.ts"), song = { file: "s", seconds: 60, bpm: 126.8, first: 0.1 }, clips = new Map([["a", { id: "a", kind: "video", seconds: 30 }]]) as never;
  const shots = (transition: string) => Array.from({ length: 12 }, () => ({ clip: "a", start: 1, seconds: 2.2, speed: 1, transition })) as never;
  const cut = snapToBeat(shots("cut"), song, 0, clips); assert.ok(Math.abs(lengthOf(cut) - 26.4) <= 60 / song.bpm, `${lengthOf(cut)}`); assert.notDeepEqual(cut, shots("cut"));
  assert.deepEqual(snapToBeat(shots("dive"), song, 0, clips), shots("dive"));
});
test("a wall can be set as a whole, and changing one card by hand moves no other", async () => {
  const { WALL, wall, cameraEase, camera, seen } = await import("../src/core/wall.ts"), { restOf } = await import("../src/core/settings.ts"), S = 7, R = 16 / 9, plain = wall(4, S, R);
  assert.deepEqual(wall(4, S, R, { wallSet: Object.fromEntries(Object.entries(WALL).map(([k, f]) => [k, restOf(f, S)])) }), plain, "the usual settings change nothing");
  for (const [k, f] of Object.entries(WALL)) for (const x of [f.min, f.max]) { const c = wall(4, S, R, { wallSet: { [k]: x } }); assert.ok(c.length > 2 && c.every((o) => [o.x, o.y, o.z, o.w, o.turn, ...o.shows.map((s) => s.at)].every(Number.isFinite)), `${k} ${x}`); }
  for (const k of [0.5, 0.95]) { const ease = eval(cameraEase(k)) as (x: number) => number; assert.ok(Math.abs(seen(wall(4, S, R, { wallSet: { rush: k } })[0], 1, k)!.w - 1) < 1e-6); assert.ok(Math.abs(camera(0, k) + (camera(1, k) - camera(0, k)) * ease(0.6) - camera(0.6, k)) < 1e-9); }
  const v = film({ shots: [{ clip: "a", seconds: 4, wall: ["a", "b", "c"].map((x) => piece(x)), wallSet: { dark: 5, cards: 20.4, nonsense: 1, size: 1 }, wallOwn: { 5: { x: 0.2, w: 9, clip: "c" }, 6: { off: true }, 7: { clip: "nobody" }, x: { x: 1 } } }] }), s = v.shots[0];
  assert.deepEqual(s.wallSet, { cards: 20, dark: 1 }); assert.deepEqual(s.wallOwn, { 5: { x: 0.2, w: 0.6, clip: "c" }, 6: { off: true } });
  const before = wall(3, 4, R, { wall: s.wall, wallSet: s.wallSet }), after = wall(3, 4, R, s), five = after.find((c) => c.id === 5)!;
  assert.deepEqual(after.filter((c) => c.id !== 5), before.filter((c) => c.id !== 5 && c.id !== 6)); assert.deepEqual(five.shows, [{ i: 2, at: five.look.at }]);
  const on = seen(five, five.look.at / 4)!; assert.ok(Math.abs(on.x + 0.5 - 0.2) < 1e-9 && Math.abs(on.w - 0.6) < 1e-9, "it pops up where it was put");
  assert.deepEqual(film(v).shots, v.shots); assert.ok(compose(v, [null]).includes("rgba(4,5,6,1)"));
});
test("any film can be kept as an effect without its pictures, and comes back the same with them", async () => {
  const { choosePictures, takeRecipe, tidyRecipe, useRecipe } = await import("../src/core/recipes.ts");
  const v = film({ aspect: "16:9", untitled: true, shots: [{ clip: "a", start: 0.4, seconds: 2, wall: [piece("b", 1), piece("c"), piece("d")], wallOwn: { 3: { clip: "d" } }, wallSet: { size: 1.3 } }, { seconds: 1, run: [piece("a"), piece("b", 2)], each: 1 / 6 }, { clip: "c", start: 1, seconds: 2, speed: 0.5, transition: "dive", spot: { x: 0.2, y: 0.3, size: 0.2 }, effect: "grain" }],
    layers: [{ clip: "a", start: 1.1, at: 0.7, seconds: 1.3, x: 0.3, w: 0.4, h: 0.4, enter: "flash", leave: "squeeze", person: true }], texts: [{ words: "Hello", kind: "plain", start: 2.6333333333, seconds: 1.7, x: 0.5, y: 0.5 }], sounds: [{ kind: "pop", at: 3.1, seconds: 0.2, volume: 0.5 }], stickers: [{ kind: "cutout", clip: "d", start: 1, at: 1, seconds: 2, x: 0.5, y: 0.5, size: 0.3 }, { kind: "heart", at: 3, seconds: 1, x: 0.2, y: 0.2, size: 0.2 }] });
  const { recipe, pictures } = takeRecipe(v, 0, 3, "All of it"), kept = tidyRecipe(JSON.parse(JSON.stringify(recipe)), "1")!, ids = JSON.stringify([kept.shots, kept.layers, kept.stickers, kept.holes]);
  assert.ok(!/"clip":"[^#]/.test(ids), "no clip of the trip is in it"); const quiet = v.shots.map(() => null);
  assert.equal(compose({ ...v, ...useRecipe(kept, pictures, clips)! } as Video, quiet), compose(v, quiet));
  const two = takeRecipe(v, 1, 2, "End"); assert.equal(two.recipe.shots.length, 2); assert.equal(two.recipe.texts.length, 1); assert.equal(two.recipe.layers.length, 0); assert.ok(Math.abs(two.recipe.sounds[0].at - 1.1) < 1e-9);
  const others = ["e", "f", "g", "h", "i"].map((x) => clip(x, { seconds: 9 })), notes = { h: { people: "One woman", moments: [], quality: 3 } } as never, chosen = choosePictures(kept, others, notes), moved = useRecipe(kept, chosen, others)!;
  assert.ok(Math.abs(lengthOf(moved.shots) - lengthOf(v.shots)) < 1e-6); assert.equal(moved.layers[0].clip, "h", "a cut-out person asks for a clip with somebody in it"); assert.equal(moved.shots[0].clip, "h", "and the shot under it is the same clip");
  assert.equal(useRecipe(kept, [], []), null); assert.equal(tidyRecipe({ ...kept, shots: v.shots }, "1"), null, "a film with real clips is refused");
});

test("the library: every recipe can be read, filled and shown, and holds nobody's pictures", async () => {
  const { LIBRARY } = await import("../src/core/library.ts"), { choosePictures, useRecipe, tidyRecipe, wordsOf, withWords, asFilm, named, JOBS } = await import("../src/core/recipes.ts");
  const clips = Array.from({ length: 30 }, (_, i) => ({ id: `lib${i}`, file: `${i}.mov`, kind: "video", seconds: 12, width: 1080, height: 1920 })) as unknown as Clip[];
  assert.equal(new Set(LIBRARY.map((r) => r.id)).size, LIBRARY.length);
  for (const job of Object.keys(JOBS)) assert.ok(LIBRARY.some((r) => r.job === job), job);
  for (const r of LIBRARY) {
    assert.ok(r.use && r.show > 0 && r.show < r.seconds, r.id); assert.deepEqual(tidyRecipe(r, r.id), r, `${r.id} stays as it is`);
    assert.doesNotMatch(JSON.stringify(r), /"clip":"(?!#\d+")/, `${r.id} names a clip`);
    const parts = useRecipe(r, choosePictures(r, clips, {}), clips); assert.ok(parts, r.id); assert.equal(parts.shots.length, r.shots.length); assert.equal(parts.texts.length, r.texts.length, r.id); assert.doesNotMatch(JSON.stringify(parts), /"#\d/);
    assert.ok(Math.abs(lengthOf(asFilm(r, parts).shots) - r.seconds) < 0.05, `${r.id} keeps its length`);
    assert.doesNotMatch(JSON.stringify(named(r, "Lisbon")), /\{trip\}/i);
    const first = wordsOf(r)[0]; if (first) assert.equal(wordsOf(withWords(r, { [first.key]: "Lisbon" }))[0].value, "Lisbon");
  }
});
test("a reference that moves in jumps is noticed, and a smooth or a calm one is not", async () => {
  const { movementOf } = await import("../server/refs.ts"), row = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));
  assert.match(movementOf(row(300, (i) => (Math.floor(i / 3.6) !== Math.floor((i - 1) / 3.6) ? 20 : 0.1)), 30), /about 8\.[23] times/);
  for (const x of [row(300, () => 4), row(300, (i) => (i % 90 ? 0.1 : 40)), row(300, (i) => (i % 2 ? 9 : 0))]) assert.equal(movementOf(x, 30), "");
});
