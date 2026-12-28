import { copyFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { photoFile } from "../src/core/catalogue.ts";
import { SPARE, compose, type Tails } from "../src/core/compose.ts";
import { diving } from "../src/core/dive.ts";
import { toCube, type Grade } from "../src/core/grade.ts";
import { FPS, bare, clipsOf, flashes, lengthOf, lookToGrade, pictureSize } from "../src/core/plan.ts";
import { play, wav } from "../src/core/sounds.ts";
import { SIZES, type Clip, type Layer, type Shot, type Video } from "../src/core/types.ts";
import { BT709, decode, exists, stillPath, wallSize, wallStill } from "./footage.ts";
import { matte } from "./person.ts";
import { stuck } from "./sticker.ts";
import { spoken } from "./voice.ts";
import { ffmpeg, measure, pool, run } from "./run.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const HF = path.join(ROOT, "node_modules/.bin/hyperframes");
// Usage reporting stays off: this is someone's private footage.
const ENV = { HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" };

/** Cuts, frames and grades every shot, then has HyperFrames render the edit. Returns the finished file. */
export async function make(v: Video, clips: Clip[], folder: string, work: string, gradeOf: (clip: string) => Grade | null, signal: AbortSignal, report: (state: "cutting" | "rendering", progress: number) => void) {
  const dir = path.join(work, "edits", v.id), assets = path.join(dir, "assets"), [w, h] = pictureSize(v);
  await rm(dir, { recursive: true, force: true });
  await mkdir(assets, { recursive: true });
  // The traveller's own colours win over the look planned for the video.
  await Promise.all(clipsOf(v).map((id) => writeFile(path.join(dir, `${id}.cube`), toCube(gradeOf(id) ?? lookToGrade(v.look), v.title))));
  const byId = new Map(clips.map((c) => [c.id, c]));
  const tails: Tails[] = v.shots.map(() => null);
  let done = 0;
  report("cutting", 0);
  const clipOf = (id: string) => { const c = byId.get(id); if (!c) throw new Error("A clip used in this video is no longer in the folder."); return c; };
  type Cut = { clip: string; start: number; frames: number; speed: number; zoom: number; focusX: number; focusY: number; fit: Shot["fit"]; w: number; h: number; name: string; person?: boolean };
  const MATCH = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"];
  /** One stretch of one clip: turned upright, framed, coloured. With `person`, everything else is see-through. */
  const cut = async ({ clip, start, frames, speed, zoom, focusX, focusY, fit, w, h, name, person }: Cut) => {
    const c = clipOf(clip), photo = c.kind === "photo", d = decode(c), take = (frames / FPS) * speed + 0.1;
    const size = `${Math.round((w * zoom) / 2) * 2}:${Math.round((h * zoom) / 2) * 2}`, cover = `scale=${size}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h}:(iw-ow)*${focusX}:(ih-oh)*${focusY}`;
    const frame = fit === "blur"
      ? `split[a][b];[a]scale=${w / 4 & ~1}:${h / 4 & ~1}:force_original_aspect_ratio=increase,crop=${w / 4 & ~1}:${h / 4 & ~1},gblur=sigma=14,scale=${w}:${h}[bg];[b]scale=${size}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos[fg];[bg][fg]overlay='if(gt(w,W),(W-w)*${focusX},(W-w)/2)':'if(gt(h,H),(H-h)*${focusY},(H-h)/2)':format=yuv420p10` : cover;
    // tpad holds the last frame, so rounding can never leave a blank one.
    const pace = `setpts=(PTS-STARTPTS)/${speed},fps=${FPS}`, hold = "tpad=stop_mode=clone:stop_duration=1";
    const filter = `[0:v]${d.filter},${pace},${frame},setsar=1,scale=in_color_matrix=bt709:in_range=tv,format=gbrp10le,lut3d=${c.id}.cube,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,${BT709},${hold}[${person ? "p" : "v"}]${person ? `;[1:v]${pace},${cover},setsar=1,scale=in_range=tv:out_range=pc,format=gray,${hold}[m];[p][m]alphamerge,format=yuva420p[v]` : ""}`;
    const from = ["-ss", start.toFixed(3), "-t", take.toFixed(3)];
    const input = photo ? ["-loop", "1", "-framerate", String(FPS), "-t", take.toFixed(3), "-i", stillPath(work, c.id)] : [...d.input, ...from, "-i", path.join(folder, c.file), ...(person ? [...from, "-i", await matte(folder, work, c, signal)] : [])];
    await run("ffmpeg", ["-v", "error", "-nostdin", "-y", ...input, "-filter_complex", filter, "-map", "[v]", "-frames:v", String(frames),
      ...(person ? ["-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-crf", "16", "-b:v", "0", "-row-mt", "1", "-cpu-used", "4", "-auto-alt-ref", "0", "-metadata:s:v:0", "alpha_mode=1", ...MATCH] : ["-c:v", "libx264", "-preset", "fast", "-crf", "15", "-g", "15", ...MATCH, "-movflags", "+faststart"]), path.join(assets, name)], { signal, cwd: dir });
    report("cutting", ++done / cuts.length);
  };
  const over: Tails[] = v.layers.map(() => null), cuts: Cut[] = [], joins: { name: string; parts: string[] }[] = [];
  const line = (s: Shot | Layer, name: string, w: number, h: number, fit: Shot["fit"]) => {
    const frames = Math.round((s.seconds + SPARE) * FPS), same = { speed: s.speed, zoom: s.zoom, fit, w, h };
    if (!s.run) { const person = "person" in s && !!s.person; return void cuts.push({ ...same, clip: s.clip, start: s.start, focusX: s.focusX, focusY: s.focusY, frames, person, name: `${name}.${person ? "webm" : "mp4"}` }); }
    const list = flashes(s), parts = list.map(({ piece, from, to }, i) => { const part = `${name}-${i + 1}.mp4`; cuts.push({ ...same, ...piece, frames: (i === list.length - 1 ? frames : to) - from, name: part }); return part; });
    joins.push({ name: `${name}.mp4`, parts });
  };
  const frozen = v.shots.map((s, i) => diving(v.shots, i) && !s.run && clipOf(s.clip).kind === "photo");
  v.shots.forEach((s, i) => { if (!frozen[i]) line(s, `shot${i + 1}`, w, h, s.fit); });
  v.layers.forEach((l, i) => line(l, `layer${i + 1}`, Math.max(2, Math.round((l.w * w) / 2) * 2), Math.max(2, Math.round((l.h * h) / 2) * 2), "fill"));
  const sounds = [...v.shots.map((s, i) => ({ s, name: `shot${i + 1}`, tails, i })), ...v.layers.map((s, i) => ({ s, name: `layer${i + 1}`, tails: over, i }))];
  await pool(sounds.filter(({ s }) => s.sound > 0 && clipOf(s.clip).audio && s.speed === 1 && !s.run), 4, async ({ s, name, tails, i }) => { const c = clipOf(s.clip); tails[i] = await cutSound(path.join(folder, c.file), s, c.seconds, path.join(assets, `${name}.m4a`), signal); });
  await pool(cuts, 3, cut);
  // A dive shows a shot before its time and closer than any other, so it also needs a sharp still.
  await pool(v.shots.map((s, i) => ({ s, i })).filter(({ i }) => diving(v.shots, i)), 3, async ({ s, i }) => {
    const c = clipOf(s.clip), d = decode(c), k = Math.min(2, Math.max(1, Math.min(c.width / w, c.height / h) / s.zoom)), even = (n: number) => Math.round(n / 2) * 2, W = even(w * k), H = even(h * k);
    await run("ffmpeg", ["-v", "error", "-nostdin", "-y", ...(c.kind === "photo" ? ["-i", stillPath(work, c.id)] : [...d.input, "-ss", s.start.toFixed(3), "-i", path.join(folder, c.file)]), "-frames:v", "1", "-vf",
      `${d.filter},scale=${even(W * s.zoom)}:${even(H * s.zoom)}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}:(iw-ow)*${s.focusX}:(ih-oh)*${s.focusY},setsar=1,scale=in_color_matrix=bt709:in_range=tv,format=gbrp10le,lut3d=${c.id}.cube,scale=out_color_matrix=bt601:out_range=pc,format=yuvj444p`, "-q:v", "1", "-update", "1", path.join(assets, `shot${i + 1}.jpg`)], { signal, cwd: dir });
  });
  await pool(v.shots.flatMap((s, i) => (s.wall ?? []).map((x, k) => ({ x, k, i }))), 3, async ({ x, k, i }) => copyFile(await wallStill(folder, work, clipOf(x.clip), x, wallSize([w, h], !k), toCube(gradeOf(x.clip) ?? lookToGrade(v.look), x.clip), signal), path.join(assets, `shot${i + 1}-wall${k + 1}.jpg`)));
  await pool(joins, 3, async ({ name, parts }) => {
    await writeFile(path.join(assets, `${name}.txt`), parts.map((x) => `file '${x}'`).join("\n"));
    await ffmpeg(["-f", "concat", "-i", path.join(assets, `${name}.txt`), "-c:v", "libx264", "-preset", "fast", "-crf", "14", "-g", "15", ...MATCH, "-movflags", "+faststart", path.join(assets, name)], signal);
    await Promise.all([...parts, `${name}.txt`].map((x) => rm(path.join(assets, x), { force: true })));
  });
  await Promise.all(v.sounds.map((s, i) => writeFile(path.join(assets, `sound${i + 1}.wav`), wav(play(s)))));
  await pool(v.stickers ?? [], 2, async (s) => {
    const file = photoFile(s.kind), to = `sticker${v.stickers!.indexOf(s) + 1}.png`;
    if (file) await copyFile(path.join(ROOT, "stickers", file), path.join(assets, file)); else if (s.clip) await copyFile(await stuck(folder, work, clipOf(s.clip), s.start ?? 0, s.kind === "cutout", signal), path.join(assets, to));
  });
  if (v.voice) { const files = await spoken(work, v.voice, signal); await Promise.all(files.map((x, i) => copyFile(x, path.join(assets, `line${i + 1}.wav`)))); }
  await copyFile(path.join(ROOT, "node_modules/@fontsource/ballet/files/ballet-latin-400-normal.woff2"), path.join(assets, "script.woff2"));
  await copyFile(path.join(ROOT, "node_modules/@fontsource/comfortaa/files/comfortaa-latin-700-normal.woff2"), path.join(assets, "round.woff2"));
  await copyFile(path.join(ROOT, "node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2"), path.join(assets, "wide.woff2"));

  if (v.music) await ffmpeg(["-ss", v.musicStart.toFixed(3), "-t", (lengthOf(v.shots) + 0.2).toFixed(3), "-i", path.join(folder, v.music), "-vn", "-c:a", "aac", "-b:a", "256k", path.join(assets, "music.m4a")], signal);
  await copyFile(path.join(ROOT, "node_modules/gsap/dist/gsap.min.js"), path.join(assets, "gsap.min.js"));
  await writeFile(path.join(dir, "index.html"), compose(v, tails, over, frozen));

  report("rendering", 0);
  const out = path.join(dir, "render.mp4");
  await run(HF, ["render", dir, "--output", out, "--fps", String(FPS), "--quality", "high"], {
    cwd: dir, signal, env: ENV,
    onOutput: (s) => { const m = [...s.matchAll(/(\d{1,3})(?:\.\d+)?%/g)].at(-1); if (m) report("rendering", Math.min(1, Number(m[1]) / 100)); },
  });
  return await level(out, path.join(dir, "final.mp4"), signal);
}

const HANDLE = 0.25;
/** Cuts a shot's sound with a little extra on each side, and evens it out: phone clips can differ by 30 dB. */
async function cutSound(file: string, s: Pick<Shot, "start" | "seconds">, length: number, out: string, signal: AbortSignal): Promise<Tails> {
  const lead = Math.min(HANDLE, s.start), tail = Math.max(0, Math.min(HANDLE, length - s.start - s.seconds - 0.05));
  const input = ["-ss", (s.start - lead).toFixed(3), "-t", (lead + s.seconds + tail).toFixed(3), "-i", file, "-map", "0:a:0"], clean = "highpass=f=80";
  const mean = Number(/mean_volume: (-?[\d.]+)/.exec(await measure([...input, "-af", `${clean},volumedetect`], signal))?.[1] ?? -23);
  const gain = Math.min(14, -23 - mean); // quiet scenes stay fairly quiet, rather than turning into hiss
  await ffmpeg([...input, "-af", `${clean},volume=${gain.toFixed(1)}dB,alimiter=limit=0.7:level=false`, "-ar", "48000", "-ac", "2", "-c:a", "aac", "-b:a", "192k", out], signal);
  return { lead, tail };
}

// Above what social apps keep, and small enough to send from a phone.
const SHARE = ["-c:v", "libx264", "-preset", "medium", "-crf", "19", "-maxrate", "14M", "-bufsize", "28M", "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"];
/** Brings the whole film to the loudness phones and social apps expect. */
async function level(from: string, to: string, signal: AbortSignal) {
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec((await measure(["-i", from, "-af", "ebur128"], signal)).split("Summary:").at(-1) ?? "")?.[1]);
  if (!Number.isFinite(lufs) || lufs < -60) { // no sound in this film
    await ffmpeg(["-i", from, "-map", "0:v:0", ...SHARE, "-movflags", "+faststart", to], signal);
    return to;
  }
  await ffmpeg(["-i", from, "-map", "0:v:0", "-map", "0:a:0", ...SHARE, "-af", `volume=${Math.min(20, -15 - lufs).toFixed(1)}dB,alimiter=limit=0.84:level=false`, "-ar", "48000", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", to], signal);
  return to;
}

/** Saves a video that is one plain clip straight from the original, at full size. Null when it has to be put together instead. */
export async function makeBare(v: Video, clips: Clip[], folder: string, work: string, grade: Grade | null, signal: AbortSignal, report: (state: "cutting" | "rendering", progress: number) => void) {
  const s = v.shots[0], c = clips.find((x) => x.id === s.clip), [w, h] = SIZES[v.aspect];
  if (!bare(v) || c?.kind !== "video" || Math.abs(c.width / c.height / (w / h) - 1) > 0.02) return null;
  const dir = path.join(work, "edits", v.id), out = path.join(dir, "final.mp4"), d = decode(c); await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "look.cube"), toCube(grade ?? lookToGrade(v.look), v.title)); report("rendering", 0);
  await run("ffmpeg", ["-v", "error", "-nostdin", "-y", ...d.input, "-ss", s.start.toFixed(3), "-t", s.seconds.toFixed(3), "-i", path.join(folder, c.file), "-map", "0:v:0", ...(s.sound > 0 && c.audio ? ["-map", "0:a:0?", "-af", `volume=${s.sound.toFixed(2)}`, "-c:a", "aac", "-b:a", "256k"] : []),
    "-vf", `${d.filter},scale=trunc(iw/2)*2:trunc(ih/2)*2,scale=in_color_matrix=bt709:in_range=tv,format=gbrp10le,lut3d=look.cube,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,${BT709}`,
    "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-movflags", "+faststart", "-progress", "pipe:1", out],
    { cwd: dir, signal, onOutput: (x) => { const m = /out_time_us=(\d+)/.exec(x); if (m) report("rendering", Math.min(1, Number(m[1]) / 1e6 / s.seconds)); } });
  return out;
}

/** Saves one photo at full size in its colours. */
export async function savePhoto(c: Clip, grade: Grade, n: number, folder: string, work: string, signal: AbortSignal): Promise<string> {
  const dir = path.join(folder, "Finished", "Graded clips"), ext = "jpg", stem = `${path.parse(c.file).name} graded${n > 1 ? ` v${n}` : ""}`;
  await mkdir(dir, { recursive: true });
  let file = `${stem}.${ext}`;
  for (let i = 2; await exists(path.join(dir, file)); i++) file = `${stem} (${i}).${ext}`;
  const cube = `${c.id}.cube`, tmp = path.join(work, `saving.${ext}`);
  await writeFile(path.join(work, cube), toCube(grade, file));
  try {
    await run("ffmpeg", ["-v", "error", "-nostdin", "-y", "-i", stillPath(work, c.id), "-vf", `format=gbrp,lut3d=${cube},format=yuvj444p`, "-q:v", "1", tmp], { cwd: work, signal });
    await rename(tmp, path.join(dir, file));
  } finally { await Promise.all([tmp, path.join(work, cube)].map((f) => rm(f, { force: true }))); }
  return file;
}

export async function deliver(render: string, folder: string, v: Video): Promise<string> {
  await mkdir(path.join(folder, "Finished", "Films"), { recursive: true });
  const stem = v.title.replace(/[/\\:*?"<>|\u0000-\u001f]/g, "").replace(/^\.+/, "").trim() || v.id, file = `${stem}${v.id.match(/-\d+$/) && !stem.match(/\d$/) ? v.id.match(/-\d+$/)![0].replace("-", " ") : ""}`;
  // Another film may already be using this name.
  let to = `${file}.mp4`; for (let n = 2; await exists(path.join(folder, "Finished", "Films", to)); n++) to = `${file} (${n}).mp4`;
  await rename(render, path.join(folder, "Finished", "Films", to));
  return to;
}
export const readJson = async <T>(f: string, fallback: T): Promise<T> => { try { return JSON.parse(await readFile(f, "utf8")); } catch { return fallback; } };
