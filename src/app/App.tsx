import { ArrowLeft, Binoculars, CaretRight, FilmSlate, FolderOpen, ImageSquare, MusicNote, Palette, Plus, SidebarSimple, Stop, X } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import type { View } from "../../server/projects.ts";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Progress as Meter } from "@/components/ui/progress";
import { api, clock, nameOf, request } from "./api.ts";
import { Picture } from "./Picture.tsx";
import { Backups, Lost } from "./Backups.tsx";
import { useDownloads } from "./Download.tsx";
import { Plan } from "./Plan.tsx";
import { Photos } from "./Photos.tsx";
import { Footage, NewVideo, Videos } from "./Videos.tsx";
import { notePlace, placesOf, useScroll, type Section } from "./places.ts";
import { Editor, type AddClip } from "./Editor.tsx";
import { Watch } from "./Watch.tsx";
import { Act, Choice, Files, Nothing } from "./kit.tsx";
import { carry } from "./Track.tsx";
import type { Summary } from "../core/types.ts";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
function dates(from: string | null, to: string | null) {
  if (!from || !to) return "";
  const f = (s: string, o: Intl.DateTimeFormatOptions) => new Date(`${s.slice(0, 10)}T12:00`).toLocaleDateString("en-GB", o);
  const full = { day: "numeric", month: "short", year: "numeric" } as const;
  return from.slice(0, 10) === to.slice(0, 10) ? f(to, full) : `${f(from, from.slice(0, 7) === to.slice(0, 7) ? { day: "numeric" } : from.slice(0, 4) === to.slice(0, 4) ? { day: "numeric", month: "short" } : full)} – ${f(to, full)}`;
}

const MEDIA = "video/*,image/*,audio/*,.heic,.mkv";
const Trouble = ({ text, onClose }: { text: string; onClose?: () => void }) => <Alert variant="destructive"><AlertDescription>{text}</AlertDescription>{onClose && <AlertAction><Act label="Dismiss" size="icon-xs" onClick={onClose}><X /></Act></AlertAction>}</Alert>;

const TABS = ["plan", "videos", "new", "edit", "photos", "photo", "clip", "watch", "colour", "finished"] as const; // the last two are where older links go
type Tab = (typeof TABS)[number];

export function App() {
  const read = () => location.hash.slice(2);
  const [route, setRoute] = useState(read);
  useEffect(() => { const go = () => setRoute(read()); addEventListener("hashchange", go); return () => removeEventListener("hashchange", go); }, []);
  const [slug, tab, id] = route.split("/");
  return slug ? <ProjectPage key={slug} slug={slug} tab={TABS.find((t) => t === tab) ?? "videos"} clipId={id ?? ""} /> : <Home />;
}

function Home() {
  const [projects, setProjects] = useState<Summary[] | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { api<Summary[]>("").then(setProjects, (e) => setError(e.message)); }, []);
  useEffect(() => { document.title = "Trip Studio"; }, []);
  const create = async (e: FormEvent) => {
    e.preventDefault(); setError("");
    try { location.hash = `/${(await api<{ slug: string }>("", { name })).slug}`; } catch (x) { setError((x as Error).message); }
  };
  return (
    <div className="home">
      <h1>Trip Studio</h1>
      <form onSubmit={create}>
        <label htmlFor="name">Which trip is this?</label>
        <div><Input id="name" className="h-11 text-base md:text-base" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="off" autoFocus />
          <Act type="submit" variant="default" className="h-11 px-4" disabled={!name.trim()}><Plus aria-hidden />New project</Act></div>
      </form>
      {error && <Trouble text={error} />}
      {projects?.length === 0 && <p className="dim">Make one project for each destination. Before you go, plan what to film from reels you like. When you are back, put everything you shot inside and make videos and photos from it.</p>}
      <ul className="projects">{projects?.map((p) => (
        <li key={p.slug}><a href={`#/${p.slug}${p.planned && !p.clips && !p.photos ? "/plan" : ""}`}>
          <span className="cover">{p.cover ? <img src={`/files/${p.slug}/thumb/${p.cover}`} alt="" /> : <FilmSlate aria-hidden />}</span>
          <strong>{p.name}</strong>
          <span className="dim">{[dates(p.from, p.to), p.clips ? plural(p.clips, "clip") : "", p.photos ? plural(p.photos, "photo") : "", p.working ? "working now" : p.planned && !p.clips && !p.photos ? "planned" : p.videos ? plural(p.videos, "video") : ""].filter(Boolean).join(" · ")}</span>
        </a>{(() => { const { last, name } = placesOf(p.slug); return last && <a className="resume" href={last}>Continue with {name}</a>; })()}</li>
      ))}</ul>
      <Lost onBack={() => { api<Summary[]>("").then(setProjects, (e) => setError(e.message)); }} />
    </div>
  );
}

