import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { problems, settle, timeline, toneName, view, type Fact, type Tone } from "../src/core/check.ts";
import { flashes, layout, lengthOf, tidyVideo } from "../src/core/plan.ts";
import type { Clip, Video } from "../src/core/types.ts";
import { queue } from "../src/core/voices.ts";
import { compose } from "../src/core/compose.ts";
import { measuredIn } from "../server/refs.ts";
import { skill } from "../server/skills.ts";

const clip = (id: string, x: Partial<Clip> = {}): Clip => ({ id, file: `${id}.mov`, kind: "video", seconds: 5, width: 1920, height: 1080, rotation: 0, hdr: false, audio: true, fps: 30, taken: null, place: null, ...x });
const clips = ["a", "b", "c", "d", "e", "f"].map((id) => clip(id)), piece = (id: string, start = 1) => ({ clip: id, start, focusX: 0.5, focusY: 0.5 });
const film = (x: object) => tidyVideo({ title: "Reel", untitled: true, ...x } as never, clips, [], "x", false)!;
const run = (ids: string, x: object = {}) => ({ clip: ids[0], run: [...ids].map((i) => piece(i)), each: 1 / 6, seconds: ids.length / 6, ...x });
const order = (v: Video) => v.shots.flatMap((s) => (s.run ? flashes(s).map((f) => f.piece.clip) : [s.clip])).join("");

test("a film that flashes into the fade holds its last picture instead, at the same length", () => {
  const v = film({ shots: [{ clip: "a", seconds: 2 }, run("bcdefabcde")] }), next = settle(v, clips), last = next.shots.at(-1)!;
  assert.equal(next.shots.length, 3); assert.equal(last.run, undefined); assert.ok(last.seconds >= 0.5 && last.seconds < 0.7); assert.ok(Math.abs(lengthOf(next.shots) - lengthOf(v.shots)) < 1e-6);
  assert.deepEqual(settle(next, clips), next, "doing it twice changes nothing"); assert.deepEqual(tidyVideo(next, clips, [], "x", false), next, "and it can be built as it is");
});

test("an ending is left alone when it is calm, or when the reference really flashes to its last frame", () => {
  const calm = film({ shots: [run("abcdef"), { clip: "a", seconds: 1 }] }), wild = film({ shots: [run("abcdefabcd")] });
  assert.deepEqual(settle(calm, clips), calm); assert.deepEqual(settle(wild, clips, { ref: { seconds: 10, cuts: [9.8, 9.95] } }), wild);
  assert.notDeepEqual(settle(wild, clips, { ref: { seconds: 10, cuts: [9.4] } }), wild);
});

test("the same clip never flashes twice in a row, also where one sequence follows another", () => {
  const v = settle(film({ shots: [{ clip: "a", seconds: 2 }, run("abbcdefacd"), { clip: "e", seconds: 1 }] }), clips), all = order(v);
  assert.ok(!/(.)\1/.test(all), all); assert.equal([...all].sort().join(""), "aaabbccddeef");
  const layered = settle(film({ shots: [{ clip: "a", seconds: 2 }, run("bcdefa"), { clip: "e", seconds: 1 }], layers: [{ ...run("cdb"), at: 1.5, w: 1, h: 1 }] }), clips); assert.notEqual(layered.shots[1].run![0].clip, "b");
  const on = film({ shots: [{ clip: "c", seconds: 1 }, { ...run("ab"), run: [piece("a", 1), piece("a", 1 + 1 / 6), piece("b")], seconds: 0.5 }, { clip: "e", seconds: 1 }] }); assert.deepEqual(settle(on, clips), on, "a clip that plays on is no repeat");
});

