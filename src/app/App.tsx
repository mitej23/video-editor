import { ArrowLeft, CaretRight, CheckCircle, FilmSlate, FolderOpen, MusicNote, Palette, Plus, Scissors, SidebarSimple, SquareSplitHorizontal, Stop, X } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import type { View } from "../../server/projects.ts";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress as Meter } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { api, clock, nameOf, request } from "./api.ts";
import { Colour } from "./Colour.tsx";
import { Editor, type AddClip } from "./Editor.tsx";
import { Finished, stacksOf } from "./Finished.tsx";
import { Act, Choice, Files, Nothing } from "./kit.tsx";
import { carry } from "./Track.tsx";
import { lengthOf } from "../core/plan.ts";
import type { Built, Made, Summary, Video } from "../core/types.ts";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
function dates(from: string | null, to: string | null) {
  if (!from || !to) return "";
  const f = (s: string, o: Intl.DateTimeFormatOptions) => new Date(`${s.slice(0, 10)}T12:00`).toLocaleDateString("en-GB", o);
  const full = { day: "numeric", month: "short", year: "numeric" } as const;
  return from.slice(0, 10) === to.slice(0, 10) ? f(to, full) : `${f(from, from.slice(0, 7) === to.slice(0, 7) ? { day: "numeric" } : from.slice(0, 4) === to.slice(0, 4) ? { day: "numeric", month: "short" } : full)} – ${f(to, full)}`;
}

const MEDIA = "video/*,image/*,audio/*,.heic,.mkv";
const Trouble = ({ text, onClose }: { text: string; onClose?: () => void }) => <Alert variant="destructive"><AlertDescription>{text}</AlertDescription>{onClose && <AlertAction><Act label="Dismiss" size="icon-xs" onClick={onClose}><X /></Act></AlertAction>}</Alert>;

export function App() {
  const read = () => location.hash.slice(2);
  const [route, setRoute] = useState(read);
  useEffect(() => { const go = () => setRoute(read()); addEventListener("hashchange", go); return () => removeEventListener("hashchange", go); }, []);
  const [slug, tab, clip] = route.split("/");
  return slug ? <ProjectPage key={slug} slug={slug} tab={tab === "colour" || tab === "finished" || tab === "edit" ? tab : "videos"} clipId={clip ?? ""} /> : <Home />;
}

function Home() {
  const [projects, setProjects] = useState<Summary[] | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { api<Summary[]>("").then(setProjects, (e) => setError(e.message)); }, []);
  const create = async (e: FormEvent) => {
    e.preventDefault(); setError("");
    try { location.hash = `/${(await api<{ slug: string }>("", { name })).slug}`; } catch (x) { setError((x as Error).message); }
  };
  return (
    <div className="home">
      <h1>Trip Studio</h1>
      <form onSubmit={create}>
        <label htmlFor="name">Where did you go?</label>
        <div><Input id="name" className="h-11 text-base md:text-base" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="off" autoFocus />
          <Act type="submit" variant="default" className="h-11 px-4" disabled={!name.trim()}><Plus aria-hidden />New project</Act></div>
      </form>
      {error && <Trouble text={error} />}
      {projects?.length === 0 && <p className="dim">Make one project for each destination, then put everything you shot inside it. Trip Studio watches it all and decides which videos to make.</p>}
      <ul className="projects">{projects?.map((p) => (
        <li key={p.slug}><a href={`#/${p.slug}`}>
          <span className="cover">{p.cover ? <img src={`/files/${p.slug}/thumb/${p.cover}`} alt="" /> : <FilmSlate aria-hidden />}</span>
          <strong>{p.name}</strong>
          <span className="dim">{[dates(p.from, p.to), plural(p.clips, "clip"), p.working ? "working now" : p.videos ? plural(p.videos, "video") : ""].filter(Boolean).join(" · ")}</span>
        </a></li>
      ))}</ul>
    </div>
  );
}

