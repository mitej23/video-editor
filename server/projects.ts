import { mkdir, readdir, rename, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { problems, settle } from "../src/core/check.ts";
import { NEUTRAL, tidyGrade, toCube, type Grade } from "../src/core/grade.ts";
import { lengthOf, clipsOf, flashes, lookToGrade, pictureSize, shapeOf, slugify, tidyGrades, tidyPlan, tidyVideo } from "../src/core/plan.ts";
import { SIZES, type Built, type Clip, type ClipGrade, type Notes, type Plan, type Project, type Song, type Summary, type Video } from "../src/core/types.ts";
import { isGot, tidyGuide } from "../src/core/guide.ts";
import { correct, matchUp, scout, another as askAnother, colour as askColour, plan as askPlan, revise as askRevise, watch } from "./claude.ts";
import { keepEdits, keepFiles, keepLatest, keptAt, keptTrips, returnFiles } from "./backup.ts";
import { momentOf, colouredThumb, exists, flashRun, listMade, readClip, saveJson, scan, sheet, wallSize, wallStill } from "./footage.ts";
import { factsOf } from "./facts.ts";
import { cleanLink, fetchLink } from "./link.ts";
import { measuredIn, study } from "./refs.ts";
import { stuck } from "./sticker.ts";
import { speak } from "./voice.ts";
import { queue } from "../src/core/voices.ts";
import { deliver, make, makeBare, readJson, savePhoto } from "./make.ts";
import { Stopped, UserError, pool, run } from "./run.ts";

export const HOME = process.env.TRIPS ?? path.join(homedir(), "Movies", "Trip Studio");
type Saved = Pick<Project, "name" | "brief" | "notes" | "plan" | "built"> & Partial<Pick<Project, "grades" | "tripLook" | "looks" | "origins" | "refs" | "sources" | "prior" | "guide" | "guideWas">> & { model?: number; known: [string, Clip | Song][] };
type Live = Project & { known: Map<string, Clip | Song>; stop: AbortController | null; scanning: Promise<void> | null };
const live = new Map<string, Live>(), old = new Set<string>(); // old = projects from before colours belonged to videos

const studio = (slug: string) => path.join(HOME, slug, ".studio");
const jsonOf = (slug: string) => path.join(studio(slug), "project.json");
const save = async (p: Live, risky = false) => {
  const state = { ...(!old.has(p.slug) && { model: 2 }), name: p.name, brief: p.brief, notes: p.notes, plan: p.plan, built: p.built, grades: p.grades, tripLook: p.tripLook, looks: p.looks, origins: p.origins, refs: p.refs, sources: p.sources, prior: p.prior, guide: p.guide, guideWas: p.guideWas, known: [...p.known] } satisfies Saved;
  await keepEdits(p.slug, jsonOf(p.slug), risky).catch(console.error); // what is about to be replaced
  await saveJson(jsonOf(p.slug), state); await keepLatest(p.slug, state).catch(console.error);
};

const unfinished = (b: Built) => ({ state: "failed", error: b.file ? "Stopped before the new version was finished. This is the earlier one." : "Stopped before it finished." });

export async function open(slug: string): Promise<Live> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) throw new UserError("That project does not exist.");
  const had = live.get(slug);
  if (had) return had;
  const s = await readJson<Saved | null>(path.join(studio(slug), "project.json"), null);
  if (!s) throw new UserError("That project does not exist.");
  const again = live.get(slug);
  if (again) return again;
  const p: Live = { slug, folder: path.join(HOME, slug), name: s.name, brief: s.brief, notes: s.notes, plan: s.plan, built: s.built,
    grades: s.grades ?? {}, tripLook: s.tripLook ?? null, looks: s.looks ?? [], refs: s.refs ?? {}, sources: s.sources ?? {}, prior: s.prior ?? {}, guide: s.guide ?? null, guideWas: s.guideWas ?? null, saved: null, finished: [], origins: s.origins ?? {},
    clips: [], songs: [], ignored: [], work: null, error: null, known: new Map(s.known), stop: null, scanning: null };
  // Films saved by an earlier version of the app gain the newer settings, without counting as edited.
  const upgrade = (v: Video): Video => ({ ...v, look: { ...v.look, sepia: v.look.sepia ?? 0 }, texts: v.texts ?? [], layers: (v.layers ?? []).map((l) => ({ ...l, leave: l.leave ?? (l.enter === "cut" ? "cut" : "fade"), come: l.come ?? Math.min(0.4, l.seconds / 2), go: l.go ?? Math.min(0.25, l.seconds / 2) })), sounds: v.sounds ?? [],
    shots: v.shots.map((x) => { const { dissolve, caption, ...rest } = x as Video["shots"][number] & { dissolve?: boolean }; return { ...rest, transition: x.transition ?? (dissolve ? "dissolve" : "cut"), effect: x.effect ?? "none", zoom: x.zoom ?? 1, caption }; }) });
  if (p.plan) p.plan.videos = p.plan.videos.map((v) => { const next = upgrade(v), b = p.built[v.id]; if (b?.edit && b.edit === editOf(v)) b.edit = editOf(next); return next; });
  for (const o of Object.values(p.origins)) if (o.video) o.video = upgrade(o.video);
  // Anything mid-build when the app closed did not finish.
  for (const b of Object.values(p.built)) if (!["done", "failed"].includes(b.state)) Object.assign(b, unfinished(b));
  live.set(slug, p);
  if (!s.model) old.add(slug);
  await refresh(p);
  if (!s.model) await modernise(p);
  return p;
}

