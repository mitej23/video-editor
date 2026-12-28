// A recipe is a stretch of a film as plain data, with its pictures taken out. Any effect made in the editor can be kept this way and used again, in another film or another trip.
import { layout, lengthOf, lookToGrade, pickFlashes, tidyLook, tidyVideo } from "./plan.ts";
import { SIZES, STYLES, type Aspect, type Clip, type ClipGrade, type Layer, type Notes, type Piece, type Shot, type Sound, type Sticker, type Text, type Video } from "./types.ts";

/** An empty place for a picture: how many seconds of a clip it needs, whether a person must be in it, and the colours it had, if they were kept. */
export type Hole = { need: number; person?: true; grade?: ClipGrade };
/** The part a recipe plays in a video. The library is sorted by this, because that is what somebody is looking for. */
export const JOBS = { opening: { name: "Openings", one: "An opening", ask: "How should it begin?" }, middle: { name: "In the middle", one: "Something for the middle", ask: "What should keep it moving?" }, ending: { name: "Endings", one: "An ending", ask: "How should it end?" }, whole: { name: "Whole videos", one: "A whole video", ask: "Start with everything in place" } } as const;
export type Job = keyof typeof JOBS;
/** In shots, layers and stickers, clip is "#" and the number of a hole, and start counts from the start of that hole's picture. */
export type Recipe = { id: string; name: string; job: Job; use: string; show: number; // what it is for, when to choose it, and the moment that shows it best
  aspect: Aspect; style: Video["style"]; bars?: true; seconds: number; holes: Hole[]; shots: Shot[]; layers: Layer[]; texts: Text[]; stickers: Sticker[]; sounds: Sound[] };
export type Parts = Pick<Video, "shots" | "layers" | "texts" | "sounds"> & Pick<Video, "stickers" | "grades">;

const WINDOW = 8, near = (s: number) => Math.round(s * 1e9) / 1e9; // uses of one clip further apart than this are separate pictures
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** Everything in a film that shows a clip, as things whose clip, start and focus can be read and replaced. A slow shot asks for its full length, in case the next clip cannot be slowed down. */
function uses(parts: Pick<Recipe, "shots" | "layers" | "stickers">): { at: Partial<Piece>; need: number; person?: boolean }[] {
  const of = (s: Shot | Layer) => (s.run ? s.run.map((x) => ({ at: x, need: s.each ?? 0.2 })) : [{ at: s, need: s.seconds * Math.max(1, s.speed), person: "person" in s && !!s.person }]);
  return [...parts.shots.flatMap((s) => [...of(s), ...(s.wall ?? []).map((x) => ({ at: x, need: 0.1 }))]), ...parts.layers.flatMap(of), ...parts.stickers.filter((s) => s.clip).map((s) => ({ at: s, need: 0.1 }))];
}