test("a scrambled title is made to fit the frame, and other words are only moved inside it", () => {
  const t = (words: string, x = 0.5, kind = "scramble") => settle(film({ style: "wide", shots: [{ clip: "a", seconds: 4 }], texts: [{ words, kind, start: 0, seconds: 3, x, y: 0.5, size: 2.5 }] }), clips).texts[0];
  assert.ok(t("SRI LANKA AND BEYOND").size < 1); assert.ok(t("KRABI", 0.05).x > 0.3); assert.ok(t("KRABI", 0.05, "plain").x > 0.2); assert.equal(t("KRABI", 0.5, "plain").x, 0.5); assert.equal(t("KRABI", 0.05, "plain").size, 2.5);
});

const strips = (ids: string) => ({ bars: true, shots: [{ clip: "a", seconds: 4 }], layers: [...ids].map((id, i) => ({ clip: id, at: i * 0.2, seconds: 3 - i * 0.2, track: i, x: (i + 0.5) / ids.length, y: 0.5, w: 1 / ids.length, h: 1 })) });
const tones = new Map<string, Fact>(([["a", [150, 160, 170]], ["b", [140, 150, 165]], ["c", [90, 60, 20]], ["d", [60, 110, 170]], ["e", [40, 30, 25]], ["f", [155, 165, 160]]] as [string, Tone][]).map(([id, tone]) => [id, { tone, people: null, voices: null }]));
test("strips that look alike, a wrong length and a title on a black bar are reported", () => {
  assert.match(problems(film(strips("abfa")), clips, tones)[0], /look alike/); assert.deepEqual(problems(film(strips("acde")), clips, tones), []); assert.deepEqual(problems(film(strips("abfa")), clips, new Map()), [], "nothing is claimed without colours");
  const v = film({ ...strips("acde"), texts: [{ words: "KRABI", kind: "scramble", start: 0, seconds: 2, y: 0.2 }] });
  assert.equal(problems(v, clips, tones, { seconds: 10, cuts: [] }).length, 2); assert.equal(problems(v, clips, tones, { seconds: 4.2, cuts: [] }).length, 1);
  assert.match(timeline(v), /fade to black: 3\.40-4\.00/); assert.equal(toneName([90, 60, 20]), "medium warm");
});

const fact = (x: Partial<Fact>): Fact => ({ tone: null, people: null, voices: null, ...x });
test("voices are silenced unless asked for, a reel that follows a reference has no clip sound, and hidden shots are silent", () => {
  const facts = new Map([["a", fact({ voices: [[1, 2]] })], ["b", fact({ voices: [] })]]), v = film({ shots: [{ clip: "a", seconds: 1.5, sound: 0.5 }, { clip: "b", seconds: 1.5, sound: 0.5 }, { clip: "a", start: 2.5, seconds: 1.5, sound: 0.5 }], layers: [{ clip: "a", start: 1, at: 0, seconds: 1, w: 0.3, h: 0.3, sound: 0.4 }] });
  const heard = (o: object) => { const x = settle(v, clips, { facts, ...o }); return [...x.shots, ...x.layers].map((s) => s.sound); };
  assert.deepEqual(heard({}), [0, 0.5, 0.5, 0]); assert.deepEqual(heard({ voices: true }), [0.5, 0.5, 0.5, 0.4]); assert.deepEqual(heard({ follows: true, voices: true }), [0, 0, 0, 0]);
  const under = film({ shots: [{ clip: "b", seconds: 1, sound: 0.5 }, { clip: "b", seconds: 2, sound: 0.5 }, { clip: "b", seconds: 1, sound: 0.5 }], layers: [{ ...run("cdefcdefcdef"), at: 0.8, seconds: 2.2, w: 1, h: 1 }] }); assert.deepEqual(settle(under, clips, { facts }).shots.map((s) => s.sound), [0.5, 0, 0.5]);
});

test("a person in front of strips leaves in a white flash with a camera sound, once", () => {
  const s = strips("acde"), v = film({ ...s, layers: [...s.layers, { clip: "a", at: 0, seconds: 1.4, track: 7, w: 1, h: 1, person: true, leave: "cut" }] }), next = settle(v, clips), who = next.layers.find((l) => l.person)!;
  assert.equal(who.leave, "flash"); assert.ok(Math.abs(who.go - 0.15) < 1e-9); assert.equal(next.sounds.filter((x) => x.kind === "shutter").length, 1); assert.deepEqual(settle(next, clips), next);
  const alone = film({ shots: [{ clip: "a", seconds: 4 }], layers: [{ clip: "a", at: 0, seconds: 1.4, w: 1, h: 1, person: true, leave: "fade" }] }); assert.deepEqual(settle(alone, clips), alone);
});

