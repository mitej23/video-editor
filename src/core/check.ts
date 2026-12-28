// What the editor knows about a draft that its maker could not see. Plain code: no model and no harness, so whoever makes the edit is checked the same way.
import { FADE, FPS, flashes, framing, layout, lengthOf, pictureSize } from "./plan.ts";
import { GAP } from "./voices.ts";
import { SIZES, type Clip, type Layer, type Piece, type Shot, type Sticker, type Text, type Video } from "./types.ts";

/** The average colour of a clip, 0 to 255 for red, green and blue. */
export type Tone = [number, number, number];
/** Left, top, right and bottom, as parts of the picture. */
export type Box = [number, number, number, number];
/** What was measured in a clip. Null is not measured. `box` is the largest person, `words` is lettering such as signs, and `detail` is a grid of 10 by 10, row by row. */
export type Fact = { tone: Tone | null; people: { at: number; box: Box | null }[] | null; voices: [number, number][] | null; views?: { at: number; words: Box[]; detail: number[] }[] | null };
/** What was measured in the video a draft follows. */
export type Measured = { seconds: number; cuts: number[] };

const f = (n: number) => n.toFixed(2);
/** How long the last picture stays, at least. It covers most of the fade to black. */
export const HOLD = 0.5;
/** Neighbouring pictures under this read as one. Good edits of the test reel measured 56 and more, dull ones 39 and less. */
export const ALIKE = 45;

export const toneName = ([r, g, b]: Tone) => { const l = 0.21 * r + 0.72 * g + 0.07 * b; return `${l < 60 ? "dark" : l < 115 ? "medium" : "bright"} ${r - b > 18 ? "warm" : b - r > 10 ? "blue" : g - r > 10 ? "green" : "neutral"}`; };
const apart = (a: Tone, b: Tone) => a.reduce((n, x, i) => n + Math.abs(x - b[i]), 0) / 3;

/** A cut-out person is the first thing seen, so they must fill at least this much of the picture's height. */
export const LARGE = 0.6;
/** How much of the picture's height the largest person fills, once framed. Over 1 means they reach past its edges. */
export function personSize(f: Fact | undefined, c: Clip, box: number, s: Pick<Shot, "start" | "seconds" | "zoom" | "focusX" | "focusY">): number | null {
  if (!f?.people?.length) return null;
  const mid = s.start + s.seconds / 2, near = f.people.toSorted((a, b) => Math.abs(a.at - mid) - Math.abs(b.at - mid))[0].box, k = framing(c.width / c.height, box, s);
  if (!near || k.x + near[2] * k.w <= 0 || k.x + near[0] * k.w >= 1) return 0;
  return (near[3] - near[1]) * k.h;
}
/** Under this, a picture is little more than haze or a plain sky: the one that looked empty measured 2.5, and the plainest good one 3.3. */
export const EMPTY = 3;
/** Over this, a picture is too busy to read a title on, such as a night market. */
export const BUSY = 25;
type Framed = Pick<Shot, "clip" | "start" | "zoom" | "focusX" | "focusY">;
/** What the viewer sees of a clip once it is framed: whether it would clash with a title, by lettering or by being busy, and how much detail. */
export function view(f: Fact | undefined, c: Clip | undefined, box: number, s: Framed): { clash: boolean; detail: number } | null {
  if (!f?.views?.length || !c) return null;
  const near = f.views.toSorted((a, b) => Math.abs(a.at - s.start) - Math.abs(b.at - s.start))[0], k = framing(c.width / c.height, box, s), x = (n: number) => k.x + n * k.w, y = (n: number) => k.y + n * k.h;
  const cells = near.detail.filter((_, i) => { const cx = x(((i % 10) + 0.5) / 10), cy = y((Math.floor(i / 10) + 0.5) / 10); return cx > 0 && cx < 1 && cy > 0 && cy < 1; });
  const detail = cells.reduce((a, b) => a + b, 0) / Math.max(1, cells.length);
  return { clash: detail > BUSY || near.words.some((b) => Math.min(1, x(b[2])) - Math.max(0, x(b[0])) > 0.1 && Math.min(0.9, y(b[3])) - Math.max(0.1, y(b[1])) > 0.03), detail };
}
/** Voices during a stretch of a clip. */
const speaks = (f: Fact | undefined, s: Shot | Layer) => (f?.voices ?? []).some(([a, b]) => a < s.start + s.seconds * s.speed && b > s.start);

