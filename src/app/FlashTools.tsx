import { CaretLeft, CaretRight, MusicNote, Plus, Shuffle, Trash } from "@phosphor-icons/react";
import { useState } from "react";
import type { View } from "../../server/projects.ts";
import { flashes, pickFlashes } from "../core/plan.ts";
import type { Piece, Shot } from "../core/types.ts";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { nameOf } from "./api.ts";
import { Slider } from "./controls.tsx";
import { Act } from "./kit.tsx";

/** The pictures of a flash sequence and how fast they pass. */
export function FlashPanel({ p, s, music, wall, onGrab, onChange }: { p: View; s: Pick<Shot, "run" | "each" | "seconds">; music: string; wall?: boolean; onGrab: () => void; onChange: (x: { run?: Piece[]; each?: number }) => void }) {
  const [at, setAt] = useState(-1), [seed, setSeed] = useState(1), run = s.run!, each = s.each ?? 1, shown = wall ? run.length : flashes(s).length, clip = (id: string) => p.clips.find((c) => c.id === id), one = run[at], beat = p.songs.find((x) => x.file === music)?.bpm;
  const step = (next: Piece[]) => { onGrab(); onChange({ run: next }); }, set = (patch: Partial<Piece>) => onChange({ run: run.map((x, i) => (i === at ? { ...x, ...patch } : x)) });
  const move = (by: number) => { const next = [...run], [x] = next.splice(at, 1); next.splice(at + by, 0, x); step(next); setAt(at + by); };
  const missing = shown - run.length, c = one && clip(one.clip);
  // The nearest pace that divides the beat evenly.
  const onBeat = beat ? [1, 2, 3, 4, 6, 8].map((k) => 60 / beat / k).filter((x) => x >= 2 / 30).reduce((a, b) => (Math.abs(b - each) < Math.abs(a - each) ? b : a)) : 0;
  return <>
    <h3>{wall ? "Wall of pictures" : "Flash sequence"}</h3>
    {!wall && <Slider label="Each picture lasts" hint="Shorter is faster" min={2 / 30} max={1} step={1 / 30} value={each} show={`${each.toFixed(2)} s`} onStart={onGrab} onChange={(x) => onChange({ each: x })} />}
    {!wall && onBeat > 0 && <Act size="sm" className="-ml-2.5" disabled={Math.abs(onBeat - each) < 1e-4} onClick={() => { onGrab(); onChange({ each: onBeat }); }}><MusicNote aria-hidden />Match the song's beat</Act>}
    <p className="dim small">{wall ? `${run.length} pictures over this shot. The film flies into the first one at the end.` : missing > 0 ? `${shown} flashes from ${run.length} pictures, so some come round again.` : missing < 0 ? `Only the first ${shown} of ${run.length} pictures fit. Make it longer or faster to see the rest.` : `${shown} pictures, each shown once.`}</p>
    <ol className="flashes">{run.map((x, i) => <li key={i}><button aria-pressed={i === at} data-out={i >= shown} aria-label={`Picture ${i + 1}: ${p.notes[x.clip]?.what ?? nameOf(clip(x.clip)?.file ?? "")}`} onClick={() => setAt(i === at ? -1 : i)}><img src={`/files/${p.slug}/thumb/${x.clip}`} alt="" loading="lazy" /></button></li>)}
      <li><Popover><PopoverTrigger asChild><Act label="Add a picture" variant="secondary" className="h-full w-full"><Plus /></Act></PopoverTrigger><PopoverContent align="end" className="w-80 p-3"><PopoverTitle className="mb-2">Add a picture</PopoverTitle>
        <div className="flashes choose">{p.clips.map((x) => <button key={x.id} aria-label={p.notes[x.id]?.what ?? nameOf(x.file)} title={p.notes[x.id]?.what} onClick={() => step([...run, { clip: x.id, start: p.notes[x.id]?.moments[0]?.start ?? 0, focusX: 0.5, focusY: 0.5 }])}><img src={`/files/${p.slug}/thumb/${x.id}`} alt="" loading="lazy" /></button>)}</div></PopoverContent></Popover></li></ol>
    {one && c ? <div className="oneflash">
      <div className="row shotname"><h3>Picture {at + 1}</h3><Act label="Earlier" disabled={!at} onClick={() => move(-1)}><CaretLeft /></Act><Act label="Later" disabled={at === run.length - 1} onClick={() => move(1)}><CaretRight /></Act><Act label="Remove this picture" disabled={run.length < 2} onClick={() => { step(run.filter((_, i) => i !== at)); setAt(-1); }}><Trash /></Act></div>
      {c.kind === "video" && <Slider label="Part of the clip" hint="Which moment flashes past" min={0} max={Math.max(0.1, c.seconds - 0.4)} value={one.start} show={`from ${one.start.toFixed(1)} s`} onStart={onGrab} onChange={(start) => set({ start })} />}
      <Slider label="Left to right" hint="Which part of the picture shows" min={0} max={1} rest={0.5} value={one.focusX} onStart={onGrab} onChange={(focusX) => set({ focusX })} />
      <Slider label="Top to bottom" hint="Which part of the picture shows" min={0} max={1} rest={0.5} value={one.focusY} onStart={onGrab} onChange={(focusY) => set({ focusY })} /></div>
      : <Act size="sm" className="-ml-2.5" tip="Choose different good moments from your footage" onClick={() => { step(pickFlashes(p.clips, p.notes, Math.min(80, shown), seed)); setSeed(seed + 1); }}><Shuffle aria-hidden />Choose for me again</Act>}
  </>;
}
