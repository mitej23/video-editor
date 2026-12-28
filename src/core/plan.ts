// Claude proposes; this file makes sure what gets built is always possible.
import { DIVE, diving, loops, type Spot } from "./dive.ts";
import { restOf, tidySettings } from "./settings.ts";
import { CARD_LIMITS, WALL, type Change } from "./wall.ts";
import { COLOURS, EFFECTS, ENTRANCES, EXITS, STICKERS, TRACKS, TEXTS, TRANSITIONS, VOICES, kindInfo } from "./catalogue.ts";
import { NEUTRAL, clamp, tidyGrade, type Grade } from "./grade.ts";
import { SOUNDS } from "./sounds.ts";
import { SIZES, STYLES, type Clip, type ClipGrade, type Layer, type Look, type Notes, type Piece, type Plan, type Shot, type Sound, type Song, type Sticker, type Text, type Narration, type Video } from "./types.ts";

const num = (v: unknown, lo: number, hi: number, fallback: number) => (Number.isFinite(v) ? clamp(v as number, lo, hi) : fallback);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
export const FPS = 30;
const frame = (s: number) => Math.round(s * FPS) / FPS;
export const MIN_SHOT = 0.1;

export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

const one = <K extends string>(all: Record<K, unknown>, v: unknown, rest: K): K => (typeof v === "string" && Object.hasOwn(all, v) ? (v as K) : rest);

function tidyText(raw: Partial<Text>, total: number): Text | null {
  const words = text(raw.words, 90), start = num(raw.start, 0, Math.max(0, total - 0.5), 0);
  if (!words) return null;
  return { words, detail: text(raw.detail, 60), kind: one(TEXTS, raw.kind, "plain"), start: frame(start), seconds: Math.floor(num(raw.seconds, 0.5, Math.max(0.5, total - start), Math.min(3, total - start)) * FPS + 1e-6) / FPS,
    x: num(raw.x, 0.05, 0.95, 0.5), y: num(raw.y, 0.05, 0.95, 0.4), size: num(raw.size, 0.5, raw.kind === "script" ? 4 : 2.5, 1), colour: one(COLOURS, raw.colour, "white"), ...(text(raw.above, 60) && { above: text(raw.above, 60) }), ...(num(raw.tilt, -180, 180, 0) && { tilt: num(raw.tilt, -180, 180, 0) }) };
}