test("a cut-out person who is far away is reported", () => {
  const tall = [...clips, clip("tall", { width: 1080, height: 1920 })], who = (id: string, zoom = 1) => tidyVideo({ title: "x", untitled: true, bars: true, shots: [{ clip: id, seconds: 3 }], layers: [{ clip: id, at: 0, seconds: 1.4, w: 1, h: 1, person: true, zoom, focusY: 0.7 }] } as never, tall, [], "x", false)!;
  const facts = new Map([["a", fact({ people: [{ at: 0.7, box: [0.4, 0.55, 0.45, 0.85] }] })], ["tall", fact({ people: [{ at: 0.6, box: [0.3, 0.53, 0.67, 1] }] })]]);
  assert.match(problems(who("a", 1.6), tall, facts)[0], /too small: 48%/); assert.deepEqual(problems(who("tall"), tall, facts), []); assert.deepEqual(problems(who("b"), tall, facts), [], "nothing is claimed about a clip that was not measured");
});

const seen = (x: { words?: [number, number, number, number][]; detail?: number }) => fact({ views: [{ at: 1, words: x.words ?? [], detail: Array(100).fill(x.detail ?? 10) }] });
const title = (seconds: number) => ({ words: "THAILAND", kind: "scramble", start: 0, seconds, x: 0.5, y: 0.5 });
test("signs and busy pictures change places with pictures shown after the title", () => {
  const facts = new Map([..."abcdef"].map((id) => [id, seen(id === "b" ? { words: [[0.2, 0.4, 0.8, 0.5]] } : id === "c" ? { detail: 30 } : {})])), v = film({ shots: [run("abcdef"), { clip: "a", start: 3, seconds: 1 }], texts: [title(0.5)] });
  assert.match(problems(v, clips, facts)[0], /behind the title.*b at 0\.17, c at 0\.33/); const next = settle(v, clips, { facts }), all = order(next);
  assert.deepEqual(problems(next, clips, facts), []); assert.ok(!/[bc]/.test(all.slice(0, 3)), all); assert.equal([...all].sort().join(""), "aabcdef"); assert.ok(!/(.)\1/.test(all.slice(0, 6)), all); assert.deepEqual(settle(next, clips, { facts }), next);
  const long = film({ shots: [run("abcdef"), { clip: "a", start: 3, seconds: 1 }], texts: [title(2)] }); assert.equal(problems(settle(long, clips, { facts }), clips, facts).length, 1, "with nowhere to move them, it is reported");
  const label = film({ shots: [run("abcdef"), { clip: "a", start: 3, seconds: 1 }], texts: [{ ...title(2), kind: "pill", words: "Night market" }] }); assert.deepEqual(problems(label, clips, facts), [], "a small label may stand on a sign"); assert.deepEqual(settle(label, clips, { facts }), label);
});

test("an empty picture gives its time to its neighbour, judged by the part that is shown", () => {
  const facts = new Map([..."abcdef"].map((id) => [id, seen({ detail: id === "c" ? 1 : 10 })])), v = film({ shots: [run("abcdef"), { clip: "a", start: 3, seconds: 1 }] });
  assert.equal(order(settle(v, clips, { facts })), "abbdefa"); assert.deepEqual(problems(settle(v, clips, { facts }), clips, facts), []);
  const half = Array.from({ length: 100 }, (_, i) => (i < 50 ? 1 : 10)), tall = clip("tall", { width: 1080, height: 1920 }), at = (focusY: number) => view(fact({ views: [{ at: 1, words: [], detail: half }] }), tall, 16 / 9, { clip: "tall", start: 1, zoom: 1, focusX: 0.5, focusY })!.detail;
  assert.equal(at(0), 1); assert.equal(at(1), 10);
});

