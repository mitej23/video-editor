import { ArrowCounterClockwise, CaretLeft, CaretRight, EyeSlash, Trash } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import type { View } from "../../server/projects.ts";
import type { Shot } from "../core/types.ts";
import { CARD_LIMITS, WALL, type Card, type Change } from "../core/wall.ts";
import { nameOf } from "./api.ts";
import { Slider, SettingList } from "./controls.tsx";
import { FlashPanel } from "./FlashTools.tsx";
import { Act } from "./kit.tsx";
import { X0 } from "./Track.tsx";

type Edit = (patch: Partial<Pick<Shot, "wall" | "wallSet" | "wallOwn">>) => void;
const percent = (x: number) => `${Math.round(x * 100)}%`;

/** Everything about a wall of pictures: its settings, its pictures, and any single card. */
export function WallPanel({ p, s, cards, card, onCard, onCardChange, onGrab, onChange }: { p: View; s: Shot; cards: Card[]; card: number; onCard: (id: number) => void; onCardChange: (id: number, patch: Change | null) => void; onGrab: () => void; onChange: Edit }) {
  const run = s.wall!, own = Object.values(s.wallOwn ?? {}), hidden = own.filter((c) => c.off).length, moved = own.length - hidden, one = cards.find((c) => c.id === card), at = one ? cards.indexOf(one) : -1;
  const picture = (id: string) => p.notes[id]?.what ?? nameOf(p.clips.find((c) => c.id === id)?.file ?? "");
  if (one) {
    const mine = s.wallOwn?.[one.id], l = one.look, set = (patch: Change) => onCardChange(one.id, patch), first = !one.id;
    const slider = (label: string, hint: string, key: keyof typeof CARD_LIMITS, show: (x: number) => string) => <Slider label={label} hint={hint} min={CARD_LIMITS[key][0]} max={CARD_LIMITS[key][1]} value={l[key]} show={show(l[key])} onStart={onGrab} onChange={(x) => set({ [key]: x })} />;
    return <section aria-label="One card">
      <Act size="sm" className="-ml-2.5" onClick={() => onCard(-1)}><CaretLeft aria-hidden />The whole wall</Act>
      <div className="row shotname"><h3>Card {at + 1} of {cards.length}</h3><Act label="Card before" onClick={() => onCard(cards[(at + cards.length - 1) % cards.length].id)}><CaretLeft /></Act><Act label="Next card" onClick={() => onCard(cards[(at + 1) % cards.length].id)}><CaretRight /></Act></div>
      <p className="dim small">{first ? "The film flies into this one at the end, so it stays in the middle. Choose the picture it shows." : "Drag it on the picture, or pull a corner to resize it. The other cards stay where they are."}</p>
      <div className="flashes choose few">{run.map((x, i) => { const on = first ? !i : mine?.clip === x.clip; return <button key={i} aria-pressed={on} aria-label={picture(x.clip)} title={picture(x.clip)} onClick={() => { onGrab(); if (first) onChange({ wall: [x, ...run.filter((_, k) => k !== i)] }); else set({ clip: on ? undefined : x.clip }); }}><img src={`/files/${p.slug}/thumb/${x.clip}`} alt="" loading="lazy" /></button>; })}</div>
      {!first && <><p className="dim small">{mine?.clip ? "It keeps this picture. Click the picture again to let it change by itself." : "It changes pictures by itself. Click one to keep it."}</p>
        {slider("Left to right", "Where the card pops up", "x", percent)}{slider("Top to bottom", "Where the card pops up", "y", percent)}{slider("Size", "How wide it is when it pops up", "w", percent)}
        {slider("Distance", "Near cards rush past sooner, far ones stay longer", "far", (x) => (x < 0.9 ? "Near" : x > 1.15 ? "Far" : "Middle"))}{slider("Turned", "Turns the card to the left or right", "turn", (x) => `${Math.round(x)}°`)}
        <Slider label="Appears" hint="When it pops up, counted from the start of the shot. You can also drag it in the timeline." min={0} max={s.seconds * 0.9} step={1 / 30} value={l.at} show={`at ${l.at.toFixed(1)} s`} onStart={onGrab} onChange={(x) => set({ at: x })} />
        <div className="acts"><Act disabled={!mine} tip="Puts this card back where the effect had it" onClick={() => { onGrab(); onCardChange(one.id, null); }}><ArrowCounterClockwise aria-hidden />Reset card</Act><Act tip="Takes this card off the wall. You can bring it back." keys="Delete" onClick={() => { onGrab(); set({ off: true }); }}><EyeSlash aria-hidden />Hide card</Act></div></>}
    </section>;
  }
  return <section aria-label="Wall of pictures">
    <FlashPanel p={p} s={{ run, seconds: s.seconds }} wall music="" onGrab={onGrab} onChange={(x) => x.run && onChange({ wall: x.run })} />
    <p className="dim small">Click a card on the picture or in the timeline to change only that one.</p>
    <SettingList all={WALL} set={s.wallSet} seconds={s.seconds} onGrab={onGrab} onChange={(wallSet) => onChange({ wallSet })} />
    <div className="acts" style={{ display: "flex", flexWrap: "wrap" }}>{own.length > 0 && <Act tip="Puts every card back where the effect had it" onClick={() => { onGrab(); onChange({ wallOwn: undefined }); }}><ArrowCounterClockwise aria-hidden />Reset {moved > 0 && `${moved} changed`}{moved > 0 && hidden > 0 && ", "}{hidden > 0 && `${hidden} hidden`} {own.length === 1 ? "card" : "cards"}</Act>}
      <Act onClick={() => { onGrab(); onChange({ wall: undefined, wallSet: undefined, wallOwn: undefined }); }}><Trash aria-hidden />Remove the wall</Act></div>
  </section>;
}

