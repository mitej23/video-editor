import { ArrowLeft, DownloadSimple, FilmSlate, FolderOpen, Palette, Scissors, SquareSplitHorizontal, Trash } from "@phosphor-icons/react";
import { useState } from "react";
import type { View } from "../../server/projects.ts";
import { explain } from "../core/explain.ts";
import { bare } from "../core/plan.ts";
import type { Made } from "../core/types.ts";
import { Button } from "@/components/ui/button";
import { clock } from "./api.ts";
import { Act, Choice, Confirm, Menu, Nothing } from "./kit.tsx";
import { download } from "./Download.tsx";
import { References } from "./References.tsx";
import { SyncPlayer, type Source } from "./SyncPlayer.tsx";

const ORIGINAL = "original";
const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
const when = (t: number) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Every version of one video, newest first. */
export type Stack = { key: string; name: string; items: Made[] };
export function stacksOf(finished: Made[]): Stack[] {
  const by = Map.groupBy(finished, (m) => m.of ?? m.id);
  return [...by].map(([key, list]) => {
    const items = list.toSorted((a, b) => (b.n ?? 1) - (a.n ?? 1));
    return { key, items, name: items[0].name.replace(/ graded( v\d+)?( \(\d+\))?$/, "") };
  });
}

/** Everything made that is not a version of a video still in the trip. */
export function library(p: View) {
  const all = stacksOf(p.finished), films = new Set(p.plan?.videos.map((v) => `film:${v.id}`)), known = new Set(p.clips.map((c) => c.id));
  return { removed: all.filter((s) => s.items[0].kind === "video" && !films.has(s.key)), photos: all.filter((s) => s.items[0].kind === "photo" && !known.has(s.key)) };
}

/** One video or photo: its versions, to watch and compare. */
export function Watch({ p, id, send }: { p: View; id: string; send: (url: string, body?: unknown) => Promise<boolean> }) {
  const stack = stacksOf(p.finished).find((s) => s.items.some((m) => m.id === id));
  if (!stack) return <Nothing icon={<FilmSlate aria-hidden />} title="That version is not here any more"><a href={`#/${p.slug}`}>See your videos</a></Nothing>;
  const photo = stack.items[0].kind === "photo";
  return <><div className="-mb-3"><Act asChild size="sm" className="-ml-2.5"><a href={`#/${p.slug}${photo ? "/photos" : ""}`}><ArrowLeft aria-hidden />{photo ? "Photos" : "Videos"}</a></Act></div>
    <Versions key={stack.key} p={p} stack={stack} id={id} send={send} /></>;
}

