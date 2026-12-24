import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.TRIPS = await mkdtemp(path.join(tmpdir(), "home-"));
const { create, list, newVideo, open, refresh } = await import("../server/projects.ts"), { pages, shell } = await import("../site/pages.ts");
after(() => rm(process.env.TRIPS!, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));

test("the first page lists each trip's videos and whether they are made", async () => {
  const p = await open(await create("Lisbon")); assert.deepEqual((await list())[0].films, []); assert.equal((await list())[0].shots, null);
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=320x240", "-frames:v", "1", path.join(p.folder, "Footage", "a.jpg")]);
  await refresh(p); await newVideo(p, { wish: "", aspect: "", byHand: true });
  const [film] = (await list())[0].films; assert.equal(film.id, p.plan!.videos[0].id); assert.equal(film.made, false); assert.match(film.aspect, /^\d+:\d+$/); assert.ok(film.seconds > 0);
});
test("the website's pages link only to pages, places and media that exist", async () => {
  const { existsSync } = await import("node:fs"), names = new Set(pages.map((p) => `${p.file}.html`)), own = new Set(["style.css", "site.js", "./", "fonts/caslon.woff2", "fonts/geist.woff2"]);
  for (const p of pages) { const html = shell(p); assert.equal(html.match(/<h1/g)?.length, 1, p.file);
    for (const [, to] of html.matchAll(/(?:href|src|poster)="([^"]+)"/g)) { if (/^(https:|data:)/.test(to) || own.has(to)) continue;
      if (to.startsWith("#")) assert.ok(html.includes(`id="${to.slice(1)}"`), `${p.file} ${to}`); else if (to.startsWith("media/")) assert.ok(existsSync(path.join(import.meta.dirname, "../site", to)), to); else assert.ok(names.has(to), to); } }
});
