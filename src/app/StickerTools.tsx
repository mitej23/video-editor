import { gsap } from "gsap";
import { CopySimple, Trash } from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef, type PointerEvent, type ReactNode } from "react";
import { COLOURS, STICKERS, kindInfo, photoFile, type StickerKind } from "../core/catalogue.ts";
import { drawSticker } from "../core/stickers.ts";
import { drawLine } from "../core/voices.ts";
import type { Line, Sticker, Video } from "../core/types.ts";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Slider } from "./controls.tsx";
import { Act, Pick, Tip, Words } from "./kit.tsx";
import { useTime, type Playhead } from "./Preview.tsx";
import { X0, settle } from "./Track.tsx";
import { TurnControl, TurnHandle, turned } from "./Turn.tsx";

export type StickerRow = Sticker & { key: number };
const frame = (s: number) => Math.round(s * 30) / 30;
export const STICKER_NAMES = (Object.keys(STICKERS) as StickerKind[]).map((k) => [k, STICKERS[k].name] as const);
/** Where the preview finds a sticker's picture. The film uses the same files. */
const picture = (slug: string, s: Sticker) => { const f = photoFile(s.kind); return f ? `/stickers/${f}` : s.clip ? `/files/${slug}/sticker/${s.clip}?at=${(s.start ?? 0).toFixed(3)}${s.kind === "cutout" ? "&cut=1" : ""}` : ""; };

/** Draws a piece and keeps its motion at the playhead, as the finished film will show it. */
function usePiece(d: ReturnType<typeof drawSticker>, shown: boolean, local: number) {
  const host = useRef<HTMLDivElement>(null), line = useRef<gsap.core.Timeline | null>(null);
  useLayoutEffect(() => {
    if (!shown) return;
    host.current!.innerHTML = d.html;
    const tl = gsap.timeline({ paused: true });
    for (const w of d.tweens) tl.fromTo(w.sel, w.from, { ...w.to, duration: w.seconds, ease: w.ease, ...(w.stagger && { stagger: w.stagger }), immediateRender: w.at === 0 }, w.at);
    line.current = tl; return () => { tl.kill(); line.current = null; };
  }, [d, shown]);
  useLayoutEffect(() => { line.current?.time(Math.max(0, local)); }, [local, d, shown]);
  return host;
}

export function StickerOver({ s, slug, v, head, on, still, onPick, onGrab, onPlace, onTurn }: { onTurn: (tilt: number) => void; still?: string; s: StickerRow; slug: string; v: Video; head: Playhead; on: boolean; onPick: () => void; onGrab: () => void; onPlace: (x: number, y: number) => void }) {
  const local = useTime(head) - s.at, shown = local >= 0 && local < s.seconds, host = usePiece(useMemo(() => drawSticker(s, `st${s.key}`, v, still ?? picture(slug, s)), [s, v.aspect, slug, still]), shown, local);
  const drag = useRef<{ dx: number; dy: number; moved: boolean } | null>(null);
  const place = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.parentElement!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const; };
  if (!shown) return null;
  return <><div ref={host} className="overstick" data-on={on} style={{ zIndex: 40 }}
    onPointerDown={(e) => { if (!e.isPrimary || !(e.target as HTMLElement).closest(".sk")) return; e.currentTarget.setPointerCapture(e.pointerId); head.set(head.t, false); const [x, y] = place(e); drag.current = { dx: s.x - x, dy: s.y - y, moved: false }; onPick(); }}
    onPointerMove={(e) => { const d = drag.current; if (!d || !e.isPrimary) return; const [x, y] = place(e), to = (n: number) => Math.min(1, Math.max(0, n)), nx = to(x + d.dx), ny = to(y + d.dy);
      if (!d.moved) { if (Math.hypot(nx - s.x, ny - s.y) < 0.008) return; d.moved = true; onGrab(); } onPlace(nx, ny); }}
    onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
    {on && s.kind !== "cloth" && <TurnHandle host={host} x={s.x} y={s.y} tilt={turned(s.tilt)} onGrab={onGrab} onTurn={onTurn} />}</>;
}

/** The word being spoken. */
export function SayOver({ l, i, head }: { l: Line; i: number; head: Playhead }) {
  const local = useTime(head) - l.at, shown = !!l.file && local >= 0 && local < l.seconds + 0.12, host = usePiece(useMemo(() => drawLine(l, `say${i}`), [l, i]), shown, local);
  return shown ? <div ref={host} className="overstick" style={{ zIndex: 42 }} /> : null;
}