function ProjectPage({ slug, tab, clipId }: { slug: string; tab: Tab; clipId: string }) {
  const [p, setP] = useState<View | null>(null);
  const [upload, setUpload] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState("");
    const alive = useRef(true);
  const adder: AddClip = useRef(null);
  const [aside, setAside] = useState(() => localStorage.getItem("trip.footage") !== "off"), [onTop, setOnTop] = useState(false);
  useEffect(() => { localStorage.setItem("trip.footage", aside ? "on" : "off"); }, [aside]);
  useEffect(() => { const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "b") { e.preventDefault(); setAside((x) => !x); } }; addEventListener("keydown", key); return () => removeEventListener("keydown", key); }, []);
  const load = useCallback(async (url: string, body?: unknown) => {
    try { const v = await api<View>(`/${slug}${url}`, body); if (alive.current) setP(v); return true; }
    catch (e) { if (alive.current) setError((e as Error).message); return false; }
  }, [slug]);
  const send = (url: string, body: unknown = url ? {} : undefined) => { setError(""); return load(url, body); }; // "" only reloads

  useEffect(() => {
    alive.current = true; load("");
    // Files dropped into the folder in Finder appear when you come back.
    const back = () => { load("/refresh", {}); };
    addEventListener("focus", back);
    return () => { alive.current = false; removeEventListener("focus", back); };
  }, [load]);
  useDownloads(p);
  const active = !!p && (!!p.work || p.scanning);
  useEffect(() => { if (!active) return; const t = setInterval(() => load(""), 1000); return () => clearInterval(t); }, [active, load]);

  const add = async (files: File[]) => {
    setError(""); const failed: string[] = [];
    for (const [i, f] of files.entries()) {
      setUpload({ done: i, total: files.length });
      await request(`/api/projects/${slug}/files?name=${encodeURIComponent(f.name)}`, { method: "PUT", body: f }).catch((e) => failed.push(e.message));
    }
    await load("/refresh", {});
    setUpload(null);
    if (failed.length) setError(failed.slice(0, 3).join(" "));
  };
  const drop = { onDragOver: (e: DragEvent) => e.preventDefault(), onDrop: (e: DragEvent) => { e.preventDefault(); if (!p?.work && !upload) add([...e.dataTransfer.files]); } };

  const film = tab === "edit" ? p?.plan?.videos.find((v) => v.id === clipId) : undefined, clip = p?.clips.find((c) => c.id === clipId) ?? null;
  const shown = tab === "watch" ? p?.finished.find((m) => m.id === clipId) : undefined;
  const section: Section = tab === "plan" ? "plan" : tab === "photos" || tab === "photo" || (tab === "watch" && shown?.kind === "photo") ? "photos" : "videos", route = `#/${slug}${tab === "videos" ? "" : `/${tab}`}${clipId ? `/${clipId}` : ""}`;
  const page = useScroll<HTMLElement>(`${p ? route : ""}`), shelf = useScroll<HTMLElement>(`${p && aside ? slug : ""} footage`);
  const title = film?.title ?? (shown && shown.name) ?? (clip && nameOf(clip.file)) ?? { plan: "Plan", videos: "Videos", new: "New video", photos: "Photos" }[tab as string] ?? "";
  useEffect(() => {
    if (!p) return;
    if (tab === "colour") { location.replace(`#/${slug}${clip ? `/${clip.kind === "photo" ? "photo" : "clip"}/${clip.id}` : ""}`); return; }
    if (tab === "finished") { location.replace(`#/${slug}${clipId ? `/watch/${clipId}` : ""}`); return; }
    // A trip with only photos starts at the photos.
    if (tab === "videos" && !p.plan && p.clips.length && p.clips.every((c) => c.kind === "photo") && !placesOf(slug).at.videos) { location.replace(`#/${slug}/photos`); return; }
    document.title = [title, p.name].filter(Boolean).join(" · ");
    if (tab !== "clip" && !(tab === "edit" && !film) && !(tab === "photo" && !clip) && !(tab === "watch" && !shown)) notePlace(slug, section, route, film ? film.title : tab === "photo" ? title : "");
  }, [route, title, !p]);

  if (!p) return <div className="home"><Act asChild className="-ml-2.5 mb-4"><a href="#/"><ArrowLeft aria-hidden />All projects</a></Act><p className={error ? "error" : "dim"} role="status">{error || "Opening…"}</p></div>;
  const photos = p.clips.filter((c) => c.kind === "photo"), days = p.clips.flatMap((c) => c.taken ?? []).sort();
  const minutes = p.clips.reduce((n, c) => n + c.seconds, 0);
  const at = placesOf(slug).at, wide = tab === "watch" || tab === "photos" || tab === "plan";
  /** The open section's own link goes to its first page. The others go back to where they were left. */
  const link = (s: Section) => (s !== section && at[s]) || `#/${slug}${s === "videos" ? "" : `/${s}`}`;
  const listed = tab === "photo" ? photos : p.clips;
  return (
    <div className="project" data-footage={aside} {...drop}>
      <header>
        <Act asChild label="All projects"><a href="#/"><ArrowLeft /></a></Act>
        {!wide && !aside && <Act variant="secondary" tip={tab === "photo" ? "Show your photos" : "Show the footage"} keys="⌘B" onClick={() => setAside(true)}><SidebarSimple aria-hidden />{tab === "photo" ? "Photos" : "Footage"}</Act>}
        <h1>{p.name}</h1>
        <nav aria-label="Sections">
          {([["plan", "Plan", <Binoculars aria-hidden />, 0], ["videos", "Videos", <FilmSlate aria-hidden />, p.plan?.videos.length ?? 0], ["photos", "Photos", <ImageSquare aria-hidden />, photos.length]] as const).map(([id, label, icon, n]) =>
            <a key={id} href={link(id)} aria-current={section === id ? "page" : undefined}>{icon}{label}{n > 0 && <Badge variant="secondary" className="tabular-nums">{n}</Badge>}</a>)}
        </nav>
        <span className="dim">{[dates(days[0] ?? null, days.at(-1) ?? null), p.clips.length > photos.length ? plural(p.clips.length - photos.length, "clip") : "", minutes ? `${clock(minutes)} of footage` : ""].filter(Boolean).join(" · ")}</span>
        <Backups slug={slug} busy={!!p.work} onError={setError} />
      </header>

      {wide ? <main data-tab={tab === "plan" && p.guide ? "guide" : tab} ref={page}>
        {(error || p.error) && <Trouble text={error || p.error!} onClose={error ? () => setError("") : undefined} />}
        {p.work && <Progress p={p} onStop={() => send("/stop")} />}
        {p.saved && !p.work && tab === "photos" && <Saved onShow={() => send("/reveal", { finished: true })} />}
        {tab === "plan" ? <Plan p={p} at={clipId} send={send} waiting={!!upload} /> : tab === "photos" ? <Photos p={p} send={send} onAdd={add} adding={!!upload} /> : <Watch p={p} id={clipId} send={send} />}
      </main> : <>
      {aside && <aside ref={shelf}>
        <div className="row"><h2>{tab === "photo" ? "Photos" : "Footage"}</h2>
          <Act label="Open the folder" tip="Open the folder in Finder. Adding files there is quickest for a whole trip." onClick={() => send("/reveal")}><FolderOpen /></Act>
          <Files multiple accept={MEDIA} disabled={!!p.work || !!upload} onFiles={add}><Plus aria-hidden />Add</Files>
          <Act label="Close the footage" keys="⌘B" onClick={() => setAside(false)}><X /></Act></div>
        {(upload || (p.scanning && !p.work)) && <p className="dim" role="status">{upload ? `Adding ${upload.done + 1} of ${upload.total}…` : "Reading the folder…"}</p>}
        {film && <><Choice className="w-full" label="Where a clicked clip goes" value={onTop ? "top" : "main"} options={[["main", "Main row"], ["top", "On top"]]} onChange={(x) => setOnTop(x === "top")} /><p className="dim small">{onTop ? "Click a clip to show it over the video at the playhead." : "Click a clip to add it after the selected shot."} Or drag it to the timeline.</p></>}
        <ul className="clips">{listed.map((c) => {
          const n = p.notes[c.id];
          const label = n ? `${n.skip ? "Left out of videos. " : ""}${n.what}` : nameOf(c.file);
          return <li key={c.id} data-skip={!!n?.skip}><a href={`#/${slug}/${c.kind === "photo" ? "photo" : "clip"}/${c.id}`} aria-current={!film && c.id === clipId ? "true" : undefined} title={label} aria-label={`${film ? "Add to the video" : c.kind === "photo" ? "Edit this photo" : "Look at this clip"}: ${label}`} onClick={(e) => { if (film) { e.preventDefault(); adder.current?.(c.id, onTop); } }} onDragStart={(e) => { if (film) carry(e, c.id); }}><img src={`/files/${slug}/thumb/${c.id}`} alt="" loading="lazy" />{c.kind === "video" && <small>{clock(c.seconds)}</small>}{(film ? film.grades : c.kind === "photo" ? p.grades : undefined)?.[c.id] && <i title="Has its own colours"><Palette weight="fill" aria-hidden /></i>}</a></li>;
        })}</ul>
        {p.songs.length > 0 && <ul className="songs">{p.songs.map((s) => <li key={s.file}><MusicNote aria-hidden /><span>{nameOf(s.file)}</span><small>{s.bpm ? `${Math.round(s.bpm)} bpm` : clock(s.seconds)}</small></li>)}</ul>}
        {tab !== "photo" && p.clips.length > photos.length && !p.songs.length && <p className="dim small">Add a song or two and the cuts will follow the beat. Without music, videos use the real sound of your clips.</p>}
        {p.ignored.length > 0 && <Collapsible className="text-[13px] text-muted-foreground"><CollapsibleTrigger asChild><Act size="sm" className="group -ml-2.5"><CaretRight aria-hidden className="transition-transform group-aria-expanded:rotate-90" />{plural(p.ignored.length, "file")} left out</Act></CollapsibleTrigger><CollapsibleContent asChild><ul className="wrap-anywhere">{p.ignored.map((x) => <li key={x}>{nameOf(x)}</li>)}</ul></CollapsibleContent></Collapsible>}
      </aside>}

      <main data-tab={tab === "photo" ? "colour" : tab} ref={page}>
        {(error || p.error) && <Trouble text={error || p.error!} onClose={error ? () => setError("") : undefined} />}
        {tab === "videos" && !p.clips.length && !p.scanning && !upload && <div className="empty"><FilmSlate aria-hidden /><strong>Put everything from this trip here</strong>
          <span className="dim">Drop in videos, photos and any songs you want to use. For a whole trip, it is quicker to copy them into the project folder.</span>
          <span className="row"><Files variant="default" multiple accept={MEDIA} onFiles={add}>Choose files</Files><Act onClick={() => send("/reveal")}><FolderOpen aria-hidden />Open the folder</Act></span>
          <span className="dim small">Not gone yet? <a className="underline underline-offset-3" href={`#/${slug}/plan`}>Plan what to film</a> first.</span></div>}

        {p.work && <Progress p={p} onStop={() => send("/stop")} />}

        {film && <Editor key={`${film.id}-${p.prior[film.id]?.n ?? 0}`} p={p} video={film} send={send} adder={adder} onError={setError} />}
        {tab === "edit" && !film && <Nothing icon={<FilmSlate aria-hidden />} title="That video is not in this trip any more"><a href={`#/${slug}`}>See your videos</a></Nothing>}
        {tab === "photo" && <Picture p={p} clip={clip} send={send} onError={setError} />}
        {tab === "clip" && <Footage p={p} clip={clip} send={send} onError={setError} />}
        {tab === "videos" && (p.clips.length > 0 || p.plan || p.finished.length > 0) && <Videos p={p} send={send} />}
        {tab === "new" && <NewVideo p={p} planned={clipId === "plan" && !!p.guide} send={send} waiting={p.scanning || !!upload} />}
      </main></>}
    </div>
  );
}

