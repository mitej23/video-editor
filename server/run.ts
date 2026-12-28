import { spawn } from "node:child_process";

export class UserError extends Error {}
export class Stopped extends Error {}

/** Runs a program, killing it if the signal fires. Rejects with the last lines of its output. */
export function run(cmd: string, args: string[], o: { signal?: AbortSignal; cwd?: string; input?: string; env?: Record<string, string>; onOutput?: (s: string) => void } = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (o.signal?.aborted) return reject(new Stopped());
    const child = spawn(cmd, args, { cwd: o.cwd, env: { ...process.env, ...o.env }, stdio: ["pipe", "pipe", "pipe"], detached: true });
    const out: Buffer[] = [];
    let err = "";
    // The whole group goes, so a stopped render does not leave browsers behind.
    const stop = () => { try { process.kill(-child.pid!, "SIGTERM"); } catch { /* already gone */ } };
    o.signal?.addEventListener("abort", stop, { once: true });
    child.stdout.on("data", (d: Buffer) => { out.push(d); o.onOutput?.(d.toString()); });
    child.stderr.on("data", (d: Buffer) => { err = (err + d).slice(-4000); o.onOutput?.(d.toString()); });
    child.stdin.on("error", () => {});
    child.stdin.end(o.input ?? "");
    child.on("error", reject);
    child.on("close", (code) => {
      o.signal?.removeEventListener("abort", stop);
      if (o.signal?.aborted) reject(new Stopped());
      else if (code) reject(Object.assign(new Error(`${cmd} failed: ${err.trim().split("\n").slice(-3).join(" ") || `code ${code}`}`), { stdout: Buffer.concat(out).toString(), code }));
      else resolve(Buffer.concat(out));
    });
  });
}

/** Runs jobs a few at a time, in order of start. */
export async function pool<T, R>(items: T[], size: number, work: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0, failed = false;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length && !failed) {
      const i = next++;
      try { out[i] = await work(items[i], i); } catch (e) { failed = true; throw e; }
    }
  }));
  return out;
}
export const ffmpeg = (args: string[], signal?: AbortSignal) => run("ffmpeg", ["-v", "error", "-nostdin", "-y", ...args], { signal });
/** Runs a measuring filter and returns what it reported. */
export async function measure(args: string[], signal?: AbortSignal): Promise<string> {
  let text = "";
  await run("ffmpeg", ["-hide_banner", "-nostdin", ...args, "-f", "null", "-"], { signal, onOutput: (s) => { text += s; } });
  return text;
}