async function findFinished(p: Live) {
  p.finished = (await listMade(p.folder, studio(p.slug))).map((m) => ({ ...m, ...p.origins[m.file] }));
}
const nextVersion = (p: Live, of: string) => Math.max(0, ...p.finished.filter((m) => m.of === of).map((m) => m.n!)) + 1;

export async function refresh(p: Live) {
  if (p.stop) return;
  p.scanning ??= (async () => {
    // Saving into a folder that was deleted would leave an empty trip in its place.
    if (!(await exists(jsonOf(p.slug)))) { live.delete(p.slug); throw new UserError("This trip's folder is gone. Bring it back from the first page."); }
    const had = p.clips.length;
    const r = await scan(p.folder, studio(p.slug), p.known);
    Object.assign(p, { clips: r.clips, songs: r.songs, ignored: r.ignored, known: r.seen });
    await pool(p.clips, 4, (c) => sheet(p.folder, studio(p.slug), c).catch(() => { p.ignored.push(`${c.file} (could not be read)`); p.clips = p.clips.filter((x) => x !== c); }));
    await findFinished(p);
    await save(p, p.clips.length < had);
    keepFiles(p.slug, p.folder).catch(console.error);
  })().finally(() => { p.scanning = null; });
  await p.scanning;
}

export async function create(name: string): Promise<string> {
  name = name.trim().slice(0, 60);
  const base = slugify(name);
  if (!base) throw new UserError("Give the project a name, such as the place you went.");
  let slug = base;
  for (let n = 2; await exists(path.join(HOME, slug)); n++) slug = `${base}-${n}`;
  await mkdir(studio(slug), { recursive: true });
  await mkdir(path.join(HOME, slug, "Footage"));
  await saveJson(path.join(studio(slug), "project.json"), { name, brief: "", notes: {}, plan: null, built: {}, known: [] } satisfies Saved);
  return slug;
}

export async function list(): Promise<Summary[]> {
  await mkdir(HOME, { recursive: true });
  const dirs = (await readdir(HOME, { withFileTypes: true })).filter((e) => e.isDirectory());
  const all = await Promise.all(dirs.map(async ({ name: slug }) => {
    const file = path.join(studio(slug), "project.json"), s = await readJson<Saved | null>(file, null);
    if (!s) return null;
    const clips = s.known.map(([, c]) => c).filter((c): c is Clip => "id" in c), days = clips.flatMap((c) => c.taken ?? []).sort();
    const best = clips.toSorted((a, b) => (s.notes[b.id]?.quality ?? 0) - (s.notes[a.id]?.quality ?? 0))[0];
    const single = new Set<string>(); // clips coloured and saved by themselves are videos too
    for (const [f, o] of Object.entries(s.origins ?? {})) if (!o.of.startsWith("film:") && f.endsWith(".mp4") && await exists(path.join(HOME, slug, "Finished", f))) single.add(o.of);
    return { at: (await stat(file)).mtimeMs, s: { slug, name: s.name, clips: new Set(clips.filter((c) => c.kind === "video").map((c) => c.id)).size, photos: new Set(clips.filter((c) => c.kind === "photo").map((c) => c.id)).size, videos: (s.plan?.videos.length ?? 0) + single.size,
      cover: best?.id ?? null, from: days[0] ?? null, to: days.at(-1) ?? null, working: !!live.get(slug)?.stop, planned: !!s.guide,
      shots: s.guide ? { got: s.guide.shots.filter(isGot).length, all: s.guide.shots.length } : null, films: (s.plan?.videos ?? []).map((v) => ({ id: v.id, title: v.title, aspect: v.aspect, seconds: lengthOf(v.shots), made: !!s.built[v.id]?.version || s.built[v.id]?.state === "done" })) } satisfies Summary };
  }));
  return all.filter((x) => x !== null).sort((a, b) => b.at - a.at).map((x) => x.s);
}

/** Colours used to belong to clips, and a clip saved by itself was not a video. Now each video holds its own colours, and those clips are videos too. No file is moved. */
async function modernise(p: Live) {
  const own = (v: Video): Video => ({ ...v, ...tidyGrades(p.grades, v) });
  if (p.plan) p.plan.videos = p.plan.videos.map((v) => { const next = own(v), b = p.built[v.id]; if (b?.edit && b.edit === editOf(v)) b.edit = editOf(next); return next; });
  for (const o of Object.values(p.origins)) if (o.video) o.video = own(o.video);
  for (const x of Object.values(p.prior)) x.video = own(x.video);
  for (const c of p.clips.filter((c) => c.kind === "video")) {
    const saved = Object.entries(p.origins).filter(([, o]) => o.of === c.id && o.grade).sort(([, a], [, b]) => b.n - a.n); if (!saved.length) continue;
    const title = path.parse(saved[0][0]).name.replace(/ graded( v\d+)?( \(\d+\))?$/, "") || stemOf(c), id = freshId(p, title), plain = tidyVideo({ title, untitled: true, aspect: shapeOf(c), shots: [{ clip: c.id, start: 0, seconds: c.seconds, sound: 1 }] } as Partial<Video>, p.clips, p.songs, id); if (!plain) continue;
    const top = saved[0][1], v = (g: ClipGrade): Video => ({ ...plain, ...tidyGrades({ [c.id]: g }, plain) }), last = v({ grade: top.grade! });
    addFilm(p, v(p.grades[c.id] ?? { grade: top.grade! }), false); p.refs[id] = [...(p.refs[`photo:${c.id}`] ?? top.refs ?? [])];
    p.built[id] = { state: "done", progress: 1, version: top.n, colours: coloursOf(p, last) };
    if (JSON.stringify(p.grades[c.id]?.grade ?? top.grade) !== JSON.stringify(tidyGrade(top.grade!))) p.built[id].edit = editOf(last);
    for (const [, o] of saved) { o.video = v({ grade: o.grade! }); o.of = `film:${id}`; }
  }
  old.delete(p.slug); await findFinished(p); await save(p);
}