function Progress({ p, onStop }: { p: View; onStop: () => void }) {
  const w = p.work!;
  const label = w.step === "watching" ? `Watching your footage, ${w.done} of ${plural(w.total, "clip")}` : w.step === "scouting" ? "Planning your shots. This takes a minute or two" : w.step === "matching" ? "Matching your footage to the plan" : w.step === "planning" ? "Deciding on the edit" : w.step === "colouring" ? `Choosing colours for ${plural(w.total, "picture")}` : w.step === "saving" ? `Saving ${w.total === 1 ? "" : `${Math.min(w.total, Math.floor(w.done) + 1)} of ${w.total}, `}${Math.round((w.done / w.total) * 100)}%` : `Making videos, ${w.done} of ${w.total} done`;
  const unknown = ["planning", "scouting", "matching"].includes(w.step) || (w.step === "colouring" && !w.done);
  const current = Object.values(p.built).find((b) => b.state === "cutting" || b.state === "rendering");
  const part = current ? (current.state === "cutting" ? current.progress * 0.4 : 0.4 + current.progress * 0.6) : 0;
  return (
    <section className="progress">
      <div className="row"><strong role="status">{label}</strong><Act onClick={onStop}><Stop weight="fill" aria-hidden />Stop</Act></div>
      <Meter className="mt-2" aria-label={label} data-unknown={unknown} value={unknown ? null : Math.min(100, ((w.done + part) / w.total) * 100)} />
    </section>
  );
}

/** Says where saved photos went. */
const Saved = ({ onShow }: { onShow: () => void }) => <div className="note" role="status">Your full-size copies are saved.<Act variant="secondary" size="sm" onClick={onShow}><FolderOpen aria-hidden />Show in Finder</Act></div>;
