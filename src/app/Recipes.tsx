import { ArrowLeft, Pause, Play, Shuffle, Trash, X } from "@phosphor-icons/react";
import { memo, useEffect, useMemo, useState, type CSSProperties } from "react";
import type { View } from "../../server/projects.ts";
import { ENTRANCES, STICKERS, TEXTS } from "../core/catalogue.ts";
import { LIBRARY } from "../core/library.ts";
import { JOBS, asFilm, choosePictures, named, pictureFor, useRecipe as fill, withWords, wordsOf, type Job, type Parts, type Recipe } from "../core/recipes.ts";
import { SIZES, type Piece, type Video } from "../core/types.ts";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { api, clock, nameOf } from "./api.ts";
import { Act, Choice, Confirm, Words } from "./kit.tsx";
import { MINI_CSS, Mini, calm, useRound } from "./Mini.tsx";
import type { useMyRecipes } from "./MyRecipes.tsx";

type Mine = ReturnType<typeof useMyRecipes>;
export const SHAPE_NAMES = { "9:16": "Vertical", "4:5": "Tall post", "1:1": "Square", "16:9": "Widescreen" } as const;
const ratio = (r: Pick<Recipe, "aspect">) => SIZES[r.aspect][0] / SIZES[r.aspect][1];
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The recipes everybody has, with this trip's name in them. */
export const readyFor = (trip: string) => LIBRARY.map((r) => named(r, trip));

/** What a recipe is built from, in the editor's own names, so somebody can find the pieces again. */
export function madeOf(r: Recipe): string[] {
  const names = (all: string[]) => [...new Set(all)], cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  return [count(r.shots.length, "shot"), ...(r.shots.some((s) => s.wall) ? ["Wall of pictures"] : []), ...([...r.shots, ...r.layers].some((s) => s.run) ? ["Flash sequence"] : []), ...(r.shots.some((s) => s.transition === "dive") ? ["Endless zoom"] : []),
    ...(r.layers.some((l) => l.person) ? ["Cut-out person"] : []), ...names(r.layers.filter((l) => !l.person && l.enter !== "cut").map((l) => ENTRANCES[l.enter].name)).map((n) => `Layers: ${n.toLowerCase()}`), ...names(r.texts.map((t) => TEXTS[t.kind].name)), ...names(r.stickers.map((s) => cap(STICKERS[s.kind].name))), ...(r.sounds.length ? [count(r.sounds.length, "sound")] : [])];
}

const Cover = memo(function Cover({ p, r, seed, onOpen, onDrop }: { p: View; r: Recipe; seed: number; onOpen: (r: Recipe) => void; onDrop?: (r: Recipe) => void }) {
  const [on, setOn] = useState(false), v = useMemo(() => { const parts = fill(r, choosePictures(r, p.clips, p.notes, seed), p.clips); return parts && asFilm(r, parts); }, [r, p.clips, p.notes, seed]), head = useRound(r.seconds, r.show, on);
  return <li style={{ "--shape": ratio(r) } as CSSProperties}>
    <button className="idea" onClick={() => onOpen(r)} onPointerEnter={(e) => { if (e.pointerType === "mouse" && !calm()) setOn(true); }} onPointerLeave={() => setOn(false)} onFocus={(e) => { if (e.currentTarget.matches(":focus-visible") && !calm()) setOn(true); }} onBlur={() => setOn(false)}>
      <span className="face">{v && <Mini p={p} v={v} head={head} />}</span><strong>{r.name}</strong><span className="dim">{clock(Math.max(1, r.seconds))}</span></button>
    {onDrop && <Act size="icon-sm" className="gone" label={`Remove ${r.name}`} tip="Remove from your recipes" onClick={() => onDrop(r)}><Trash /></Act>}</li>;
});