/** Whether a picture is only the one before it, playing on. */
const playsOn = (a: Piece, b: Piece, gap: number) => a.clip === b.clip && Math.abs(b.start - a.start - gap) < 0.05;
const covers = (l: Layer) => !l.person && l.w >= 0.99 && l.h >= 0.99 && l.opacity >= 0.99;
const lastOf = (s: Shot | Layer): string => (s.run ? flashes(s).at(-1)!.piece.clip : s.clip);
/** The clip that fills the picture just before a shot starts. */
function before(v: Video, i: number): string | null {
  const at = layout(v.shots)[i].start, top = v.layers.filter((l) => covers(l) && l.at < at - 0.01 && Math.abs(l.at + l.seconds - at) < 0.05).sort((a, b) => b.track - a.track)[0];
  return top ? lastOf(top) : i ? lastOf(v.shots[i - 1]) : null;
}

/** Moves a flash away from the same clip just before it, by swapping it with a later one. */
function spread<T extends Shot | Layer>(s: T, was: string | null): T {
  if (!s.run) return s;
  const run = [...s.run], gap = s.each!;
  for (let i = 0; i < run.length; i++) {
    const prev = i ? run[i - 1].clip : was;
    if (run[i].clip !== prev || (i && playsOn(run[i - 1], run[i], gap))) continue;
    const j = run.findIndex((x, k) => k > i && x.clip !== prev && run[k - 1].clip !== run[i].clip && run[k + 1]?.clip !== run[i].clip);
    if (j > 0) [run[i], run[j]] = [run[j], run[i]];
  }
  return { ...s, run, clip: run[0].clip, start: run[0].start, focusX: run[0].focusX, focusY: run[0].focusY };
}

/** Everything that fills the picture, when it is seen, and its shape. */
const full = (v: Video) => { const at = layout(v.shots), [w, h] = pictureSize(v), over = v.layers.filter(covers); return [...v.shots.map((s, i) => ({ s: s as Shot | Layer, at: at[i].start, box: w / h, under: over.some((l) => l.at <= at[i].start + 0.05 && l.at + l.seconds >= at[i].start + s.seconds - 0.05) })), ...over.map((s) => ({ s: s as Shot | Layer, at: s.at, box: (s.w * w) / (s.h * h), under: false }))].filter((x) => !x.under); };
/** Only the big scrambled title needs calm pictures. A small label often names the very sign it stands on. */
const titled = (v: Video, from: number, to: number) => v.texts.some((t) => t.kind === "scramble" && t.start < to - 0.05 && t.start + t.seconds > from + 0.05);