export function StickerLane({ stickers, picked, pps, total, spots, head, onPick, onGrab, onChange }: { stickers: StickerRow[]; picked: number; pps: number; total: number; spots: number[]; head: Playhead; onPick: (s: StickerRow) => void; onGrab: () => void; onChange: (key: number, patch: Partial<Sticker>) => void }) {
  const drag = useRef<{ kind: "move" | "left" | "right"; x: number; from: StickerRow; moved: boolean } | null>(null), rows: number[] = [], row = new Map<number, number>();
  for (const s of stickers.toSorted((a, b) => a.at - b.at)) { let r = rows.findIndex((end) => end <= s.at + 1e-3); if (r < 0) r = rows.length; rows[r] = s.at + s.seconds; row.set(s.key, r); }
  const by = (s: StickerRow, kind: "move" | "left" | "right") => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => { if (!e.isPrimary || e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { kind, x: e.clientX, from: s, moved: false }; },
    onPointerMove: (e: PointerEvent<HTMLElement>) => { const d = drag.current; if (!d || !e.isPrimary) return; e.stopPropagation(); if (!d.moved) { if (Math.abs(e.clientX - d.x) < 4) return; d.moved = true; head.set(head.t, false); onGrab(); }
      const f = d.from, end = f.at + f.seconds, edge = d.kind === "right" ? end : f.at, to = settle(edge + (e.clientX - d.x) / pps, [...spots, head.t], pps);
      if (d.kind === "move") onChange(f.key, { at: frame(Math.max(0, Math.min(total - f.seconds, to))) }); else if (d.kind === "right") onChange(f.key, { seconds: frame(Math.max(0.3, Math.min(total, to) - f.at)) }); else { const at = frame(Math.max(0, Math.min(end - 0.3, to))); onChange(f.key, { at, seconds: frame(end - at) }); } },
    onPointerUp: (e: PointerEvent<HTMLElement>) => { if (!drag.current) return; e.stopPropagation(); if (!drag.current.moved || kind === "move") onPick(s); drag.current = null; }, onPointerCancel: () => { drag.current = null; } });
  return <div className="textlane" style={{ height: Math.max(1, rows.length) * 28 + 4 }}>{stickers.map((s) => <div key={s.key} className="textbox" data-on={s.key === picked} style={{ left: X0 + s.at * pps, width: Math.max(14, s.seconds * pps - 2), top: row.get(s.key)! * 28 + 2 }}>
    <button aria-pressed={s.key === picked} aria-label={`Sticker: ${STICKERS[s.kind].name}`} {...by(s, "move")} onClick={(e) => { if (!e.detail) onPick(s); }}>{STICKERS[s.kind].name}</button>
    {s.key === picked && <><b className="left" {...by(s, "left")} /><b className="right" {...by(s, "right")} /></>}</div>)}</div>;
}

export function StickerPanel({ s, total, length, onGrab, onChange, onCopy, onRemove, onStep, amount }: { s: StickerRow; total: number; length: number; onGrab: () => void; onChange: (patch: Partial<Sticker>) => void; onCopy: () => void; onRemove: () => void; onStep: () => void;
  amount: (label: string, hint: string, value: number, min: number, max: number, show: string, on: (x: number) => void) => ReactNode }) {
  const k = kindInfo(s.kind), cloth = s.kind === "cloth", same = (o: StickerKind) => !!kindInfo(o).clip === !!k.clip;
  return <>
    <h3>Sticker</h3>
    <Pick label="Kind" value={s.kind} options={STICKER_NAMES.filter(([x]) => same(x))} onChange={(kind) => { onGrab(); onChange({ kind, words: kindInfo(kind).words ?? "" }); }} />
    {k.words !== undefined && <Words label="Words" maxLength={40} value={s.words} placeholder="Nothing" onFocus={onGrab} onChange={(e) => onChange({ words: e.target.value })} />}
    {k.clip && length > 0.2 && amount("Moment of the clip", s.kind === "cutout" ? "Choose one where a single thing stands out" : "Which picture is printed", s.start ?? 0, 0, length - 0.1, `${(s.start ?? 0).toFixed(1)} s`, (start) => onChange({ start }))}
    {(s.kind === "arrow" || s.kind === "heart") && <div className="my-2.5 flex items-start justify-between gap-6 text-sm"><span className="pt-1.5">Colour</span><ToggleGroup type="single" spacing={1.5} className="flex-wrap justify-end" aria-label="Colour" value={s.colour} onValueChange={(c) => { if (c) { onGrab(); onChange({ colour: c as keyof typeof COLOURS }); } }}>{Object.entries(COLOURS).map(([c, x]) => <Tip key={c} text={c[0].toUpperCase() + c.slice(1)}><ToggleGroupItem value={c} aria-label={c} className="swatch aria-checked:ring-2 aria-checked:ring-foreground aria-checked:ring-offset-2 aria-checked:ring-offset-background" style={{ background: x }} /></Tip>)}</ToggleGroup></div>}
    {!cloth && <><Slider label="Size" hint="How wide it is" min={0.06} max={1.2} rest={0.25} value={s.size} onStart={onGrab} onChange={(size) => onChange({ size })} />
      <TurnControl key={s.key} tilt={turned(s.tilt)} onGrab={onGrab} onTurn={(tilt) => onChange({ tilt })} /></>}
    {amount("Appears at", "When it comes in", s.at, 0, Math.max(0.1, total - s.seconds), `${s.at.toFixed(1)} s`, (at) => onChange({ at: frame(at) }))}
    {amount("Stays for", "How long it is on screen", s.seconds, 0.3, Math.max(0.4, total - s.at), `${s.seconds.toFixed(1)} s`, (seconds) => onChange({ seconds: frame(seconds) }))}
    <Act variant="secondary" className="w-full" onClick={onStep}>Bring to the front</Act>
    <div className="acts"><Act onClick={onCopy} tip="Make a copy" keys="⌘D"><CopySimple aria-hidden />Duplicate</Act><Act onClick={onRemove} tip="Remove this sticker" keys="Delete"><Trash aria-hidden />Remove</Act></div>
  </>;
}