/** Every recipe, by the part it plays in a video. */
export function Shelf({ p, mine, onOpen }: { p: View; mine: Mine; onOpen: (r: Recipe) => void }) {
  const ready = useMemo(() => readyFor(p.name), [p.name]);
  const [going, setGoing] = useState<Recipe | null>(null);
  if (!p.clips.length) return <p className="lead dim">Ready-made openings, endings and whole videos appear here, with your own pictures in them, once this trip has footage. <a className="underline" href={`#/${p.slug}`}>Add footage</a></p>;
  return <><style>{MINI_CSS}</style>
    {mine.all.length > 0 && <section className="shelf"><div><h3>Yours</h3><p className="dim">Saved from your own edits. They work in every trip.</p></div><ul>{mine.all.map((r, i) => <Cover key={r.id} p={p} r={r} seed={i} onOpen={onOpen} onDrop={setGoing} />)}</ul></section>}
    {(Object.keys(JOBS) as Job[]).map((job, j) => <section key={job} className="shelf"><div><h3>{JOBS[job].name}</h3><p className="dim">{JOBS[job].ask}</p></div><ul>{ready.filter((r) => r.job === job).map((r, i) => <Cover key={r.id} p={p} r={r} seed={j * 5 + i} onOpen={onOpen} />)}</ul></section>)}
    <Confirm open={!!going} title={`Remove “${going?.name}”?`} text="It leaves your recipes. Videos that use it keep it." yes="Remove recipe" destructive onYes={() => { if (going) mine.drop(going.id); setGoing(null); }} onClose={() => setGoing(null)} /></>;
}

export type Where = "start" | "after" | "end";
/** One recipe: watch it, put your own words and pictures in, then use it. With `video` it is added to that one, otherwise it starts a new one. */
export function RecipeView({ p, r, video, onUse, onBack }: { p: View; r: Recipe; video?: Pick<Video, "aspect" | "shots">; onUse: (r: Recipe, parts: Parts, where: Where) => void | Promise<void>; onBack: () => void }) {
  // Pictures the video does not have yet, when there are enough of them.
  const pool = useMemo(() => { const used = new Set(video?.shots.map((s) => s.clip)), rest = p.clips.filter((c) => !used.has(c.id)); return rest.length >= r.holes.length && !r.holes.some((h) => h.person) ? rest : p.clips; }, []);
  const [said, setSaid] = useState<Record<string, string>>({}), [seed, setSeed] = useState(0), [pictures, setPictures] = useState<Piece[]>(() => choosePictures(r, pool, p.notes)), [at, setAt] = useState(-1), [on, setOn] = useState(() => !calm()), [busy, setBusy] = useState(false);
  const [where, setWhere] = useState<Where>(r.job === "opening" ? "start" : r.job === "ending" ? "end" : "after");
  const own = useMemo(() => withWords(r, said), [r, said]), parts = useMemo(() => fill(own, pictures, p.clips), [own, pictures, p.clips]), film = useMemo(() => parts && asFilm(own, parts), [own, parts]), [look, setLook] = useState(r.show), head = useRound(r.seconds, look, on);
  const words = wordsOf(r), few = words.slice(0, 6), what = (id: string) => p.notes[id]?.what ?? nameOf(p.clips.find((c) => c.id === id)?.file ?? "");
  const people = p.clips.some((c) => c.kind === "video" && /\w/.test(p.notes[c.id]?.people ?? "") && !/^(no|none|nobody)\b/i.test(p.notes[c.id]!.people.trim()));
  const notes = [...(video && video.aspect !== r.aspect ? [`Made for ${SHAPE_NAMES[r.aspect].toLowerCase()} video. Yours is ${SHAPE_NAMES[video.aspect].toLowerCase()}, so pictures are cropped to fit.`] : []), ...(r.holes.some((h) => h.person) ? [people ? "Somebody is cut out and stands in front. You see that once it is added." : "This needs a clip with one person large in the picture, and none was found in this trip."] : []), ...(new Set(pictures.map((x) => x.clip)).size < Math.min(pictures.length, r.holes.length) ? ["Some pictures come more than once."] : [])];
  return <div className="recipe">
    <style>{MINI_CSS}</style>
    <div className="watch"><div className="view" style={{ "--ratio": ratio(r) } as CSSProperties}>{film ? <Mini p={p} v={film} head={head} /> : <p className="dim">Add some footage to this trip to see it.</p>}</div>
      <div className="row"><Act label={on ? "Pause" : "Play"} onClick={() => setOn(!on)}>{on ? <Pause weight="fill" /> : <Play weight="fill" />}</Act><span className="dim small">Shown with stills from your trip. In the video they move.</span></div></div>
    <div className="about"><Act size="sm" className="-ml-2.5 justify-self-start" onClick={onBack}><ArrowLeft aria-hidden />{video ? "All recipes" : "All ideas"}</Act>
      <h2>{r.name}</h2><p>{r.use || "One of yours."}</p>
      <p className="dim small">{JOBS[r.job].one} of {r.seconds.toFixed(r.seconds < 10 ? 1 : 0)} s. {SHAPE_NAMES[r.aspect]}. {count(r.holes.length, "picture")}.</p>
      {notes.map((n) => <p key={n} className="note small">{n}</p>)}
      {few.length > 0 && <section><h3>Your words</h3>{few.map((w, i) => <Words key={w.key} label={few.length > 1 ? `Line ${i + 1}` : "Line"} onFocus={() => { setOn(false); setLook(w.at); }} value={said[w.key] ?? w.value} maxLength={90} onChange={(e) => setSaid({ ...said, [w.key]: e.target.value })} />)}<p className="dim small">Empty a line to leave it out.{words.length > few.length && ` ${count(words.length - few.length, "more line")} can be changed once it is in the video.`}</p></section>}
      <section><div className="row"><h3 className="flex-1">Your pictures</h3><Act size="sm" onClick={() => { setPictures(choosePictures(r, pool, p.notes, seed + 1)); setSeed(seed + 1); setAt(-1); }}><Shuffle aria-hidden />Choose others</Act></div>
        <div className="flashes choose">{pictures.map((x, i) => <button key={i} aria-pressed={i === at} aria-label={`Picture ${i + 1}: ${what(x.clip)}`} title="Click to change this picture" onClick={() => setAt(i === at ? -1 : i)}><img src={`/files/${p.slug}/thumb/${x.clip}`} alt="" loading="lazy" /></button>)}</div>
        {at >= 0 && <><p className="small">Picture {at + 1} becomes:</p><div className="flashes choose">{p.clips.filter((c) => c.kind === "photo" ? !r.holes[at]?.person : c.seconds > (r.holes[at]?.need ?? 0) + 0.1).map((c) => <button key={c.id} aria-label={what(c.id)} title={what(c.id)} onClick={() => { setPictures(pictures.map((x, i) => (i === at ? pictureFor(r.holes[at], c, p.notes) : x))); setAt(-1); }}><img src={`/files/${p.slug}/thumb/${c.id}`} alt="" loading="lazy" /></button>)}</div></>}</section>
      <section><h3>Made of</h3><p className="dim small">{madeOf(r).join(", ")}. All of it can be changed in the editor.</p></section>
      <div className="use">{video && <Choice className="w-full" label="Where it goes" value={where} options={[["start", "At the start"], ["after", "After this shot"], ["end", "At the end"]]} onChange={setWhere} />}
        <Act variant="default" size="lg" className="w-full" disabled={!parts || busy} onClick={async () => { if (!parts) return; setBusy(true); await onUse(own, parts, where); setBusy(false); }}>{video ? "Add to my video" : "Start a video with this"}</Act></div></div>
  </div>;
}