test("words stay on their shots when soft transitions shorten the film", () => {
  const at = [0, 1, 2, 3], v = film({ shots: at.map((_, i) => ({ clip: "abcd"[i], start: 0, seconds: 1, transition: i ? "dissolve" : "cut" })), texts: at.map((t) => ({ words: `stop ${t}`, kind: "pill", start: t, seconds: 0.8 })) });
  assert.ok(layout(v.shots)[3].start < 2); const next = settle(v, clips); layout(next.shots).forEach((x, i) => assert.ok(Math.abs(x.start - at[i]) < 0.04, `shot ${i} at ${x.start}`)); assert.equal(next.shots[3].transition, "dissolve"); assert.deepEqual(settle(next, clips), next, "doing it twice changes nothing");
  const real = layout(v.shots).map((x) => x.start), right = film({ ...v, texts: real.map((t) => ({ words: "stop", kind: "pill", start: t, seconds: 0.5 })) }); assert.deepEqual(settle(right, clips), right, "times that already fit are left alone");
  const short = clips.map((c) => (c.id === "b" ? { ...c, seconds: 1.2 } : c)), cut = settle(v, short); assert.equal(cut.shots[2].transition, "cut"); assert.ok(Math.abs(layout(cut.shots)[3].start - 3) < 0.04);
});

test("the numbers of a reference are read back from its study", () => {
  assert.deepEqual(measuredIn("Video, 13.54 s, 1080x1920.\nMeasured picture changes at: 9.57, 13.03\nSound starts"), { seconds: 13.54, cuts: [9.57, 13.03] });
  assert.deepEqual(measuredIn("Reference x: Video, 5.00 s, 1x1.\nMeasured picture changes at: none"), { seconds: 5, cuts: [] }); assert.equal(measuredIn("Picture: refs/a.jpg"), undefined);
});

test("every skill has a proper header, and every skill the app asks for exists", () => {
  const home = new URL("../.agents/skills/", import.meta.url), names = readdirSync(home);
  for (const n of names) { const all = readFileSync(new URL(`${n}/SKILL.md`, home), "utf8"); assert.match(all, new RegExp(`^---\\nname: ${n}\\ndescription: .{40,1024}\\n---\\n`)); assert.ok(!/^description:.*: /m.test(all.split("\n---")[0]), `${n}: a colon and space would break the header`); assert.ok(skill(n).length > 200); }
  const asked = [...readFileSync(new URL("../server/claude.ts", import.meta.url), "utf8").matchAll(/skill\("([\w-]+)"\)/g)].map((m) => m[1]); assert.ok(asked.length >= 6); for (const n of asked) assert.ok(names.includes(n), n);
  assert.ok(existsSync(new URL("../.claude/skills/edit-video/SKILL.md", import.meta.url)), "Claude Code finds the same files");
});

test("stickers and a voice are kept when they can be built, and dropped when they cannot", () => {
  const v = film({ shots: [{ clip: "a", seconds: 3 }, { clip: "b", seconds: 3 }], stickers: [{ kind: "star", at: 0.2, seconds: 9, x: 0.1, y: 0.2, size: 0.2, tilt: 5 }, { kind: "cutout", at: 0, seconds: 1, clip: "gone" }, { kind: "print", at: 1, seconds: 1, clip: "c", start: 99 }, { kind: "sofa" }], voice: { who: "nobody", speed: 9, lines: [{ words: " Hello   there. ", at: 0 }, { words: "...", at: 2 }] } });
  assert.deepEqual(v.stickers!.map((s) => s.kind), ["star", "print"]); assert.ok(v.stickers![0].at + v.stickers![0].seconds <= 6.001); assert.ok(v.stickers![1].start! < 5);
  assert.equal(v.voice!.who, "af_heart"); assert.equal(v.voice!.speed, 1.3); assert.deepEqual(v.voice!.lines.map((l) => l.words), ["Hello there."]);
  assert.deepEqual(tidyVideo(v, clips, [], "x", false), v, "tidying twice changes nothing");
  const plain = film({ shots: [{ clip: "a", seconds: 3 }] }); assert.ok(!("stickers" in plain) && !("voice" in plain), "older videos stay exactly as they were");
});

