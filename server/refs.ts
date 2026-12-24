import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Clip } from "../src/core/types.ts";
import { once, proxy, stillPath } from "./footage.ts";
import { ffmpeg, measure } from "./run.ts";

const COLS = 6, ROWS = 4, MOST = 96;
/** Turns a reference into pictures Claude can read, with what can be measured: when the picture changes, and when sounds start. */
export async function study(folder: string, work: string, c: Clip, signal?: AbortSignal): Promise<string> {
  const dir = path.join(work, "refs"); await mkdir(dir, { recursive: true });
  const wide = c.width > c.height, tile = wide ? "300:-2" : "-2:400", name = (i: number) => `${c.id}.${i}.jpg`;
  if (c.kind === "photo") { await once(path.join(dir, name(1)), (tmp) => ffmpeg(["-i", stillPath(work, c.id), "-vf", "scale=1200:1200:force_original_aspect_ratio=decrease", "-q:v", "3", tmp], signal)); return `Picture: refs/${name(1)}`; }
  const src = await proxy(folder, work, c), gap = Math.max(0.2, c.seconds / MOST), count = Math.max(1, Math.floor(c.seconds / gap)), sheets = Math.ceil(count / (COLS * ROWS)), out: string[] = [];
  for (let i = 0; i < sheets; i++) {
    const from = i * COLS * ROWS * gap;
    await once(path.join(dir, name(i + 1)), (tmp) => ffmpeg(["-ss", from.toFixed(3), "-i", src, "-vf", `fps=${(1 / gap).toFixed(5)}:start_time=0:round=up,scale=${tile},tile=${COLS}x${ROWS}:padding=6:color=white`, "-frames:v", "1", "-q:v", "3", tmp], signal));
    out.push(`refs/${name(i + 1)}: frames from ${from.toFixed(1)} s, one every ${gap.toFixed(2)} s, ${COLS} to a row, left to right then down`);
  }
  const seen = await measure(["-i", src, "-an", "-vf", "scale=320:-2,select='gt(scene,0.12)',showinfo"], signal), cuts = [...seen.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
  const heard = c.audio ? await measure(["-i", src, "-vn", "-af", "silencedetect=noise=-38dB:d=0.12"], signal) : "", starts = [...heard.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]).toFixed(2));
  return `Video, ${c.seconds.toFixed(2)} s, ${c.width}x${c.height}.\n${out.join("\n")}\nMeasured picture changes at: ${cuts.slice(0, 160).map((t) => t.toFixed(2)).join(", ") || "none"}\nSound starts after a silence at: ${starts.slice(0, 40).join(", ") || "not measured"}`;
}
