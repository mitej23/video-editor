import { createHash } from "node:crypto";
import { mkdir, readFile, rename } from "node:fs/promises";
import path from "node:path";
import type { Clip } from "../src/core/types.ts";
import { exists, once, proxy } from "./footage.ts";
import { UserError, ffmpeg, run } from "./run.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
let tool: Promise<string> | null = null;
/** The person finder is a small Swift program, compiled on this Mac the first time it is needed. */
const finder = () => tool ??= (async () => {
  const src = path.join(ROOT, "native", "person.swift"), out = path.join(ROOT, ".cache", `person-${createHash("sha1").update(await readFile(src)).digest("hex").slice(0, 10)}`);
  if (await exists(out)) return out;
  await mkdir(path.dirname(out), { recursive: true });
  await run("swiftc", ["-O", src, "-o", `${out}.tmp`]).catch((e) => { if (e.code === "ENOENT") throw new UserError("Cutting out a person needs Apple's command line tools. Run xcode-select --install once."); throw e; });
  await rename(`${out}.tmp`, out);
  return out;
})().catch((e) => { tool = null; throw e; });

let line: Promise<unknown> = Promise.resolve(); // one at a time: it keeps the Mac busy
/** White where the people are, black elsewhere, frame for frame with the light copy. */
export const matte = (folder: string, work: string, c: Clip, signal?: AbortSignal) => once(path.join(work, "people", `${c.id}.mp4`), (tmp) => {
  const job = line.then(async () => {
    const src = await proxy(folder, work, c), find = await finder(), k = Math.min(1, 1280 / Math.max(c.width, c.height)), even = (n: number) => Math.round((n * k) / 2) * 2;
    // The names are handed over as arguments, never pasted into the command.
    await run("bash", ["-c", 'set -o pipefail; "$1" "$2" | ffmpeg -v error -nostdin -y -f image2pipe -framerate 30 -c:v pgm -i - -vf "$3" -c:v libx264 -preset veryfast -crf 12 -g 15 -movflags +faststart "$4"', "cut", find, src,
      `scale=${even(c.width)}:${even(c.height)}:out_range=tv,format=yuv420p`, tmp], { signal });
  });
  line = job.catch(() => {});
  return job;
});

/** For the editor: the clip above and its people below in one video, so the two can never drift apart. */
export const cutout = async (folder: string, work: string, c: Clip) => {
  const [src, mask] = await Promise.all([proxy(folder, work, c), matte(folder, work, c)]);
  return once(path.join(work, "people", `${c.id}.pair.mp4`), (tmp) => ffmpeg(["-i", src, "-i", mask, "-filter_complex", "[0:v][1:v]scale2ref[a][b];[a]setsar=1[a1];[b]setsar=1[b1];[a1][b1]vstack=shortest=1,format=yuv420p[v]", "-map", "[v]", "-map", "0:a:0?",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-g", "15", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-c:a", "copy", "-movflags", "+faststart", tmp]));
};