function tidyRun(raw: Partial<Shot>, clips: Map<string, Clip>): { run: Piece[]; each: number } | null {
  if (!Array.isArray(raw.run)) return null;
  const each = num(raw.each, 2 / FPS, 1, 5 / FPS);
  const run = tidyPieces(raw.run, clips, each);
  return run.length ? { run, each } : null;
}
const tidyPieces = (raw: unknown, clips: Map<string, Clip>, each: number): Piece[] => (Array.isArray(raw) ? raw as Partial<Piece>[] : []).flatMap((x) => { const c = clips.get(String(x?.clip)); return c ? [{ clip: c.id, start: c.kind === "photo" ? 0 : num(x.start, 0, Math.max(0, c.seconds - each - 0.15), 0), focusX: num(x.focusX, 0, 1, 0.5), focusY: num(x.focusY, 0, 1, 0.5) }] : []; }).slice(0, 80);
/** Which picture of a flash sequence shows when, in whole frames. The pace may fall between frames without drifting off the beat. */
export function flashes(s: Pick<Shot, "run" | "each" | "seconds">): { piece: Piece; from: number; to: number }[] {
  const run = s.run ?? [], end = Math.round(s.seconds * FPS), step = (s.each ?? 5 / FPS) * FPS, out: { piece: Piece; from: number; to: number }[] = [];
  for (let i = 0; run.length && Math.round(i * step) < end; i++) out.push({ piece: run[i % run.length], from: Math.round(i * step), to: Math.min(end, Math.round((i + 1) * step)) });
  return out;
}
/** Every clip a film needs, once. */
/** One clip and nothing else: no words, layers, music or movement. It is saved at the size it was filmed, and does not fade out. */
export const bare = (v: Omit<Video, "id">) => { const s = v.shots[0]; return v.shots.length === 1 && !!v.untitled && !v.subtitle && !v.ending && !v.music && !v.bars && !v.texts.length && !v.layers.length && !v.sounds.length && !v.stickers?.length && !v.voice && !s.run && !s.caption && s.speed === 1 && s.zoom === 1 && s.move === "none" && s.effect === "none"; };
/** The shape closest to a picture's own. */
export const shapeOf = (c: Pick<Clip, "width" | "height">) => (Object.keys(SIZES) as (keyof typeof SIZES)[]).toSorted((a, b) => { const off = (k: keyof typeof SIZES) => Math.abs(Math.log(SIZES[k][0] / SIZES[k][1] / (c.width / c.height))); return off(a) - off(b); })[0];
/** Keeps the colours of clips the video uses, in the order they appear. */
export function tidyGrades(raw: unknown, v: Pick<Video, "shots" | "layers">): Pick<Video, "grades"> {
  const all = (raw ?? {}) as Record<string, ClipGrade | undefined>, own = clipsOf(v).flatMap((id) => (Object.hasOwn(all, id) && all[id]?.grade ? [[id, { grade: tidyGrade(all[id].grade), ...(typeof all[id].from === "string" && { from: all[id].from }) }] as const] : []));
  return own.length ? { grades: Object.fromEntries(own) } : {};
}
export const clipsOf = (v: Pick<Video, "shots" | "layers">) => [...new Set([...v.shots, ...v.layers].flatMap((s) => (s.run ? s.run.map((x) => x.clip) : [s.clip, ...("wall" in s && s.wall ? s.wall.map((x) => x.clip) : [])])))];
/** The size of the picture itself, inside any black bars. */
export const pictureSize = (v: Pick<Video, "aspect" | "bars">): [number, number] => { const [w, h] = SIZES[v.aspect]; return v.bars && w < h ? [w, Math.round((w * 9) / 32) * 2] : [w, h]; };

/** Chooses pictures for a flash sequence: the best moments first, neighbours from different parts of the trip. */
export function pickFlashes(clips: Clip[], notes: Record<string, Notes>, count: number, seed = 0): Piece[] {
  const good = clips.filter((c) => !notes[c.id]?.skip && (c.kind === "photo" || c.seconds > 0.6)).sort((a, b) => (notes[b.id]?.quality ?? 3) - (notes[a.id]?.quality ?? 3));
  if (!good.length) return [];
  const best = good.slice(0, Math.max(count, Math.ceil(good.length * 0.7))), order = [...best].sort((a, b) => clips.indexOf(a) - clips.indexOf(b));
  let stride = Math.max(1, Math.round(order.length * 0.38) + seed); const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  while (gcd(stride, order.length) > 1) stride++;
  return Array.from({ length: count }, (_, i) => {
    const c = order[(i * stride + seed * 7) % order.length], lap = Math.floor(i / order.length), moments = notes[c.id]?.moments ?? [], m = moments[(lap + seed) % Math.max(1, moments.length)];
    const from = m ? m.start + (m.end - m.start) * (0.25 + 0.3 * (lap % 2)) : c.seconds * (0.3 + 0.3 * (lap % 2));
    return { clip: c.id, start: c.kind === "photo" ? 0 : clamp(from, 0, Math.max(0, c.seconds - 0.5)), focusX: 0.5, focusY: 0.5 };
  });
}

function tidySounds(raw: unknown, total: number): Sound[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 80).flatMap((s: Partial<Sound>) => {
    if (typeof s?.kind !== "string" || !Object.hasOwn(SOUNDS, s.kind)) return [];
    const k = SOUNDS[s.kind], at = frame(num(s.at, 0, Math.max(0, total - 0.1), 0));
    return [{ kind: s.kind, at, seconds: k.long ? num(s.seconds, 0.2, 10, k.seconds) : k.seconds, volume: num(s.volume, 0, 1, 0.6), every: num(s.every, 1 / FPS, 1, 2 / FPS) }];
  });
}

