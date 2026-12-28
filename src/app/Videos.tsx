import { ArrowLeft, ArrowUUpLeft, CopySimple, DotsThree, DownloadSimple, FilmSlate, FolderOpen, Plus, Scissors, Sparkle, SquaresFour, SquareSplitHorizontal, Trash } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { View } from "../../server/projects.ts";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { bare, clipsOf, lengthOf } from "../core/plan.ts";
import type { Aspect, Clip, Video } from "../core/types.ts";
import { api, clock, nameOf } from "./api.ts";
import { Act, Choice, Confirm, Nothing } from "./kit.tsx";
import { download } from "./Download.tsx";
import { useDraft } from "./places.ts";
import { References } from "./References.tsx";
import { SyncPlayer } from "./SyncPlayer.tsx";
import { library, type Stack } from "./Watch.tsx";

type Send = (url: string, body?: unknown) => Promise<boolean>;
const SHAPES: Record<Aspect, string> = { "9:16": "Vertical", "4:5": "Tall post", "1:1": "Square", "16:9": "Widescreen" };

/** Starts a new video from one clip and opens it. */
export async function buildOn(p: View, clip: string, send: Send, onError: (m: string) => void) {
  try { const v = await api<View>(`/${p.slug}/newvideo`, { wish: "", aspect: "", byHand: true, clip }); await send(""); location.hash = `/${p.slug}/edit/${v.plan!.videos[0].id}`; } catch (e) { onError((e as Error).message); }
}

/** Every video of the trip. Opening one goes to its editor. */
export function Videos({ p, send }: { p: View; send: Send }) {
  const { removed } = library(p), all = p.plan?.videos ?? [], unmade = all.filter((v) => !p.built[v.id]);
  if (!all.length && !removed.length) return <section className="first"><h2>Make your first video</h2><p className="dim">Describe one, follow a reel you like, or start from a blank timeline. You can make as many as you want from the same footage.</p>
    <div className="row wrap"><Act asChild variant="default" size="lg"><a href={`#/${p.slug}/new`}><Plus aria-hidden />New video</a></Act></div></section>;
  return <section>
    <div className="row pagehead"><h2>Videos</h2>{p.finished.length > 0 && <Act label="Open the folder of finished files" onClick={() => send("/reveal", { finished: true })}><FolderOpen /></Act>}{unmade.length > 1 && <Act disabled={!!p.work} onClick={() => send("/build")} tip="Makes every video that has not been made yet">Make the {unmade.length} unmade ones</Act>}<Act asChild variant="default"><a href={`#/${p.slug}/new`}><Plus aria-hidden />New video</a></Act></div>
    <ul className="films">{all.map((v) => <Card key={v.id} p={p} v={v} send={send} />)}</ul>
    {removed.length > 0 && <div className="removed"><h3>Removed</h3><p className="dim small">Videos you took out of the trip. Their finished versions are kept.</p><ul className="films">{removed.map((s) => <Removed key={s.key} p={p} s={s} send={send} />)}</ul></div>}
  </section>;
}

const Poster = ({ p, s, href, label }: { p: View; s: Stack; href: string; label: string }) => <a className="poster" href={href} aria-label={label}><img src={`/files/${p.slug}/poster/${s.items[0].id}`} alt="" loading="lazy" />{s.items[0].seconds > 0 && <small>{clock(s.items[0].seconds)}</small>}</a>;
const WatchLink = ({ href, n, one }: { href: string; n: number; one: string }) => <Act asChild size="sm" className="-ml-2.5 justify-self-start"><a href={href}><SquareSplitHorizontal aria-hidden />{n > 1 ? `Watch or compare ${n} versions` : one}</a></Act>;

function Removed({ p, s, send }: { p: View; s: Stack; send: Send }) {
  const from = s.items.find((m) => m.video), watch = `#/${p.slug}/watch/${s.items[0].id}`;
  return <li><Poster p={p} s={s} href={watch} label={`Watch ${s.name}`} /><div className="row"><a className="name" href={watch}>{s.name}</a></div>
    <WatchLink href={watch} n={s.items.length} one="Watch version 1" />
    {from && s.key.startsWith("film:") && <Act size="sm" className="-ml-2.5 justify-self-start" disabled={!!p.work} onClick={() => send("/revive", { made: from.id })}><ArrowUUpLeft aria-hidden />Bring back</Act>}</li>;
}

