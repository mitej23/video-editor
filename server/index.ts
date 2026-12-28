import config from "../vite.config.ts";
import { keptEdits } from "./backup.ts";
import { dropEffect, keepEffect, myEffects } from "./effects.ts";
import { cutout } from "./person.ts";
import { stuck } from "./sticker.ts";
import { speak, soundOf } from "./voice.ts";
import express from "express";
import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { clipsOf, tidyVoice } from "../src/core/plan.ts";
import { pipeline } from "node:stream/promises";
import { createServer } from "vite";
import { exists, kindOf, posterPath, proxy, sample, strip, wave } from "./footage.ts";
import { keepAll, lostTrips, restore, findShots, fromPlan, guideFrame, planShots, swapGuide, tickShot, HOME, addLook, exportClips, newVideo, copyVideo, dropVideo, revive, colourFor, setGrades, thumbOf, findClip, findMade, trashMade, addLink, setRefs, goBack, runCopy, wallCopy, setEdit, setGrade, setTripLook, build, change, create, direct, halt, list, open, publicView, refresh } from "./projects.ts";
import { UserError } from "./run.ts";

const PORT = Number(process.env.PORT ?? 4800), ROOT = path.resolve(import.meta.dirname, "..");
await mkdir(HOME, { recursive: true });
const app = express(), json = express.json({ limit: "256kb" });

// Local-only tool: refuse other hostnames so a web page cannot reach it through DNS tricks.
app.use((req, res, next) => { if (["localhost", "127.0.0.1"].includes(req.hostname)) next(); else res.status(403).end(); });
// Browsers cannot send JSON or this header across sites without permission, which is never given.
app.use("/api", (req, res, next) => { if (req.method === "GET" || req.get("x-trip")) next(); else res.status(403).json({ error: "Not allowed." }); });

app.get("/api/projects", async (_q, res) => { res.json(await list()); });
app.post("/api/projects", json, async (req, res) => { res.json({ slug: await create(String(req.body?.name ?? "")) }); });
app.get("/api/effects", async (_q, res) => { res.json(await myEffects()); });
app.post("/api/effects", json, async (req, res) => { res.json(await keepEffect(req.body)); });
app.post("/api/effects/:id/remove", json, async (req, res) => { res.json(await dropEffect(req.params.id as string)); });
app.get("/api/lost", async (_q, res) => { res.json(await lostTrips()); });
app.post("/api/lost/:slug", json, async (req, res) => { await restore(req.params.slug, null); res.json({ ok: true }); });
app.get("/api/projects/:slug/backups", async (req, res) => { res.json(await keptEdits((await open(req.params.slug)).slug)); });
app.post("/api/projects/:slug/restore", json, async (req, res) => { res.json(publicView(await restore(req.params.slug as string, Number(req.body?.time) || 0))); });
app.get("/api/projects/:slug", async (req, res) => { res.json(publicView(await open(req.params.slug))); });
const act = (name: string, work: (p: Awaited<ReturnType<typeof open>>, body: any) => unknown) =>
  app.post(`/api/projects/:slug/${name}`, json, async (req, res) => { const p = await open(req.params.slug as string); await work(p, req.body ?? {}); res.json(publicView(p)); });
act("refresh", refresh);
act("direct", (p, b) => direct(p, String(b.brief ?? ""), b.build === true));
act("build", (p, b) => build(p, b.id ? String(b.id) : null));
act("change", (p, b) => change(p, String(b.id), String(b.note ?? ""), b.draft === true));
act("newvideo", (p, b) => newVideo(p, { wish: String(b.wish ?? ""), aspect: String(b.aspect ?? ""), byHand: b.byHand === true, clip: b.clip, plan: b.plan === true }));
act("copyvideo", (p, b) => copyVideo(p, b.id));
act("dropvideo", (p, b) => dropVideo(p, b.id));
act("revive", (p, b) => revive(p, b.made));
act("askcolour", (p, b) => colourFor(p, b.ids, String(b.wish ?? ""), b.film));
act("grades", (p, b) => setGrades(p, b.grades));
act("plan", (p, b) => planShots(p, String(b.wish ?? "")));
act("planback", swapGuide);
act("findshots", findShots);
act("fromplan", fromPlan);
act("tick", (p, b) => tickShot(p, b.id, b.got === true));
act("stop", halt);
act("edit", (p, b) => setEdit(p, String(b.id), b.video, b.snap === true, b.from, b.round));
act("goback", (p, b) => goBack(p, String(b.id)));
act("refs", (p, b) => setRefs(p, b, b.add, b.remove));
act("reflink", (p, b) => addLink(p, b, String(b.link ?? "")));
act("grade", (p, b) => setGrade(p, String(b.id), b.grade ?? null, b.from));
act("triplook", (p, b) => setTripLook(p, b.grade ?? null));
act("saveclips", (p, b) => exportClips(p, b.ids));
act("trash", (p, b) => trashMade(p, b.id));
act("reveal", async (p, b) => {
  const dir = path.join(p.folder, b.finished ? "Finished" : "Footage");
  if (!b.made && !b.file) await mkdir(dir, { recursive: true });
  execFile("open", b.made ? ["-R", findMade(p, b.made).path] : b.file ? ["-R", path.join(p.folder, "Finished", "Films", path.basename(String(b.file)))] : [dir]);
});