/** A photo's own colours first, then the look for the whole trip. */
const photoGrade = (p: Live, id: string): Grade | null => p.grades[id]?.grade ?? p.tripLook;
/** A clip's colours in one video, then the look for the whole trip. Null leaves it to the video's look. */
const ownGrade = (p: Live, v: Pick<Video, "grades">, id: string): Grade | null => v.grades?.[id]?.grade ?? p.tripLook;
const coloursOf = (p: Live, v: Video) => createHash("sha1").update(JSON.stringify(clipsOf(v).map((id) => ownGrade(p, v, id)))).digest("hex").slice(0, 12);

export async function setGrade(p: Live, id: string, grade: unknown, from: unknown) {
  if (!p.clips.some((c) => c.id === id)) throw new UserError("That clip is no longer in the project.");
  if (grade === null) delete p.grades[id];
  else p.grades[id] = { grade: tidyGrade(grade), ...(typeof from === "string" && { from }) };
  await save(p);
}
const editOf = (v: Video) => createHash("sha1").update(JSON.stringify({ ...v, why: "" })).digest("hex").slice(0, 12);
/** Saves an edit made by hand. Nothing is rendered until a new version is asked for. */
export async function setEdit(p: Live, id: string, raw: unknown, snap: boolean, from?: unknown, round?: unknown) {
  const i = p.plan?.videos.findIndex((v) => v.id === id) ?? -1;
  if (i < 0) throw new UserError("That video is no longer in this trip.");
  const v = tidyVideo((raw ?? {}) as Partial<Video>, p.clips, p.songs, id, snap);
  if (!v) throw new UserError("A film needs at least one shot.");
  // An edit still on its way when Claude finished belongs to the version before.
  if (round !== undefined && round !== (p.prior[id]?.n ?? 0)) { p.prior[id].video = v; return save(p); }
  p.plan!.videos[i] = v;
  if (from !== undefined) p.refs[id] = [...(p.finished.find((m) => m.id === from)?.refs ?? [])]; // reopening a version brings its references back
  await save(p);
}
export async function setTripLook(p: Live, grade: unknown) { p.tripLook = grade === null ? null : tidyGrade(grade); await save(p); }

export async function addLook(p: Live, file: string): Promise<Clip> {
  const c = await readClip(p.folder, studio(p.slug), file).catch(() => null);
  if (!c || (c.kind === "video" && c.seconds < 0.1)) throw new UserError("That file could not be read. Use a video or photo.");
  await sheet(p.folder, studio(p.slug), c);
  if (!p.looks.some((x) => x.id === c.id)) p.looks.unshift(c);
  await save(p);
  return c;
}
const MOST = 12;
/** Whose references are meant: a film's next version, a photo, several photos together, a video not started yet, or the plan for the trip. */
type To = { film?: unknown; made?: unknown; photo?: unknown; other?: unknown };
const looksOf = (p: Live, key: string) => (p.refs[key] ?? []).flatMap((x) => p.looks.find((c) => c.id === x) ?? []);
/** Notes what something is modelled on. */
export async function setRefs(p: Live, to: To, add: unknown, remove?: unknown) {
  if (to.other === "ideas") return; // only kept with the trip, not yet for any video
  const key = p.plan?.videos.find((v) => v.id === to.film)?.id ?? (p.clips.some((c) => c.id === to.photo) ? `photo:${to.photo}` : to.other === "new" || to.other === "photos" || to.other === "plan" ? to.other : ""), m = to.made === undefined ? null : findMade(p, to.made), o = m && p.origins[m.file];
  if (!key && !o) throw new UserError("That version is no longer here.");
  if (add !== undefined && !p.looks.some((c) => c.id === add)) throw new UserError("That reference is no longer in the project.");
  const had = (o ? o.refs : p.refs[key]) ?? [], next = [...new Set([...had, ...(add === undefined ? [] : [add as string])])].filter((id) => id !== remove);
  if (next.length > MOST) throw new UserError(`A version can have up to ${MOST} references.`);
  if (o) { o.refs = next; p.finished = p.finished.map((x) => (x.id === m!.id ? { ...x, refs: next } : x)); } else p.refs[key] = next;
  await save(p);
}
export async function addLink(p: Live, to: To, link: string) {
  await setRefs(p, to, undefined); // fails early, before the download, if the version is gone
  const known = Object.entries(p.sources).find(([id, s]) => s.link === cleanLink(link) && p.looks.some((c) => c.id === id))?.[0];
  if (known) return setRefs(p, to, known);
  const got = await fetchLink(link, p.folder), c = await addLook(p, got.file);
  p.sources[c.id] = { link: got.link, by: got.by };
  await setRefs(p, to, c.id);
}
export const findClip = (p: Live, id: string) => p.clips.find((c) => c.id === id) ?? p.looks.find((c) => c.id === id);