function ProjectPage({ slug, tab, clipId }: { slug: string; tab: "videos" | "colour" | "finished" | "edit"; clipId: string }) {
  const [p, setP] = useState<View | null>(null);
  const [brief, setBrief] = useState<string | null>(null);
  const [upload, setUpload] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState("");
  const [again, setAgain] = useState(false);
  const alive = useRef(true);
  const adder: AddClip = useRef(null);
  const [aside, setAside] = useState(() => localStorage.getItem("trip.footage") !== "off"), [onTop, setOnTop] = useState(false);
  useEffect(() => { localStorage.setItem("trip.footage", aside ? "on" : "off"); }, [aside]);
  useEffect(() => { const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "b") { e.preventDefault(); setAside((x) => !x); } }; addEventListener("keydown", key); return () => removeEventListener("keydown", key); }, []);
  const [last, setLast] = useState(tab === "colour" ? clipId : ""); // returning to Colour reopens the same clip
  useEffect(() => { if (clipId && tab === "colour") setLast(clipId); }, [clipId, tab]);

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

  if (!p) return <div className="home"><Act asChild className="-ml-2.5 mb-4"><a href="#/"><ArrowLeft aria-hidden />All projects</a></Act><p className={error ? "error" : "dim"} role="status">{error || "Opening…"}</p></div>;
  const text = brief ?? p.brief, days = p.clips.flatMap((c) => c.taken ?? []).sort();
  const minutes = p.clips.reduce((n, c) => n + c.seconds, 0);
  const left = p.plan?.videos.filter((v) => p.built[v.id]?.state !== "done").length ?? 0;
  const clip = p.clips.find((c) => c.id === clipId) ?? null;
  const film = tab === "edit" ? p.plan?.videos.find((v) => v.id === clipId) : undefined;
  const direct = (build: boolean) => { setAgain(false); send("/direct", { brief: text, build }); };
  const ask = p.clips.length > 0 && !p.work && (!p.plan || again);

  return (
    <div className="project" data-footage={aside} {...drop}>
      <header>
        <Act asChild label="All projects"><a href="#/"><ArrowLeft /></a></Act>
        {tab !== "finished" && !aside && <Act variant="secondary" tip="Show the footage" keys="⌘B" onClick={() => setAside(true)}><SidebarSimple aria-hidden />Footage</Act>}
        <h1>{p.name}</h1>
        <nav aria-label="Features">
          <a href={`#/${slug}`} aria-current={tab === "videos" || tab === "edit" ? "page" : undefined}><FilmSlate aria-hidden />Videos</a>
          <a href={`#/${slug}/colour${last ? `/${last}` : ""}`} aria-current={tab === "colour" ? "page" : undefined}><Palette aria-hidden />Colour</a>
          <a href={`#/${slug}/finished`} aria-current={tab === "finished" ? "page" : undefined}><CheckCircle aria-hidden />Finished{p.finished.length > 0 && <Badge variant="secondary" className="tabular-nums">{stacksOf(p.finished).length}</Badge>}</a>
        </nav>
        <span className="dim">{[dates(days[0] ?? null, days.at(-1) ?? null), plural(p.clips.length, "clip"), minutes ? `${clock(minutes)} of footage` : ""].filter(Boolean).join(" · ")}</span>
      </header>

      {tab === "finished" ? <main data-tab={tab}>
        {(error || p.error) && <Trouble text={error || p.error!} onClose={error ? () => setError("") : undefined} />}
        {p.work && <Progress p={p} onStop={() => send("/stop")} />}
        <div className="row head"><p className="dim">Everything Trip Studio has made from this trip.</p><Act onClick={() => send("/reveal", { finished: true })}><FolderOpen aria-hidden />Open folder</Act></div>
        <Finished p={p} id={clipId} send={send} />
      </main> : <>
      {aside && <aside>
        <div className="row"><h2>Footage</h2>
          <Act label="Open the folder" tip="Open the folder in Finder. Adding files there is quickest for a whole trip." onClick={() => send("/reveal")}><FolderOpen /></Act>
          <Files multiple accept={MEDIA} disabled={!!p.work || !!upload} onFiles={add}><Plus aria-hidden />Add</Files>
          <Act label="Close the footage" keys="⌘B" onClick={() => setAside(false)}><X /></Act></div>
        {(upload || (p.scanning && !p.work)) && <p className="dim" role="status">{upload ? `Adding ${upload.done + 1} of ${upload.total}…` : "Reading the folder…"}</p>}
        {film && <><Choice className="w-full" label="Where a clicked clip goes" value={onTop ? "top" : "main"} options={[["main", "Main row"], ["top", "On top"]]} onChange={(x) => setOnTop(x === "top")} /><p className="dim small">{onTop ? "Click a clip to show it over the film at the playhead." : "Click a clip to add it after the selected shot."} Or drag it to the timeline.</p></>}
        <ul className="clips">{p.clips.map((c) => {
          const n = p.notes[c.id];
          const label = n ? `${n.skip ? "Left out of videos. " : ""}${n.what}` : nameOf(c.file);
          return <li key={c.id} data-skip={!!n?.skip}><a href={`#/${slug}/colour/${c.id}`} aria-current={tab === "colour" && c.id === clipId ? "true" : undefined} title={label} aria-label={`${film ? "Add to the film" : "Colour this clip"}: ${label}`} onClick={(e) => { if (film) { e.preventDefault(); adder.current?.(c.id, onTop); } }} onDragStart={(e) => { if (film) carry(e, c.id); }}><img src={`/files/${slug}/thumb/${c.id}`} alt="" loading="lazy" />{c.kind === "video" && <small>{clock(c.seconds)}</small>}{p.grades[c.id] && <i title="Has its own colours"><Palette weight="fill" aria-hidden /></i>}</a></li>;
        })}</ul>
        {p.songs.length > 0 && <ul className="songs">{p.songs.map((s) => <li key={s.file}><MusicNote aria-hidden /><span>{nameOf(s.file)}</span><small>{s.bpm ? `${Math.round(s.bpm)} bpm` : clock(s.seconds)}</small></li>)}</ul>}
        {p.clips.length > 0 && !p.songs.length && <p className="dim small">Add a song or two and the cuts will follow the beat. Without music, videos use the real sound of your clips.</p>}
        {p.ignored.length > 0 && <Collapsible className="text-[13px] text-muted-foreground"><CollapsibleTrigger asChild><Act size="sm" className="group -ml-2.5"><CaretRight aria-hidden className="transition-transform group-aria-expanded:rotate-90" />{plural(p.ignored.length, "file")} left out</Act></CollapsibleTrigger><CollapsibleContent asChild><ul className="wrap-anywhere">{p.ignored.map((x) => <li key={x}>{nameOf(x)}</li>)}</ul></CollapsibleContent></Collapsible>}
      </aside>}

      <main data-tab={tab}>
        {(error || p.error) && <Trouble text={error || p.error!} onClose={error ? () => setError("") : undefined} />}
        {p.saved && !p.work && tab === "colour" && <div className="note" role="status">Saved “{p.saved}”.<Act asChild variant="secondary" size="sm"><a href={`#/${slug}/finished/${p.finished.find((m) => m.file === `Graded clips/${p.saved}`)?.id ?? ""}`}>See it in Finished</a></Act></div>}
        {!p.clips.length && !p.scanning && !upload && <div className="empty"><FilmSlate aria-hidden /><strong>Put everything from this trip here</strong>
          <span className="dim">Drop in videos, photos and any songs you want to use. For a whole trip, it is quicker to copy them into the project folder.</span>
          <span className="row"><Files variant="default" multiple accept={MEDIA} onFiles={add}>Choose files</Files><Act onClick={() => send("/reveal")}><FolderOpen aria-hidden />Open the folder</Act></span></div>}

        {p.work && <Progress p={p} onStop={() => send("/stop")} />}

        {film && <Editor key={`${film.id}-${p.prior[film.id]?.n ?? 0}`} p={p} video={film} send={send} adder={adder} />}
        {tab === "edit" && !film && <Nothing icon={<FilmSlate aria-hidden />} title="That film is not in the current plan"><a href={`#/${slug}`}>Back to your films</a></Nothing>}
        {tab === "colour" && p.clips.length > 0 && <Colour p={p} clip={clip} send={send} onError={setError} />}
        {tab === "videos" && <>
        {ask && <section className="ask">
          <label htmlFor="brief">Anything these videos should do? <span className="dim">Optional</span></label>
          <Textarea id="brief" rows={3} maxLength={1000} value={text} onChange={(e) => setBrief(e.target.value)} placeholder="For example: one for my parents, and something short for Instagram" />
          <div className="row"><Act variant="default" onClick={() => direct(true)} disabled={p.scanning || !!upload}>Make my videos</Act>
            <Act onClick={() => direct(false)} disabled={p.scanning || !!upload}>Show me the plan first</Act>{again && <Act onClick={() => setAgain(false)}>Cancel</Act>}</div>
          <p className="dim small">Small still frames, dates and rough locations are sent to Claude to plan the edit. The videos stay on this Mac.</p>
        </section>}

        {p.plan && <>
          <div className="row plan"><p>{p.plan.summary}</p>
            {!p.work && !again && <>{left > 0 && <Act variant="default" onClick={() => send("/build")}>Make {left === p.plan.videos.length ? "these" : `the other ${left === 1 ? "one" : left}`}</Act>}
              <Act onClick={() => setAgain(true)}>Plan again</Act></>}</div>
          {p.plan.videos.map((v) => <VideoCard key={v.id} slug={slug} v={v} b={p.built[v.id]} busy={!!p.work}
            onMake={() => send("/build", { id: v.id })} onChange={(note) => send("/change", { id: v.id, note })} onReveal={(file) => send("/reveal", { file })} stale={p.stale.includes(v.id)} versions={p.finished.filter((m) => m.of === `film:${v.id}`)} />)}
        </>}
        </>}
      </main></>}
    </div>
  );
}