/** Takes `count` shots and everything lying over them out of a film. Also gives the pictures that were in the holes. Music and the spoken voice belong to the film and stay there. */
export function takeRecipe(v: Video, first: number, count: number, name: string, colours = false, job: Job = "middle"): { recipe: Recipe; pictures: Piece[] } {
  const places = layout(v.shots), shots = copy(v.shots.slice(first, first + count)), from = places[first].start, seconds = near(lengthOf(shots)), to = from + seconds;
  const until = Math.min(to, places[first + count]?.start ?? to); // what starts once the next shot is arriving belongs to that one
  const inside = (at: number) => at >= from - 1e-3 && at < until - 0.05, left = (at: number, long: number) => near(Math.min(long, to - at));
  const parts = { shots, layers: copy(v.layers.filter((l) => inside(l.at))).map((l) => ({ ...l, seconds: left(l.at, l.seconds), at: near(l.at - from) })), stickers: copy((v.stickers ?? []).filter((s) => inside(s.at))).map((s) => ({ ...s, seconds: left(s.at, s.seconds), at: near(s.at - from) })) };
  const all = uses(parts), groups: { clip: string; start: number; end: number; person: boolean; used: Partial<Piece>[] }[] = [];
  for (const u of all.toSorted((a, b) => (a.at.start ?? 0) - (b.at.start ?? 0))) {
    const start = u.at.start ?? 0, g = groups.find((x) => x.clip === u.at.clip && start - x.start < WINDOW);
    if (g) { g.end = Math.max(g.end, start + u.need); g.person ||= !!u.person; g.used.push(u.at); } else groups.push({ clip: u.at.clip!, start, end: start + u.need, person: !!u.person, used: [u.at] });
  }
  const order = new Map(all.map((u, i) => [u.at, i])); groups.sort((a, b) => Math.min(...a.used.map((x) => order.get(x)!)) - Math.min(...b.used.map((x) => order.get(x)!)));
  const pictures = groups.map((g) => { const one = g.used.find((x) => x.focusX !== undefined); return { clip: g.clip, start: g.start, focusX: one?.focusX ?? 0.5, focusY: one?.focusY ?? 0.5 }; });
  const holeOf = new Map(groups.flatMap((g, i) => g.used.map((x) => [x, i] as const)));
  for (const s of shots) if (s.wallOwn) for (const c of Object.values(s.wallOwn)) if (c.clip) { const x = s.wall?.find((w) => w.clip === c.clip); if (x) c.clip = `#${holeOf.get(x)}`; else delete c.clip; }
  groups.forEach((g, i) => g.used.forEach((x) => {
    if (x.start !== undefined) x.start = near(x.start - g.start); x.clip = `#${i}`;
    if (g.used.length < 2) { delete x.focusX; delete x.focusY; } // where to look belongs to the picture, unless the effect shows several parts of one
  }));
  for (const s of [...shots, ...parts.layers]) if (s.run) Object.assign(s, { clip: s.run[0].clip, start: s.run[0].start });
  return { pictures, recipe: { id: "", name, job, use: "", show: near(seconds * 0.4), aspect: v.aspect, style: v.style, ...(v.bars && { bars: true as const }), seconds, ...parts,
    holes: groups.map((g) => ({ need: near(g.end - g.start), ...(g.person && { person: true as const }), ...(colours && { grade: v.grades?.[g.clip] ?? { grade: lookToGrade(v.look) } }) })),
    texts: copy(v.texts.filter((t) => inside(t.start))).map((t) => ({ ...t, seconds: left(t.start, t.seconds), start: near(t.start - from) })),
    sounds: copy(v.sounds.filter((s) => inside(s.at))).map((s) => ({ ...s, at: near(s.at - from) })) } };
}

/** Chooses a picture for every hole: the best moments that are long enough, each used once while they last. */
export function choosePictures(r: Pick<Recipe, "holes">, clips: Clip[], notes: Record<string, Notes>, seed = 0): Piece[] {
  const byId = new Map(clips.map((c) => [c.id, c])), best = pickFlashes(clips, notes, Math.max(clips.length, r.holes.length), seed), used = new Set<string>();
  const out: (Piece | undefined)[] = r.holes.map(() => undefined);
  // The fussiest holes choose first.
  for (const i of r.holes.map((_, i) => i).sort((a, b) => Number(!!r.holes[b].person) - Number(!!r.holes[a].person) || r.holes[b].need - r.holes[a].need)) {
    const h = r.holes[i], fits = best.filter((x) => { const c = byId.get(x.clip)!; return c.kind === "photo" ? !h.person : c.seconds > h.need + 0.1; });
    const somebody = fits.filter((x) => h.person && notes[x.clip]?.people.trim() && !/^(no|none|nobody)\b/i.test(notes[x.clip].people.trim())), pool = somebody.length ? somebody : fits.length ? fits : best;
    const x = pool.find((y) => !used.has(y.clip)) ?? pool[i % Math.max(1, pool.length)]; if (!x) continue;
    used.add(x.clip); const c = byId.get(x.clip)!; out[i] = { ...x, start: c.kind === "photo" ? 0 : near(Math.max(0, Math.min(x.start, c.seconds - h.need - 0.1))) };
  }
  return out.filter((x) => x !== undefined);
}

/** One chosen clip for a hole, from its best moment that is long enough. */
export function pictureFor(h: Hole, c: Clip, notes: Record<string, Notes>): Piece {
  const m = notes[c.id]?.moments[0]; return { clip: c.id, start: c.kind === "photo" ? 0 : near(Math.max(0, Math.min(m?.start ?? 0, c.seconds - h.need - 0.1))), focusX: 0.5, focusY: 0.5 };
}

