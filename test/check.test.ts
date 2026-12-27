import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { problems, settle, timeline, toneName, view, type Fact, type Tone } from "../src/core/check.ts";
import { flashes, lengthOf, tidyVideo } from "../src/core/plan.ts";
import type { Clip, Video } from "../src/core/types.ts";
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

test("a scrambled title is made to fit the frame, and other words are left alone", () => {
  const t = (words: string, x = 0.5, kind = "scramble") => settle(film({ style: "wide", shots: [{ clip: "a", seconds: 4 }], texts: [{ words, kind, start: 0, seconds: 3, x, y: 0.5, size: 2.5 }] }), clips).texts[0];
  assert.ok(t("SRI LANKA AND BEYOND").size < 1); assert.ok(t("KRABI", 0.05).x > 0.3); assert.equal(t("KRABI", 0.05, "plain").x, 0.05); assert.equal(t("KRABI", 0.05, "plain").size, 2.5);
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
});

test("an empty picture gives its time to its neighbour, judged by the part that is shown", () => {
  const facts = new Map([..."abcdef"].map((id) => [id, seen({ detail: id === "c" ? 1 : 10 })])), v = film({ shots: [run("abcdef"), { clip: "a", start: 3, seconds: 1 }] });
  assert.equal(order(settle(v, clips, { facts })), "abbdefa"); assert.deepEqual(problems(settle(v, clips, { facts }), clips, facts), []);
  const half = Array.from({ length: 100 }, (_, i) => (i < 50 ? 1 : 10)), tall = clip("tall", { width: 1080, height: 1920 }), at = (focusY: number) => view(fact({ views: [{ at: 1, words: [], detail: half }] }), tall, 16 / 9, { clip: "tall", start: 1, zoom: 1, focusX: 0.5, focusY })!.detail;
  assert.equal(at(0), 1); assert.equal(at(1), 10);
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
