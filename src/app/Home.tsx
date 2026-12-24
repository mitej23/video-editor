import { ArrowRight, Binoculars, FilmSlate, Plus } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Summary } from "../core/types.ts";
import { Input } from "@/components/ui/input";
import { api, clock } from "./api.ts";
import { Lost } from "./Backups.tsx";
import { dates, plural } from "./dates.ts";
import { Act } from "./kit.tsx";
import { placesOf } from "./places.ts";

const onlyPlanned = (p: Summary) => p.planned && !p.clips && !p.photos;
const Still = ({ src }: { src: string | null }) => { const [bad, setBad] = useState(false); return src && !bad ? <img src={src} alt="" onError={() => setBad(true)} /> : <FilmSlate aria-hidden />; };

/** What to open first: the thing last worked on in the newest trip, or that trip's newest video, plan or footage. */
function next(p: Summary) {
  const { last, name } = placesOf(p.slug), id = /\/edit\/([^/]+)$/.exec(last)?.[1], film = p.films.find((f) => f.id === id) ?? (last ? undefined : p.films[0]);
  if (film) return { href: `#/${p.slug}/edit/${film.id}`, title: film.title, about: [clock(film.seconds), film.made ? "" : "not made yet"], still: `/files/${p.slug}/film/${film.id}`, go: "Open in editor" };
  if (last && !id) return { href: last, title: name, about: [], still: p.cover && `/files/${p.slug}/thumb/${p.cover}`, go: "Continue" };
  if (p.shots && !p.clips) return { href: `#/${p.slug}/plan`, title: `${p.name}, the plan`, about: [`${p.shots.got} of ${p.shots.all} shots done`], still: null, go: "Open the plan" };
  return { href: `#/${p.slug}`, title: p.name, about: [p.clips ? `${plural(p.clips, "clip")}, no videos yet` : "nothing added yet"], still: p.cover && `/files/${p.slug}/thumb/${p.cover}`, go: p.clips ? "Make a video" : "Add footage" };
}

export function Home() {
  const [trips, setTrips] = useState<Summary[] | null>(null), [name, setName] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const load = () => { api<Summary[]>("").then(setTrips, (e) => setError(e.message)); };
  useEffect(() => { load(); document.title = "Trip Studio"; }, []);
  const create = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); if (busy || !name.trim()) return; setError(""); setBusy(true);
    const plan = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value !== "footage";
    try { location.hash = `/${(await api<{ slug: string }>("", { name })).slug}${plan ? "/plan" : ""}`; } catch (x) { setError((x as Error).message); setBusy(false); }
  };
  const none = trips?.length === 0, first = trips?.[0], go = first && next(first);
  const films = (trips ?? []).flatMap((p) => p.films.map((f) => ({ ...f, p }))).filter((f) => `#/${f.p.slug}/edit/${f.id}` !== go?.href).slice(0, 8);
  const start = <form onSubmit={create} data-first={none}>
    <label htmlFor="name">{none ? "Where are you going?" : "New trip"}</label>
    <div><Input ref={field} id="name" className="h-11 text-base md:text-base" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="off" placeholder="A place, such as Lisbon" autoFocus={none} />
      <Act type="submit" variant="default" className="h-11 px-4" value="plan" disabled={!name.trim() || busy}><Binoculars aria-hidden />Plan it</Act>
      <Act type="submit" variant="secondary" className="h-11 px-4" value="footage" disabled={!name.trim() || busy}><Plus aria-hidden />Add footage</Act></div>
    <p className="dim small">Not left yet? Plan what to film. Already back? Add what you shot.</p>
  </form>;
  return <div className="home">
    <div className="row top"><h1>Trip Studio</h1>{!!trips?.length && <Act variant="secondary" className="ml-auto" onClick={() => { field.current?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); field.current?.focus({ preventScroll: true }); }}><Plus aria-hidden />New trip</Act>}</div>
    {error && <p className="error" role="alert">{error}</p>}
    {none && <>{start}<ol className="three"><li><strong>Plan</strong><span className="dim">Add reels you like and get a list of shots to take on the trip.</span></li><li><strong>Film</strong><span className="dim">Tick the shots off as you go, then put everything into the trip.</span></li><li><strong>Edit</strong><span className="dim">Claude makes the first cut. Change anything on the timeline.</span></li></ol></>}
    {go && first && <a className="latest" href={go.href}><span className="cover"><Still key={go.still} src={go.still || null} /></span>
      <span className="about"><span className="dim">Continue in {first.name}</span><strong>{go.title}</strong>{go.about.some(Boolean) && <span className="dim">{go.about.filter(Boolean).join(" · ")}</span>}<span className="go">{go.go}<ArrowRight aria-hidden /></span></span></a>}
    {!!trips?.length && <section><h2>Trips</h2><ul className="projects">{trips.map((p) => <li key={p.slug}><a href={`#/${p.slug}${onlyPlanned(p) ? "/plan" : ""}`}>
      <span className="cover"><Still src={p.cover && `/files/${p.slug}/thumb/${p.cover}`} /></span><strong>{p.name}</strong>
      <span className="dim">{[dates(p.from, p.to), p.clips ? plural(p.clips, "clip") : "", p.photos ? plural(p.photos, "photo") : "", p.working ? "working now" : onlyPlanned(p) ? "planned" : p.videos ? plural(p.videos, "video") : ""].filter(Boolean).join(" · ")}</span></a></li>)}</ul></section>}
    {films.length > 0 && <section><h2>{films.length === 1 && go ? "Another video" : "More videos"}</h2><ul className="projects">{films.map((f) => <li key={f.p.slug + f.id}><a href={`#/${f.p.slug}/edit/${f.id}`}>
      <span className="cover"><Still src={`/files/${f.p.slug}/film/${f.id}`} /><small>{clock(f.seconds)}</small></span><strong>{f.title}</strong><span className="dim">{f.p.name}{f.made ? "" : " · not made yet"}</span></a></li>)}</ul></section>}
    {!!trips?.length && <section>{start}</section>}
    <Lost onBack={load} />
  </div>;
}
