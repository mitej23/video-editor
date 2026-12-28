import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Measured } from "../src/core/check.ts";
import type { Clip } from "../src/core/types.ts";
import { once, proxy, stillPath } from "./footage.ts";
import { ffmpeg, measure } from "./run.ts";

// Three by five dots a digit. The ffmpeg most people have cannot write text.
const DIGITS: Record<string, number[]> = { "0": [7, 5, 5, 5, 7], "1": [2, 6, 2, 2, 7], "2": [7, 1, 7, 4, 7], "3": [7, 1, 7, 1, 7], "4": [5, 5, 7, 1, 1], "5": [7, 4, 7, 1, 7], "6": [7, 4, 7, 5, 7], "7": [7, 1, 1, 1, 1], "8": [7, 5, 7, 5, 7], "9": [7, 5, 7, 1, 7], ".": [0, 0, 0, 0, 2] };
const DOT = 4, LABEL = [6 * 4 * DOT + DOT, 7 * DOT] as const;
/** One small picture per time, white on black, as raw grey pixels. */
export function timeLabels(times: number[]): Buffer {
  const [w, h] = LABEL, out = Buffer.alloc(w * h * times.length);
  times.forEach((t, i) => [...t.toFixed(2)].forEach((c, k) => DIGITS[c]?.forEach((bits, y) => { for (let x = 0; x < 3; x++) if (bits & (4 >> x)) for (let a = 0; a < DOT; a++) out.fill(255, i * w * h + ((y + 1) * DOT + a) * w + (1 + k * 4 + x) * DOT, i * w * h + ((y + 1) * DOT + a) * w + (2 + k * 4 + x) * DOT); })));
  return out;
}

/** The numbers in a study of a video, for the checks. */
export function measuredIn(study: string): Measured | undefined {
  const seconds = Number(/Video, ([\d.]+) s/.exec(study)?.[1]), cuts = (/Measured picture changes at: ([\d., ]+)/.exec(study)?.[1] ?? "").split(", ").map(Number).filter((n) => n > 0);
  return seconds > 0 ? { seconds, cuts } : undefined;
}

/** Says when a video moves in jumps, which still frames cannot show. `changes` is how much each frame differs from the one before. */
export function movementOf(changes: number[], fps: number): string {
  const at = changes.flatMap((x, i) => (x >= 0.5 ? [i] : [])), gaps = at.slice(1).map((x, i) => (x - at[i]) / fps), held = gaps.filter((g) => g >= 0.09 && g <= 0.25);
  if (held.length < 12 || held.length < gaps.length * 0.7) return "";
  const each = held.reduce((a, b) => a + b, 0) / held.length;
  return `Movement: the picture stands still between changes, and changes about ${(1 / each).toFixed(1)} times a second. If neighbouring frames show the same picture a little closer or further, one movement is made in jumps; if they show different pictures, it is a flash sequence`;
}

const COLS = 6, ROWS = 4, MOST = 96;
/** Turns a reference into pictures Claude can read, with what can be measured: when the picture changes, and when sounds start. */
export async function study(folder: string, work: string, c: Clip, signal?: AbortSignal): Promise<string> {
  const dir = path.join(work, "refs"); await mkdir(dir, { recursive: true });
  const wide = c.width > c.height, tile = wide ? "300:-2" : "-2:400", name = (i: number) => `${c.id}.t${i}.jpg`;
  if (c.kind === "photo") { await once(path.join(dir, name(1)), (tmp) => ffmpeg(["-i", stillPath(work, c.id), "-vf", "scale=1200:1200:force_original_aspect_ratio=decrease", "-q:v", "3", tmp], signal)); return `Picture: refs/${name(1)}`; }
  const src = await proxy(folder, work, c), gap = Math.max(0.2, c.seconds / MOST), count = Math.max(1, Math.floor(c.seconds / gap)), sheets = Math.ceil(count / (COLS * ROWS)), out: string[] = [];
  for (let i = 0; i < sheets; i++) {
    const from = i * COLS * ROWS * gap;
    await once(path.join(dir, name(i + 1)), async (tmp) => {
      const labels = `${tmp}.gray`; await writeFile(labels, timeLabels(Array.from({ length: COLS * ROWS }, (_, k) => from + k * gap)));
      try { await ffmpeg(["-ss", from.toFixed(3), "-i", src, "-f", "rawvideo", "-pix_fmt", "gray", "-s", LABEL.join("x"), "-r", "1", "-i", labels, "-filter_complex", `[0:v]fps=${(1 / gap).toFixed(5)}:start_time=0:round=up,scale=${tile},setpts=N/TB[a];[1:v]setpts=N/TB[b];[a][b]overlay=0:0:eof_action=pass,tile=${COLS}x${ROWS}:padding=6:color=white`, "-frames:v", "1", "-q:v", "3", tmp], signal); }
      finally { await rm(labels, { force: true }); }
    });
    out.push(`refs/${name(i + 1)}: frames from ${from.toFixed(1)} s, one every ${gap.toFixed(2)} s, ${COLS} to a row, left to right then down. Each frame has its time in seconds printed in its top left corner; use those times rather than counting`);
  }
  const seen = await measure(["-i", src, "-an", "-vf", "scale=320:-2,select='gt(scene,0.12)',showinfo"], signal), cuts = [...seen.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
  const moved = await measure(["-i", src, "-an", "-vf", "scale=360:-2,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG", "-t", "40"], signal), jumps = movementOf([...moved.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1])), Number(/([\d.]+) fps/.exec(moved)?.[1]) || 30);
  const heard = c.audio ? await measure(["-i", src, "-vn", "-af", "silencedetect=noise=-38dB:d=0.12"], signal) : "", starts = [...heard.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]).toFixed(2));
  return `Video, ${c.seconds.toFixed(2)} s, ${c.width}x${c.height}.\n${out.join("\n")}\nMeasured picture changes at: ${cuts.slice(0, 160).map((t) => t.toFixed(2)).join(", ") || "none"}${jumps && `\n${jumps}`}\nSound starts after a silence at: ${starts.slice(0, 40).join(", ") || "not measured"}`;
}