function Versions({ p, stack, id, send }: { p: View; stack: Stack; id: string; send: (url: string, body?: unknown) => Promise<boolean> }) {
  const lone = stack.items[0].video, plain = lone && bare(lone) && lone.shots[0].start < 0.1 ? lone.shots[0].clip : stack.key;
  const source = p.clips.find((c) => c.id === plain); // a photo, or a video of one clip, can be compared with what was shot
  const { items } = stack, newest = items[0];
  const [original, setOriginal] = useState(false);
  const [compare, setCompare] = useState(false);
  const [other, setOther] = useState("");
  const [sure, setSure] = useState<"" | "trash" | "colours" | "film">("");
  const open = items.find((m) => m.id === id) ?? newest;
  const label = (m: Made) => `Version ${m.n ?? 1}`;
  const choices: Source[] = [...(source ? [{ key: ORIGINAL, src: `/files/${p.slug}/proxy/${source.id}`, label: "Original" }] : []),
    ...items.toReversed().map((m) => ({ key: m.id, src: `/files/${p.slug}/finished/${m.id}`, label: label(m) }))];
  const main = original && source ? choices[0] : choices.find((c) => c.key === open.id)!;
  const at = choices.indexOf(main);
  const second = choices.find((c) => c.key === other && c !== main) ?? choices[at - 1] ?? choices[at + 1];
  const two = compare && !!second;
  const show = (key: string) => { setSure(""); setOriginal(key === ORIGINAL); if (key !== ORIGINAL) location.replace(`#/${p.slug}/watch/${key}`); };
  // Picking the version that is already on the other side swaps them.
  const pick = (side: 0 | 1, key: string) => {
    if (side === 0) { if (key === second?.key) setOther(main.key); else setOther(second?.key ?? ""); show(key); }
    else { if (key === main.key) show(second!.key); setOther(key); }
  };
  const does = (key: string) => {
    const m = items.find((x) => x.id === key);
    return !m ? "As you shot it, before any colour work." : m.grade ? explain(m.grade).slice(0, 4).map((x) => x.title).join(" · ") || "No visible change" : `Made ${when(m.made)}`;
  };
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const film = stack.key.startsWith("film:") ? p.plan?.videos.find((v) => v.id === stack.key.slice(5)) : undefined;
  // Opens the edit this version was made from. Changes that were never made into a version are asked about first.
  const isFilm = stack.key.startsWith("film:"), lost = film && open.video && !same(film, open.video) && !items.some((m) => same(m.video, film));
  const reopen = async () => { setSure(""); if (!film) { if (await send("/revive", { made: open.id })) location.hash = `/${p.slug}/edit/${stack.key.slice(5)}`; return; } if (!open.video || same(film, open.video) || await send("/edit", { id: film!.id, video: open.video, from: open.id })) location.hash = `/${p.slug}/edit/${film!.id}`; };
  const current = !isFilm && source && p.grades[source.id]?.grade, unsaved = current && !items.some((m) => same(m.grade, current));
  const reuse = async () => { setSure(""); if (await send("/grade", { id: source!.id, grade: open.grade })) location.hash = `/${p.slug}/photo/${source!.id}`; };
  const head = (side: 0 | 1, s: Source) => <div className="side"><span>{side ? "Right" : "Left"}</span><Menu label={side ? "Right" : "Left"} value={s.key} options={choices.map((c) => [c.key, c.label] as const)} onChange={(k) => pick(side, k)} /></div>;

  return (
    <section className="playing">
      <div className="row versions">
        {two ? <p className="dim">Playing together, with sound from the left.</p>
          : <Choice label="Versions" value={main.key} options={choices.map((c) => [c.key, c.label] as const)} onChange={show} />}
        {choices.length > 1 && <Act variant={two ? "secondary" : "ghost"} aria-pressed={two} onClick={() => { setSure(""); setCompare(!two); }}><SquareSplitHorizontal aria-hidden />{two ? "Stop comparing" : "Compare side by side"}</Act>}
      </div>
      <SyncPlayer photo={open.kind === "photo"} sources={two ? [main, second] : [main]} heads={two ? [head(0, main), head(1, second)] : undefined} />
      {two ? <div className="both">{[main, second].map((s, i) => <p key={i}><strong>{s.label}</strong><span className="dim small">{does(s.key)}</span></p>)}</div> : <div className="row">
        <div><h2>{stack.name}</h2>
          {main.key === ORIGINAL ? <p className="dim">As you shot it, before any colour work.</p>
            : <><p className="dim">{[`${label(open)}${items.length > 1 && open === newest ? ", newest" : ""}`, open.seconds ? clock(open.seconds) : "", `${open.width} × ${open.height}`, size(open.bytes), when(open.made)].filter(Boolean).join(" · ")}</p>
              {open.grade && <p className="dim small">{does(open.id)}</p>}</>}</div>
        {main.key !== ORIGINAL && <>{isFilm && (open.video || (film && open === newest)) && <Act variant="default" onClick={() => (lost ? setSure("film") : reopen())} tip="Change this version's shots, text, sound and colour"><Scissors aria-hidden />{film ? "Open in editor" : "Bring back and edit"}</Act>}
          {!isFilm && source && open.grade && <Act variant="default" onClick={() => (unsaved ? setSure("colours") : reuse())} tip="Open this version's colours to make another one"><Palette aria-hidden />Edit from this version</Act>}
          <Button variant="secondary" onClick={() => download(p.slug, open.id)}><DownloadSimple aria-hidden />Download</Button>
          <Button variant="ghost" onClick={() => send("/reveal", { made: open.id })}><FolderOpen aria-hidden />Show in Finder</Button>
          <Act label={`Move ${label(open).toLowerCase()} to Trash`} disabled={!!p.work} onClick={() => setSure("trash")}><Trash /></Act></>}
      </div>}
      {!two && main.key !== ORIGINAL && isFilm && <section className="modelled"><h3>Modelled on</h3><References key={open.id} p={p} ids={open.refs ?? []} to={{ made: open.id }} version={label(open).toLowerCase()} send={send} /></section>}
      <Confirm open={sure === "trash"} destructive title={`Move ${label(open).toLowerCase()} to Trash?`} text="You can put it back from the Trash in Finder. Other versions and your footage stay as they are." yes="Move to Trash" onYes={async () => { setSure(""); const next = items.find((m) => m !== open); if (await send("/trash", { id: open.id })) location.replace(`#/${p.slug}${next ? `/watch/${next.id}` : open.kind === "photo" ? "/photos" : ""}`); }} onClose={() => setSure("")} />
      <Confirm open={sure === "film"} title="Replace what is in the editor?" text="The editor has changes you have not made into a version. Opening this version replaces them." yes="Replace" onYes={reopen} onClose={() => setSure("")} />
      <Confirm open={sure === "colours"} title="Replace this photo's colours?" text="Its current colours are not saved as a version. Opening this version replaces them." yes="Replace" onYes={reuse} onClose={() => setSure("")} />
    </section>
  );
}
