import { mkdir, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { exists } from "./footage.ts";
import { UserError, run } from "./run.ts";

/** The address without the parts that only track who shared it. Null when it is not an ordinary web link. */
export function cleanLink(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.port || !u.hostname.includes(".") || /^[\d.]+$|^\[/.test(u.hostname)) return null;
    const keep = u.searchParams.get("v");
    return `https://${u.hostname}${u.pathname}${keep ? `?v=${encodeURIComponent(keep)}` : ""}`;
  } catch { return null; }
}

/** Saves the video behind a link into References, with who made it. Only public links work: no account is used. */
export async function fetchLink(raw: string, folder: string): Promise<{ file: string; link: string; by: string }> {
  const link = cleanLink(raw);
  if (!link) throw new UserError("Paste the full link to the reel or video, starting with https.");
  const tmp = path.join(folder, `.link-${crypto.randomUUID()}`), dir = path.join(folder, "References");
  await mkdir(tmp, { recursive: true });
  try {
    const args = ["--ignore-config", "--no-playlist", "--no-warnings", "--quiet", "--no-simulate", "--max-filesize", "400M", "--match-filter", "duration<?900", "--socket-timeout", "20",
      "-S", "vcodec:h264,res:1080,acodec:aac", "--merge-output-format", "mp4", "--print", "%(uploader|)j", "-o", "video.%(ext)s", "--", link];
    const signal = AbortSignal.timeout(180_000);
    // yt-dlp breaks whenever a site changes, so uvx is preferred: it fetches a recent one.
    const out = await run("uvx", ["yt-dlp", ...args], { cwd: tmp, signal }).catch((e) => { if (e.code !== "ENOENT") throw e; return run("yt-dlp", args, { cwd: tmp, signal }); })
      .catch((e) => {
        if (e.code === "ENOENT") throw new UserError("Links need yt-dlp, which is not installed. Save the video yourself and add it as a file.");
        console.error(e);
        throw new UserError("That link could not be downloaded. It may be private or need an account. Save the video yourself and add it as a file.");
      });
    const got = (await readdir(tmp)).find((f) => /^video\.(mp4|mov|webm|mkv|m4v)$/.test(f));
    if (!got) throw new UserError("No video was found at that link, or it is longer than 15 minutes.");
    const by = String(JSON.parse(out.toString().trim().split("\n")[0] || '""') ?? "").slice(0, 80), { hostname, pathname } = new URL(link);
    const stem = [hostname.replace(/^www\.|^m\./, "").split(".")[0], new URL(link).search.slice(3) || pathname.split("/").filter(Boolean).at(-1)].join(" ").replace(/[^\w -]/g, "").slice(0, 80), ext = path.extname(got);
    await mkdir(dir, { recursive: true });
    let name = `${stem}${ext}`;
    for (let n = 2; await exists(path.join(dir, name)); n++) name = `${stem} ${n}${ext}`;
    await rename(path.join(tmp, got), path.join(dir, name));
    return { file: path.join("References", name), link, by };
  } finally { await rm(tmp, { recursive: true, force: true }); }
}