app.put("/api/projects/:slug/files", async (req, res) => {
  const p = await open(req.params.slug), name = path.basename(String(req.query.name ?? "")).replace(/^\.+/, "");
  const look = req.query.look === "1", dir = look ? "References" : "Footage";
  if (!kindOf(name) || (look && kindOf(name) === "song")) throw new UserError(`${name || "That file"} is not a video, photo or song.`);
  const { name: stem, ext } = path.parse(name), tmp = path.join(p.folder, `.upload-${crypto.randomUUID()}`);
  try {
    await pipeline(req, createWriteStream(tmp));
    await mkdir(path.join(p.folder, dir), { recursive: true });
    let to = path.join(dir, name);
    for (let n = 2; await exists(path.join(p.folder, to)); n++) to = path.join(dir, `${stem} ${n}${ext}`);
    await rename(tmp, path.join(p.folder, to));
    if (look) return void res.json(await addLook(p, to));
  } finally { await rm(tmp, { force: true }); }
  res.json({ ok: true });
});

app.get("/files/:slug/look/:id", async (req, res) => {
  const p = await open(req.params.slug), c = p.clips.find((x) => x.id === req.params.id), f = c && await thumbOf(p, c);
  if (!f) return res.redirect(`/files/${req.params.slug}/thumb/${encodeURIComponent(req.params.id)}`);
  res.sendFile(path.basename(f), { root: path.dirname(f), dotfiles: "allow", maxAge: "1d" });
});
app.get("/files/:slug/wanted/:id", async (req, res) => {
  const f = await guideFrame(await open(req.params.slug), req.params.id, req.query.play === "1");
  if (!f) return void res.status(404).end();
  res.sendFile(path.basename(f), { root: path.dirname(f), dotfiles: "allow" });
});
app.get("/files/:slug/thumb/:id", async (req, res) => {
  const p = await open(req.params.slug);
  if (!/^[0-9a-f]{8}$/.test(req.params.id)) return void res.status(404).end();
  res.sendFile(`${req.params.id}.thumb.jpg`, { root: path.join(p.folder, ".studio", "sheets"), dotfiles: "allow", maxAge: "1d" });
});
const media = (name: string, make: typeof proxy) => app.get(`/files/:slug/${name}/:id`, async (req, res) => {
  const p = await open(req.params.slug as string), c = findClip(p, req.params.id as string);
  if (!c) return void res.status(404).end();
  const f = await make(p.folder, path.join(p.folder, ".studio"), c);
  res.sendFile(path.basename(f), { root: path.dirname(f), dotfiles: "allow", maxAge: "1d" });
});
media("proxy", proxy);
media("strip", strip);
media("cut", cutout);
// A still or a cut-out for a sticker.
app.get("/files/:slug/sticker/:id", async (req, res) => {
  const p = await open(req.params.slug), c = findClip(p, req.params.id); if (!c) return void res.status(404).end();
  const f = await stuck(p.folder, path.join(p.folder, ".studio"), c, Math.max(0, Math.min(c.seconds, Number(req.query.at) || 0)), req.query.cut === "1");
  res.sendFile(path.basename(f), { root: path.dirname(f), dotfiles: "allow", maxAge: "1d" });
});
app.get("/files/:slug/voice/:file", async (req, res) => {
  const p = await open(req.params.slug); if (!/^[0-9a-f]{16}$/.test(req.params.file)) return void res.status(404).end();
  const f = soundOf(path.join(p.folder, ".studio"), req.params.file); res.sendFile(path.basename(f), { root: path.dirname(f), dotfiles: "allow", maxAge: "1d" });
});
// Speaks a video's lines and says how long each takes. Nothing is saved with the video here.
app.post("/api/projects/:slug/speak", json, async (req, res) => { const p = await open(req.params.slug), v = tidyVoice(req.body?.voice, 600); res.json({ voice: v && await speak(path.join(p.folder, ".studio"), v) }); });
app.use("/stickers", express.static(path.join(ROOT, "stickers")));
app.get("/files/:slug/wall", async (req, res) => {
  const f = await wallCopy(await open(req.params.slug), String(req.query.d ?? ""));
  res.sendFile(path.basename(f), { root: path.dirname(f), dotfiles: "allow", maxAge: "1d" });
});
app.get("/files/:slug/run", async (req, res) => {
  const f = await runCopy(await open(req.params.slug), String(req.query.d ?? ""));
  res.sendFile(path.basename(f), { root: path.dirname(f), dotfiles: "allow", maxAge: "1d" });
});
media("wave", wave);
app.get("/files/:slug/song/:i", async (req, res) => {
  const p = await open(req.params.slug), s = p.songs[Number(req.params.i)];
  if (!s) return void res.status(404).end();
  res.sendFile(s.file, { root: p.folder });
});
app.get("/files/:slug/sample/:id", async (req, res) => {
  const p = await open(req.params.slug), c = findClip(p, req.params.id);
  if (!c) return void res.status(404).end();
  res.type("application/octet-stream").send(await sample(p.folder, path.join(p.folder, ".studio"), c));
});
app.get("/files/:slug/finished/:id", async (req, res) => {
  const m = findMade(await open(req.params.slug), req.params.id), { name, ext } = path.parse(m.path);
  if (req.query.save) res.download(m.path, `${name}${(m.n ?? 1) > 1 && !/ v\d+$/.test(name) ? ` v${m.n}` : ""}${ext}`, { dotfiles: "allow" });
  else res.sendFile(m.path, { dotfiles: "allow" });
});
app.get("/files/:slug/poster/:id", async (req, res) => {
  const p = await open(req.params.slug), f = posterPath(path.join(p.folder, ".studio"), findMade(p, req.params.id).id);
  res.sendFile(path.basename(f), { root: path.dirname(f), dotfiles: "allow", maxAge: "1d" });
});
// A picture for a video: its newest finished version, or its best clip if it has not been made.
app.get("/files/:slug/film/:id", async (req, res) => {
  const p = await open(req.params.slug); await p.scanning?.catch(() => {}); // finished videos are listed at the end of the first look through the folder
  const v = p.plan?.videos.find((x) => x.id === req.params.id), top = p.finished.filter((m) => m.of === `film:${v?.id}`).sort((a, b) => b.n! - a.n!)[0];
  if (!v) throw new UserError("That video is no longer in this trip.");
  res.set("cache-control", "no-cache"); if (req.query.play) return void (top ? res.redirect(`/files/${p.slug}/finished/${top.id}`) : res.status(404).end());
  const wide = (id: string) => { const c = p.clips.find((x) => x.id === id); return c && c.width > c.height ? 5 : 0; }; // tall clips lose most of their picture in a wide cover
  res.redirect(top ? `/files/${p.slug}/poster/${top.id}` : `/files/${p.slug}/thumb/${clipsOf(v).sort((a, b) => (p.notes[b]?.quality ?? 0) + wide(b) - (p.notes[a]?.quality ?? 0) - wide(a))[0]}`);
});
app.get("/files/:slug/video/:file", async (req, res) => {
  const p = await open(req.params.slug);
  res.sendFile(path.basename(req.params.file), { root: path.join(p.folder, "Finished", "Films") });
});

app.use(["/api", "/files"], (_q, _r, next) => next(new UserError("Unknown request.")));
app.use(["/api", "/files"], ((err, _q, res, _n) => {
  if (res.headersSent) return;
  const known = err instanceof UserError;
  if (!known && err?.status !== 404) console.error(err);
  res.status(known ? 400 : err?.status ?? 500).json({ error: known ? err.message : "Something went wrong. Try again." });
}) as express.ErrorRequestHandler);

const vite = await createServer({ root: ROOT, configFile: false, ...config, appType: "spa",
  server: { middlewareMode: true, hmr: { port: PORT + 1, host: "127.0.0.1" } } });
app.use(vite.middlewares);
app.listen(PORT, "127.0.0.1", () => { console.log(`Trip Studio: http://localhost:${PORT}`); keepAll().catch(console.error); });
