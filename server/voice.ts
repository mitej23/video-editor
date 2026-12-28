// Speaks a video's lines with Kokoro (open, Apache 2.0) on this Mac. The words never leave it.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Line, Narration } from "../src/core/types.ts";
import { exists } from "./footage.ts";
import { UserError, run } from "./run.ts";

const DIR = path.join(os.homedir(), "Library/Application Support/Trip Studio/voice"), PYTHON = path.join(DIR, "env/bin/python"), SCRIPT = path.resolve(import.meta.dirname, "../native/voice.py");
/** The version of Kokoro that also reports how long each sound takes, and its voices. */
const FILES = { "voice.onnx": "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/main/onnx/model.onnx", "voices.bin": "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin" };
let getting: Promise<void> | null = null;
/** Fetches the voice the first time it is wanted: about 500 MB, once, outside every trip. */
const ready = () => getting ??= (async () => {
  await mkdir(DIR, { recursive: true });
  try {
    if (!(await exists(PYTHON))) {
      await run("uv", ["venv", "--python", "3.12", path.join(DIR, "env")]).catch((e) => { if (e.code === "ENOENT") throw new UserError("The voice needs uv, a small free tool. Install it from docs.astral.sh/uv, then try again."); throw e; });
      await run("uv", ["pip", "install", "--python", PYTHON, "kokoro-onnx==0.7.0", "soundfile==0.14.0"]);
    }
    await Promise.all(Object.entries(FILES).map(async ([name, from]) => { const to = path.join(DIR, name); if (await exists(to)) return; await run("curl", ["-sfL", "--retry", "8", "--retry-all-errors", "-C", "-", "-o", `${to}.part`, from]); await rename(`${to}.part`, to); }));
  } catch (e) { if (e instanceof UserError) throw e; console.error(e); throw new UserError("The voice could not be fetched. Check the internet connection and try again."); }
})().catch((e) => { getting = null; throw e; });

export const soundOf = (work: string, file: string) => path.join(work, "voice", `${file}.wav`);
let line: Promise<unknown> = Promise.resolve(); // one at a time
/** Every line with its sound, its length and when each word starts. Lines spoken before are kept in `.studio/voice`. */
export function speak(work: string, v: Narration, signal?: AbortSignal): Promise<Narration> {
  const job = line.then(async () => {
    const dir = path.join(work, "voice"), about = (f: string) => path.join(dir, `${f}.json`), files = v.lines.map((l) => createHash("sha1").update(`${v.who}|${v.speed}|${l.words}`).digest("hex").slice(0, 16));
    await mkdir(dir, { recursive: true });
    const known = await Promise.all(files.map(async (f) => (await exists(soundOf(work, f)) ? readFile(about(f), "utf8").then((x) => JSON.parse(x) as Pick<Line, "seconds" | "times">, () => null) : null))), missing = [...new Set(files.filter((_, i) => !known[i]))];
    if (missing.length) {
      await ready();
      const lines = missing.map((f) => ({ words: v.lines[files.indexOf(f)].words, out: soundOf(work, f) })), made = JSON.parse((await run(PYTHON, [SCRIPT], { signal, input: JSON.stringify({ model: path.join(DIR, "voice.onnx"), voices: path.join(DIR, "voices.bin"), who: v.who, speed: v.speed, lines }) })).toString()) as Pick<Line, "seconds" | "times">[];
      await Promise.all(missing.map((f, i) => writeFile(about(f), JSON.stringify(made[i])))); files.forEach((f, i) => { known[i] ??= made[missing.indexOf(f)]; });
    }
    return { ...v, lines: v.lines.map((l, i) => ({ ...l, ...known[i]!, file: files[i] })) };
  });
  line = job.catch(() => {});
  return job;
}
/** The sound files for a film, spoken again if they have gone. */
export const spoken = async (work: string, v: Narration, signal?: AbortSignal) => (await speak(work, v, signal)).lines.map((l) => soundOf(work, l.file));
