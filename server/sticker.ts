import { rm } from "node:fs/promises";
import path from "node:path";
import type { Clip } from "../src/core/types.ts";
import { BT709, decode, once, stillPath } from "./footage.ts";
import { UserError, ffmpeg, run } from "./run.ts";
import { tool } from "./tools.ts";

/** A picture from a clip for a sticker: the whole frame, or only the main thing in it with a white edge. In the clip's own colours, so the preview and the film show the same file. */
export const stuck = (folder: string, work: string, c: Clip, at: number, cut: boolean, signal?: AbortSignal): Promise<string> => {
  const name = `${c.id}-${Math.round(at * 30)}`;
  if (!cut) return once(path.join(work, "stickers", `${name}.png`), (tmp) => {
    const d = decode(c), size = "scale=1600:1600:force_original_aspect_ratio=decrease:flags=lanczos";
    return ffmpeg(c.kind === "photo" ? ["-i", stillPath(work, c.id), "-vf", size, "-frames:v", "1", tmp] : [...d.input, "-ss", at.toFixed(3), "-i", path.join(folder, c.file), "-vf", `${d.filter},${size}:out_color_matrix=bt709:out_range=tv,format=yuv420p,${BT709},scale=in_color_matrix=bt709:in_range=tv,format=rgb24`, "-frames:v", "1", tmp], signal);
  });
  return once(path.join(work, "stickers", `${name}-cut.png`), async (tmp) => {
    const still = await stuck(folder, work, c, at, false, signal);
    try { await run(await tool("subject"), [still, tmp], { signal }); }
    catch (e) { await rm(tmp, { force: true }); if ((e as { code?: number }).code === 4) throw new UserError("Nothing stands out enough in that moment to cut out. Choose another moment."); throw e; }
  });
};