function tidyStickers(raw: unknown, clips: Map<string, Clip>, total: number): Sticker[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 40).flatMap((s: Partial<Sticker>) => {
    if (typeof s?.kind !== "string" || !Object.hasOwn(STICKERS, s.kind)) return [];
    const k = kindInfo(s.kind), c = clips.get(String(s.clip)), at = frame(num(s.at, 0, Math.max(0, total - 0.3), 0)); if (k.clip && !c) return [];
    return [{ kind: s.kind, at, seconds: Math.floor(num(s.seconds, 0.3, Math.max(0.3, total - at), Math.min(2, total - at)) * FPS + 1e-6) / FPS, x: num(s.x, 0, 1, 0.5), y: num(s.y, 0, 1, 0.5), size: num(s.size, 0.06, 1.2, 0.25), tilt: num(s.tilt, -360, 360, 0),
      words: k.words === undefined ? "" : text(s.words, 40), colour: one(COLOURS, s.colour, s.kind === "arrow" ? "lilac" : "pink"), ...(k.clip && { clip: c!.id, start: c!.kind === "photo" ? 0 : num(s.start, 0, Math.max(0, c!.seconds - 0.1), 0) }) }];
  });
}

export function tidyVoice(raw: Partial<Narration> | undefined, total: number): Narration | null {
  const lines = (Array.isArray(raw?.lines) ? raw!.lines : []).slice(0, 60).flatMap((l) => {
    const words = text(l?.words, 220); if (!/[\p{L}\p{N}]/u.test(words)) return [];
    // What was measured about a spoken line is only kept when it is whole.
    const spoken = typeof l.file === "string" && /^[0-9a-f]{16}$/.test(l.file) && Array.isArray(l.times) && l.times.length === words.split(" ").length && l.times.every(Number.isFinite);
    return [{ words, at: num(l.at, 0, Math.max(0, total - 0.3), 0), seconds: spoken ? num(l.seconds, 0, 60, 0) : 0, times: spoken ? l.times : [], file: spoken ? l.file : "" }];
  });
  return lines.length ? { who: one(VOICES, raw!.who, "af_heart"), speed: num(raw!.speed, 0.8, 1.3, 1.1), captions: raw!.captions !== false, lines } : null;
}

/** Slow motion needs spare frames, or it stutters. */
export const slowestFor = (c: Clip) => (c.kind === "photo" ? 1 : c.fps >= 100 ? 0.25 : c.fps >= 50 ? 0.5 : 1);

