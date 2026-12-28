import { gsap } from "gsap";
import { CopySimple, Trash } from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { COLOURS, TEXTS, type TextKind } from "../core/catalogue.ts";
import { typeOf } from "../core/compose.ts";
import { drawText } from "../core/overlay.ts";
import type { Text, Video } from "../core/types.ts";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Slider } from "./controls.tsx";
import { Act, Option, Pick, Tip, Words } from "./kit.tsx";
import { useTime, type Playhead } from "./Preview.tsx";
import { X0, settle } from "./Track.tsx";
import { TurnControl, TurnHandle } from "./Turn.tsx";

export type TextRow = Text & { key: number };
const frame = (s: number) => Math.round(s * 30) / 30;
export const SAMPLES: Record<TextKind, string> = { plain: "Your words here", pill: "Day one", words: "And then it rained", type: "7:18 am, still no fish", marker: "Worth the climb", underline: "The quiet side", circle: "Here", script: "Krabi", bubble: "what we did in", place: "Krabi", scramble: "Somewhere", message: "you have to see this" };

/** One text on the picture. It is drawn and moved by the same code as the finished film. */
export function Overlay({ t, v, head, on, onPick, onGrab, onPlace, onTurn }: { onTurn: (tilt: number) => void; t: TextRow; v: Video; head: Playhead; on: boolean; onPick: () => void; onGrab: () => void; onPlace: (x: number, y: number) => void }) {
  const time = useTime(head), host = useRef<HTMLDivElement>(null), line = useRef<gsap.core.Timeline | null>(null), local = time - t.start;
  const shown = local >= 0 && local < t.seconds;
  const { html, tweens } = useMemo(() => drawText(t, `ov${t.key}`, v, typeOf(v)), [t, v.aspect, v.style, v.shots]);
  useLayoutEffect(() => {
    if (!shown) return;
    host.current!.innerHTML = html;
    const tl = gsap.timeline({ paused: true });
    for (const w of tweens) tl.fromTo(w.sel, w.from, { ...w.to, duration: w.seconds, ease: w.ease, ...(w.stagger && { stagger: w.stagger }) }, w.at);
    line.current = tl;
    return () => { tl.kill(); line.current = null; };
  }, [html, shown]);
  useLayoutEffect(() => { line.current?.time(Math.max(0, local)); }, [local, html, shown]);
  const drag = useRef<{ dx: number; dy: number; moved: boolean } | null>(null);
  const place = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.parentElement!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const; };
  if (!shown) return null;
  return <><div ref={host} className="overtext" data-on={on} title="Drag to move"
    onPointerDown={(e) => { if (!e.isPrimary || !(e.target as HTMLElement).closest(".tx")) return; e.currentTarget.setPointerCapture(e.pointerId); head.set(head.t, false); const [x, y] = place(e); drag.current = { dx: t.x - x, dy: t.y - y, moved: false }; onPick(); }}
    onPointerMove={(e) => { const d = drag.current; if (!d || !e.isPrimary) return; const [x, y] = place(e), nx = Math.min(0.95, Math.max(0.05, x + d.dx)), ny = Math.min(0.95, Math.max(0.05, y + d.dy));
      if (!d.moved) { if (Math.hypot(nx - t.x, ny - t.y) < 0.008) return; d.moved = true; onGrab(); }
      onPlace(Math.abs(nx - 0.5) < 0.015 ? 0.5 : nx, ny); }} // settles in the middle
    onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
    {on && <TurnHandle host={host} x={t.x} y={t.y} tilt={t.tilt ?? 0} onGrab={onGrab} onTurn={onTurn} />}</>;
}

/** The text lane above the shots. */
export function TextLane({ texts, picked, pps, total, spots, head, onPick, onGrab, onChange }: { texts: TextRow[]; picked: number; pps: number; total: number; spots: number[]; head: Playhead; onPick: (t: TextRow) => void; onGrab: () => void; onChange: (key: number, patch: Partial<Text>) => void }) {
  const drag = useRef<{ kind: "move" | "left" | "right"; x: number; from: TextRow; moved: boolean } | null>(null);
  const rows: number[] = [], row = new Map<number, number>(); // texts at the same moment stack up
  for (const t of texts.toSorted((a, b) => a.start - b.start)) { let r = rows.findIndex((end) => end <= t.start + 1e-3); if (r < 0) r = rows.length; rows[r] = t.start + t.seconds; row.set(t.key, r); }
  const grab = (kind: "move" | "left" | "right", t: TextRow) => (e: PointerEvent<HTMLElement>) => { if (!e.isPrimary || e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { kind, x: e.clientX, from: t, moved: false }; };
  const pull = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current; if (!d || !e.isPrimary) return;
    e.stopPropagation();
    const f = d.from, all = [...spots, head.t], raw = (e.clientX - d.x) / pps, edge = d.kind === "right" ? f.start + f.seconds : f.start, dx = settle(edge + raw, all, pps) - edge;
    if (!d.moved) { if (Math.abs(e.clientX - d.x) < 4) return; d.moved = true; head.set(head.t, false); onGrab(); }
    if (d.kind === "move") onChange(f.key, { start: frame(Math.max(0, Math.min(total - f.seconds, f.start + dx))) });
    else if (d.kind === "right") onChange(f.key, { seconds: frame(Math.max(0.5, Math.min(total - f.start, f.seconds + dx))) });
    else { const start = frame(Math.max(0, Math.min(f.start + f.seconds - 0.5, f.start + dx))); onChange(f.key, { start, seconds: frame(f.start + f.seconds - start) }); }
  };
  const drop = (t: TextRow) => (e: PointerEvent<HTMLElement>) => { if (!drag.current) return; e.stopPropagation(); if (!drag.current.moved || drag.current.kind === "move") onPick(t); drag.current = null; };
  const by = (t: TextRow, kind: "move" | "left" | "right") => ({ onPointerDown: grab(kind, t), onPointerMove: pull, onPointerUp: drop(t), onPointerCancel: () => { drag.current = null; } });
  return <div className="textlane" style={{ height: Math.max(1, rows.length) * 28 + 4 }}>{texts.map((t) => <div key={t.key} className="textbox" data-on={t.key === picked} style={{ left: X0 + t.start * pps, width: Math.max(14, t.seconds * pps - 2), top: row.get(t.key)! * 28 + 2 }}>
    <button aria-pressed={t.key === picked} aria-label={`Text: ${t.words}`} {...by(t, "move")} onClick={(e) => { if (!e.detail) onPick(t); }}>{t.words}</button>
    {t.key === picked && <><b className="left" {...by(t, "left")} /><b className="right" {...by(t, "right")} /></>}</div>)}</div>;
}