/** In flash sequences: a picture with nothing to see gives its time to its neighbour, and signs or busy pictures that would clash with a title change places with pictures shown after it. */
function clear(v: Video, clips: Map<string, Clip>, facts: Map<string, Fact>): Video {
  const next = { ...v, shots: v.shots.map((s) => (s.run ? { ...s, run: [...s.run] } : s)), layers: v.layers.map((l) => (l.run ? { ...l, run: [...l.run] } : l)) };
  const rows = full(next).filter((x) => x.s.run), look = (p: Piece, row: (typeof rows)[number]) => view(facts.get(p.clip), clips.get(p.clip), row.box, { ...p, zoom: row.s.zoom });
  for (const row of rows) {
    const run = row.s.run!, gap = row.s.each!, on = (p: Piece, by: number) => { const c = clips.get(p.clip)!, start = c.kind === "photo" ? 0 : p.start + by; return start >= 0 && (c.kind === "photo" || start + gap < c.seconds - 0.1) ? { ...p, start } : null; };
    run.forEach((p, i) => { if ((look(p, row)?.detail ?? EMPTY) >= EMPTY) return; const other = i ? on(run[i - 1], gap) : run[1] && on(run[1], -gap); if (other && (look(other, row)?.detail ?? EMPTY) >= EMPTY) run[i] = other; });
  }
  const slots = rows.flatMap((row) => { const all = flashes(row.s); return row.s.run!.map((_, i) => ({ row, i, words: all.some((x, k) => k % row.s.run!.length === i && titled(v, row.at + x.from / FPS, row.at + x.to / FPS)) })); });
  const fits = (p: Piece, { row, i }: (typeof slots)[number]) => { const run = row.s.run!; return run[i - 1]?.clip !== p.clip && run[i + 1]?.clip !== p.clip; };
  for (const a of slots) {
    const mine = a.row.s.run![a.i]; if (!a.words || !look(mine, a.row)?.clash) continue;
    const b = slots.find((x) => { const p = x.row.s.run![x.i]; return !x.words && p.clip !== mine.clip && look(p, a.row)?.clash === false && fits(p, a) && fits(mine, x); });
    if (b) { a.row.s.run![a.i] = b.row.s.run![b.i]; b.row.s.run![b.i] = mine; }
  }
  const first = <T extends Shot | Layer>(s: T): T => (s.run ? { ...s, clip: s.run[0].clip, start: s.run[0].start, focusX: s.run[0].focusX, focusY: s.run[0].focusY } : s);
  return { ...next, shots: next.shots.map(first), layers: next.layers.map(first) };
}

/** Lets the last picture of a closing flash sequence stay while the film fades, instead of flashing into the dark. */
function hold(v: Video, clips: Map<string, Clip>, ref?: Measured): Video {
  const s = v.shots.at(-1)!, total = lengthOf(v.shots), keep = Math.round(HOLD * FPS);
  // A reel that really flashes to its last frame is followed. Anything lying over the end is somebody's choice.
  if (!s.run || (ref?.cuts.length && ref.seconds - ref.cuts.at(-1)! < 0.25) || v.layers.some((l) => covers(l) && l.at + l.seconds > total - 0.1)) return v;
  const list = flashes(s), end = Math.round(s.seconds * FPS), last = list.findLast((x) => x.from <= end - keep);
  if (!last || last.from < 6 || last === list.at(-1)) return v;
  const seconds = (end - last.from) / FPS, c = clips.get(last.piece.clip)!;
  if (c.kind === "video" && c.seconds - 0.1 < seconds) return v;
  const { run: _r, each: _e, ...plain } = s;
  return { ...v, shots: [...v.shots.slice(0, -1), { ...s, seconds: last.from / FPS }, { ...plain, ...last.piece, start: c.kind === "photo" ? 0 : Math.min(last.piece.start, c.seconds - 0.1 - seconds), seconds, transition: "cut", effect: "none" }] };
}

