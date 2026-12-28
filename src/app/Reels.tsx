import { ArrowLeft, ArrowRight, ArrowSquareOut, Check, FilmSlate, LinkSimple, Plus, X } from "@phosphor-icons/react";
import { useState, type CSSProperties, type FormEvent } from "react";
import type { View } from "../../server/projects.ts";
import type { Clip } from "../core/types.ts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { clock, nameOf, request } from "./api.ts";
import { Act, Files } from "./kit.tsx";
import { calm } from "./Mini.tsx";

/** What people know a reel by: who made it. A file's name only when nobody is known. */
export const reelName = (p: View, c: Clip) => { const by = p.sources[c.id]?.by?.split("||")[0].trim(); return by ? `${c.kind === "photo" ? "Picture" : "Reel"} by ${by}` : nameOf(c.file).replace(/\.[^.]+$/, ""); };
/** The videos of this trip that follow a reel. */
export const madeLike = (p: View, id: string) => (p.plan?.videos ?? []).filter((v) => p.refs[v.id]?.includes(id));

/** A reel as a moving picture. It plays silently while pointed at. */
export function ReelFace({ p, c }: { p: View; c: Clip }) {
  const [on, setOn] = useState(false), go = () => { if (!calm()) setOn(true); };
  return <span className="face" onPointerEnter={(e) => { if (e.pointerType === "mouse") go(); }} onPointerLeave={() => setOn(false)}><img src={`/files/${p.slug}/thumb/${c.id}`} alt="" loading="lazy" />{on && c.kind === "video" && <video src={`/files/${p.slug}/proxy/${c.id}`} autoPlay muted loop playsInline aria-hidden tabIndex={-1} />}</span>;
}
const about = (p: View, c: Clip) => { const n = madeLike(p, c.id).length; return [c.kind === "video" ? clock(c.seconds) : "", n ? `copied ${n === 1 ? "once" : n === 2 ? "twice" : `${n} times`}` : ""].filter(Boolean).join(" · "); };
export const shape = (c: Clip) => ({ "--shape": Math.max(0.5, Math.min(1.8, c.width / c.height)) }) as CSSProperties;

/** Chooses one of the reels already in the trip, by its picture. */
export function ReelPicker({ p, taken, pictures, disabled, onPick }: { p: View; taken: string[]; pictures?: boolean; disabled?: boolean; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Act variant="secondary" disabled={disabled}><FilmSlate aria-hidden />{pictures ? "Choose a saved one" : "Choose a saved reel"}</Act></DialogTrigger>
    <DialogContent className="ideas-box fits bg-(--room)" aria-describedby={undefined}><DialogTitle className="big">{pictures ? "Which one do you like?" : "Which reel should it be like?"}</DialogTitle><DialogClose asChild><Act label="Close" className="shut"><X /></Act></DialogClose>
      <div className="inside"><ul className="reelwall">{p.looks.map((c) => { const has = taken.includes(c.id); return <li key={c.id} style={shape(c)}><button className="idea" disabled={has} onClick={() => { setOpen(false); onPick(c.id); }}><ReelFace p={p} c={c} /><strong>{reelName(p, c)}</strong><span className="dim">{has ? <><Check aria-hidden /> Already chosen</> : about(p, c)}</span></button></li>; })}</ul></div></DialogContent></Dialog>;
}

/** The reels kept with a trip, and adding one. */
export function ReelShelf({ p, send }: { p: View; send: (url: string, body?: unknown) => Promise<boolean> }) {
  const [link, setLink] = useState(""), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const attempt = async (what: string, work: () => Promise<unknown>) => { setError(""); setBusy(what); try { await work(); await send(""); } catch (e) { setError((e as Error).message); } finally { setBusy(""); } };
  const byLink = (e: FormEvent) => { e.preventDefault(); if (link.trim() && !busy) attempt("Fetching the reel…", async () => { await request(`/api/projects/${p.slug}/reflink`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ other: "ideas", link }) }); setLink(""); }); };
  return <section className="shelf"><div><h3>Reels to copy</h3><p className="dim">Paste one you love. Claude studies its cuts, words and pace, then rebuilds it with your footage.</p>
    <form onSubmit={byLink}><Input aria-label="Link to a reel or video" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a reel link" autoComplete="off" disabled={!!busy} /><Act type="submit" label="Add this reel" variant="secondary" disabled={!!busy || !link.trim()}><LinkSimple /></Act></form>
    <Files multiple variant="ghost" className="-ml-2.5" accept="video/*,.mkv" disabled={!!busy} onFiles={(files) => attempt("Adding…", async () => { for (const f of files) await request(`/api/projects/${p.slug}/files?look=1&name=${encodeURIComponent(f.name)}`, { method: "PUT", body: f }); })}><Plus aria-hidden />Add a file</Files>
    {busy && <p className="dim small" role="status">{busy}</p>}{error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}</div>
    {p.looks.length ? <ul>{p.looks.map((c) => <li key={c.id} style={shape(c)}><a className="idea" href={`#/${p.slug}/ideas/${c.id}`}><ReelFace p={p} c={c} /><strong>{reelName(p, c)}</strong><span className="dim">{about(p, c)}</span></a></li>)}</ul> : <p className="none dim">No reels yet. In Instagram, tap Share, then Copy link, and paste it here.</p>}</section>;
}

/** One reel: watch it, then have it rebuilt. */
export function ReelView({ p, c, send, onBack }: { p: View; c: Clip; send: (url: string, body?: unknown) => Promise<boolean>; onBack: () => void }) {
  const from = p.sources[c.id], made = madeLike(p, c.id);
  return <div className="recipe"><div className="watch"><div className="reelbox">{c.kind === "video" ? <video src={`/files/${p.slug}/proxy/${c.id}`} poster={`/files/${p.slug}/thumb/${c.id}`} controls loop playsInline preload="metadata" aria-label={reelName(p, c)} /> : <img src={`/files/${p.slug}/proxy/${c.id}`} alt={reelName(p, c)} />}</div></div>
    <div className="about"><Act size="sm" className="-ml-2.5 justify-self-start" onClick={onBack}><ArrowLeft aria-hidden />All ideas</Act><h2>{reelName(p, c)}</h2><p>Claude watches how it is cut, then makes the same kind of video from your trip. None of its pictures end up in yours.</p><p className="dim small">{about(p, c)}</p>
      {from && <Act asChild size="sm" className="-ml-2.5 justify-self-start"><a href={from.link} target="_blank" rel="noreferrer"><ArrowSquareOut aria-hidden />Open the original</a></Act>}
      {made.length > 0 && <section><h3>You made</h3><ul>{made.map((v) => <li key={v.id}><Act asChild size="sm" className="-ml-2.5"><a href={`#/${p.slug}/edit/${v.id}`}>{v.title}<ArrowRight aria-hidden /></a></Act></li>)}</ul></section>}
      <div className="use"><Act variant="default" size="lg" className="w-full" onClick={async () => { if (await send("/refs", { other: "new", add: c.id })) location.hash = `/${p.slug}/new`; }}>Make a video like this</Act></div></div></div>;
}