const savedAs = (p: Live, id: string, grade: Grade) => { const key = JSON.stringify(tidyGrade(grade)); return p.finished.find((m) => m.of === id && m.grade && JSON.stringify(tidyGrade(m.grade)) === key); };
/** Saves full-size copies of photos in their colours. Anything already saved with the same colours is left out. */
export function exportClips(p: Live, ids: unknown) {
  const all = (Array.isArray(ids) ? ids : []).flatMap((id) => { const c = p.clips.find((x) => x.id === id), grade = c?.kind === "photo" && photoGrade(p, c.id); return c && grade ? [{ c, grade }] : []; });
  if (!all.length) throw new UserError("Change the colours first.");
  const todo = all.filter(({ c, grade }) => !savedAs(p, c.id, grade));
  if (!todo.length) throw new UserError(all.length > 1 ? "These are all saved already." : `These colours are already saved as version ${savedAs(p, all[0].c.id, all[0].grade)!.n}.`);
  p.saved = null;
  start(p, async (signal) => {
    for (const [i, { c, grade }] of todo.entries()) {
      p.work = { step: "saving", done: i, total: todo.length };
      const n = nextVersion(p, c.id), file = await savePhoto(c, grade, n, p.folder, studio(p.slug), signal);
      p.origins[path.join("Graded clips", file)] = { of: c.id, n, grade, refs: [...(p.refs[`photo:${c.id}`] ?? [])] }; p.saved = file; await save(p);
    }
  });
}

export function findMade(p: Live, id: unknown) {
  const m = p.finished.find((x) => x.id === id);
  if (!m) throw new UserError("That file has moved or changed. Open the tab again.");
  return { ...m, path: path.join(p.folder, "Finished", m.file) };
}
/** Goes to the macOS Trash, so it can be put back. */
export async function trashMade(p: Live, id: unknown) {
  if (p.stop) throw new UserError("Wait until the current work has finished, or stop it first.");
  const m = findMade(p, id);
  await run("trash", [m.path]);
  if (m.group === "film") for (const [k, b] of Object.entries(p.built)) if (b.file === path.basename(m.file)) delete p.built[k];
  delete p.origins[m.file];
  p.finished = p.finished.filter((x) => x.id !== m.id);
  await save(p);
}

/** Runs one long job per project, recording why it ended. */
function start(p: Live, job: (signal: AbortSignal) => Promise<void>) {
  if (p.stop) throw new UserError("This project is already working. Stop it first, or wait.");
  const stop = p.stop = new AbortController();
  p.error = null;
  (async () => { await p.scanning; await job(stop.signal); })()
    .catch((e) => {
      stop.abort();
      if (e instanceof Stopped) return;
      if (!(e instanceof UserError)) console.error(e);
      p.error = e instanceof UserError ? e.message : `Something went wrong: ${String(e?.message ?? e).slice(0, 300)}`;
    })
    .finally(async () => {
      for (const b of Object.values(p.built)) if (b.state !== "done" && b.state !== "failed") Object.assign(b, unfinished(b));
      await findFinished(p).catch(console.error);
      p.work = null; p.stop = null;
      await save(p).catch(console.error);
      keepFiles(p.slug, p.folder).catch(console.error);
    });
}

async function watchAll(p: Live, signal: AbortSignal) {
  const todo = p.clips.filter((c) => !p.notes[c.id]), batches: Clip[][] = [];
  for (let i = 0; i < todo.length; i += 8) batches.push(todo.slice(i, i + 8));
  p.work = { step: "watching", done: p.clips.length - todo.length, total: p.clips.length };
  await pool(batches, 3, async (batch) => {
    for (const x of await watch(batch, studio(p.slug), signal)) p.notes[x.id] = x;
    p.work = { step: "watching", done: p.clips.filter((c) => p.notes[c.id]).length, total: p.clips.length };
    await save(p);
  });
  if (!p.clips.some((c) => p.notes[c.id] && !p.notes[c.id].skip)) throw new UserError("Claude found nothing usable in this footage.");
}

async function makeAll(p: Live, videos: Video[], signal: AbortSignal) {
  p.work = { step: "making", done: 0, total: videos.length };
  for (const v of videos) p.built[v.id] = { ...p.built[v.id], state: "waiting", progress: 0, error: undefined };
  // One at a time: each render already uses every core.
  for (const v of videos) {
    const b: Built = p.built[v.id], colours = coloursOf(p, v);
    try {
      const report = (state: Built["state"], progress: number) => { Object.assign(b, { state, progress }); }, one = ownGrade(p, v, v.shots[0].clip);
      const plain = await makeBare(v, p.clips, p.folder, studio(p.slug), one, signal, report), out = plain ?? await make(v, p.clips, p.folder, studio(p.slug), (id) => ownGrade(p, v, id), signal, report);
      const of = `film:${v.id}`, n = Math.max(b.version ?? 0, nextVersion(p, of) - 1) + 1;
      if (b.file) await shelve(p, b.file, of, b.version ?? 1); // the version being replaced is kept
      const file = await deliver(out, p.folder, v);
      p.origins[path.join("Films", file)] = { of, n, video: v, refs: [...(p.refs[v.id] ?? [])], ...(plain && { grade: one ?? lookToGrade(v.look) }) };
      Object.assign(b, { state: "done", progress: 1, file, colours, edit: editOf(v), version: n });
      await findFinished(p);
    } catch (e) {
      if (e instanceof Stopped) throw e;
      console.error(e);
      Object.assign(b, { state: "failed", error: String((e as Error).message).slice(0, 300) });
    }
    p.work = { step: "making", done: p.work!.done + 1, total: videos.length };
    await save(p);
  }
}