function Card({ p, v, send }: { p: View; v: Video; send: Send }) {
  const [menu, setMenu] = useState(false), [sure, setSure] = useState(false), b = p.built[v.id];
  const made = p.finished.filter((m) => m.of === `film:${v.id}`).toSorted((a, c) => c.n! - a.n!), top = made[0], href = `#/${p.slug}/edit/${v.id}`;
  const status = b?.state === "waiting" ? "Waiting" : b?.state === "cutting" ? `Cutting ${Math.round(b.progress * 100)}%` : b?.state === "rendering" ? `Rendering ${Math.round(b.progress * 100)}%` : b?.state === "failed" ? b.error ?? "Failed" : !b ? "Not made yet" : p.stale.includes(v.id) ? "Changed since the last version" : "";
  const act = (go: () => void) => () => { setMenu(false); go(); };
  return <li>
    <a className="poster" href={href} aria-label={`Open ${v.title} in the editor`}><img src={top ? `/files/${p.slug}/poster/${top.id}` : `/files/${p.slug}/thumb/${v.shots[0].clip}`} alt="" loading="lazy" /><small>{clock(lengthOf(v.shots))}</small></a>
    <div className="row"><a className="name" href={href}>{v.title}</a>
      <Popover open={menu} onOpenChange={setMenu}><PopoverTrigger asChild><Act label={`More for ${v.title}`} tip="More" size="icon-sm"><DotsThree weight="bold" /></Act></PopoverTrigger>
        <PopoverContent align="end" className="w-60 gap-0 p-1.5 [&>*]:w-full [&>*]:justify-start">
          <Act asChild><a href={href}><Scissors aria-hidden />Open in editor</a></Act>
          {(!b || b.state === "failed" || p.stale.includes(v.id)) && <Act disabled={!!p.work} onClick={act(() => send("/build", { id: v.id }))}><FilmSlate aria-hidden />{top ? "Make new version" : "Make this video"}</Act>}
          <Act onClick={act(() => send("/copyvideo", { id: v.id }))}><CopySimple aria-hidden />Duplicate</Act>
          {top && <Act onClick={act(() => download(p.slug, top.id))}><DownloadSimple aria-hidden />Download {made.length > 1 ? `version ${top.n}` : ""}</Act>}
          {top && <Act onClick={act(() => send("/reveal", { made: top.id }))}><FolderOpen aria-hidden />Show in Finder</Act>}
          <Act disabled={!!p.work} onClick={act(() => setSure(true))}><Trash aria-hidden />Remove from trip</Act>
        </PopoverContent></Popover></div>
    <p className="dim small">{SHAPES[v.aspect]}{status && <> · <span className={b?.state === "failed" ? "text-destructive" : undefined}>{status}</span></>}</p>
    {top && <Act asChild size="sm" className="-ml-2.5 self-start justify-self-start"><a href={`#/${p.slug}/watch/${top.id}`}><SquareSplitHorizontal aria-hidden />{made.length > 1 ? `Watch or compare ${made.length} versions` : bare(v) ? "Compare with the original" : "Watch version 1"}</a></Act>}
    <Confirm open={sure} destructive title={`Remove “${v.title}”?`} yes="Remove" text={made.length ? `Its ${made.length === 1 ? "finished version stays" : `${made.length} finished versions stay`} under Removed, and can bring it back. Changes you have not made into a version are lost.` : "It has not been made yet, so this edit is lost. Your footage stays as it is."} onYes={() => { setSure(false); send("/dropvideo", { id: v.id }); }} onClose={() => setSure(false)} />
  </li>;
}

