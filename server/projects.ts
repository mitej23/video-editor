import { mkdir, readdir, rename, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { tidyGrade, toCube, type Grade } from "../src/core/grade.ts";
import { clipsOf, flashes, lookToGrade, slugify, tidyPlan, tidyVideo } from "../src/core/plan.ts";
import type { Built, Clip, Notes, Plan, Project, Song, Summary, Video } from "../src/core/types.ts";
import { plan as askPlan, revise as askRevise, watch } from "./claude.ts";
import { exists, flashRun, listMade, readClip, saveJson, scan, sheet } from "./footage.ts";
import { cleanLink, fetchLink } from "./link.ts";
import { study } from "./refs.ts";
import { deliver, make, readJson, saveClip } from "./make.ts";
import { Stopped, UserError, pool, run } from "./run.ts";

export const HOME = process.env.TRIPS ?? path.join(homedir(), "Movies", "Trip Studio");
type Saved = Pick<Project, "name" | "brief" | "notes" | "plan" | "built"> & Partial<Pick<Project, "grades" | "tripLook" | "looks" | "origins" | "refs" | "sources" | "prior">> & { known: [string, Clip | Song][] };
type Live = Project & { known: Map<string, Clip | Song>; stop: AbortController | null; scanning: Promise<void> | null };
const live = new Map<string, Live>();

const studio = (slug: string) => path.join(HOME, slug, ".studio");
const save = (p: Live) => saveJson(path.join(studio(p.slug), "project.json"),
  { name: p.name, brief: p.brief, notes: p.notes, plan: p.plan, built: p.built, grades: p.grades, tripLook: p.tripLook, looks: p.looks, origins: p.origins, refs: p.refs, sources: p.sources, prior: p.prior, known: [...p.known] } satisfies Saved);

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
    grades: s.grades ?? {}, tripLook: s.tripLook ?? null, looks: s.looks ?? [], refs: s.refs ?? {}, sources: s.sources ?? {}, prior: s.prior ?? {}, saved: null, finished: [], origins: s.origins ?? {},
    clips: [], songs: [], ignored: [], work: null, error: null, known: new Map(s.known), stop: null, scanning: null };
  // Films saved by an earlier version of the app gain the newer settings, without counting as edited.
  const upgrade = (v: Video): Video => ({ ...v, look: { ...v.look, sepia: v.look.sepia ?? 0 }, texts: v.texts ?? [], layers: (v.layers ?? []).map((l) => ({ ...l, leave: l.leave ?? (l.enter === "cut" ? "cut" : "fade"), come: l.come ?? Math.min(0.4, l.seconds / 2), go: l.go ?? Math.min(0.25, l.seconds / 2) })), sounds: v.sounds ?? [],
    shots: v.shots.map((x) => { const { dissolve, caption, ...rest } = x as Video["shots"][number] & { dissolve?: boolean }; return { ...rest, transition: x.transition ?? (dissolve ? "dissolve" : "cut"), effect: x.effect ?? "none", zoom: x.zoom ?? 1, caption }; }) });
  if (p.plan) p.plan.videos = p.plan.videos.map((v) => { const next = upgrade(v), b = p.built[v.id]; if (b?.edit && b.edit === editOf(v)) b.edit = editOf(next); return next; });
  for (const o of Object.values(p.origins)) if (o.video) o.video = upgrade(o.video);
  // Anything mid-build when the app closed did not finish.
  for (const b of Object.values(p.built)) if (!["done", "failed"].includes(b.state)) Object.assign(b, unfinished(b));
  live.set(slug, p);
  await refresh(p);
  return p;
}

async function findFinished(p: Live) {
  p.finished = (await listMade(p.folder, studio(p.slug))).map((m) => ({ ...m, ...p.origins[m.file] }));
}
const nextVersion = (p: Live, of: string) => Math.max(0, ...p.finished.filter((m) => m.of === of).map((m) => m.n!)) + 1;