/** A film id nothing has used, not even a film that was removed. */
function freshId(p: Live, title: string) {
  const used = new Set([...(p.plan?.videos ?? []).map((v) => v.id), ...Object.values(p.origins).flatMap((o) => (o.of.startsWith("film:") ? [o.of.slice(5)] : []))]), base = slugify(title) || "video";
  let id = base; for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  return id;
}
/** Clips that were coloured before they joined a video bring those colours along. */
const withColours = (p: Live, v: Video, before?: Video): Video => { const { grades, ...rest } = v, had = new Set(before ? clipsOf(before) : []); return { ...rest, ...tidyGrades({ ...Object.fromEntries(Object.entries(p.grades).filter(([id]) => !had.has(id))), ...before?.grades, ...grades }, v) }; };
function addFilm(p: Live, v: Video, first = true) { const all = p.plan?.videos ?? []; p.plan = { summary: p.plan?.summary ?? "", videos: first ? [v, ...all] : [...all, v] }; }
const filmOf = (p: Live, id: unknown) => { const v = p.plan?.videos.find((x) => x.id === id); if (!v) throw new UserError("That video is no longer in this trip."); return v; };

/** Words that ask for the clips to be heard. */
const VOICES = /\b(voices?|talk\w*|speak\w*|speech|say\w*|sounds?|audio|hear\w*)\b/i;
/** Speaks a new edit's lines, so their real length is known, and leaves out cut-outs of moments where nothing stands out. */
async function prepare(p: Live, v: Video, signal: AbortSignal): Promise<Video> {
  const { voice, stickers, ...rest } = v, work = studio(p.slug);
  const good = await pool(stickers ?? [], 2, async (s) => { const c = s.kind === "cutout" ? p.clips.find((x) => x.id === s.clip) : null; if (!c) return true; try { await stuck(p.folder, work, c, s.start ?? 0, true, signal); return true; } catch (e) { if (e instanceof UserError) return false; throw e; } });
  const kept = (stickers ?? []).filter((_, i) => good[i]);
  let said = voice && await speak(work, voice, signal);
  // A little faster when that is all it takes to fit.
  if (said) { const needs = said.lines.reduce((n, l) => n + l.seconds + 0.08, 0), room = lengthOf(v.shots) - 0.3; if (needs > room && needs * said.speed <= room * 1.25) said = await speak(work, { ...said, speed: Math.min(1.25, said.speed * (needs / room) * 1.02) }, signal); }
  return { ...rest, ...(kept.length && { stickers: kept }), ...(said && { voice: said }) };
}
const queued = (v: Video): Video => (v.voice ? { ...v, voice: { ...v.voice, lines: queue(v.voice.lines, lengthOf(v.shots)) } } : v);

/** Goes over an edit a model has just made: simple faults are repaired here, and what needs judgement goes back once. A draft is never lost to a failed correction. */
async function goOver(p: Live, v: Video, wish: string, seen: string[], signal: AbortSignal): Promise<Video> {
  const facts = await factsOf(p.folder, studio(p.slug), p.clips, signal), o = { ref: seen.length === 1 ? measuredIn(seen[0]) : undefined, facts, follows: seen.length > 0, voices: VOICES.test(wish) };
  // A wish may ask for another length, so then the reference's own is no fault.
  const weak = (x: Video) => problems(x, p.clips, facts, wish ? undefined : o.ref), draft = await prepare(p, settle(v, p.clips, o), signal), found = weak(draft);
  if (!found.length) return queued(draft);
  try {
    const raw = tidyVideo({ ...await correct(p, draft, wish, found, studio(p.slug), signal, seen), aspect: v.aspect }, p.clips, p.songs, v.id), next = raw && await prepare(p, settle(raw, p.clips, o), signal);
    if (next && weak(next).length < found.length) return queued(next);
  } catch (e) { if (e instanceof Stopped || signal.aborted) throw e; console.error("The correction failed, so the first draft is used.", e); }
  return queued(draft);
}

/** Claude proposes videos for the trip. They join the ones already there, which are never touched. */
export function direct(p: Live, brief: string, build: boolean) {
  if (!p.clips.length) throw new UserError("Add some footage first.");
  p.brief = brief.trim().slice(0, 1000);
  start(p, async (signal) => {
    await watchAll(p, signal);
    p.work = { step: "planning", done: 0, total: 1 };
    const facts = await factsOf(p.folder, studio(p.slug), p.clips, signal), next = tidyPlan(await askPlan(p, studio(p.slug), signal), p.clips, p.songs), made: Video[] = [];
    if (!p.plan) p.plan = { summary: next.summary, videos: [] };
    for (const v of next.videos) { const film = withColours(p, { ...queued(await prepare(p, settle(v, p.clips, { facts, voices: VOICES.test(p.brief) }), signal)), id: freshId(p, v.title) }); addFilm(p, film, false); made.push(film); }
    await save(p);
    if (build) await makeAll(p, made, signal);
  });
}