function Progress({ p, onStop }: { p: View; onStop: () => void }) {
  const w = p.work!;
  const label = w.step === "watching" ? `Watching your footage, ${w.done} of ${plural(w.total, "clip")}` : w.step === "planning" ? "Deciding on the edit" : w.step === "saving" ? `Saving the clip ${Math.round(w.done * 100)}%` : `Making videos, ${w.done} of ${w.total} done`;
  const current = Object.values(p.built).find((b) => b.state === "cutting" || b.state === "rendering");
  const part = current ? (current.state === "cutting" ? current.progress * 0.4 : 0.4 + current.progress * 0.6) : 0;
  return (
    <section className="progress">
      <div className="row"><strong role="status">{label}</strong><Act onClick={onStop}><Stop weight="fill" aria-hidden />Stop</Act></div>
      <Meter className="mt-2" aria-label={label} data-unknown={w.step === "planning"} value={w.step === "planning" ? null : Math.min(100, ((w.done + part) / w.total) * 100)} />
    </section>
  );
}

function VideoCard({ slug, v, b, busy, stale, versions, onMake, onChange, onReveal }: { slug: string; v: Video; b?: Built; busy: boolean; stale: boolean; versions: Made[]; onMake: () => void; onChange: (n: string) => Promise<boolean>; onReveal: (f: string) => void }) {
  const [note, setNote] = useState("");
  const status = !b || b.state === "done" ? "" : { waiting: "Waiting", cutting: `Cutting and grading ${Math.round(b.progress * 100)}%`, rendering: `Rendering ${Math.round(b.progress * 100)}%`, failed: b.error ?? "Failed" }[b.state];
  return (
    <article>
      <div className="screen" style={{ aspectRatio: v.aspect.replace(":", "/") }}>
        {b?.file ? <video key={b.version} src={`/files/${slug}/video/${encodeURIComponent(b.file)}?v=${b.version}`} controls playsInline preload="metadata" />
          : <div className="board">{v.shots.slice(0, 6).map((s, i) => <img key={i} src={`/files/${slug}/thumb/${s.clip}`} alt="" />)}</div>}
      </div>
      <div className="about">
        <h2>{v.title}</h2>
        <p className="dim">{[clock(lengthOf(v.shots)), v.aspect === "9:16" ? "vertical" : v.aspect === "16:9" ? "widescreen" : "4:5 post", plural(v.shots.length, "shot"), v.music ? nameOf(v.music) : "natural sound"].join(" · ")}</p>
        <p>{v.why}</p>
        {status && <p className={b?.state === "failed" ? "error" : "dim"} role="status">{status}</p>}
        <div className="row wrap">
          <Act asChild variant="default"><a href={`#/${slug}/edit/${v.id}`}><Scissors aria-hidden />Open in editor</a></Act>
          {b?.file && <Act variant="secondary" onClick={() => onReveal(b.file!)}><FolderOpen aria-hidden />Show in Finder</Act>}
          {versions.length > 1 && <Act asChild variant="secondary"><a href={`#/${slug}/finished/${versions.toSorted((a, b) => b.n! - a.n!)[0].id}`}><SquareSplitHorizontal aria-hidden />Compare {versions.length} versions</a></Act>}
          {!busy && stale && <Act variant="secondary" onClick={onMake} tip="You changed this film since it was made. The earlier version is kept."><FilmSlate aria-hidden />Make new version</Act>}
          {!busy && b?.state !== "done" && <Act variant="secondary" onClick={onMake}>{b?.state === "failed" ? "Try again" : "Make this one"}</Act>}
        </div>
        <form onSubmit={async (e) => { e.preventDefault(); if (await onChange(note)) setNote(""); }}>
          <Field><FieldLabel htmlFor={`note-${v.id}`}>Change something</FieldLabel>
          <div className="flex gap-2"><Input id={`note-${v.id}`} value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} maxLength={1000} autoComplete="off" placeholder="Make it shorter and start with the boat" />
            <Act type="submit" variant="secondary" disabled={busy || !note.trim()}>Remake</Act></div></Field>
        </form>
      </div>
    </article>
  );
}