/** The library over the editor. */
export function RecipeDialog({ p, mine, open, video, onOpen, onUse }: { p: View; mine: Mine; open: boolean; video: Pick<Video, "aspect" | "shots">; onOpen: (o: boolean) => void; onUse: (r: Recipe, parts: Parts, where: Where) => void }) {
  const [one, setOne] = useState<Recipe | null>(null); useEffect(() => { if (!open) setOne(null); }, [open]);
  return <Dialog open={open} onOpenChange={onOpen}><DialogContent className="ideas-box bg-(--room)" aria-describedby={undefined} onCloseAutoFocus={(e) => { e.preventDefault(); document.querySelector<HTMLElement>(".transport [aria-label=Recipes]")?.focus(); }} onEscapeKeyDown={(e) => { if (one) { e.preventDefault(); setOne(null); } }}>
    <DialogTitle className={one ? "sr-only" : "big"}>{one ? one.name : "Add a recipe"}</DialogTitle><DialogClose asChild><Act label="Close" className="shut"><X /></Act></DialogClose>
    {one ? <RecipeView key={one.id} p={p} r={one} video={video} onBack={() => setOne(null)} onUse={onUse} /> : <div className="inside"><Shelf p={p} mine={mine} onOpen={setOne} /></div>}</DialogContent></Dialog>;
}

/** Starts a new video that is this recipe, and opens it. */
export async function startWith(p: View, r: Recipe, parts: Parts, send: (url: string) => Promise<boolean>, onError: (m: string) => void) {
  try {
    const had = new Set(p.plan?.videos.map((v) => v.id)), v = (await api<View>(`/${p.slug}/newvideo`, { wish: "", aspect: r.aspect, byHand: true })).plan!.videos.find((x) => !had.has(x.id))!;
    await api(`/${p.slug}/edit`, { id: v.id, video: { ...asFilm(r, parts), id: v.id } }); await send(""); location.hash = `/${p.slug}/edit/${v.id}`;
  } catch (e) { onError((e as Error).message); }
}
