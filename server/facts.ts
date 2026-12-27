// What can be measured about each clip without a model: its colour, where voices are heard, how large a person is, and where there is lettering or nothing to see.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Box, Fact, Tone } from "../src/core/check.ts";
import type { Clip } from "../src/core/types.ts";
import { sheetSize, sheetTimes } from "./footage.ts";
import { Stopped, pool, run } from "./run.ts";
import { tool } from "./tools.ts";

const known = new Map<string, Fact>();
/** Kept in `.studio/facts`, so each clip is measured once. Whatever cannot be measured is left out, never guessed. */
export async function factsOf(folder: string, work: string, clips: Clip[], signal?: AbortSignal): Promise<Map<string, Fact>> {
  const dir = path.join(work, "facts"), sheet = (c: Clip) => path.join(work, "sheets", `${c.id}.jpg`), out = new Map<string, Fact>();
  await mkdir(dir, { recursive: true });
  const quiet = async <T>(job: Promise<T>) => { try { return await job; } catch (e) { if (e instanceof Stopped || signal?.aborted) throw e; return null; } };
  await pool(clips, 3, async (c) => {
    const file = path.join(dir, `${c.id}.json`), saved = known.get(c.id) ?? await readFile(file, "utf8").then((x) => JSON.parse(x) as Fact, () => null).then((x) => (x?.views ? x : null)); // An older file lacks what is measured now.
    if (saved) { known.set(c.id, saved); out.set(c.id, saved); return; }
    const px = await quiet(run("ffmpeg", ["-v", "error", "-nostdin", "-i", sheet(c), "-vf", "scale=1:1:flags=area", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { signal }));
    const times = sheetTimes(c), [w, h] = sheetSize(c), frames = await quiet(tool("frames").then((t) => run(t, [sheet(c), w, h, 6, Math.min(4, times.length), times.length].map(String), { signal })).then((x) => JSON.parse(x.toString()) as { box: Box | null; words: Box[]; detail: number[] }[]));
    let voices: [number, number][] | null = c.audio ? null : [];
    if (c.audio) { const wav = path.join(dir, `${c.id}.wav`); try { voices = await quiet(run("ffmpeg", ["-v", "error", "-nostdin", "-y", "-i", path.join(folder, c.file), "-map", "0:a:0", "-ac", "1", "-ar", "16000", wav], { signal }).then(() => tool("voices")).then((t) => run(t, [wav], { signal })).then((x) => JSON.parse(x.toString()))); } finally { await rm(wav, { force: true }); } }
    const fact: Fact = { tone: px?.length === 3 ? [...px] as Tone : null, people: frames?.map((x, i) => ({ at: times[i], box: x.box })) ?? null, voices, views: frames?.map((x, i) => ({ at: times[i], words: x.words ?? [], detail: x.detail })) ?? null };
    out.set(c.id, fact);
    if (fact.tone && fact.people && fact.voices) { known.set(c.id, fact); await writeFile(file, JSON.stringify(fact)); }
  });
  return out;
}