function tidyShot(raw: Partial<Shot>, clips: Map<string, Clip>): Shot | null {
  const flash = tidyRun(raw, clips), clip = clips.get(flash ? flash.run[0].clip : String(raw.clip));
  if (!clip) return null;
  if (flash) { const { run, each, ...plain } = raw, seconds = frame(num(raw.seconds, MIN_SHOT, 20, 2)); return { ...tidyShot({ ...plain, clip: clip.id, start: 0, speed: 1, seconds: 0.2 }, clips)!, start: flash.run[0].start, focusX: flash.run[0].focusX, focusY: flash.run[0].focusY, seconds, sound: 0, ...flash }; }
  const photo = clip.kind === "photo", slowest = slowestFor(clip);
  const speed = photo ? 1 : num(raw.speed, slowest, 4, 1);
  const usable = photo ? 10 : clip.seconds - 0.05;
  const start = photo ? 0 : num(raw.start, 0, Math.max(0, usable - MIN_SHOT * speed), 0);
  // Rounded so that tidying a shot twice changes nothing.
  const seconds = Math.min(frame(num(raw.seconds, MIN_SHOT, 120, 2)), Math.floor(((usable - start) / speed) * FPS + 1e-6) / FPS);
  if (seconds < MIN_SHOT - 0.02) return null;
  const wall = tidyPieces(raw.wall, clips, 0.1).slice(0, 60), wallSet = tidySettings(WALL, raw.wallSet, seconds), wallOwn = tidyCards(raw.wallOwn, wall, seconds);
  const transition = one(TRANSITIONS, raw.transition, (raw as { dissolve?: boolean }).dissolve === true ? "dissolve" : "cut") as Shot["transition"], dives = transition === "dive";
  return {
    clip: clip.id, start, seconds, speed, focusX: num(raw.focusX, 0, 1, 0.5), focusY: num(raw.focusY, 0, 1, 0.5),
    fit: raw.fit === "blur" ? "blur" : "fill", ...(wall.length > 1 && { wall, ...(wallSet && { wallSet }), ...(wallOwn && { wallOwn }) }), ...(dives && { spot: Object.fromEntries(Object.entries(DIVE).map(([k, f]) => [k, num(raw.spot?.[k as keyof Spot], f.min, f.max, restOf(f, seconds))] as const).filter(([k, x]) => k !== "jumps" || x > 0)) as Spot }), move: raw.move === "push" || raw.move === "pull" ? raw.move : "none",
    sound: clip.audio && speed === 1 ? num(raw.sound, 0, 1, 0) : 0, transition, effect: one(EFFECTS, raw.effect, "none"), zoom: num(raw.zoom, 1, 4, 1), caption: text(raw.caption, 70),
  };
}