export async function refresh(p: Live) {
  if (p.stop) return;
  p.scanning ??= (async () => {
    const r = await scan(p.folder, studio(p.slug), p.known);
    Object.assign(p, { clips: r.clips, songs: r.songs, ignored: r.ignored, known: r.seen });
    await pool(p.clips, 4, (c) => sheet(p.folder, studio(p.slug), c).catch(() => { p.ignored.push(`${c.file} (could not be read)`); p.clips = p.clips.filter((x) => x !== c); }));
    await findFinished(p);
    await save(p);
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
    return { at: (await stat(file)).mtimeMs, s: { slug, name: s.name, clips: new Set(clips.map((c) => c.id)).size, videos: Object.values(s.built).filter((b) => b.file).length,
      cover: best?.id ?? null, from: days[0] ?? null, to: days.at(-1) ?? null, working: !!live.get(slug)?.stop } satisfies Summary };
  }));
  return all.filter((x) => x !== null).sort((a, b) => b.at - a.at).map((x) => x.s);
}

/** A clip's own grade first, then the look for the whole trip. Null leaves it to the video's look. */
const ownGrade = (p: Live, id: string): Grade | null => p.grades[id]?.grade ?? p.tripLook;
const coloursOf = (p: Live, v: Video) => createHash("sha1").update(JSON.stringify(clipsOf(v).map((id) => ownGrade(p, id)))).digest("hex").slice(0, 12);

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
  if (i < 0) throw new UserError("That film is no longer in the plan.");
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
/** Notes what a version is modelled on: the next version of a film, or one already made. */
export async function setRefs(p: Live, to: { film?: unknown; made?: unknown }, add: unknown, remove?: unknown) {
  const film = p.plan?.videos.find((v) => v.id === to.film), m = to.made === undefined ? null : findMade(p, to.made), o = m && p.origins[m.file];
  if (!film && !o) throw new UserError("That version is no longer here.");
  if (add !== undefined && !p.looks.some((c) => c.id === add)) throw new UserError("That reference is no longer in the project.");
  const had = (o ? o.refs : p.refs[film!.id]) ?? [], next = [...new Set([...had, ...(add === undefined ? [] : [add as string])])].filter((id) => id !== remove);
  if (next.length > MOST) throw new UserError(`A version can have up to ${MOST} references.`);
  if (o) { o.refs = next; p.finished = p.finished.map((x) => (x.id === m!.id ? { ...x, refs: next } : x)); } else p.refs[film!.id] = next;
  await save(p);
}
export async function addLink(p: Live, to: { film?: unknown; made?: unknown }, link: string) {
  await setRefs(p, to, undefined); // fails early, before the download, if the version is gone
  const known = Object.entries(p.sources).find(([id, s]) => s.link === cleanLink(link) && p.looks.some((c) => c.id === id))?.[0];
  if (known) return setRefs(p, to, known);
  const got = await fetchLink(link, p.folder), c = await addLook(p, got.file);
  p.sources[c.id] = { link: got.link, by: got.by };
  await setRefs(p, to, c.id);
}
export const findClip = (p: Live, id: string) => p.clips.find((c) => c.id === id) ?? p.looks.find((c) => c.id === id);