test("spoken lines never talk over each other, stay inside the film, and too long ones are reported", () => {
  const line = (words: string, at: number, seconds: number) => ({ words, at, seconds, times: words.split(" ").map((_, i) => i * 0.2), file: "0123456789abcdef" });
  const q = queue([line("one two", 0, 2), line("three four", 1, 2), line("five six", 5.5, 1.5)], 7); q.forEach((l, i) => { assert.ok(l.at >= 0 && l.at + l.seconds <= 7); if (i) assert.ok(l.at >= q[i - 1].at + q[i - 1].seconds); });
  const v = film({ shots: [{ clip: "a", seconds: 3 }, { clip: "b", seconds: 3 }], voice: { who: "af_heart", speed: 1.1, lines: [line("a very long line about nothing", 0, 4), line("then this", 1.5, 1)] } });
  assert.match(problems(v, clips, new Map()).join(), /takes 4.00 s but has 1.50 s/); assert.match(problems({ ...v, voice: { ...v.voice!, lines: [line("x", 0, 9)] } }, clips, new Map()).join(), /voice needs/);
  const html = compose(v, v.shots.map(() => null)); assert.match(html, /line1\.wav/); assert.match(html, /class="say"/);
});

test("clips are never heard talking under a voice", () => {
  const facts = new Map([["a", { tone: null, people: null, voices: [[0, 4]] as [number, number][] }]]), shots = [{ clip: "a", seconds: 2, sound: 0.5 }, { clip: "b", seconds: 2, sound: 0.2 }];
  const v = settle(film({ shots, voice: { lines: [{ words: "hello", at: 0 }] } }), clips, { facts, follows: true, voices: true }); assert.deepEqual(v.shots.map((s) => s.sound), [0, 0.2]);
});

test("round letters and script stay inside the frame", () => {
  const t = (kind: string, words: string, x: number, size: number) => settle(film({ shots: [{ clip: "a", seconds: 4 }], texts: [{ words, kind, x, size, seconds: 3 }] }), clips).texts[0];
  assert.ok(t("bubble", "island hopping", 0.3, 1.5).x > 0.4); assert.ok(t("bubble", "south phuket", 0.8, 1.5).x < 0.65); assert.equal(t("bubble", "day 1", 0.3, 1.4).x, 0.3);
  assert.equal(t("script", "Krabi", 0.5, 3.4).size, 3.4); assert.ok(t("script", "Chiang Mai Rai", 0.5, 4).size < 2);
});

test("words keep clear of a script title, and stickers stay in the frame", () => {
  const v = settle(film({ shots: [{ clip: "a", seconds: 4 }], texts: [{ words: "my trip from", kind: "bubble", x: 0.4, y: 0.4, size: 1.4, seconds: 3 }, { words: "Krabi", kind: "script", y: 0.45, size: 3.4, seconds: 3 }, { words: "to Phuket", kind: "bubble", y: 0.5, size: 1.4, seconds: 3 }], stickers: [{ kind: "star", at: 0, seconds: 1, x: 0, y: 1, size: 0.2 }, { kind: "star", at: 0, seconds: 1, x: 0.5, y: 0.5, size: 0.2 }] }), clips);
  assert.ok(v.texts[0].y < 0.33 && v.texts[2].y > 0.55); assert.equal(v.texts[1].y, 0.45); assert.ok(v.stickers![0].x > 0.08 && v.stickers![0].y < 0.96); assert.equal(v.stickers![1].x, 0.5);
  const again = settle(v, clips); again.texts.forEach((t, i) => assert.ok(Math.abs(t.y - v.texts[i].y) < 1e-6, "doing it twice changes nothing"));
});
