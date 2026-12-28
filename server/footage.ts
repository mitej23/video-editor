import { createHash } from "node:crypto";
import { mkdir, open, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { findBeat } from "../src/core/beats.ts";
import { SAMPLE_SIDE } from "../src/core/match.ts";
import type { Clip, Made, Song } from "../src/core/types.ts";
import { ffmpeg, measure, pool, run } from "./run.ts";

const VIDEO = new Set([".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi"]);
const PHOTO = new Set([".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp"]);
const AUDIO = new Set([".mp3", ".m4a", ".wav", ".aac", ".flac", ".aif", ".aiff"]);
export const kindOf = (f: string) => {
  const e = path.extname(f).toLowerCase();
  return VIDEO.has(e) ? "video" : PHOTO.has(e) ? "photo" : AUDIO.has(e) ? "song" : null;
};
export const exists = (f: string) => stat(f).then(() => true, () => false);

async function fingerprint(file: string): Promise<string> {
  const h = await open(file), { size } = await h.stat();
  try {
    const hash = createHash("sha1").update(String(size)), n = Math.min(size, 1 << 20);
    for (const at of [0, size - n]) { const b = Buffer.alloc(n); await h.read(b, 0, n, at); hash.update(b); }
    return hash.digest("hex").slice(0, 8);
  } finally { await h.close(); }
}

async function probe(file: string) {
  const j = JSON.parse((await run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file])).toString());
  const streams: Record<string, any>[] = j.streams ?? [];
  return { v: streams.find((s) => s.codec_type === "video"), audio: streams.some((s) => s.codec_type === "audio" && s.codec_name !== "unknown"), format: j.format ?? {} };
}

/** Photos are flattened to upright sRGB once, because HEIC cannot be read reliably later. */
export const stillPath = (work: string, id: string) => path.join(work, "stills", `${id}.jpg`);

export async function readClip(folder: string, work: string, file: string): Promise<Clip | null> {
  const full = path.join(folder, file), id = await fingerprint(full), kind = kindOf(file) as "video" | "photo";
  if (kind === "photo") {
    const still = stillPath(work, id), step = `${still}.step.jpg`;
    if (!(await exists(still))) {
      await run("sips", ["-m", "/System/Library/ColorSync/Profiles/sRGB Profile.icc", "-s", "format", "jpeg", "-s", "formatOptions", "95", full, "--out", step]);
      await ffmpeg(["-i", step, "-frames:v", "1", "-q:v", "2", "-map_metadata", "-1", still]);
      await rm(step, { force: true });
    }
    const { v } = await probe(still);
    const when = /creation: (\d{4}):(\d\d):(\d\d) ([\d:]+)/.exec((await run("sips", ["-g", "creation", full])).toString());
    return { id, file, kind, seconds: 0, width: v!.width, height: v!.height, rotation: 0, hdr: false, audio: false, fps: 0, taken: when ? `${when[1]}-${when[2]}-${when[3]}T${when[4]}` : null, place: null };
  }
  const { v, audio, format } = await probe(full);
  if (!v) return null;
  const rotation = Number((v.side_data_list ?? []).find((s: { rotation?: number }) => s.rotation)?.rotation ?? 0);
  const side = Math.abs(rotation) % 180 === 90, [n, d] = String(v.avg_frame_rate).split("/").map(Number), tags = format.tags ?? {};
  const place = /^([+-][\d.]+)([+-][\d.]+)/.exec(tags["com.apple.quicktime.location.ISO6709"] ?? "");
  return {
    id, file, kind, seconds: Number(v.duration ?? format.duration ?? 0), width: side ? v.height : v.width, height: side ? v.width : v.height, rotation,
    hdr: ["arib-std-b67", "smpte2084"].includes(v.color_transfer), audio, fps: n && d ? n / d : 30,
    taken: tags["com.apple.quicktime.creationdate"]?.slice(0, 19) ?? tags.creation_time?.slice(0, 19) ?? null,
    place: place ? [Math.round(Number(place[1]) * 100) / 100, Math.round(Number(place[2]) * 100) / 100] : null, // about 1 km
  };
}

async function readSong(folder: string, file: string): Promise<Song> {
  const full = path.join(folder, file), rate = 11025, { format } = await probe(full);
  const raw = await run("ffmpeg", ["-v", "error", "-nostdin", "-i", full, "-t", "90", "-ac", "1", "-ar", String(rate), "-f", "f32le", "-"]);
  const pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.byteLength & ~3)));
  return { file, seconds: Number(format.duration ?? 0), ...findBeat(pcm, rate) };
}

