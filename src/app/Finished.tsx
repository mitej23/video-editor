import { FilmSlate, FolderOpen, Palette, Scissors, SquareSplitHorizontal, Trash } from "@phosphor-icons/react";
import { useState } from "react";
import type { View } from "../../server/projects.ts";
import { explain } from "../core/explain.ts";
import type { Made } from "../core/types.ts";
import { Button } from "@/components/ui/button";
import { clock } from "./api.ts";
import { Act, Choice, Confirm, Menu, Nothing } from "./kit.tsx";
import { References } from "./References.tsx";
import { SyncPlayer, type Source } from "./SyncPlayer.tsx";

const GROUPS = [["film", "Films"], ["clip", "Graded clips"], ["earlier", "From earlier plans"]] as const;
const ORIGINAL = "original";
const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
const when = (t: number) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Every version of one video, newest first. */
export type Stack = { key: string; name: string; group: Made["group"]; items: Made[] };
export function stacksOf(finished: Made[]): Stack[] {
  const by = Map.groupBy(finished, (m) => m.of ?? m.id);
  return [...by].map(([key, list]) => {
    const items = list.toSorted((a, b) => (b.n ?? 1) - (a.n ?? 1));
    return { key, items, name: items[0].name.replace(/ graded( v\d+)?( \(\d+\))?$/, ""), group: items.find((m) => m.group !== "earlier")?.group ?? "earlier" };
  });
}

/** Only what the app made. Footage never appears here. */
export function Finished({ p, id, send }: { p: View; id: string; send: (url: string, body?: unknown) => Promise<boolean> }) {
  const stacks = stacksOf(p.finished);
  const stack = stacks.find((s) => s.items.some((m) => m.id === id)) ?? stacks[0];
  if (!stack) return <Nothing icon={<FilmSlate aria-hidden />} title="Nothing finished yet">Films you make and clips you save from Colour appear here, apart from your footage.</Nothing>;
  return (
    <>
      <Versions key={stack.key} p={p} stack={stack} id={id} send={send} />
      {GROUPS.map(([group, label]) => {
        const list = stacks.filter((s) => s.group === group);
        return list.length > 0 && <section key={group}><h2>{label}</h2>
          <ul className="made">{list.map((s) => { const m = s.items[0]; return <li key={s.key}><a href={`#/${p.slug}/finished/${m.id}`} aria-current={s === stack ? "true" : undefined}>
            <span><img src={`/files/${p.slug}/poster/${m.id}`} alt="" loading="lazy" />{m.seconds > 0 && <small>{clock(m.seconds)}</small>}</span>
            <strong>{s.name}</strong>{s.items.length > 1 && <em>{s.items.length} versions</em>}</a></li>; })}</ul></section>;
      })}
    </>
  );
}

function Versions({ p, stack, id, send }: { p: View; stack: Stack; id: string; send: (url: string, body?: unknown) => Promise<boolean> }) {
  const source = p.clips.find((c) => c.id === stack.key); // graded clips can be compared with what was shot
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
  const show = (key: string) => { setSure(""); setOriginal(key === ORIGINAL); if (key !== ORIGINAL) location.replace(`#/${p.slug}/finished/${key}`); };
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
  const lost = film && open.video && !same(film, open.video) && !items.some((m) => same(m.video, film));
  const reopen = async () => { setSure(""); if (!open.video || same(film, open.video) || await send("/edit", { id: film!.id, video: open.video, from: open.id })) location.hash = `/${p.slug}/edit/${film!.id}`; };
  const current = source && p.grades[source.id]?.grade, unsaved = current && !items.some((m) => same(m.grade, current));
  const reuse = async () => { setSure(""); if (await send("/grade", { id: source!.id, grade: open.grade })) location.hash = `/${p.slug}/colour/${source!.id}`; };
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
        {main.key !== ORIGINAL && <>{film && (open.video || open === newest) && <Act variant="default" onClick={() => (lost ? setSure("film") : reopen())} tip="Change this version's shots, text, sound and colour"><Scissors aria-hidden />Open in editor</Act>}
          {source && open.grade && <Act variant="default" onClick={() => (unsaved ? setSure("colours") : reuse())} tip="Open this version's colours to make another one"><Palette aria-hidden />Edit from this version</Act>}
          <Button variant="secondary" onClick={() => send("/reveal", { made: open.id })}><FolderOpen aria-hidden />Show in Finder</Button>
          <Act label={`Move ${label(open).toLowerCase()} to Trash`} disabled={!!p.work} onClick={() => setSure("trash")}><Trash /></Act></>}
      </div>}
      {!two && main.key !== ORIGINAL && open.of && open.group !== "clip" && <section className="modelled"><h3>References</h3><References key={open.id} p={p} ids={open.refs ?? []} to={{ made: open.id }} version={label(open).toLowerCase()} send={send} /></section>}
      <Confirm open={sure === "trash"} destructive title={`Move ${label(open).toLowerCase()} to Trash?`} text="You can put it back from the Trash in Finder. Other versions and your footage stay as they are." yes="Move to Trash" onYes={() => { setSure(""); send("/trash", { id: open.id }); }} onClose={() => setSure("")} />
      <Confirm open={sure === "film"} title="Replace what is in the editor?" text="The editor has changes you have not made into a version. Opening this version replaces them." yes="Replace" onYes={reopen} onClose={() => setSure("")} />
      <Confirm open={sure === "colours"} title="Replace this clip's colours?" text="Its current colours are not saved as a version. Opening this version replaces them." yes="Replace" onYes={reuse} onClose={() => setSure("")} />
    </section>
  );
}
