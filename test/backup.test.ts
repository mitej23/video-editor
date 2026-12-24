import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const home = process.env.TRIPS = await mkdtemp(path.join(tmpdir(), "backup-"));
const { create, dropVideo, list, lostTrips, newVideo, open, refresh, restore } = await import("../server/projects.ts"), { keepFiles, keptEdits } = await import("../server/backup.ts");
after(() => rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
const trip = async (name: string) => { const p = await open(await create(name)), f = path.join(p.folder, "Footage", "a.jpg"); execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=red:s=320x240", "-frames:v", "1", f]); await refresh(p); await newVideo(p, { wish: "", aspect: "", byHand: true }); await keepFiles(p.slug, p.folder); return { p, f }; };

test("a removed video and deleted footage come back, and going back can be undone", async () => {
  const { p, f } = await trip("Mistake"), id = p.plan!.videos[0].id, before = await readFile(f);
  await dropVideo(p, id); await rm(f); await refresh(p); assert.equal(p.clips.length, 0);
  const kept = await keptEdits(p.slug), good = kept.find((k) => k.videos === 1)!; assert.ok(good);
  const q = await restore(p.slug, good.time); assert.equal(q.plan!.videos[0].id, id); assert.equal(q.clips.length, 1); assert.deepEqual(await readFile(f), before);
  const undo = (await keptEdits(p.slug))[0]; assert.equal(undo.videos, 0); assert.equal((await restore(p.slug, undo.time)).plan!.videos.length, 0);
  await assert.rejects(() => restore(p.slug, 1), /no longer/); await assert.rejects(() => restore("../x", null));
});
test("a trip whose folder is deleted is not replaced by an empty one, and comes back whole", async () => {
  const { p } = await trip("Gone"); await rm(p.folder, { recursive: true });
  await assert.rejects(() => refresh(p), /gone/); assert.ok(!(await list()).some((x) => x.slug === "gone"));
  assert.deepEqual(await lostTrips(), [{ slug: "gone", name: "Gone" }]);
  const q = await restore("gone", null); assert.equal(q.clips.length, 1); assert.equal(q.plan!.videos.length, 1); assert.deepEqual(await lostTrips(), []);
});
test("a footage file that is overwritten keeps its older copy", async () => {
  const { p, f } = await trip("Over"), was = await readFile(f); await writeFile(f, "junk"); await keepFiles(p.slug, p.folder);
  const dir = path.join(home, ".backups", p.slug, "files", "Footage"), { readdir } = await import("node:fs/promises"), older = (await readdir(dir)).find((n) => n.includes("("))!;
  assert.deepEqual(await readFile(path.join(dir, older)), was); await mkdir(dir, { recursive: true });
});