/** How wide a letter is in each lettering, as a part of its size. Close estimates, on the safe side. */
const LETTER = { editorial: 0.56, bold: 0.72, clean: 0.58, film: 0.52, wide: 0.82 };
/** Script reaches this far above and below its middle, as a part of its size. */
const CURL = [0.76, 0.62];
/** Keeps words inside the frame: a line that cannot wrap is made smaller, and any text that would run over an edge is moved in. */
function fit(t: Text, v: Video): Text {
  const [w, h] = SIZES[v.aspect], small = t.kind === "pill" || t.kind === "message" || t.kind === "place", em = (small ? 54 : 78) * (Math.min(w, h) / 1080), single = t.kind === "scramble" || t.kind === "script";
  const each = small ? 0.58 : t.kind === "scramble" ? 0.82 : t.kind === "script" || t.kind === "bubble" ? 0.54 : LETTER[v.style], room = t.kind === "pill" || t.kind === "message" || t.kind === "circle" ? 1.7 : 0.4;
  const wide = ((Math.max(t.words.length * each, Math.max(t.detail.length * (t.kind === "place" ? 0.62 : 1), t.above?.length ?? 0) * (t.kind === "place" ? 0.58 : 0.27)) + (single ? 0 : room)) * em) / w;
  const size = single ? Math.max(0.5, Math.min(t.size, 0.92 / wide)) : t.size, half = Math.min(single ? 0.5 : 0.44, (wide * size) / 2 + 0.02), tall = (small ? 0.8 : 0.6) * em * size / h + 0.02;
  return { ...t, size, x: Math.min(1 - half, Math.max(half, t.x)), y: Math.min(1 - tall, Math.max(tall, t.y)) };
}
/** Words above and below a script title keep clear of its curls. */
function clearOf(t: Text, v: Video): Text {
  const [w, h] = SIZES[v.aspect], em = 78 * (Math.min(w, h) / 1080), s = v.texts.find((x) => x.kind === "script" && x !== t && x.start < t.start + t.seconds && t.start < x.start + x.seconds);
  if (!s || t.kind === "script") return t;
  const up = t.y < s.y, gap = ((up ? CURL[0] : CURL[1]) * s.size + 0.5 * t.size) * em / h;
  return Math.abs(t.y - s.y) >= gap ? t : { ...t, y: Math.min(0.95, Math.max(0.05, up ? s.y - gap : s.y + gap)) };
}
/** At most a sliver of a sticker may hang over the edge. */
const inside = (s: Sticker, v: Video): Sticker => { if (s.kind === "cloth") return s; const [w, h] = SIZES[v.aspect], hang = 0.42, x = Math.min(0.5, s.size * hang), y = Math.min(0.5, (s.size * w * hang * (s.kind === "postcard" || s.kind === "ticket" ? 0.6 : 1)) / h); return { ...s, x: Math.min(1 - x, Math.max(x, s.x)), y: Math.min(1 - y, Math.max(y, s.y)) }; };

/** A soft transition overlaps two shots, so the film gets shorter. A model times its words, layers and sounds as if it did not, and they come later and later. Each shot before a transition is made longer by the overlap, so every shot starts when the model meant it to. Left alone when the times already fit. */
function steady(v: Video, clips: Map<string, Clip>): Video {
  let t = 0; const meant = v.shots.map((s) => { const at = t; t += s.seconds; return at; }), real = layout(v.shots).map((x) => x.start), cues = [...v.texts.map((x) => x.start), ...v.layers.map((x) => x.at), ...v.sounds.map((x) => x.at), ...(v.stickers ?? []).map((x) => x.at), ...(v.voice?.lines ?? []).map((x) => x.at)];
  const late = meant.map((x, i) => x - real[i]), moved = late.findIndex((x) => x > 0.05);
  if (moved < 0) return v;
  const off = (starts: number[]) => cues.filter((c) => c > real[moved] - 0.05).reduce((sum, c) => sum + Math.min(0.5, ...starts.map((x) => Math.abs(c - x))), 0);
  if (off(meant) >= off(real)) return v;
  const shots = v.shots.map((s) => ({ ...s }));
  for (let i = 1; i < shots.length; i++) for (let n = 0; n < 4; n++) {
    const gap = meant[i] - layout(shots)[i].start, was = shots[i - 1], c = clips.get(was.clip)!; if (gap < 0.02) break;
    if (!was.run && c.kind === "video" && was.start + (was.seconds + gap) * was.speed > c.seconds - 0.1) { shots[i].transition = "cut"; break; } // The clip has nothing more to show.
    was.seconds += gap;
  }
  return { ...v, shots };
}