const TILE = 22;
/** The opened wall in the timeline: each card at the moment it pops up. */
export function WallLane({ p, s, cards, from, card, pps, onCard, onCardChange, onGrab }: { p: View; s: Shot; cards: Card[]; from: number; card: number; pps: number; onCard: (id: number) => void; onCardChange: (id: number, patch: Change) => void; onGrab: () => void }) {
  const drag = useRef<{ id: number; x: number; at: number; moved: boolean } | null>(null), [held, setHeld] = useState<Record<number, number> | null>(null);
  const ends: number[] = [], rows: Record<number, number> = {};
  for (const c of cards.toSorted((a, b) => a.look.at - b.look.at)) { const x = c.look.at * pps; let r = ends.findIndex((e) => e <= x); if (r < 0) r = ends.length; ends[r] = x + TILE + 2; rows[c.id] = r; }
  const row = held ?? rows, high = Math.max(...Object.values(row)) + 1; // rows hold still while a card is dragged
  return <div className="lane cards" role="group" aria-label="Cards of the wall" style={{ height: high * (TILE + 3) + 5 }}><em>Cards</em>{cards.map((c) => <button key={c.id} aria-pressed={c.id === card} data-own={!!s.wallOwn?.[c.id]} aria-label={`Card appearing at ${c.look.at.toFixed(1)} seconds`} title={c.id ? "Click to change this card. Drag to change when it pops up." : "The film flies into this one"}
    style={{ left: X0 + (from + c.look.at) * pps, top: (row[c.id] ?? 0) * (TILE + 3) + 3, width: TILE, height: TILE }}
    onPointerDown={(e) => { if (!e.isPrimary || e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { id: c.id, x: e.clientX, at: c.look.at, moved: false }; }}
    onPointerMove={(e) => { const d = drag.current; if (!d || !d.id) return; if (!d.moved) { if (Math.abs(e.clientX - d.x) < 4) return; d.moved = true; setHeld(rows); onGrab(); } onCardChange(d.id, { at: Math.max(0, Math.min(s.seconds * 0.9, d.at + (e.clientX - d.x) / pps)) }); }}
    onPointerUp={() => { drag.current = null; setHeld(null); }} onPointerCancel={() => { drag.current = null; setHeld(null); }} onClick={() => onCard(c.id)}><img src={`/files/${p.slug}/thumb/${s.wall![c.shows[0].i].clip}`} alt="" draggable={false} /></button>)}</div>;
}