const stemOf = (c: Clip) => path.parse(c.file).name;
/** Starts one more video. Claude edits it from a wish and any references, or it opens with one shot to build on by hand. */
export async function newVideo(p: Live, o: { wish: string; aspect: string; byHand: boolean; clip?: unknown; plan?: boolean }) {
  if (!p.clips.length) throw new UserError("Add some footage first.");
  const aspect = (Object.hasOwn(SIZES, o.aspect) ? o.aspect : "") as Video["aspect"] | "", wish = o.wish.trim().slice(0, 1000), refs = looksOf(p, "new");
  const one = p.clips.find((c) => c.id === o.clip);
  const keep = async (raw: Video) => { const v = withColours(p, raw); addFilm(p, v); if (one) { p.refs[v.id] = [...(p.refs[`photo:${one.id}`] ?? [])]; return save(p); } p.refs[v.id] = p.refs.new ?? []; delete p.refs.new; await save(p); };
  if (o.byHand) {
    const c = one ?? p.clips.filter((x) => !p.notes[x.id]?.skip).toSorted((a, b) => (p.notes[b.id]?.quality ?? 0) - (p.notes[a.id]?.quality ?? 0))[0] ?? p.clips[0];
    const title = one ? stemOf(one) : "Untitled video", v = tidyVideo({ title, untitled: true, aspect: aspect || (one ? shapeOf(one) : "9:16"), shots: [{ clip: c.id, start: one ? 0 : p.notes[c.id]?.moments[0]?.start ?? 0, seconds: one && c.kind === "video" ? Math.max(0.5, c.seconds - 0.1) : 2.5, sound: !c.audio ? 0 : one ? 1 : 0.8 }] } as Partial<Video>, p.clips, p.songs, freshId(p, title));
    if (!v) throw new UserError("None of your footage could be opened.");
    return keep(v);
  }
  start(p, async (signal) => {
    await watchAll(p, signal);
    p.work = { step: "planning", done: 0, total: 1 };
    const seen: string[] = []; for (const c of refs) seen.push(await study(p.folder, studio(p.slug), c, signal));
    const raw = await askAnother(p, wish, aspect, studio(p.slug), signal, seen, o.plan ? p.guide : null), v = tidyVideo({ ...raw, ...(aspect && { aspect }) }, p.clips, p.songs, freshId(p, String(raw.title ?? "")));
    if (!v) throw new UserError("Claude's edit could not be built. Try wording it differently.");
    await keep(await goOver(p, v, wish, seen, signal));
  });
}
export async function copyVideo(p: Live, id: unknown) {
  const v = filmOf(p, id), title = `${v.title.slice(0, 34)} copy`, next = { ...structuredClone(v), title, id: freshId(p, title) };
  addFilm(p, next); p.refs[next.id] = [...(p.refs[v.id] ?? [])]; await save(p);
}
/** Takes a video out of the trip. Versions already made are kept, and can bring it back. */
export async function dropVideo(p: Live, id: unknown) {
  if (p.stop) throw new UserError("Wait until the current work has finished, or stop it first.");
  const v = filmOf(p, id); p.plan!.videos = p.plan!.videos.filter((x) => x !== v);
  delete p.built[v.id]; delete p.refs[v.id]; delete p.prior[v.id]; await save(p, true);
}
/** Brings back a removed video from one of its finished versions. */
export async function revive(p: Live, made: unknown) {
  const m = findMade(p, made), id = m.of?.startsWith("film:") ? m.of.slice(5) : "";
  if (!id || !m.video) throw new UserError("This file does not hold an edit that can be opened.");
  if (p.plan?.videos.some((v) => v.id === id)) return;
  const v = tidyVideo(m.video, p.clips, p.songs, id, false); if (!v) throw new UserError("The clips this video used are no longer in the folder.");
  const top = p.finished.filter((x) => x.of === m.of).toSorted((a, b) => b.n! - a.n!)[0];
  addFilm(p, v); p.refs[id] = [...(m.refs ?? [])];
  p.built[id] = { state: "done", progress: 1, version: top.n, colours: coloursOf(p, v), ...(top.group === "film" && { file: path.basename(top.file) }), ...(top.video && { edit: editOf(top.video) }) }; await save(p);
}

/** Claude colours one or more pictures from words, references, or both. */
export function colourFor(p: Live, ids: unknown, wish: string, film?: unknown) {
  const video = film === undefined ? undefined : filmOf(p, film), clips = (Array.isArray(ids) ? ids : []).slice(0, 120).flatMap((id) => p.clips.find((c) => c.id === id) ?? []), refs = video ? looksOf(p, video.id) : clips.length === 1 ? looksOf(p, `photo:${clips[0].id}`) : looksOf(p, "photos");
  if (!clips.length) throw new UserError("Choose a photo or clip first.");
  if (!wish.trim() && !refs.length) throw new UserError("Say what you would like, or add a reference.");
  start(p, async (signal) => {
    p.work = { step: "colouring", done: 0, total: clips.length };
    const dir = studio(p.slug), seen: string[] = [], pictures = [];
    for (const c of refs) seen.push(await study(p.folder, dir, c, signal));
    for (const c of clips) { const own = (video ?? p).grades?.[c.id]?.grade; pictures.push({ id: c.id, look: c.kind === "photo" && clips.length <= 8 ? await study(p.folder, dir, c, signal) : `sheets/${c.id}.jpg`, what: p.notes[c.id]?.what ?? c.kind, now: own ? tidyGrade(own) : null }); }
    // A few at a time, so each picture is really looked at.
    for (let i = 0; i < pictures.length; i += 20) {
      const some = pictures.slice(i, i + 20), wanted = new Set(some.map((x) => x.id));
      const got = (await askColour(some, wish.trim().slice(0, 600), seen, dir, signal)).pictures.filter((x) => wanted.has(x.id));
      if (!got.length) throw new UserError("Claude did not return any colours. Try again.");
      const fresh = Object.fromEntries(got.map((x) => [x.id, { grade: tidyGrade(x) }]));
      if (video) { const v = filmOf(p, video.id); p.plan!.videos = p.plan!.videos.map((x) => (x === v ? { ...v, ...tidyGrades({ ...v.grades, ...fresh }, v) } : x)); p.prior[v.id] = { video: v, n: (p.prior[v.id]?.n ?? 0) + 1 }; } else Object.assign(p.grades, fresh);
      p.work = { step: "colouring", done: Math.min(pictures.length, i + 20), total: pictures.length }; await save(p);
    }
  });
}
/** Sets several clips' colours at once. Null clears them. */
export async function setGrades(p: Live, all: unknown) {
  for (const [id, g] of Object.entries((all ?? {}) as Record<string, { grade?: unknown; from?: unknown } | null>)) if (p.clips.some((c) => c.id === id)) { if (g?.grade) p.grades[id] = { grade: tidyGrade(g.grade), ...(typeof g.from === "string" && { from: g.from }) }; else delete p.grades[id]; }
  await save(p);
}
export const thumbOf = (p: Live, c: Clip) => { const g = photoGrade(p, c.id); return g && colouredThumb(p.folder, studio(p.slug), c, toCube(tidyGrade(g), c.id)); };