/** Decides which clips are heard. Following a reference, none are: its sound is made of effects or music. Otherwise voices nobody asked for are silenced, and so is a shot hidden behind others. */
function hush(v: Video, facts: Map<string, Fact>, o: { follows: boolean; voices: boolean }): Video {
  const at = layout(v.shots), hidden = (from: number, to: number) => { let t = from; for (const l of v.layers.filter(covers).sort((a, b) => a.at - b.at)) if (l.at <= t + 0.05) t = Math.max(t, l.at + l.seconds); return t >= to - 0.05; };
  const mute = (s: Shot | Layer) => (o.follows && !v.voice) || ((!o.voices || !!v.voice) && speaks(facts.get(s.clip), s));
  return { ...v, shots: v.shots.map((s, i) => (s.sound && (mute(s) || hidden(at[i].start, at[i].start + s.seconds)) ? { ...s, sound: 0 } : s)), layers: v.layers.map((l) => (l.sound && mute(l) ? { ...l, sound: 0 } : l)) };
}

/** A person standing in front of other pictures leaves in a flash of white with a camera sound, which is what makes them stand out. */
function highlight(v: Video): Video {
  const sounds = [...v.sounds], layers = v.layers.map((l) => {
    const end = l.at + l.seconds, over = v.layers.some((x) => x !== l && !x.person && x.at < end - 0.1 && x.at + x.seconds > end + 0.1);
    if (!l.person || !over || end > lengthOf(v.shots) - 0.1) return l;
    if (!sounds.some((s) => s.kind === "shutter" && Math.abs(s.at - end) < 0.3)) sounds.push({ kind: "shutter", at: Math.round((end - 0.13) * FPS) / FPS, seconds: 0.22, volume: 0.6, every: 2 / FPS });
    return { ...l, leave: "flash" as const, go: Math.min(0.15, l.seconds / 2) };
  });
  return { ...v, layers, sounds };
}

/** Repairs what has one right answer. Only for edits a model has just made: what a person set by hand is never touched. */
export function settle(v: Video, clips: Clip[], o: { ref?: Measured; facts?: Map<string, Fact>; follows?: boolean; voices?: boolean } = {}): Video {
  v = steady(v, new Map(clips.map((c) => [c.id, c])));
  v = highlight(hush(v, o.facts ?? new Map(), { follows: !!o.follows, voices: !!o.voices }));
  const layers = v.layers.map((l) => spread(l, null)), next = { ...v, layers, shots: [...v.shots], texts: v.texts.map((t) => fit(t, v)), ...(v.stickers && { stickers: v.stickers.map((x) => inside(x, v)) }) };
  next.texts = next.texts.map((t) => clearOf(t, next));
  next.shots.forEach((s, i) => { next.shots[i] = spread(s, before(next, i)); });
  const byId = new Map(clips.map((c) => [c.id, c]));
  return hold(o.facts ? clear(next, byId, o.facts) : next, byId, o.ref);
}

/** Pictures standing next to each other at the same time, such as six strips, from left to right. */
const sideBySide = (v: Video) => { const row = v.layers.filter((l) => !l.person && !l.run && l.w <= 0.35 && l.h >= 0.9).sort((a, b) => a.x - b.x); return row.length > 2 && Math.max(...row.map((l) => l.at)) < Math.min(...row.map((l) => l.at + l.seconds)) ? row : []; };

