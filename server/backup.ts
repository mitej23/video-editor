import { copyFile, mkdir, readdir, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { exists, saveJson } from "./footage.ts";
import { readJson } from "./make.ts";
import { run } from "./run.ts";

// Copies of every trip, outside the trips folder, so nothing deleted or overwritten there is lost.
// On a Mac's disk a copy of a file shares its space with the original, so videos cost almost nothing until the original is deleted.
const ROOT = process.env.TRIPS ? path.join(process.env.TRIPS, ".backups") : path.join(homedir(), "Library", "Application Support", "Trip Studio", "Backups");
const EVERY = 5 * 60_000, FULL = 2 * 86_400_000, PARTS = ["Footage", "References", "Finished"];
const edits = (slug: string) => path.join(ROOT, slug, "edits"), files = (slug: string) => path.join(ROOT, slug, "files"), latest = (slug: string) => path.join(ROOT, slug, "latest.json");
const timesOf = async (slug: string) => (await readdir(edits(slug)).catch(() => [])).flatMap((f) => (/^\d+\.json$/.test(f) ? [parseInt(f)] : [])).sort((a, b) => b - a);

/** Keeps the saved edits as they are now, before they are replaced. At most every few minutes, unless `now` is set. */
export async function keepEdits(slug: string, file: string, now = false) {
  const had = await timesOf(slug), time = Date.now();
  if (!(await exists(file)) || (!now && had[0] && time - had[0] < EVERY)) return;
  await mkdir(edits(slug), { recursive: true }); await copyFile(file, path.join(edits(slug), `${time}.json`));
  // Everything from the last two days stays, then the last of each day.
  const days = new Set<string>();
  for (const t of had) { if (time - t < FULL) continue; const day = new Date(t).toDateString(); if (days.has(day)) await rm(path.join(edits(slug), `${t}.json`), { force: true }); days.add(day); }
}
export const keepLatest = async (slug: string, state: unknown) => { await mkdir(path.join(ROOT, slug), { recursive: true }); await saveJson(latest(slug), state); };

// cp -c shares space with the original and -p keeps its dates. Node's own copy makes a full second file.
const clone = async (from: string, to: string) => { await mkdir(path.dirname(to), { recursive: true }); await run("/bin/cp", ["-cp", from, to]); };
const same = async (a: string, b: string) => { const [x, y] = await Promise.all([stat(a), stat(b).catch(() => null)]); return !!y && x.size === y.size && Math.abs(x.mtimeMs - y.mtimeMs) < 1000; };
/** Copies new footage, references and finished files. A file that changed is kept beside its older copy. */
export async function keepFiles(slug: string, folder: string) {
  // Only where copies share space with the originals: a full second copy of a trip could fill the disk.
  await mkdir(files(slug), { recursive: true }); if ((await stat(folder)).dev !== (await stat(files(slug))).dev) return;
  for (const part of PARTS) for (const e of await readdir(path.join(folder, part), { recursive: true, withFileTypes: true }).catch(() => [])) {
    if (!e.isFile() || e.name.startsWith(".")) continue;
    const from = path.join(e.parentPath, e.name), to = path.join(files(slug), path.relative(folder, from));
    if (await same(from, to)) continue;
    try { if (await exists(to)) { const { name, ext, dir } = path.parse(to); await clone(to, path.join(dir, `${name} (${Math.round((await stat(to)).mtimeMs)})${ext}`)); } await clone(from, to); } catch { /* still being written */ }
  }
}
/** Puts back named files that are gone. Files that are there are never touched. */
export async function returnFiles(slug: string, folder: string, wanted: string[]) {
  let n = 0;
  for (const f of new Set(wanted)) { const to = path.join(folder, f), from = path.join(files(slug), f); if (path.relative(folder, to).startsWith("..") || await exists(to) || !(await exists(from))) continue; await clone(from, to); n++; }
  return n;
}
export type Kept = { time: number; videos: number; shots: number };
export async function keptEdits(slug: string): Promise<Kept[]> {
  return Promise.all((await timesOf(slug)).slice(0, 60).map(async (time) => { const s = await keptAt<{ plan?: { videos: { shots: unknown[] }[] } }>(slug, time); const v = s?.plan?.videos ?? []; return { time, videos: v.length, shots: v.reduce((n, x) => n + x.shots.length, 0) }; }));
}
export const keptAt = <T>(slug: string, time: number | null) => readJson<T | null>(time === null ? latest(slug) : path.join(edits(slug), `${Math.round(time)}.json`), null);
export const keptTrips = async () => (await readdir(ROOT, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory()).map((e) => e.name);