/** Starting one more video. The ones already there are never touched. */
export function NewVideo({ p, planned, send, waiting }: { p: View; planned: boolean; send: Send; waiting: boolean }) {
  const [wish, setWish] = useDraft(`${p.slug}.new`), [shape, setShape] = useState<Aspect | "any">("any"), ids = p.refs.new ?? [];
  const had = useRef(new Set(p.plan?.videos.map((v) => v.id))), several = useRef(false), off = !!p.work || waiting || !p.clips.length;
  // Opens the video as soon as it is there.
  useEffect(() => { const fresh = p.plan?.videos.find((v) => !had.current.has(v.id)); if (!fresh || p.work) return; setWish(""); location.replace(several.current ? `#/${p.slug}` : `#/${p.slug}/edit/${fresh.id}`); }, [p]);
  const start = (byHand: boolean) => { several.current = false; send("/newvideo", { wish, aspect: shape === "any" ? "" : shape, byHand, plan: planned }); };
  return <section className="newvideo">
    <div><Act asChild size="sm" className="-ml-2.5"><a href={`#/${p.slug}`}><ArrowLeft aria-hidden />Videos</a></Act></div>
    {planned && <p>This video follows <a className="underline underline-offset-3" href={`#/${p.slug}/plan`}>your plan</a>. Add anything else you want below, or just start.</p>}
    <label htmlFor="wish">What should this video be?</label>
    <Textarea id="wish" rows={4} maxLength={1000} value={wish} onChange={(e) => setWish(e.target.value)} placeholder="A 20 second reel of just the boats and beaches, calm, with a title at the start" />
    <div className="grid gap-1.5"><span className="dim small">Shape</span><Choice className="w-fit [&>*]:flex-none" label="Shape" value={shape} options={[["any", "Claude decides"], ...(Object.entries(SHAPES) as [Aspect, string][])]} onChange={setShape} /></div>
    <div><h3>Make it like a reel</h3><References p={p} ids={ids} to={{ other: "new" }} version="this video" send={send} /></div>
    <div className="row wrap"><Act variant="default" size="lg" disabled={off} onClick={() => start(false)}><Sparkle aria-hidden />{planned && !wish.trim() ? "Make it from the plan" : !wish.trim() && ids.length ? "Make it like the reel" : wish.trim() ? "Edit it for me" : "Surprise me"}</Act><Act size="lg" variant="secondary" disabled={off} onClick={() => start(true)}><Scissors aria-hidden />Start by hand</Act></div>
    <p className="dim small">Claude's edit opens in the editor, and is rendered only when you say so. Small still frames, dates and rough locations are sent to Claude. The videos stay on this Mac.</p>
    <div className="suggest"><h3>Rather see it first?</h3><p className="dim small">Recipes are ready-made openings, endings and whole videos. You see each one with your own pictures before you choose, and Claude is not needed.</p><Act asChild className="mt-2" variant="secondary"><a href={`#/${p.slug}/ideas`}><SquaresFour aria-hidden />Look through ideas</a></Act></div>
    <div className="suggest"><h3>Not sure what to make?</h3><p className="dim small">Claude can look through the whole trip and add a few videos worth making. The ones you have stay as they are.</p><Act className="mt-2" variant="secondary" disabled={off} onClick={() => { several.current = true; send("/direct", { brief: wish, build: false }); }}>Suggest some videos</Act></div>
  </section>;
}

/** Looking at one clip of the footage as it was shot. Editing always happens in a video. */
export function Footage({ p, clip, send, onError }: { p: View; clip: Clip | null; send: Send; onError: (m: string) => void }) {
  if (clip?.kind !== "video") return <Nothing icon={<FilmSlate aria-hidden />} title="That clip is not in this trip any more"><a href={`#/${p.slug}`}>See your videos</a></Nothing>;
  const using = (p.plan?.videos ?? []).filter((v) => clipsOf(v).includes(clip.id)), note = p.notes[clip.id];
  return <section className="playing">
    <div className="mb-3"><Act asChild size="sm" className="-ml-2.5"><a href={`#/${p.slug}`}><ArrowLeft aria-hidden />Videos</a></Act></div>
    <SyncPlayer key={clip.id} photo={false} sources={[{ key: clip.id, src: `/files/${p.slug}/proxy/${clip.id}`, label: "As you shot it", poster: `/files/${p.slug}/thumb/${clip.id}` }]} />
    <div className="row"><div><h2>{nameOf(clip.file)}</h2><p className="dim">{[clock(clip.seconds), `${clip.width} × ${clip.height}`, clip.taken ? new Date(clip.taken).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""].filter(Boolean).join(" · ")}</p>{note && <p className="dim small">{note.what}</p>}</div>
      <Act variant="default" onClick={() => buildOn(p, clip.id, send, onError)} tip="Colour it, trim it, or add text, music and more clips"><Plus aria-hidden />New video from this clip</Act></div>
    {using.length > 0 && <div className="usedin"><h3>Used in</h3><div className="row wrap">{using.map((v) => <Act key={v.id} asChild variant="secondary" size="sm"><a href={`#/${p.slug}/edit/${v.id}`}>{v.title}</a></Act>)}</div></div>}
  </section>;
}