/** Looks through a project folder. Files already known by name and size are not read again. */
export async function scan(folder: string, work: string, known: Map<string, Clip | Song>): Promise<{ clips: Clip[]; songs: Song[]; ignored: string[]; seen: Map<string, Clip | Song> }> {
  await mkdir(path.join(work, "stills"), { recursive: true });
  const files = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((e) => e.isFile() && !e.name.startsWith("."))
    .map((e) => path.relative(folder, path.join(e.parentPath, e.name))).filter((f) => !/^(Finished|References|\.studio)\//.test(f)).sort();
  const seen = new Map<string, Clip | Song>(), ignored: string[] = [];
  const found = await pool(files.filter(kindOf), 6, async (file) => {
    const s = await stat(path.join(folder, file)), key = `${file}|${s.size}|${Math.round(s.mtimeMs)}`;
    try {
      const had = known.get(key), usable = had && !("id" in had && had.kind === "photo" && !(await exists(stillPath(work, had.id)))); // a trip that was brought back has no working copies yet
      const item = (usable ? had : null) ?? (kindOf(file) === "song" ? await readSong(folder, file) : await readClip(folder, work, file));
      if (!item || ("id" in item && item.kind === "video" && item.seconds < 0.5)) { ignored.push(`${file} (too short or no picture)`); return null; }
      seen.set(key, item);
      return item;
    } catch { ignored.push(`${file} (still copying, or damaged)`); return null; }
  });
  const clips: Clip[] = [], songs: Song[] = [], ids = new Set<string>();
  for (const x of found) {
    if (!x) continue;
    if (!("id" in x)) songs.push(x);
    else if (ids.has(x.id)) ignored.push(`${x.file} (duplicate)`);
    else { ids.add(x.id); clips.push(x); }
  }
  clips.sort((a, b) => (a.taken ?? "9").localeCompare(b.taken ?? "9") || a.file.localeCompare(b.file));
  return { clips, songs, ignored, seen };
}

/** Labels the result, so every player shows the same colours. */
export const BT709 = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709";

/** Input options and first filters that give upright, standard-range BT.709 frames. */
export function decode(c: Clip): { input: string[]; filter: string } {
  if (!c.hdr) return { input: [], filter: "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p10le" };
  // Apple's own tone mapping. ffmpeg does not auto-rotate hardware frames, so turn them by hand.
  const turn = ({ "-90": ",transpose=clock", "270": ",transpose=clock", "90": ",transpose=cclock", "-270": ",transpose=cclock", "180": ",hflip,vflip", "-180": ",hflip,vflip" } as Record<string, string>)[c.rotation] ?? "";
  return { input: ["-hwaccel", "videotoolbox", "-hwaccel_output_format", "videotoolbox_vld", "-display_rotation", "0"],
    filter: `scale_vt=color_matrix=bt709:color_primaries=bt709:color_transfer=bt709,hwdownload,format=p010le${turn}` };
}

export const sheetTimes = (c: Clip) => {
  const n = c.kind === "photo" ? 1 : Math.min(12, Math.max(3, Math.ceil(c.seconds / 1.5)));
  return Array.from({ length: n }, (_, i) => (c.kind === "photo" ? 0 : (c.seconds * (i + 0.5)) / n));
};

/** The size of one frame on a sheet. */
export const sheetSize = (c: Clip): [number, number] => (c.width > c.height ? [420, Math.round((420 * c.height) / c.width / 2) * 2] : [Math.round((420 * c.width) / c.height / 2) * 2, 420]);
/** A picture of the clip over time for Claude, and a thumbnail for the app. */
const barsOf = new Map<string, Promise<string>>();
/** The part of a reference inside its black bars, as an ffmpeg crop. Looks at the whole video, so one dark moment does not count as bars. */
const inside = (c: Clip, src: string) => {
  if (!barsOf.has(c.id)) barsOf.set(c.id, measure(["-i", src, "-an", "-vf", "fps=3,cropdetect=limit=30:round=2:reset=0"]).then((out) => {
    const [, w, h, x, y] = (out.match(/crop=\d+:\d+:\d+:\d+/g)?.at(-1)?.match(/crop=(\d+):(\d+):(\d+):(\d+)/) ?? []).map(Number);
    return w >= 64 && h >= 64 ? `crop=${w}:${h}:${x}:${y},` : "";
  }).catch(() => ""));
  return barsOf.get(c.id)!;
};
/** A moment of a reference, for showing what a planned shot should look like: a picture, or with `play` a short silent clip. */
export async function momentOf(folder: string, work: string, c: Clip, at: number, seconds: number, play: boolean): Promise<string> {
  if (c.kind === "photo") return stillPath(work, c.id);
  const src = await proxy(folder, work, c), t = Math.max(0, Math.min(c.seconds - 0.1, at - 0.03)) /* the frame on screen at that time, not the next one */, size = `${await inside(c, src)}scale=900:900:force_original_aspect_ratio=decrease:force_divisible_by=2`, name = path.join(work, "moments", `${c.id}.${Math.round(at * 100)}`);
  return play ? once(`${name}.${Math.round(seconds * 100)}.mp4`, (tmp) => ffmpeg(["-ss", at.toFixed(2), "-i", src, "-t", seconds.toFixed(2), "-an", "-vf", size, "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p", "-movflags", "+faststart", tmp]))
    : once(`${name}.jpg`, (tmp) => ffmpeg(["-ss", t.toFixed(2), "-i", src, "-frames:v", "1", "-vf", size, "-q:v", "3", tmp]));
}

export async function sheet(folder: string, work: string, c: Clip, signal?: AbortSignal) {
  const dir = path.join(work, "sheets"), out = path.join(dir, `${c.id}.jpg`), thumb = path.join(dir, `${c.id}.thumb.jpg`);
  if ((await exists(out)) && (await exists(thumb))) return;
  await mkdir(dir, { recursive: true });
  const times = sheetTimes(c), src = c.kind === "photo" ? stillPath(work, c.id) : path.join(folder, c.file), d = decode(c);
  const [w, h] = sheetSize(c);
  const parts = await pool(times, 2, async (t, i) => {
    const f = path.join(dir, `${c.id}.${i}.tmp.jpg`);
    await ffmpeg([...d.input, ...(c.kind === "photo" ? [] : ["-ss", t.toFixed(3)]), "-i", src, "-frames:v", "1", "-vf", `${d.filter},scale=${w}:${h},format=yuvj420p`, "-q:v", "3", f], signal);
    return f;
  });
  const cols = Math.min(4, times.length);
  if (parts.length === 1) await ffmpeg(["-i", parts[0], "-q:v", "3", `${out}.tmp.jpg`], signal);
  else await ffmpeg([...parts.flatMap((p) => ["-i", p]), "-filter_complex", `xstack=inputs=${parts.length}:layout=${parts.map((_, i) => `${(i % cols) * (w + 6)}_${Math.floor(i / cols) * (h + 6)}`).join("|")}:fill=white`, "-q:v", "4", `${out}.tmp.jpg`], signal);
  await rename(parts[Math.floor(parts.length / 3)], thumb);
  await Promise.all(parts.map((p) => rm(p, { force: true })));
  await rename(`${out}.tmp.jpg`, out);
}
const making = new Map<string, Promise<unknown>>();
/** Builds a file once, even when several requests want it together. */
export async function once(out: string, build: (tmp: string) => Promise<unknown>) {
  if (await exists(out)) return out;
  if (!making.has(out)) making.set(out, (async () => {
    const tmp = out.replace(/(\.\w+)$/, ".tmp$1");
    await mkdir(path.dirname(out), { recursive: true });
    await build(tmp);
    await rename(tmp, out);
  })().finally(() => making.delete(out)));
  await making.get(out);
  return out;
}

/** A light standard-range copy for the Colour tab. Films and exports always use the original. */
export const proxy = (folder: string, work: string, c: Clip) => c.kind === "photo" ? Promise.resolve(stillPath(work, c.id)) :
  once(path.join(work, "proxies", `${c.id}.mp4`), (tmp) => {
    const d = decode(c);
    return ffmpeg([...d.input, "-i", path.join(folder, c.file), "-map", "0:v:0", "-map", "0:a:0?", "-vf", `${d.filter},scale=1920:1920:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=30,format=yuv420p,${BT709}`,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-g", "15", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-c:a", "aac", "-ac", "2", "-movflags", "+faststart", tmp]);
  });

const spread = (i: number, n: number, seconds: number) => Math.max(0, (Math.floor(((i + 0.5) / n) * Math.max(1, Math.floor(seconds * 30))) - 0.5) / 30);
export const strip = async (folder: string, work: string, c: Clip) => {
  const src = await proxy(folder, work, c), ids = Array.from({ length: 16 }, (_, i) => i);
  return once(path.join(work, "proxies", `${c.id}.strip.jpg`), (tmp) => ffmpeg([...ids.flatMap((i) => ["-ss", spread(i, 16, c.seconds).toFixed(3), "-i", src]), "-filter_complex",
    `${ids.map((i) => `[${i}:v]scale=200:112:force_original_aspect_ratio=increase,crop=200:112,setsar=1[f${i}]`).join(";")};${ids.map((i) => `[f${i}]`).join("")}hstack=16`, "-frames:v", "1", tmp]));
};

/** A small picture of a clip in its own colours, for grids. */
export const colouredThumb = (folder: string, work: string, c: Clip, cube: string) => {
  const key = createHash("sha1").update(cube).digest("hex").slice(0, 10), dir = path.join(work, "looks"), lut = path.join(dir, `${c.id}.${key}.cube`);
  return once(path.join(dir, `${c.id}.${key}.jpg`), async (tmp) => {
    const old = (await readdir(dir)).filter((f) => f.startsWith(`${c.id}.`) && f.endsWith(".jpg"));
    await writeFile(lut, cube);
    try { const src = await proxy(folder, work, c);
      await run("ffmpeg", ["-v", "error", "-nostdin", "-y", ...(c.kind === "photo" ? [] : ["-ss", (c.seconds / 3).toFixed(2)]), "-i", src, "-frames:v", "1", "-vf", `scale=720:720:force_original_aspect_ratio=decrease,format=gbrp,lut3d=${path.basename(lut)},format=yuvj420p`, "-q:v", "3", tmp], { cwd: dir });
    } finally { await rm(lut, { force: true }); }
    await Promise.all(old.map((f) => rm(path.join(dir, f), { force: true })));
  });
};
const runs = { flight: Promise.resolve() as Promise<unknown> };
/** A light, already coloured copy of a flash sequence for the editor, which could not switch clips this fast by itself. */
export function flashRun(folder: string, work: string, o: { list: { clip: Clip; start: number; focusX: number; focusY: number; frames: number }[]; zoom: number; box: [number, number]; cube: (id: string) => string }) {
  const [w, h] = o.box, cubes = new Map(o.list.map((x) => [x.clip.id, o.cube(x.clip.id)]));
  const key = createHash("sha1").update(JSON.stringify([o.list.map((x) => [x.clip.id, x.start, x.focusX, x.focusY, x.frames]), o.zoom, o.box, [...cubes]])).digest("hex").slice(0, 16), dir = path.join(work, "runs"), out = path.join(dir, `${key}.mp4`);
  return once(out, (tmp) => { const job = runs.flight.then(async () => {
    const parts = path.join(dir, key); await mkdir(parts, { recursive: true });
    // Old ones are only copies, so the newest forty are enough.
    const old = await Promise.all((await readdir(dir)).filter((f) => /^[0-9a-f]{16}\.mp4$/.test(f)).map(async (f) => [f, (await stat(path.join(dir, f))).mtimeMs] as const));
    await Promise.all(old.sort((a, b) => b[1] - a[1]).slice(40).map(([f]) => rm(path.join(dir, f), { force: true })));
    try {
      await Promise.all([...cubes].map(([id, cube]) => writeFile(path.join(parts, `${id}.cube`), cube)));
      await pool(o.list, 4, async (x, i) => {
        const src = await proxy(folder, work, x.clip), size = `${Math.round((w * o.zoom) / 2) * 2}:${Math.round((h * o.zoom) / 2) * 2}`;
        await run("ffmpeg", ["-v", "error", "-nostdin", "-y", ...(x.clip.kind === "photo" ? ["-loop", "1", "-framerate", "30"] : ["-ss", x.start.toFixed(3)]), "-i", src, "-an", "-vf", `fps=30,scale=${size}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-ow)*${x.focusX}:(ih-oh)*${x.focusY},setsar=1,scale=in_color_matrix=bt709:in_range=tv,format=gbrp,lut3d=${x.clip.id}.cube,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,${BT709},tpad=stop_mode=clone:stop_duration=1`,
          "-frames:v", String(x.frames), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", `${i}.mp4`], { cwd: parts });
      });
      await writeFile(path.join(parts, "list.txt"), o.list.map((_, i) => `file '${i}.mp4'`).join("\n"));
      await ffmpeg(["-f", "concat", "-i", path.join(parts, "list.txt"), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-g", "6", "-movflags", "+faststart", tmp]);
    } finally { await rm(parts, { recursive: true, force: true }); }
  }); runs.flight = job.catch(() => {}); return job; });
}

/** One coloured picture for a wall. The preview and the film show the same file. */
export function wallStill(folder: string, work: string, c: Clip, x: { start: number; focusX: number; focusY: number }, [w, h]: [number, number], cube: string, signal?: AbortSignal) {
  const key = createHash("sha1").update(JSON.stringify([c.id, x.start, x.focusX, x.focusY, w, h, cube])).digest("hex").slice(0, 16), d = decode(c);
  return once(path.join(work, "walls", `${key}.jpg`), async (tmp) => {
    const lut = `${tmp}.cube`; await writeFile(lut, cube);
    try { await run("ffmpeg", ["-v", "error", "-nostdin", "-y", ...(c.kind === "photo" ? ["-i", stillPath(work, c.id)] : [...d.input, "-ss", x.start.toFixed(3), "-i", path.join(folder, c.file)]), "-frames:v", "1", "-vf",
      `${d.filter},scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h}:(iw-ow)*${x.focusX}:(ih-oh)*${x.focusY},setsar=1,scale=in_color_matrix=bt709:in_range=tv,format=gbrp10le,lut3d=${path.basename(lut)},scale=out_color_matrix=bt601:out_range=pc,format=yuvj444p`, "-q:v", "2", "-update", "1", "-f", "image2", tmp], { signal, cwd: path.dirname(lut) }); }
    finally { await rm(lut, { force: true }); }
  });
}
/** How large each picture on a wall is made: the first fills the screen at the end. */
export const wallSize = ([w, h]: [number, number], first: boolean): [number, number] => { const k = first ? 1 : 0.42, even = (n: number) => Math.round((n * k) / 2) * 2; return [even(w), even(h)]; };

/** The clip's loudness over time as a picture, for the timeline. */
export const wave = async (folder: string, work: string, c: Clip) => {
  const src = await proxy(folder, work, c);
  return once(path.join(work, "proxies", `${c.id}.wave.png`), (tmp) => ffmpeg(["-i", src, "-filter_complex", "[0:a]aformat=channel_layouts=mono,showwavespic=s=1600x80:colors=white:scale=sqrt[w]", "-map", "[w]", "-frames:v", "1", tmp]));
};

/** Eight small frames across the clip as raw RGB, for matching a look. */
export async function sample(folder: string, work: string, c: Clip): Promise<Buffer> {
  const src = await proxy(folder, work, c), photo = c.kind === "photo";
  return Buffer.concat(await pool(photo ? [0] : [0, 1, 2, 3, 4, 5, 6, 7], 4, (i) => run("ffmpeg", ["-v", "error", "-nostdin", ...(photo ? [] : ["-ss", spread(i, 8, c.seconds).toFixed(3)]), "-i", src,
    "-frames:v", "1", "-vf", `scale=${SAMPLE_SIDE}:${SAMPLE_SIDE}:flags=area`, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"])));
}
const facts = new Map<string, Made>();
/** Everything the app has made for a project, newest first. */
export async function listMade(folder: string, work: string): Promise<Made[]> {
  const root = path.join(folder, "Finished");
  if (!(await exists(root))) return [];
  const files = (await readdir(root, { recursive: true, withFileTypes: true })).filter((e) => e.isFile() && !e.name.startsWith(".") && ["video", "photo"].includes(kindOf(e.name) ?? ""));
  const all = await pool(files, 4, async (e) => {
    const full = path.join(e.parentPath, e.name), file = path.relative(root, full);
    try {
      const s = await stat(full), key = createHash("sha1").update(`${full}|${s.size}|${s.mtimeMs}`).digest("hex").slice(0, 16);
      const poster = posterPath(work, key);
      if (!facts.has(key)) {
        const { streams, format } = JSON.parse((await run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", full])).toString());
        const v = streams.find((x: { codec_type: string }) => x.codec_type === "video"), kind = kindOf(e.name) as "video" | "photo", seconds = kind === "photo" ? 0 : Number(format.duration ?? 0);
        await once(poster, (tmp) => ffmpeg([...(seconds ? ["-ss", (seconds / 3).toFixed(2)] : []), "-i", full, "-frames:v", "1", "-vf", "scale=640:640:force_original_aspect_ratio=decrease", "-q:v", "3", tmp]));
        facts.set(key, { id: key, file, name: path.parse(e.name).name, group: !file.startsWith("Films/") ? "clip" : file.startsWith("Films/Earlier") ? "earlier" : "film", kind, seconds, width: v.width, height: v.height, bytes: s.size, made: s.mtimeMs });
      }
      return facts.get(key)!;
    } catch { return null; } // still being written, or not playable
  });
  return all.filter((x) => x !== null).sort((a, b) => b.made - a.made);
}
export const posterPath = (work: string, id: string) => path.join(work, "posters", `${id}.jpg`);
export const saveJson = async (f: string, x: unknown) => { await writeFile(`${f}.tmp`, JSON.stringify(x, null, 1)); await rename(`${f}.tmp`, f); };