/** Puts pictures into the holes, and checks the result like any other edit. Null when the trip has nothing to put in. */
export function useRecipe(r: Recipe, pictures: Piece[], clips: Clip[]): Parts | null {
  if (!pictures.length) return null;
  const parts = copy({ shots: r.shots, layers: r.layers, texts: r.texts, stickers: r.stickers, sounds: r.sounds }), hole = (clip: unknown) => { const n = /^#(\d+)$/.exec(String(clip)); return n ? pictures[Number(n[1]) % pictures.length] : undefined; };
  for (const s of parts.shots) for (const c of Object.values(s.wallOwn ?? {})) if (c.clip) c.clip = hole(c.clip)?.clip;
  for (const { at } of uses(parts)) { const p = hole(at.clip); if (!p) continue; at.clip = p.clip; at.start = near(p.start + (at.start ?? 0)); at.focusX ??= p.focusX; at.focusY ??= p.focusY; }
  for (const s of [...parts.shots, ...parts.layers]) if (s.run) Object.assign(s, { clip: s.run[0].clip, start: s.run[0].start });
  const grades = Object.fromEntries(r.holes.flatMap((h, i) => (h.grade && pictures[i] ? [[pictures[i].clip, h.grade]] : [])));
  const v = tidyVideo({ title: r.name, aspect: r.aspect, ...parts, grades }, clips, [], "recipe", false); if (!v) return null;
  // Checked as a film of its own, its first shot had to start with a cut. In the middle of another film it need not.
  const first = r.shots[0]; if (v.shots[0].transition !== first.transition) v.shots[0] = { ...v.shots[0], transition: first.transition, ...(first.spot && { spot: first.spot }) };
  return { shots: v.shots, layers: v.layers, texts: v.texts, sounds: v.sounds, ...(v.stickers && { stickers: v.stickers }), ...(v.grades && { grades: v.grades }) };
}

const NAME = 40;
/** What is read back from disk or sent by the page. The parts themselves are checked when the recipe is used. */
export function tidyRecipe(raw: Partial<Recipe> | null | undefined, id: string): Recipe | null {
  const list = <T,>(x: unknown, most: number) => (Array.isArray(x) ? x.filter((y) => y && typeof y === "object").slice(0, most) as T[] : []), shots = list<Shot>(raw?.shots, 150), name = String(raw?.name ?? "").replace(/\s+/g, " ").trim().slice(0, NAME);
  if (!shots.length || !name) return null;
  const r: Recipe = { id, name, job: Object.hasOwn(JOBS, String(raw?.job)) ? raw!.job! : "middle", use: String(raw?.use ?? "").slice(0, 200), show: Number(raw?.show) || (Number(raw?.seconds) || 0) * 0.4, aspect: raw?.aspect && raw.aspect in SIZES ? raw.aspect : "9:16", style: STYLES.find((x) => x === raw?.style) ?? "clean", ...(raw?.bars === true && { bars: true as const }), seconds: Number(raw?.seconds) || 0, holes: list<Hole>(raw?.holes, 400).map((h) => ({ ...h, need: Math.max(0, Number(h.need) || 0) })), shots, layers: list(raw?.layers, 40), texts: list(raw?.texts, 40), stickers: list(raw?.stickers, 40), sounds: list(raw?.sounds, 200) };
  return uses(r).every((u) => /^#\d+$/.test(String(u.at.clip))) ? r : null; // a trip's own clips never travel with it
}

/** The words of a recipe that can be changed before it is added, by where they are. */
export const wordsOf = (r: Pick<Recipe, "texts">) => r.texts.flatMap((t, i) => (["above", "words", "detail"] as const).flatMap((k) => (t[k] ? [{ key: `${i}.${k}`, at: t.start + Math.min(1.2, t.seconds * 0.7), value: t[k]!, small: k !== "words" }] : [])));
export const withWords = (r: Recipe, said: Record<string, string>): Recipe => ({ ...r, texts: r.texts.map((t, i) => { const x = { ...t }; for (const k of ["above", "words", "detail"] as const) if (`${i}.${k}` in said) x[k] = said[`${i}.${k}`]; return x; }) });
/** Puts the trip's own name where a recipe asks for it. A long name would run off the picture, so its first word is used, or none of it. */
export function named(r: Recipe, trip: string): Recipe {
  const name = [trip.trim(), trip.trim().split(/\s+/)[0]].find((x) => x && x.length <= 12) ?? "Far away", put = (x: string) => x.replace("{trip}", name).replace("{TRIP}", name.toUpperCase());
  return { ...r, texts: r.texts.map((t) => ({ ...t, words: put(t.words), ...(t.above && { above: put(t.above) }), ...(t.detail && { detail: put(t.detail) }) })) };
}
/** A recipe as a film of its own: for showing it, and for starting a video from it. */
export const asFilm = (r: Recipe, parts: Parts): Video => ({ id: r.id, title: r.name, subtitle: "", ending: "", why: "", untitled: true, aspect: r.aspect, style: r.style, ...(r.bars && { bars: true }), music: "", musicStart: 0, look: tidyLook(), ...parts });