export function exportClip(p: Live, id: string) {
  const c = p.clips.find((x) => x.id === id), grade = ownGrade(p, id);
  if (!c) throw new UserError("That clip is no longer in the project.");
  if (!grade) throw new UserError("Change this clip's colours first.");
  const versions = p.finished.filter((m) => m.of === id), n = nextVersion(p, id), key = JSON.stringify(tidyGrade(grade));
  const twin = versions.find((m) => m.grade && JSON.stringify(tidyGrade(m.grade)) === key);
  if (twin) throw new UserError(`These colours are already saved as version ${twin.n}.`);
  p.saved = null;
  start(p, async (signal) => {
    p.work = { step: "saving", done: 0, total: 1 };
    p.saved = await saveClip(c, grade, n, p.folder, studio(p.slug), signal, (done) => { p.work = { step: "saving", done, total: 1 }; });
    p.origins[path.join("Graded clips", p.saved)] = { of: id, n, grade };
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
      const out = await make(v, p.clips, p.folder, studio(p.slug), (id) => ownGrade(p, id), signal, (state, progress) => Object.assign(b, { state, progress }));
      const of = `film:${v.id}`, n = Math.max(b.version ?? 0, nextVersion(p, of) - 1) + 1;
      if (b.file) await shelve(p, b.file, of, b.version ?? 1); // the version being replaced is kept
      const file = await deliver(out, p.folder, v);
      p.origins[path.join("Films", file)] = { of, n, video: v, refs: [...(p.refs[v.id] ?? [])] };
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

export function direct(p: Live, brief: string, build: boolean) {
  if (!p.clips.length) throw new UserError("Add some footage first.");
  p.brief = brief.trim().slice(0, 1000);
  start(p, async (signal) => {
    await watchAll(p, signal);
    p.work = { step: "planning", done: 0, total: 1 };
    const next = tidyPlan(await askPlan(p, studio(p.slug), signal), p.clips, p.songs);
    // Finished videos from an earlier plan stay in the folder under their own names.
    await keepOld(p);
    p.plan = next; p.built = {}; p.refs = {}; p.prior = {};
    await save(p);
    if (build) await makeAll(p, next.videos, signal);
  });
}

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

async function keepOld(p: Live) {
  const dir = path.join(p.folder, "Finished", "Films"), files = Object.values(p.built).flatMap((b) => b.file ?? []);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-"), into = path.join(dir, `Earlier ${stamp}`);
  // A new plan may reuse a name, so versions of the old plan's films stay grouped apart.
  for (const o of Object.values(p.origins)) if (o.of.startsWith("film:")) o.of = `${stamp}:${o.of.slice(5)}`;
  if (!files.length) return;
  await mkdir(into, { recursive: true });
  for (const f of files) await rename(path.join(dir, f), path.join(into, f)).then(() => {
    const from = path.join("Films", f), o = p.origins[from];
    delete p.origins[from];
    if (o) p.origins[path.join("Films", path.basename(into), f)] = o;
  }, () => {});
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
  const byId = new Map(p.clips.map((c) => [c.id, c]));
  return flashRun(p.folder, studio(p.slug), { list: flashes(s).map(({ piece, from, to }) => ({ ...piece, clip: byId.get(piece.clip)!, frames: to - from })), zoom: s.zoom, box: [w, h], cube: (id) => toCube(ownGrade(p, id) ?? lookToGrade(v!.look), id) });
}

const LIKE = "Rebuild this film to follow its references as closely as this footage allows: same structure, pace, frame shape, title treatment and sounds. Change length, shots, layers, texts and look freely.";
/** Has Claude redo a film. With `like`, it follows the references and stops at the edit, so it can be looked over first. */
export function change(p: Live, id: string, note: string, like = false) {
  const v = p.plan?.videos.find((x) => x.id === id);
  if (!v) throw new UserError("That video is no longer in the plan.");
  const refs = (p.refs[id] ?? []).flatMap((x) => p.looks.find((c) => c.id === x) ?? []);
  if (like && !refs.length) throw new UserError("Add a reference to this version first.");
  if (!like && !note.trim()) throw new UserError("Say what you would like changed.");
  start(p, async (signal) => {
    p.work = { step: "planning", done: 0, total: 1 };
    const seen: string[] = [];
    for (const c of refs) seen.push(await study(p.folder, studio(p.slug), c, signal));
    const wish = like ? `${LIKE} ${note.trim().slice(0, 1000)}` : note.trim().slice(0, 1000), base = p.plan!.videos.find((x) => x.id === id) ?? v;
    const next = tidyVideo(await askRevise(p, base, wish, studio(p.slug), signal, seen), p.clips, p.songs, id);
    if (!next) throw new UserError("Claude's change could not be built. Try wording it differently.");
    p.prior[id] = { video: p.plan!.videos.find((x) => x.id === id) ?? base, n: (p.prior[id]?.n ?? 0) + 1 };
    p.plan!.videos = p.plan!.videos.map((x) => (x.id === id ? next : x));
    await save(p);
    if (like) return;
    await makeAll(p, [next], signal);
  });
}
export const halt = (p: Live) => p.stop?.abort();
export const publicView = ({ known: _k, stop: _s, origins: _o, scanning, ...p }: Live) => ({ ...p, scanning: !!scanning,
  // Finished videos whose edit or clip colours have changed since.
  stale: (p.plan?.videos ?? []).filter((v) => p.built[v.id]?.state === "done" && (p.built[v.id].colours !== coloursOf(p as unknown as Live, v) || (!!p.built[v.id].edit && p.built[v.id].edit !== editOf(v)))).map((v) => v.id) });
export type View = ReturnType<typeof publicView>;
export type { Notes };