/** Changes made by hand to single cards of a wall. */
function tidyCards(raw: unknown, pictures: Piece[], seconds: number): Record<string, Change> | undefined {
  const out: Record<string, Change> = {};
  for (const [id, x] of Object.entries((raw ?? {}) as Record<string, Change>)) {
    if (!/^[1-9]\d?$/.test(id) || !x || typeof x !== "object") continue;
    const c: Change = {}; if (x.off === true) c.off = true;
    for (const k of Object.keys(CARD_LIMITS) as (keyof typeof CARD_LIMITS)[]) if (Number.isFinite(x[k])) c[k] = clamp(x[k]!, CARD_LIMITS[k][0], CARD_LIMITS[k][1]);
    if (Number.isFinite(x.at)) c.at = clamp(x.at!, 0, seconds * 0.9);
    if (pictures.some((p) => p.clip === x.clip)) c.clip = x.clip;
    if (Object.keys(c).length) out[id] = c;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The lowest track from the wanted one up where a layer has room, or below it when the ones above are full. */
export function freeTrack(others: Layer[], at: number, seconds: number, want: number): number {
  const free = (t: number) => !others.some((o) => o.track === t && o.at < at + seconds - 1e-3 && o.at + o.seconds > at + 1e-3);
  const order = [...Array.from({ length: TRACKS }, (_, t) => t).filter((t) => t >= want), ...Array.from({ length: want }, (_, i) => want - 1 - i)];
  return order.find(free) ?? -1;
}

function tidyLayers(raw: unknown, clips: Map<string, Clip>, total: number): Layer[] {
  const out: Layer[] = [];
  for (const r of (Array.isArray(raw) ? raw : []).slice(0, 40) as Partial<Layer>[]) {
    const at = frame(num(r?.at, 0, Math.max(0, total - MIN_SHOT), 0)), s = tidyShot({ ...r, seconds: Math.min(num(r?.seconds, MIN_SHOT, 20, 2), total - at) }, clips);
    if (!s) continue;
    const track = freeTrack(out, at, s.seconds, Math.round(num(r.track, 0, TRACKS - 1, 0)));
    if (track < 0) continue;
    const enter = one(ENTRANCES, r.enter, "cut"), part = (x: unknown, rest: number) => num(x, 1 / FPS, s.seconds, Math.min(rest, s.seconds / 2));
    out.push({ clip: s.clip, start: s.start, seconds: s.seconds, speed: s.speed, focusX: s.focusX, focusY: s.focusY, zoom: s.zoom, sound: s.sound, at, track,
      x: num(r.x, 0, 1, 0.5), y: num(r.y, 0, 1, 0.5), w: num(r.w, 0.1, 1, 1), h: num(r.h, 0.05, 1, 1), round: num(r.round, 0, 1, 0), opacity: num(r.opacity, 0.05, 1, 1), enter,
      leave: one(EXITS, r.leave, enter === "cut" ? "cut" : "fade"), come: part(r.come, 0.4), go: part(r.go, 0.25), ...(s.run && { run: s.run, each: s.each }), ...(r.person === true && !s.run && clips.get(s.clip)!.kind === "video" && { person: true }) });
  }
  return out;
}

/** Size and place of a picture inside its box, as parts of the box. The editor and the finished film share this rule. */
export function framing(picture: number, box: number, s: { fit?: "fill" | "blur"; zoom: number; focusX: number; focusY: number }) {
  const k = picture / box, w = (s.fit === "blur" ? Math.min(1, k) : Math.max(1, k)) * s.zoom, h = (s.fit === "blur" ? Math.min(1, 1 / k) : Math.max(1, 1 / k)) * s.zoom;
  return { w, h, x: (1 - w) * (w > 1 ? s.focusX : 0.5), y: (1 - h) * (h > 1 ? s.focusY : 0.5) };
}

export function tidyLook(l: Partial<Look> = {}): Look {
  return {
    exposure: num(l.exposure, -0.7, 0.7, 0), contrast: num(l.contrast, -0.5, 0.7, 0), warmth: num(l.warmth, -0.4, 0.4, 0),
    saturation: num(l.saturation, 0, 1.4, 1), blacks: num(l.blacks, 0, 0.08, 0), shadows: num(l.shadows, -0.08, 0.1, 0),
    mids: num(l.mids, -0.08, 0.08, 0), highlights: num(l.highlights, -0.1, 0.06, 0), goldTeal: num(l.goldTeal, 0, 1, 0), sepia: num(l.sepia, 0, 1, 0),
  };
}

export const lookToGrade = (l: Look): Grade => ({
  ...NEUTRAL, exposure: l.exposure, contrast: l.contrast, temperature: l.warmth, saturation: l.saturation,
  tone: [l.blacks, l.shadows, l.mids, l.highlights, 0],
  shadowTint: { a: -0.016 * l.goldTeal + 0.012 * l.sepia, b: -0.02 * l.goldTeal + 0.03 * l.sepia }, midTint: { a: 0.014 * l.sepia, b: 0.05 * l.sepia },
  highlightTint: { a: 0.014 * l.goldTeal + 0.006 * l.sepia, b: 0.022 * l.goldTeal + 0.035 * l.sepia },
  protectSkin: 0.4,
});

export function tidyVideo(raw: Partial<Video>, clips: Clip[], songs: Song[], id: string, snap = true): Video | null {
  const byId = new Map(clips.map((c) => [c.id, c]));
  const shots = (Array.isArray(raw.shots) ? raw.shots : []).map((s) => tidyShot(s, byId)).filter((s) => s !== null).slice(0, 150);
  if (!shots.length) return null;
  if (!loops(shots)) { shots[0].transition = "cut"; delete shots[0].spot; }
  const song = songs.find((s) => s.file === raw.music);
  const video: Video = {
    id, title: text(raw.title, 40) || "Untitled", subtitle: text(raw.subtitle, 60), why: text(raw.why, 400),
    aspect: raw.aspect && raw.aspect in SIZES ? raw.aspect : "9:16", style: STYLES.find((s) => s === raw.style) ?? "clean",
    music: song?.file ?? "", musicStart: song ? num(raw.musicStart, 0, Math.max(0, song.seconds - 5), 0) : 0,
    ending: text(raw.ending, 40), look: tidyLook(raw.look), shots, texts: [], layers: [], sounds: [], ...(raw.bars === true && { bars: true }), ...(raw.untitled === true && { untitled: true }),
  };
  if (snap && song?.bpm) video.shots = snapToBeat(video.shots, song, video.musicStart, byId);
  const total = lengthOf(video.shots);
  video.texts = (Array.isArray(raw.texts) ? raw.texts : []).slice(0, 40).map((t) => tidyText(t ?? {}, total)).filter((t) => t !== null);
  video.layers = tidyLayers(raw.layers, byId, total);
  video.sounds = tidySounds(raw.sounds, total);
  const stickers = tidyStickers(raw.stickers, byId, total), voice = tidyVoice(raw.voice, total);
  if (stickers.length) video.stickers = stickers;
  if (voice) video.voice = voice;
  return { ...video, ...tidyGrades(raw.grades, video) };
}

export function tidyPlan(raw: Partial<Plan>, clips: Clip[], songs: Song[]): Plan {
  const used = new Set<string>();
  const videos = (Array.isArray(raw.videos) ? raw.videos : []).slice(0, 8).flatMap((v) => {
    const base = slugify(String(v?.title ?? "")) || "video";
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    const video = tidyVideo(v ?? {}, clips, songs, id);
    if (video) used.add(id);
    return video ? [video] : [];
  });
  if (!videos.length) throw new Error("Claude did not return a plan that could be built. Try again.");
  return { summary: text(raw.summary, 600), videos };
}

export const DISSOLVE = 0.5;
/** Every film ends by fading to black over this many seconds, except a bare clip. */
export const FADE = 0.6;
/** Films that end by fading to black. */
export const fades = (v: Video) => !bare(v) && !loops(v.shots);
/** A cut or a dive starts where the shot before ends. */
const overlaps = (s: Pick<Shot, "transition">) => s.transition !== "cut" && s.transition !== "dive";
/** Where each shot sits. A transition starts its shot early, over the end of the one before. */
export function layout(shots: Shot[]) {
  let t = 0;
  return shots.map((s, i) => {
    const overlap = overlaps(s) && i ? frame(Math.min(DISSOLVE, s.seconds / 2, shots[i - 1].seconds / 2)) : 0;
    const start = frame(t - overlap);
    t = start + s.seconds;
    return { start, seconds: s.seconds, overlap };
  });
}
export const lengthOf = (shots: Shot[]) => { const l = layout(shots).at(-1); return l ? frame(l.start + l.seconds) : 0; };

/** Moves each cut to the nearest beat when the clip has enough footage and the change is small. Measured from where each cut was meant to be, so the film keeps its length. Dives keep one steady pace instead. */
export function snapToBeat(shots: Shot[], song: Song, musicStart: number, clips: Map<string, Clip>): Shot[] {
  const beat = 60 / song.bpm;
  const phase = (((song.first - musicStart) % beat) + beat) % beat;
  const out: Shot[] = [];
  const meant = layout(shots);
  let t = 0;
  shots.forEach((s, i) => {
    const overlap = overlaps(s) && i ? Math.min(DISSOLVE, s.seconds / 2, out[i - 1].seconds / 2) : 0;
    const start = t - overlap, end = meant[i].start + s.seconds;
    const target = phase + Math.round((end - phase) / beat) * beat;
    const seconds = frame(target - start), clip = clips.get(s.clip)!;
    const fits = !!s.run || clip.kind === "photo" || s.start + seconds * s.speed <= clip.seconds - 0.05;
    const next = !diving(shots, i) && seconds >= MIN_SHOT && fits && Math.abs(seconds - s.seconds) <= Math.max(Math.min(0.35, s.seconds * 0.8), s.seconds * 0.3) ? { ...s, seconds } : s;
    out.push(next);
    t = start + next.seconds;
  });
  return out;
}