/** Moves a film aside before a newer version takes its place. */
async function shelve(p: Live, file: string, of: string, n: number) {
  const films = path.join(p.folder, "Finished", "Films"), stem = `${path.parse(file).name} v${n}`;
  if (!(await exists(path.join(films, file)))) return;
  await mkdir(path.join(films, "Earlier"), { recursive: true });
  let to = path.join("Earlier", `${stem}.mp4`);
  for (let i = 2; await exists(path.join(films, to)); i++) to = path.join("Earlier", `${stem} (${i}).mp4`);
  await rename(path.join(films, file), path.join(films, to));
  p.origins[path.join("Films", to)] = p.origins[path.join("Films", file)] ?? { of, n };
  delete p.origins[path.join("Films", file)];
}

export function build(p: Live, id: string | null) {
  const videos = (p.plan as Plan | null)?.videos.filter((v) => (id ? v.id === id : p.built[v.id]?.state !== "done")) ?? [];
  if (!videos.length) throw new UserError("There is nothing left to make.");
  start(p, (signal) => makeAll(p, videos, signal));
}

/** Puts a film's edit back to how it was before Claude redid it, or forward again. */
export async function goBack(p: Live, id: string) {
  const i = p.plan?.videos.findIndex((v) => v.id === id) ?? -1, was = p.prior[id];
  if (i < 0 || !was) throw new UserError("There is no earlier edit of this film.");
  p.prior[id] = { video: p.plan!.videos[i], n: was.n + 1 };
  p.plan!.videos[i] = was.video;
  await save(p);
}
/** The editor's copy of a flash sequence, coloured like the film. */
export function runCopy(p: Live, raw: string) {
  const o = JSON.parse(raw), v = tidyVideo({ title: "run", look: o.look, shots: [{ ...o, transition: "cut" }] }, p.clips, [], "run", false), s = v?.shots[0], [w, h] = [o.w, o.h].map((x) => Math.max(16, Math.min(1280, Math.round(Number(x) / 2) * 2 || 0)));
  if (!s?.run) throw new UserError("That sequence is empty.");
  const film = p.plan?.videos.find((x) => x.id === o.film);
  const byId = new Map(p.clips.map((c) => [c.id, c]));
  return flashRun(p.folder, studio(p.slug), { list: flashes(s).map(({ piece, from, to }) => ({ ...piece, clip: byId.get(piece.clip)!, frames: to - from })), zoom: s.zoom, box: [w, h], cube: (id) => toCube(o.plain ? NEUTRAL : ownGrade(p, film ?? {}, id) ?? lookToGrade(v!.look), id) });
}

/** The editor's copy of one picture on a wall, coloured like the film. */
export function wallCopy(p: Live, raw: string) {
  const o = JSON.parse(raw), v = tidyVideo({ title: "wall", look: o.look, aspect: o.aspect, bars: o.bars, shots: [{ clip: o.clip, start: 0, seconds: 1, wall: [o, o] }] } as never, p.clips, [], "wall", false), x = v?.shots[0]?.wall?.[0], c = p.clips.find((k) => k.id === x?.clip);
  if (!v || !x || !c) throw new UserError("That picture is no longer in this trip.");
  return wallStill(p.folder, studio(p.slug), c, x, wallSize(pictureSize(v), o.first === true), toCube(o.plain ? NEUTRAL : ownGrade(p, p.plan?.videos.find((k) => k.id === o.film) ?? {}, c.id) ?? lookToGrade(v.look), c.id));
}