export function TextPanel({ t, total, onAdd, onGrab, onChange, onCopy, onRemove, amount }: { t: TextRow | undefined; total: number; onAdd: (k: TextKind) => void; onGrab: () => void; onChange: (patch: Partial<Text>) => void; onCopy: () => void; onRemove: () => void;
  amount: (label: string, hint: string, value: number, min: number, max: number, show: string, on: (x: number) => void) => React.ReactNode }) {
  const [adding, setAdding] = useState(false);
  const kinds = Object.entries(TEXTS) as [TextKind, (typeof TEXTS)[TextKind]][];
  if (!t || adding) return <>
    <p className="dim small">Choose a style. It is added at the playhead, and you can drag it anywhere on the picture.</p>
    <div className="kinds">{kinds.map(([k, e]) => <Option key={k} title={e.name} text={e.use} onClick={() => { setAdding(false); onAdd(k); }} />)}</div>
    {t && <Act onClick={() => setAdding(false)}>Back to the selected text</Act>}</>;
  return <>
    <Act variant="secondary" className="w-full" onClick={() => setAdding(true)}>Add another text</Act>
    <Field className="my-2.5 gap-1.5"><FieldLabel htmlFor="words" className="font-normal">Words</FieldLabel><Textarea id="words" rows={2} maxLength={90} value={t.words} onFocus={onGrab} onChange={(e) => onChange({ words: e.target.value })} /></Field>
    {t.kind === "scramble" && <Words label="Tiny line above" maxLength={60} value={t.above ?? ""} placeholder="Nothing" onFocus={onGrab} onChange={(e) => onChange({ above: e.target.value })} />}
    {(t.kind === "place" || t.kind === "scramble") && <Words label={t.kind === "scramble" ? "Tiny line below" : "Small line below"} maxLength={60} value={t.detail} placeholder="Nothing" onFocus={onGrab} onChange={(e) => onChange({ detail: e.target.value })} />}
    <Pick label="Style" value={t.kind} options={kinds.map(([k, e]) => [k, e.name] as const)} onChange={(kind) => { onGrab(); onChange({ kind }); }} />
    <div className="my-2.5 flex items-start justify-between gap-6 text-sm"><span className="pt-1.5">Colour</span><ToggleGroup type="single" spacing={1.5} className="flex-wrap justify-end" aria-label="Colour" value={t.colour} onValueChange={(k) => { if (k) { onGrab(); onChange({ colour: k as keyof typeof COLOURS }); } }}>{Object.entries(COLOURS).map(([k, c]) => <Tip key={k} text={k[0].toUpperCase() + k.slice(1)}><ToggleGroupItem value={k} aria-label={k} className="swatch aria-checked:ring-2 aria-checked:ring-foreground aria-checked:ring-offset-2 aria-checked:ring-offset-background" style={{ background: c }} /></Tip>)}</ToggleGroup></div>
    <Slider label="Size" hint="How big the words are" min={0.5} max={t.kind === "script" ? 4 : 2.5} rest={1} value={t.size} onStart={onGrab} onChange={(size) => onChange({ size })} />
    <TurnControl key={t.key} tilt={t.tilt ?? 0} onGrab={onGrab} onTurn={(tilt) => onChange({ tilt: tilt || undefined })} />
    {amount("Appears at", "When the words come in", t.start, 0, Math.max(0.1, total - t.seconds), `${t.start.toFixed(1)} s`, (start) => onChange({ start: frame(start) }))}
    {amount("Stays for", "How long the words are on screen", t.seconds, 0.5, Math.max(0.6, Math.min(20, total - t.start)), `${t.seconds.toFixed(1)} s`, (seconds) => onChange({ seconds: frame(seconds) }))}
    <Slider label="Left to right" hint="You can also drag the words on the picture" min={0.05} max={0.95} rest={0.5} value={t.x} onStart={onGrab} onChange={(x) => onChange({ x })} />
    <Slider label="Top to bottom" hint="Apps cover the bottom of vertical video with buttons" min={0.05} max={0.95} rest={0.5} value={t.y} onStart={onGrab} onChange={(y) => onChange({ y })} />
    <div className="acts"><Act onClick={onCopy} tip="Make a copy" keys="⌘D"><CopySimple aria-hidden />Duplicate</Act><Act onClick={onRemove} tip="Remove this text" keys="Delete"><Trash aria-hidden />Remove</Act></div>
  </>;
}