/** What is still weak and needs judgement. Empty means the draft can stand. */
export function problems(v: Video, clips: Clip[], facts: Map<string, Fact>, ref?: Measured): string[] {
  const out: string[] = [], total = lengthOf(v.shots), row = sideBySide(v), seen = row.map((l) => facts.get(l.clip)?.tone);
  if (row.length && seen.every((t) => t)) {
    const gaps = seen.slice(1).map((t, i) => Math.round(apart(seen[i]!, t!))), mean = Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
    if (mean < ALIKE) out.push(`The pictures side by side look alike: ${row.map((l, i) => `${l.clip} ${toneName(seen[i]!)}`).join(", ")}. Colour difference between neighbours ${gaps.join(", ")}, average ${mean}; under ${ALIKE} they blur into one picture. Mix dark, warm, blue and green.`);
  }
  const byId = new Map(clips.map((c) => [c.id, c])), [w, h] = pictureSize(v);
  for (const l of v.layers.filter((x) => x.person)) {
    const size = personSize(facts.get(l.clip), byId.get(l.clip)!, (l.w * w) / (l.h * h), l);
    if (size === null || size * l.h >= LARGE) continue;
    out.push(`The cut-out person in ${l.clip} is too small: ${Math.round(size * l.h * 100)}% of the picture's height, and it needs ${LARGE * 100}%. Use a clip where one calm person is large, best seen from behind, starting when they are largest (the footage log gives the size and time), and change the shot under it to match. If there is none, zoom in.`);
  }
  const signs = new Set<string>(), bare = new Set<string>();
  for (const x of full(v)) for (const p of x.s.run ? flashes(x.s).map((q) => ({ ...q.piece, zoom: x.s.zoom, from: x.at + q.from / FPS, to: x.at + q.to / FPS })) : [{ ...x.s, from: x.at, to: x.at + x.s.seconds }]) {
    const seen = view(facts.get(p.clip), byId.get(p.clip), x.box, p);
    if (seen?.clash && titled(v, p.from, p.to)) signs.add(`${p.clip} at ${f(p.from)}`);
    if (seen && seen.detail < EMPTY) bare.add(`${p.clip} at ${f(p.from)}`);
  }
  if (signs.size) out.push(`Signs or busy pictures behind the title make it hard to read: ${[...signs].join(", ")} s. Show those pictures after the title has gone, or use others.`);
  if (bare.size) out.push(`Almost nothing can be seen in: ${[...bare].join(", ")} s. Frame a part with something in it, with focusX and focusY, or use another clip.`);
  if (ref && Math.abs(total - ref.seconds) > Math.max(1, ref.seconds * 0.15)) out.push(`The film is ${f(total)} s long, but the reference is ${f(ref.seconds)} s.`);
  const lines = v.voice?.lines.filter((l) => l.file) ?? [], needs = lines.reduce((n, l) => n + l.seconds + GAP, 0);
  if (needs > total) out.push(`The voice needs ${f(needs)} s and the film is ${f(total)} s. Cut or shorten lines.`);
  lines.forEach((l, i) => { const room = (lines[i + 1]?.at ?? total - 0.15) - l.at; if (l.seconds > room + 0.6) out.push(`The spoken line ${JSON.stringify(l.words)} takes ${f(l.seconds)} s but has ${f(room)} s before the next one, so what follows is spoken over the wrong pictures. Shorten it to about ${Math.floor((l.words.length * room) / l.seconds)} letters, or give its picture more time.`); });
  if (v.bars) for (const t of v.texts) if (t.kind === "scramble" && (t.y < 0.36 || t.y > 0.64)) out.push(`The title ${JSON.stringify(t.words)} is at y ${f(t.y)}, on a black bar. The picture runs from y 0.34 to 0.66.`);
  return out;
}

/** The draft's timeline in words, with exact times. */
export function timeline(v: Video): string {
  const total = lengthOf(v.shots), what = (s: Shot | Layer) => (s.run ? `flash sequence of ${flashes(s).length} pictures` : `${s.clip}, zoom ${s.zoom}`);
  return [...layout(v.shots).map((l, i) => `shot ${i + 1}: ${f(l.start)}-${f(l.start + l.seconds)} ${what(v.shots[i])}`),
    ...v.layers.map((l, i) => `layer ${i + 1} (track ${l.track}): ${f(l.at)}-${f(l.at + l.seconds)} ${what(l)}${l.person ? ", person cut out" : ""}, ${l.enter} over ${f(l.come)} s, ${l.leave} over ${f(l.go)} s`),
    ...v.texts.map((t) => `text ${JSON.stringify(t.words)}: ${f(t.start)}-${f(t.start + t.seconds)}`), ...(v.stickers ?? []).map((s) => `sticker ${s.kind}: ${f(s.at)}-${f(s.at + s.seconds)} at ${f(s.x)}, ${f(s.y)}, width ${f(s.size)}`), ...(v.voice?.lines ?? []).map((l) => `voice ${JSON.stringify(l.words)}: ${f(l.at)}-${f(l.at + l.seconds)}`),
    `fade to black: ${f(Math.max(0, total - FADE))}-${f(total)}`].join("\n");
}
