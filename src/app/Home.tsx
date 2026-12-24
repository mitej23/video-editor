import { ArrowRight, Binoculars, FilmSlate, Plus } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import type { Summary } from "../core/types.ts";
import { Input } from "@/components/ui/input";
import { api, clock } from "./api.ts";
import { Lost } from "./Backups.tsx";
import { dates, plural } from "./dates.ts";
import { Act } from "./kit.tsx";
import { placesOf } from "./places.ts";

const onlyPlanned = (p: Summary) => p.planned && !p.clips && !p.photos;
const Still = ({ src }: { src: string | null }) => { const [bad, setBad] = useState(false); return src && !bad ? <img src={src} alt="" onError={() => setBad(true)} /> : <FilmSlate aria-hidden />; };

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const Mark = () => <svg viewBox="0 0 32 32" aria-hidden><path d="M3 21a13 13 0 0 1 26 0zM3 25h26v3H3z" fill="currentColor" /></svg>;
/** The finished video, playing silently. It stays a still picture if the system asks for less movement. */
const Playing = ({ src, poster }: { src: string; poster: string }) => <video src={src} poster={poster} autoPlay={!calm()} preload={calm() ? "none" : "auto"} muted loop playsInline aria-hidden tabIndex={-1} />;

/** What to open first: the thing last worked on in the newest trip, or that trip's newest video, plan or footage. */
function next(p: Summary) {
  const { last, name } = placesOf(p.slug), id = /\/edit\/([^/]+)$/.exec(last)?.[1], film = p.films.find((f) => f.id === id) ?? (last ? undefined : p.films[0]);
  if (film) return { href: `#/${p.slug}/edit/${film.id}`, title: film.title, film, about: [clock(film.seconds), film.made ? "" : "not made yet"], still: `/files/${p.slug}/film/${film.id}`, go: "Open in editor" };
  if (last && !id) return { href: last, film: null, title: name, about: [], still: p.cover && `/files/${p.slug}/thumb/${p.cover}`, go: "Continue" };
  if (p.shots && !p.clips) return { href: `#/${p.slug}/plan`, film: null, title: `${p.name}, the plan`, about: [`${p.shots.got} of ${p.shots.all} shots done`], still: null, go: "Open the plan" };
  return { href: `#/${p.slug}`, film: null, title: p.name, about: [p.clips ? `${plural(p.clips, "clip")}, no videos yet` : "Nothing added yet"], still: p.cover && `/files/${p.slug}/thumb/${p.cover}`, go: p.clips ? "Make a video" : "Add footage" };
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
  const films = (trips ?? []).flatMap((p) => p.films.map((f) => ({ ...f, p }))).filter((f) => `#/${f.p.slug}/edit/${f.id}` !== go?.href).slice(0, 10);
  const start = <form className="start" onSubmit={create} data-first={none}>
    <label htmlFor="name">{none ? "Where are you going?" : "Where next?"}</label>
    <p>Not left yet? Plan what to film. Already back? Add what you shot.</p>
    <Input ref={field} id="name" className="h-12 text-base md:text-base" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="off" placeholder="A place, such as Lisbon" autoFocus={none} />
    <div><button type="submit" value="plan" disabled={!name.trim() || busy}><Binoculars aria-hidden />Plan it</button><button type="submit" value="footage" disabled={!name.trim() || busy}><Plus aria-hidden />Add footage</button></div>
  </form>;
  return <div className="home">
    <div className="row top"><h1><Mark />Trip Studio</h1>{!!trips?.length && <Act variant="secondary" className="ml-auto h-10 px-4" onClick={() => { field.current?.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" }); field.current?.focus({ preventScroll: true }); }}><Plus aria-hidden />New trip</Act>}</div>
    {error && <p className="error" role="alert">{error}</p>}
    {none && <>{start}<ol className="three"><li><strong>Plan</strong><span className="dim">Add reels you like and get a list of shots to take on the trip.</span></li><li><strong>Film</strong><span className="dim">Tick the shots off as you go, then put everything into the trip.</span></li><li><strong>Edit</strong><span className="dim">Claude makes the first cut. Change anything on the timeline.</span></li></ol></>}
    {go && first && <a className="latest" href={go.href} data-tall={go.film ? go.film.aspect !== "16:9" : undefined}>
      <span className="about"><span className="from">{go.title === first.name ? "Continue" : `Continue in ${first.name}`}</span><strong>{go.title}</strong>{go.about.some(Boolean) && <span className="from">{go.about.filter(Boolean).join(" · ")}</span>}<span className="go">{go.go}<ArrowRight aria-hidden /></span></span>
      {(go.still || go.film) && <span className="cover" style={go.film ? { aspectRatio: go.film.aspect.replace(":", " / ") } : undefined}>{go.film?.made ? <Playing key={go.still} src={`${go.still}?play=1`} poster={go.still!} /> : <Still key={go.still} src={go.still || null} />}</span>}</a>}
    {!!trips?.length && <section><h2>Your trips</h2><ul className="trips">{trips.map((p) => <li key={p.slug} className="trip">
      <a className="cover" href={`#/${p.slug}${onlyPlanned(p) ? "/plan" : ""}`} aria-label={`Open ${p.name}`} data-empty={!p.cover}>{p.cover ? <Still src={`/files/${p.slug}/thumb/${p.cover}`} /> : p.planned ? <Binoculars aria-hidden /> : <FilmSlate aria-hidden />}</a>
      <div><h3>{p.name}</h3><p className="dim">{p.working ? "Working now" : dates(p.from, p.to) || (onlyPlanned(p) ? "Planned" : "Nothing added yet")}</p></div>
      <p className="ways">{p.shots && <a href={`#/${p.slug}/plan`}>Plan <span>{p.shots.got} of {p.shots.all}</span></a>}<a href={`#/${p.slug}`}>Videos <span>{p.videos}</span></a><a href={`#/${p.slug}/photos`}>Photos <span>{p.photos}</span></a>{p.clips > 0 && <span className="dim">{plural(p.clips, "clip")}</span>}</p></li>)}
      <li>{start}</li></ul></section>}
    {films.length > 0 && <section><h2>{films.length === 1 && go ? "Another video" : "More videos"}</h2><ul className="reels">{films.map((f) => <li key={f.p.slug + f.id}><a href={`#/${f.p.slug}/edit/${f.id}`} style={{ "--shape": f.aspect.replace(":", " / ") } as CSSProperties}>
      <span className="cover" style={{ aspectRatio: f.aspect.replace(":", " / ") }}><Still src={`/files/${f.p.slug}/film/${f.id}`} /><small>{clock(f.seconds)}</small></span><strong>{f.title}</strong><span className="dim">{f.p.name}{f.made ? "" : " · not made yet"}</span></a></li>)}</ul></section>}
    <Lost onBack={load} />
  </div>;
}