/** Claude is not told about cards changed by hand, so an edit that keeps a wall keeps them too. */
const keepCards = (now: Video, was: Video): Video => { const old = was.shots.filter((s) => s.wallOwn); let n = 0; return old.length ? { ...now, shots: (now.shots ?? []).map((s) => { if (!s.wall) return s; const o = old.find((x) => x.clip === s.clip) ?? old[n++]; return o ? { ...s, wallOwn: o.wallOwn } : s; }) } : now; };
const LIKE = "Rebuild this film to follow its references as closely as this footage allows: same structure, pace, frame shape, title treatment and sounds. Change length, shots, layers, texts and look freely.";
/** Has Claude redo a film. With `draft` it stops at the edit, so it can be looked over first. Without words it follows the references. */
export function change(p: Live, id: string, note: string, draft = false) {
  const v = p.plan?.videos.find((x) => x.id === id);
  if (!v) throw new UserError("That video is no longer in the plan.");
  const refs = (p.refs[id] ?? []).flatMap((x) => p.looks.find((c) => c.id === x) ?? []);
  const like = !note.trim();
  if (like && !refs.length) throw new UserError("Say what you would like, or add a reference.");
  start(p, async (signal) => {
    p.work = { step: "planning", done: 0, total: 1 };
    const seen: string[] = [];
    for (const c of refs) seen.push(await study(p.folder, studio(p.slug), c, signal));
    const wish = like ? LIKE : note.trim().slice(0, 1000), base = p.plan!.videos.find((x) => x.id === id) ?? v;
    const raw = tidyVideo(keepCards(await askRevise(p, base, wish, studio(p.slug), signal, seen) as Video, base), p.clips, p.songs, id), next = raw && withColours(p, like ? await goOver(p, raw, "", seen, signal) : queued(await prepare(p, raw, signal)), p.plan!.videos.find((x) => x.id === id) ?? base);
    if (!next) throw new UserError("Claude's change could not be built. Try wording it differently.");
    p.prior[id] = { video: p.plan!.videos.find((x) => x.id === id) ?? base, n: (p.prior[id]?.n ?? 0) + 1 };
    p.plan!.videos = p.plan!.videos.map((x) => (x.id === id ? next : x));
    await save(p, true);
    if (draft) return;
    await makeAll(p, [next], signal);
  });
}
/** Writes the plan for the trip, or changes it. Needs no footage: this comes before the trip. */
export function planShots(p: Live, wish: string) {
  const refs = looksOf(p, "plan"); wish = wish.trim().slice(0, 1000);
  if (!wish && !refs.length) throw new UserError("Say where you are going, or add a reference.");
  start(p, async (signal) => {
    p.work = { step: "scouting", done: 0, total: 1 };
    const seen: string[] = []; for (const c of refs) seen.push(`Reference ${c.id}: ${await study(p.folder, studio(p.slug), c, signal)}`);
    const next = tidyGuide(await scout(p.name, wish, seen, p.guide, studio(p.slug), signal), new Map(refs.map((c) => [c.id, c.seconds])), p.guide);
    if (!next) throw new UserError("Claude's plan was empty. Try saying a little more about the trip.");
    p.guideWas = p.guide; p.guide = next;
    await save(p, true);
  });
}
/** Swaps with the plan from before the last change. */
export async function swapGuide(p: Live) { if (!p.guide || !p.guideWas) throw new UserError("There is no earlier plan."); [p.guide, p.guideWas] = [p.guideWas, p.guide]; await save(p); }
export async function tickShot(p: Live, id: unknown, got: boolean) {
  const s = p.guide?.shots.find((x) => x.id === id); if (!s) throw new UserError("That shot is no longer in the plan.");
  s.got = got; if (!got) s.clips = []; await save(p);
}
/** Looks through the footage for the planned shots. */
export function findShots(p: Live) {
  if (!p.guide) throw new UserError("There is no plan yet."); if (!p.clips.length) throw new UserError("Add some footage first.");
  start(p, async (signal) => {
    await watchAll(p, signal);
    p.work = { step: "matching", done: 0, total: 1 };
    const got = new Map((await matchUp(p, p.guide!, studio(p.slug), signal)).shots.map((s) => [s.id, s.clips])), real = new Set(p.clips.map((c) => c.id));
    for (const s of p.guide!.shots) s.clips = [...new Set(got.get(s.id) ?? [])].filter((id) => real.has(id)).slice(0, Math.max(8, s.count));
    await save(p);
  });
}
/** A new video starts with what the plan was modelled on. */
export async function fromPlan(p: Live) { p.refs.new = [...new Set([...(p.refs.plan ?? []), ...(p.refs.new ?? [])])].slice(0, MOST); await save(p); }
/** The moment of a reference a planned shot copies. */
export const guideFrame = (p: Live, id: unknown, play = false) => { const f = p.guide?.shots.find((s) => s.id === id)?.from, c = f && p.looks.find((x) => x.id === f.ref); return c ? momentOf(p.folder, studio(p.slug), c, f.at, f.seconds, play) : null; };
/** Puts a trip back as it was: its videos, colours and plan, and any of its files that have gone since. Newer finished files stay. */
export async function restore(slug: string, time: number | null) {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) throw new UserError("That project does not exist.");
  const was = await keptAt<Saved>(slug, time), now = live.get(slug), folder = path.join(HOME, slug);
  if (!was) throw new UserError("That backup is no longer here.");
  if (now?.stop) throw new UserError("Wait until the current work has finished, or stop it first.");
  await now?.scanning?.catch(() => {});
  const current = await readJson<Saved | null>(jsonOf(slug), null);
  await keepEdits(slug, jsonOf(slug), true); // so this can be undone too
  await mkdir(studio(slug), { recursive: true });
  await returnFiles(slug, folder, [...was.known.map(([, c]) => c.file), ...(was.looks ?? []).map((c) => c.file), ...Object.keys(was.origins ?? {}).map((f) => path.join("Finished", f))]);
  await saveJson(jsonOf(slug), { ...was, origins: { ...was.origins, ...current?.origins } }); live.delete(slug); old.delete(slug);
  return open(slug);
}
/** Backs up every trip, also those nobody has opened since the app started. */
export async function keepAll() {
  for (const { slug } of await list()) { const s = await readJson<Saved | null>(jsonOf(slug), null); if (!s) continue; await keepEdits(slug, jsonOf(slug)); await keepLatest(slug, s); await keepFiles(slug, path.join(HOME, slug)); }
}
/** Trips that are backed up but no longer in the trips folder. */
export async function lostTrips(): Promise<{ slug: string; name: string }[]> {
  const out: { slug: string; name: string }[] = [];
  for (const slug of await keptTrips()) { if (await readJson(jsonOf(slug), null)) continue; const s = await keptAt<Saved>(slug, null); if (s) out.push({ slug, name: s.name }); }
  return out;
}
export const halt = (p: Live) => p.stop?.abort();
export const publicView = ({ known: _k, stop: _s, origins: _o, scanning, ...p }: Live) => ({ ...p, scanning: !!scanning,
  // Finished videos whose edit or clip colours have changed since.
  stale: (p.plan?.videos ?? []).filter((v) => (p.built[v.id]?.state === "done" || !!p.built[v.id]?.colours) && (p.built[v.id].colours !== coloursOf(p as unknown as Live, v) || (!!p.built[v.id].edit && p.built[v.id].edit !== editOf(v)))).map((v) => v.id) });
export type View = ReturnType<typeof publicView>;
export type { Notes };
