import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { tidyGrade } from "../src/core/grade.ts";
import { bare } from "../src/core/plan.ts";

const home = process.env.TRIPS = await mkdtemp(path.join(tmpdir(), "trips-"));
const { copyVideo, create, dropVideo, newVideo, open, refresh, setEdit, setGrades, setRefs, addLook, publicView } = await import("../server/projects.ts");
after(() => rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
const picture = (file: string, colour: string) => execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=${colour}:s=320x240`, "-frames:v", "1", file]);

test("a trip holds many videos, and adding one never touches the others", async () => {
  const p = await open(await create("Flow")); picture(path.join(p.folder, "Footage", "a.jpg"), "red"); await refresh(p);
  await assert.rejects(async () => newVideo(await open(await create("Empty")), { wish: "", aspect: "", byHand: true }), /footage/);
  await newVideo(p, { wish: "", aspect: "16:9", byHand: true });
  const first = structuredClone(p.plan!.videos[0]); assert.equal(first.aspect, "16:9");
  await mkdir(path.join(p.folder, "References"), { recursive: true }); picture(path.join(p.folder, "References", "look.jpg"), "blue"); const ref = await addLook(p, path.join("References", "look.jpg"));
  await setRefs(p, { other: "new" }, ref.id);
  await newVideo(p, { wish: "", aspect: "nonsense", byHand: true });
  assert.equal(p.plan!.videos.length, 2); assert.deepEqual(p.plan!.videos[1], first);
  assert.deepEqual(p.refs[p.plan!.videos[0].id], [ref.id], "references move to the new video"); assert.equal(p.refs.new, undefined);
  await newVideo(p, { wish: "", aspect: "", byHand: true, clip: p.clips[0].id }); assert.equal(p.plan!.videos[0].shots[0].clip, p.clips[0].id); assert.equal(p.plan!.videos[0].aspect, "16:9", "takes the clip's shape"); await dropVideo(p, p.plan!.videos[0].id);
  await copyVideo(p, first.id); assert.equal(new Set(p.plan!.videos.map((v) => v.id)).size, 3);
  await dropVideo(p, first.id); assert.ok(!p.plan!.videos.some((v) => v.id === first.id)); assert.equal(p.plan!.videos.length, 2);
  await assert.rejects(() => dropVideo(p, first.id), /no longer/);
});

test("many photos are coloured at once, and unknown ones are ignored", async () => {
  const p = await open(await create("Photos")); picture(path.join(p.folder, "Footage", "a.jpg"), "red"); picture(path.join(p.folder, "Footage", "b.jpg"), "green"); await refresh(p);
  const ids = p.clips.map((c) => c.id); assert.equal(ids.length, 2);
  await setGrades(p, { [ids[0]]: { grade: { exposure: 99 } }, [ids[1]]: { grade: { exposure: 0.5 } }, ghost: { grade: {} } });
  assert.deepEqual(Object.keys(p.grades).sort(), [...ids].sort()); assert.equal(p.grades[ids[0]].grade.exposure, 2, "kept within range");
  await setGrades(p, { [ids[0]]: null }); assert.deepEqual(Object.keys(publicView(p).grades), [ids[1]]);
});

test("colours belong to a video, so its copy and its other clips are not touched", async () => {
  const p = await open(await create("Own colours")); picture(path.join(p.folder, "Footage", "a.jpg"), "red"); await refresh(p); const id = p.clips[0].id;
  await setGrades(p, { [id]: { grade: { exposure: 0.4 } } });
  await newVideo(p, { wish: "", aspect: "", byHand: true, clip: id }); const v = p.plan!.videos[0];
  assert.equal(v.grades![id].grade.exposure, 0.4, "a coloured picture brings its colours along");
  await copyVideo(p, v.id); const copy = p.plan!.videos[0];
  await setEdit(p, copy.id, { ...copy, grades: { [id]: { grade: { exposure: -1 } }, ghost: { grade: {} } } }, false);
  assert.deepEqual(Object.keys(p.plan!.videos[0].grades!), [id]); assert.equal(p.plan!.videos[0].grades![id].grade.exposure, -1);
  assert.equal(p.plan!.videos[1].grades![id].grade.exposure, 0.4); assert.equal(p.grades[id].grade.exposure, 0.4);
});

test("a clip saved by itself in an older project becomes a video, with its versions and colours", async () => {
  const slug = await create("Older"), folder = path.join(home, slug), json = path.join(folder, ".studio", "project.json");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=640x360:d=2", "-pix_fmt", "yuv420p", path.join(folder, "Footage", "sea.mp4")]);
  const p = await open(slug); await refresh(p); const c = p.clips[0], grade = tidyGrade({ exposure: 0.3 });
  await mkdir(path.join(folder, "Finished", "Graded clips"), { recursive: true }); await copyFile(path.join(folder, "Footage", "sea.mp4"), path.join(folder, "Finished", "Graded clips", "sea graded.mp4"));
  const { model: _m, ...was } = JSON.parse(await readFile(json, "utf8")); const later = await create("Older two"), two = path.join(home, later);
  await cp(folder, two, { recursive: true }); await writeFile(path.join(two, ".studio", "project.json"), JSON.stringify({ ...was, grades: { [c.id]: { grade } }, origins: { "Graded clips/sea graded.mp4": { of: c.id, n: 1, grade } } }));
  const q = await open(later), v = q.plan!.videos[0];
  assert.equal(q.plan!.videos.length, 1); assert.equal(v.title, "sea"); assert.equal(v.aspect, "16:9"); assert.ok(bare(v)); assert.equal(v.grades![c.id].grade.exposure, 0.3);
  assert.equal(q.finished[0].of, `film:${v.id}`); assert.deepEqual(publicView(q).stale, [], "it does not look changed");
  // Stopping a new version halfway leaves the old file, which must still count as older than the edit.
  const b = q.built[v.id]; b.state = "failed"; assert.deepEqual(publicView(q).stale, []); b.colours = "before"; assert.deepEqual(publicView(q).stale, [v.id]);
  assert.equal(JSON.parse(await readFile(path.join(two, ".studio", "project.json"), "utf8")).model, 2);
});
