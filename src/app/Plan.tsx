import { ArrowLeft, ArrowRight, ArrowUUpLeft, Check, MagnifyingGlass, Play, Plus } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { View } from "../../server/projects.ts";
import { byPlace, facts, isGot } from "../core/guide.ts";
import type { Guide, Wanted } from "../core/types.ts";
import { nameOf } from "./api.ts";
import { Ask } from "./Ask.tsx";
import { Act, Flip, inControl } from "./kit.tsx";

type Send = (url: string, body?: unknown) => Promise<boolean>;

const PAGES = [["start", "The idea"], ["before", "Before you film"], ["look", "Keep looking for"], ["change", "Change the plan"]] as const;

/** Before the trip: what to film for a video like the references, and how. A list to tick off, and a page for each shot. */
export function Plan({ p, at, send, waiting }: { p: View; at: string; send: Send; waiting: boolean }) {
  const g = p.guide, ids = p.refs.plan ?? [], to = { other: "plan" } as const, ask = (wish: string) => send("/plan", { wish }), off = !!p.work || waiting;
  const places = g ? byPlace(g) : [], shots = places.flatMap(([, s]) => s), order = ["start", "before", "look", ...shots.map((s) => s.id)], page = at === "change" || order.includes(at) ? at : "start", here = order.indexOf(page);
  const href = (id: string) => `#/${p.slug}/plan${id === "start" ? "" : `/${id}`}`, turn = (by: number) => { const next = order[here + by]; if (here >= 0 && next) location.replace(href(next)); };
  const list = useRef<HTMLElement>(null), sheet = useRef<HTMLDivElement>(null);
  useEffect(() => { sheet.current?.scrollTo(0, 0); list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" }); }, [page]);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (!g || inControl(e) || e.metaKey || e.ctrlKey || e.altKey) return; if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); turn(e.key === "ArrowRight" ? 1 : -1); } }; addEventListener("keydown", key); return () => removeEventListener("keydown", key); });
  if (!g) return <section className="planfirst"><div><h2>Know what to film before you go</h2><p className="dim">Add reels you would love to make yourself. Claude studies how they were shot and gives you a list for your own trip: what to film, where to stand, how to move, and the moment in the reel that shows it.</p></div>
    <Ask p={p} title="Tell me about the trip" hint="Four days in Goa with friends in January. Beaches, scooters, cafés. I want one 20 second reel like this, and some good photos of us." follow="Plan it from the references" note="The more you say about places, people and days, the closer the plan fits. Small still frames of the references go to Claude, never the videos." draft="plan" to={to} ids={ids} about="this trip" send={send} onAsk={ask} /></section>;
  const got = shots.filter(isGot).length, shot = shots.find((s) => s.id === page), n = shot ? shots.indexOf(shot) + 1 : 0;
  return <div className="guide">
    <nav className="shots" aria-label="The plan" ref={list}>
      <ul>{PAGES.map(([id, label]) => <li key={id}><a href={href(id)} aria-current={page === id ? "true" : undefined}>{label}</a></li>)}</ul>
      <p className="dim small tally" role="status">{got ? `${got} of ${shots.length} shots done` : `${shots.length} shots to take`}</p>
      {places.map(([place, some]) => <div key={place}><h3>{place}</h3><ul>{some.map((s) => <li key={s.id} data-done={isGot(s)}><Tick s={s} send={send} /><a href={href(s.id)} aria-current={page === s.id ? "true" : undefined}>{s.name}{s.must && <span className="must">Must</span>}</a></li>)}</ul></div>)}
    </nav>
    <div className="sheet" ref={sheet}><article key={page}>
      {shot ? <Shot p={p} s={shot} n={n} of={shots.length} send={send} />
        : page === "change" ? <><Ask p={p} title="Change the plan" hint="We only have two days. Add more shots of food, and fewer that need another person." follow="Plan it again from the references" note="Shots that stay keep their ticks." draft="plan" to={to} ids={ids} about="this plan" send={send} onAsk={ask} />
          {p.guideWas && <Act size="sm" className="-ml-2.5 mt-4" disabled={off} onClick={() => send("/planback")} tip="Swaps the two, so you can come back"><ArrowUUpLeft aria-hidden />Go back to the plan before</Act>}</>
        : page === "before" ? <Notes title="Before you film" items={g.setup} /> : page === "look" ? <Notes title="Keep looking for" items={g.look} />
        : <><h2>The idea</h2><p className="lead">{g.summary}</p>
          {p.clips.length > 0 && <div className="row wrap"><Act variant="default" onClick={async () => { if (await send("/fromplan")) location.hash = `/${p.slug}/new/plan`; }}><Plus aria-hidden />Make the video</Act><Act variant="secondary" disabled={off} onClick={() => send("/findshots")} tip="Claude looks through your footage and shows what you have for each shot"><MagnifyingGlass aria-hidden />Check my footage</Act></div>}
          {ids.length > 0 && <><h3>{ids.length > 1 ? "The reels to recreate" : "The reel to recreate"}</h3><div className="models">{ids.flatMap((id) => p.looks.find((c) => c.id === id) ?? []).map((c) => c.kind === "video" ? <video key={c.id} src={`/files/${p.slug}/proxy/${c.id}`} poster={`/files/${p.slug}/thumb/${c.id}`} controls loop playsInline preload="none" style={{ aspectRatio: c.width / c.height }} aria-label={p.sources[c.id]?.by || nameOf(c.file)} /> : <img key={c.id} src={`/files/${p.slug}/proxy/${c.id}`} alt={nameOf(c.file)} />)}</div></>}
          {g.recipe.length > 0 && <><h3>How it is built</h3><ul className="points">{g.recipe.map((x) => <li key={x}>{x}</li>)}</ul></>}</>}
      {here >= 0 && <div className="turn"><Act variant="secondary" disabled={here === 0} onClick={() => turn(-1)} keys="←" tip="The page before"><ArrowLeft aria-hidden />Back</Act><Act variant="secondary" disabled={here === order.length - 1} onClick={() => turn(1)} keys="→" tip="The next page">Next<ArrowRight aria-hidden /></Act></div>}
    </article></div>
  </div>;
}

const Notes = ({ title, items }: { title: string; items: Guide["look"] }) => <><h2>{title}</h2><ul className="points">{items.map((x) => <li key={x}>{x}</li>)}</ul></>;
const Tick = ({ s, send }: { s: Wanted; send: Send }) => { const done = isGot(s); return <button type="button" className="tick" role="checkbox" aria-checked={done} aria-label={`${s.name}: taken`} onClick={() => send("/tick", { id: s.id, got: !done })}>{done && <Check weight="bold" aria-hidden />}</button>; };

/** Everything needed while standing there: what it should look like, what to do, and in what light. */
function Shot({ p, s, n, of, send }: { p: View; s: Wanted; n: number; of: number; send: Send }) {
  const found = s.clips.flatMap((id) => p.clips.find((c) => c.id === id) ?? []), done = isGot(s);
  return <>
    <Example p={p} s={s} />
    <p className="dim small">{n} of {of} · {s.place}</p>
    <div className="row head"><h2>{s.name}</h2><Flip on={done} onChange={(on) => send("/tick", { id: s.id, got: on })} tip={done ? "Mark as not taken" : "Mark as taken"}><Check aria-hidden />{done ? "Got it" : "Got it?"}</Flip></div>
    <p className="facts">{facts(s)}</p>
    <p>{s.what}</p>
    {s.how.length > 0 && <ol>{s.how.map((x) => <li key={x}>{x}</li>)}</ol>}
    {s.light && <p className="dim"><b>Light:</b> {s.light}</p>}{s.use && <p className="dim"><b>In the video:</b> {s.use}</p>}
    {found.length > 0 && <div className="found"><span className="dim small">You have</span>{found.map((c) => <a key={c.id} href={`#/${p.slug}/${c.kind === "photo" ? "photo" : "clip"}/${c.id}`} title={p.notes[c.id]?.what}><img src={`/files/${p.slug}/thumb/${c.id}`} alt={p.notes[c.id]?.what ?? "Your clip"} loading="lazy" /></a>)}</div>}
  </>;
}

/** The moment of the reference this shot copies. One that lasts can be played, to see how the camera and the people move. */
function Example({ p, s }: { p: View; s: Wanted }) {
  const [on, setOn] = useState(false), f = s.from;
  if (!f || !p.looks.some((c) => c.id === f.ref)) return null;
  const src = (play: number) => `/files/${p.slug}/wanted/${s.id}?play=${play}&of=${f.ref}-${f.at}-${f.seconds}`, still = <img src={src(0)} alt={`Example for ${s.name}`} loading="lazy" />;
  if (f.seconds < 1) return <span className="example">{still}</span>;
  return <button type="button" className="example" aria-label={`${on ? "Stop" : "Play"} the example for ${s.name}`} onClick={() => setOn(!on)}>{still}{on ? <video src={src(1)} autoPlay loop muted playsInline /> : <i><Play weight="fill" aria-hidden /></i>}</button>;
}
