import { ArrowsHorizontal, CaretDown, CaretUp, CornersOut, MusicNote, Pause, Play, Repeat, SkipBack, SkipForward, SpeakerHigh, SpeakerSlash } from "@phosphor-icons/react";
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type PointerEvent, type ReactNode } from "react";
import type { View } from "../../server/projects.ts";
import { TRACKS } from "../core/catalogue.ts";
import { FPS, MIN_SHOT, flashes, freeTrack, layout, lengthOf } from "../core/plan.ts";
import type { Clip, Layer, Shot, Video } from "../core/types.ts";
import { Slider } from "@/components/ui/slider";
import { clock, nameOf } from "./api.ts";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Act, Flip, Tip } from "./kit.tsx";
import { usePlaying, useTime, type LayerRow, type Playhead } from "./Preview.tsx";
import type { TextRow } from "./TextTools.tsx";

export type Row = Shot & { key: number };
export const X0 = 70; // the row names sit to the left of the first second
const frame = (s: number) => Math.round(s * FPS) / FPS;
const FOOTAGE = "application/x-trip-clip";
export const carry = (e: DragEvent, id: string) => { e.dataTransfer.setData(FOOTAGE, id); e.dataTransfer.effectAllowed = "copy"; };
/** Settles on a nearby cut, edge or the playhead. */
export const settle = (t: number, spots: number[], pps: number) => { const near = spots.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), Infinity); return Math.abs(near - t) * pps < 8 ? near : t; };
const LOW = 110, highest = () => Math.round(innerHeight * 0.65); // the panel closes when pulled well below its lowest height

/** Stills and loudness along one piece of a clip. */
const Film = memo(function Film({ slug, clip, start, seconds, speed, wide, tall, ready, sound, run, each }: { run?: Shot["run"]; each?: number; slug: string; clip: Clip | undefined; start: number; seconds: number; speed: number; wide: number; tall: number; ready: boolean; sound: number }) {
  if (run) { const all = flashes({ run, each, seconds }), n = Math.min(all.length, Math.max(1, Math.floor(wide / 14))); return <>{Array.from({ length: n }, (_, k) => <i key={k} style={{ backgroundImage: `url(/files/${slug}/thumb/${all[Math.floor((k / n) * all.length)].piece.clip})`, backgroundSize: "cover", backgroundPosition: "center", boxShadow: "inset -1px 0 var(--deep)" }} />)}</>; }
  if (!clip) return null;
  const tiles = Math.max(1, Math.min(40, Math.ceil(wide / (tall * 1.2)))), film = ready && clip.kind === "video", full = ((clip.seconds / speed) * wide) / seconds;
  return <>{Array.from({ length: tiles }, (_, k) => { const f = Math.max(0, Math.min(15, Math.floor(((start + ((k + 0.5) / tiles) * seconds * speed) / (clip.seconds || 1)) * 16)));
    return <i key={k} style={film ? { backgroundImage: `url(/files/${slug}/strip/${clip.id})`, backgroundSize: "1600% 100%", backgroundPosition: `${(f / 15) * 100}% 0` } : { backgroundImage: `url(/files/${slug}/thumb/${clip.id})`, backgroundSize: "cover", backgroundPosition: "center" }} />; })}
    {film && clip.audio && speed === 1 && tall >= 40 && <s data-off={!sound} style={{ backgroundImage: `url(/files/${slug}/wave/${clip.id})`, backgroundSize: `${full}px 100%`, backgroundPosition: `${(-start / clip.seconds) * full}px 0`, opacity: sound ? 0.35 + sound * 0.6 : 0.18 }} />}</>;
});

type Drag = { kind: "move" | "left" | "right"; key: number; x: number; from: Row; moved: boolean; to: number };
type Lift = { kind: "move" | "left" | "right"; x: number; y: number; from: LayerRow; moved: boolean };
export function Track({ zoom0, onZoom, v, p, clips, places, head, picked, over, ready, muted, tools, menu, lane, stuck, noises, opened, onClear, onPick, onMove, onTrim, onGrab, onToggle, onFull, onMute, onLayer, onLayerChange, onDropClip, onMusic }: {
  zoom0: number; onZoom: (zoom: number) => void; v: Omit<Video, "shots" | "texts" | "layers"> & { shots: Row[]; texts: TextRow[]; layers: LayerRow[] }; p: View; clips: Map<string, Clip>; places: ReturnType<typeof layout>; head: Playhead; picked: number; over: number; ready: Set<string>; muted: boolean; tools: ReactNode; menu: ReactNode;
  opened: ((pps: number) => ReactNode) | null; lane: (pps: number, total: number, spots: number[]) => ReactNode; noises: ((pps: number, total: number, spots: number[]) => ReactNode) | null; onClear: () => void; stuck: ((pps: number, total: number, spots: number[]) => ReactNode) | null; onPick: (i: number) => void; onMove: (from: number, to: number) => void; onTrim: (key: number, patch: Partial<Shot>) => void; onGrab: () => void; onToggle: () => void; onFull: () => void; onMute: () => void;
  onLayer: (l: LayerRow) => void; onLayerChange: (key: number, patch: Partial<Layer>) => void; onDropClip: (id: string, to: { index: number } | { at: number; track: number }) => void; onMusic: () => void }) {
  const box = useRef<HTMLDivElement>(null), main = useRef<HTMLDivElement>(null), [width, setWidth] = useState(800), [zoom, setZoom] = useState(zoom0), [drag, setDrag] = useState<Drag | null>(null), [lift, setLift] = useState<Lift | null>(null);
  const [high, setHigh] = useState(() => Number(localStorage.getItem("trip.timeline.height")) || 0), [shown, setShown] = useState(() => localStorage.getItem("trip.timeline.shown") !== "off"), [rest, setRest] = useState(70), [ghost, setGhost] = useState<{ index: number } | { at: number; track: number } | null>(null), [loop, setLoop] = useState(head.loop);
  const total = lengthOf(v.shots), playing = usePlaying(head), top = Math.max(-1, ...v.layers.map((l) => l.track)), slim = top < 2 ? 0.68 : top < 4 ? 0.48 : 0.34, count = Math.max(1, top + 1);
  // Many rows are drawn slimmer, so the main row stays in view. A panel with a chosen height shares it between the rows, and scrolls once they are at their smallest.
  const tall = high ? Math.max(44, Math.min(150, Math.floor((high - 10 - rest - count * 4) / (1 + count * slim)))) : 74, small = Math.max(22, Math.floor(tall * slim));
  const fit = useRef(1); if (!drag) fit.current = Math.max(1, width - X0 - 20) / total; // the scale holds still while an edge is dragged
  const max = Math.max(2, 260 / fit.current), scale = Math.min(zoom, max), pps = fit.current * scale;
  useEffect(() => { const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width)); o.observe(box.current!); return () => o.disconnect(); }, []);
  useEffect(() => { onZoom(zoom); }, [zoom]);
  useEffect(() => { localStorage.setItem("trip.timeline.height", String(high)); localStorage.setItem("trip.timeline.shown", shown ? "on" : "off"); }, [high, shown]);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.ctrlKey && !e.metaKey && !e.altKey && (e.code === "Backquote" || e.key === "`" || e.key === "~")) { e.preventDefault(); setShown((x) => !x); } }; addEventListener("keydown", key); return () => removeEventListener("keydown", key); }, []);
  // Dragging the top edge works like a terminal panel: any height, closed when pulled to the bottom, and open again when pulled up.
  const edgeDrag = useRef<{ y: number; from: number; high: number } | null>(null);
  const size = (h: number, keep = high) => { if (h < LOW - 40) { setShown(false); setHigh(keep); } else { setShown(true); setHigh(Math.max(LOW, Math.min(highest(), Math.round(h)))); } };
  const tallNow = () => (shown ? box.current!.offsetHeight : 0);

  // Zooming keeps one moment still: the one under the pointer, or the playhead.
  const hold = useRef<{ t: number; px: number } | null>(null);
  const zoomTo = (z: number, clientX?: number) => {
    const b = box.current!, px = clientX === undefined ? X0 + head.t * pps - b.scrollLeft : clientX - b.getBoundingClientRect().left, seen = px > X0 && px < b.clientWidth;
    hold.current ??= { t: Math.max(0, ((clientX === undefined ? X0 + head.t * pps : px + b.scrollLeft) - X0) / pps), px: seen ? px : b.clientWidth / 2 };
    setZoom(Math.max(1, Math.min(max, z)));
  };
  useLayoutEffect(() => { const a = hold.current; hold.current = null; if (a) box.current!.scrollLeft = X0 + a.t * pps - a.px; }, [pps]);
  const wheel = useRef((_: WheelEvent) => {});
  wheel.current = (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomTo(scale * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.004)), e.clientX); };
  useEffect(() => { const b = box.current!, go = (e: WheelEvent) => wheel.current(e); b.addEventListener("wheel", go, { passive: false }); return () => b.removeEventListener("wheel", go); }, []);

  const show = (x: number) => { const b = box.current!; if (x < b.scrollLeft + X0 || x > b.scrollLeft + b.clientWidth - 60) b.scrollLeft = Math.max(0, x - b.clientWidth * 0.25); };
  useEffect(() => head.subscribe(() => { if (head.playing && scale > 1) show(X0 + head.t * pps); }), [head, pps, scale]);
  useEffect(() => { const i = v.shots.findIndex((s) => s.key === picked); if (i >= 0 && !drag) show(X0 + places[i].start * pps + 10); }, [picked]);

  const timeAt = (clientX: number) => { const b = box.current!; return Math.max(0, Math.min(total - 1 / 30, (clientX - b.getBoundingClientRect().left + b.scrollLeft - X0) / pps)); };
  const grab = (kind: Drag["kind"], s: Row, i: number) => (e: PointerEvent<HTMLElement>) => { if (!e.isPrimary || e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); head.set(head.t, false); if (kind !== "move") { onPick(i); onGrab(); } setDrag({ kind, key: s.key, x: e.clientX, from: s, moved: false, to: i }); };
  const pull = (e: PointerEvent<HTMLElement>) => {
    if (!drag || !e.isPrimary) return;
    e.stopPropagation();
    const dx = e.clientX - drag.x, s = drag.from, i = v.shots.findIndex((x) => x.key === drag.key), c = clips.get(s.clip);
    if (drag.kind === "move") {
      if (!drag.moved && Math.abs(dx) < 6) return;
      const t = timeAt(e.clientX), to = places.filter((x, j) => j !== i && t > x.start + x.seconds / 2).length;
      return setDrag({ ...drag, moved: true, to });
    }
    const next = trim(s, c, drag.kind, dx / pps);
    onTrim(s.key, next); head.set(drag.kind === "right" ? places[i].start + next.seconds - 1 / 30 : places[i].start + places[i].overlap + 0.001, false);
  };
  const drop = (i: number) => (e: PointerEvent<HTMLElement>) => { if (!drag) return; e.stopPropagation(); if (drag.kind === "move") { if (drag.moved) onMove(i, drag.to); else onPick(i); } setDrag(null); };

  // Layers move freely in time, and up and down between rows.
  const cuts = [0, total, ...places.map((x) => x.start)], spotsFor = (key: number) => [...cuts, head.t, ...v.layers.filter((l) => l.key !== key).flatMap((l) => [l.at, l.at + l.seconds])];
  const hoist = (kind: Lift["kind"], l: LayerRow) => (e: PointerEvent<HTMLElement>) => { if (!e.isPrimary || e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); head.set(head.t, false); setLift({ kind, x: e.clientX, y: e.clientY, from: l, moved: false }); };
  const carryOn = (e: PointerEvent<HTMLElement>) => {
    if (!lift || !e.isPrimary) return;
    e.stopPropagation();
    const f = lift.from, dx = e.clientX - lift.x, dy = e.clientY - lift.y, spots = spotsFor(f.key);
    if (!lift.moved) { if (Math.hypot(dx, dy) < 5) return; onGrab(); setLift({ ...lift, moved: true }); }
    if (lift.kind === "move") {
      let at = f.at + dx / pps; const a = settle(at, spots, pps), b = settle(at + f.seconds, spots, pps); at = a !== at ? a : b - f.seconds;
      return onLayerChange(f.key, { at: frame(Math.max(0, Math.min(total - f.seconds, at))), track: Math.max(0, Math.min(TRACKS - 1, f.track - Math.round(dy / (small + 4)))) });
    }
    const c = clips.get(f.clip);
    if (lift.kind === "right") onLayerChange(f.key, { seconds: Math.min(frame(total - f.at), trim(f, c, "right", settle(f.at + f.seconds + dx / pps, spots, pps) - f.at - f.seconds).seconds) });
    else { const next = trim(f, c, "left", Math.max(-f.at, settle(f.at + dx / pps, spots, pps) - f.at)); onLayerChange(f.key, { ...next, at: frame(f.at + f.seconds - next.seconds) }); }
  };
  const setDown = (l: LayerRow) => (e: PointerEvent<HTMLElement>) => {
    if (!lift) return; e.stopPropagation();
    if (lift.moved) { const track = freeTrack(v.layers.filter((x) => x.key !== l.key), l.at, l.seconds, l.track); if (track < 0) onLayerChange(l.key, { at: lift.from.at, seconds: lift.from.seconds, start: lift.from.start, track: lift.from.track }); else if (track !== l.track) onLayerChange(l.key, { track }); }
    onLayer(l); setLift(null);
  };

  // Clips can be dropped from the footage: on the main row to insert, above it to put on top.
  const aim = (e: DragEvent) => {
    const t = timeAt(e.clientX), top = main.current!.getBoundingClientRect().top;
    return e.clientY >= top ? { index: places.filter((x) => t > x.start + x.seconds / 2).length } : { at: frame(settle(t, [...cuts, head.t], pps)), track: Math.max(0, Math.min(TRACKS - 1, Math.floor((top - e.clientY) / (small + 4)))) };
  };
  const from = drag?.kind === "move" && drag.moved ? v.shots.findIndex((s) => s.key === drag.key) : -1;
  const edgeAt = (i: number) => (i < places.length ? places[i].start : total);
  const edge = ghost && "index" in ghost ? edgeAt(ghost.index) : from < 0 ? null : drag!.to < from ? places[drag!.to].start : places[drag!.to].start + places[drag!.to].seconds;
  const gap = [0.5, 1, 2, 5, 10, 15, 30, 60].find((s) => s * pps >= 60) ?? 60;
  const rows = Math.min(TRACKS, Math.max(1, top + 1 + (lift?.kind === "move" && lift.moved || (ghost && "at" in ghost) ? 1 : 0)));

  // The height of everything but the main row and the layers: the ruler, texts, sounds and music.
  useLayoutEffect(() => { const r = (box.current!.firstElementChild as HTMLElement).offsetHeight - tall - rows * (small + 4); if (Math.abs(r - rest) > 1) setRest(r); });

  return <footer className="cutting" data-shown={shown} style={{ "--tall": `${tall}px`, "--small": `${small}px` } as CSSProperties}>
    <div className="sizer" role="separator" aria-orientation="horizontal" aria-label="Timeline height" aria-valuenow={shown ? high || 300 : 0} aria-valuemin={0} aria-valuemax={highest()} tabIndex={0} title="Drag to resize. Drag to the bottom or double-click to close."
      onPointerDown={(e) => { if (!e.isPrimary || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); edgeDrag.current = { y: e.clientY, from: tallNow(), high }; }} onPointerMove={(e) => { const d = edgeDrag.current; if (d && Math.abs(e.clientY - d.y) > 2) size(d.from + d.y - e.clientY, d.high); }} onPointerUp={() => { edgeDrag.current = null; }} onPointerCancel={() => { edgeDrag.current = null; }} onDoubleClick={() => setShown(!shown)}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); setShown(!shown); } if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); if (!shown) { if (e.key === "ArrowUp") setShown(true); } else if (e.key === "ArrowDown" && tallNow() <= LOW) setShown(false); else size(Math.max(LOW, tallNow() + (e.key === "ArrowUp" ? 24 : -24))); } }} />
    <div className="transport"><div><Now head={head} total={total} />{tools}</div>
      <div><Act label="Go to start" onClick={() => head.set(0)}><SkipBack /></Act><Act label={playing ? "Pause" : "Play"} keys="Space" onClick={onToggle}>{playing ? <Pause weight="fill" /> : <Play weight="fill" />}</Act><Act label="Go to end" onClick={() => head.set(total - 1 / 30, false)}><SkipForward /></Act></div>
      <div><Flip label="Loop" tip="Play again from the start at the end" on={loop} onChange={(on) => { head.loop = on; setLoop(on); }}><Repeat /></Flip><Flip label="Mute the preview" tip="Mute the preview. The finished film keeps its sound." keys="M" on={muted} onChange={onMute}>{muted ? <SpeakerSlash /> : <SpeakerHigh />}</Flip><Act label="Full screen" onClick={onFull}><CornersOut /></Act>
        {shown && <><Tip text="Zoom the timeline. You can also pinch, or hold ⌘ and scroll."><div className="zoom"><Slider aria-label="Timeline zoom" min={0} max={1} step={0.01} value={Math.log(scale) / Math.log(max)} onValueChange={(x) => zoomTo(max ** x)} /></div></Tip>
        <Act label="Show the whole film" disabled={scale === 1} onClick={() => zoomTo(1)}><ArrowsHorizontal /></Act></>}
        <Act label={shown ? "Hide the timeline" : "Show the timeline"} keys="⌃`" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? <CaretDown /> : <CaretUp />}</Act></div></div>
    <ContextMenu><ContextMenuTrigger asChild onContextMenu={(e) => { const at = (e.target as HTMLElement).closest<HTMLElement>(".shotbox"); if (!at) return e.preventDefault(); const l = v.layers.find((x) => `${x.key}` === at.dataset.key); if (l) onLayer(l); else onPick(v.shots.findIndex((x) => `${x.key}` === at.dataset.key)); }}>
    <div className="track" ref={box} inert={!shown} style={high ? { height: high, maxHeight: "65vh" } : undefined} onPointerDown={(e) => { if (!e.isPrimary || e.button) return; if (!(e.target as HTMLElement).closest(".ruler")) onClear(); e.currentTarget.setPointerCapture(e.pointerId); head.set(timeAt(e.clientX), false); }} onPointerMove={(e) => { if (!drag && !lift && e.isPrimary && e.buttons && e.currentTarget.hasPointerCapture(e.pointerId)) head.set(timeAt(e.clientX), false); }}
      onDragOver={(e) => { if (!e.dataTransfer.types.includes(FOOTAGE)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "copy"; const a = aim(e); if (JSON.stringify(a) !== JSON.stringify(ghost)) setGhost(a); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setGhost(null); }}
      onDrop={(e) => { const id = e.dataTransfer.getData(FOOTAGE); if (!id) return; e.preventDefault(); e.stopPropagation(); const to = aim(e); setGhost(null); onDropClip(id, to); }}>
      <div style={{ width: X0 + total * pps + 20 }}>
        <div className="ruler">{Array.from({ length: Math.ceil(total / gap) }, (_, i) => i * gap).map((t) => <i key={t} style={{ left: X0 + t * pps }}>{t < 60 ? `${t}s` : clock(t)}</i>)}</div>
        <div className="lane"><em>Text</em>{lane(pps, total, [...cuts, ...v.layers.flatMap((l) => [l.at, l.at + l.seconds])])}</div>
        {Array.from({ length: rows }, (_, i) => rows - 1 - i).map((track) => <div key={track} className="lane over">
          <em>{rows > 1 ? `Layer ${track + 1}` : "Layer"}</em>{!v.layers.length && !ghost && track === 0 && <p>Drag a clip here to show it on top</p>}
          {ghost && "at" in ghost && ghost.track === track && <u className="ghost" style={{ left: X0 + ghost.at * pps, width: 2.5 * pps }} />}
          {v.layers.filter((l) => l.track === track).map((l) => { const wide = Math.max(8, l.seconds * pps - 2), by = (kind: Lift["kind"]) => ({ onPointerDown: hoist(kind, l), onPointerMove: carryOn, onPointerUp: setDown(l), onPointerCancel: () => setLift(null) });
            return <div key={l.key} data-key={l.key} className="shotbox" data-on={l.key === over} style={{ left: X0 + l.at * pps, width: wide, zIndex: l.key === over ? 2 : 1 }}>
              <button className="shot" aria-pressed={l.key === over} aria-label={`Layer ${l.track + 1}: ${nameOf(clips.get(l.clip)?.file ?? "")}, ${l.seconds.toFixed(1)} seconds`} {...by("move")} onClick={(e) => { if (!e.detail) onLayer(l); }}><Film slug={p.slug} clip={clips.get(l.clip)} start={l.start} seconds={l.seconds} speed={l.speed} wide={wide} tall={small} ready={ready.has(l.clip)} sound={l.sound} run={l.run} each={l.each} />{l.person && wide > 60 && <span>Person</span>}</button>
              {l.key === over && <><b className="left" title="Drag to trim the start" {...by("left")} /><b className="right" title="Drag to trim the end" {...by("right")} /></>}</div>; })}
        </div>)}
        <div className="lane shots" ref={main}><em>Main</em>{v.shots.map((s, i) => {
          const wide = Math.max(4, s.seconds * pps - 2);
          return <div key={s.key} data-key={s.key} className="shotbox" data-on={s.key === picked} data-lift={from === i} style={{ left: X0 + places[i].start * pps, width: wide, zIndex: s.key === picked ? 2 : 1 }}>
            <button className="shot" aria-pressed={s.key === picked} aria-label={`Shot ${i + 1}, ${s.seconds.toFixed(1)} seconds${s.caption ? `, ${s.caption}` : ""}`} onPointerDown={grab("move", s, i)} onPointerMove={pull} onPointerUp={drop(i)} onPointerCancel={() => setDrag(null)} onClick={(e) => { if (!e.detail) onPick(i); }}>
              <Film slug={p.slug} clip={clips.get(s.clip)} start={s.start} seconds={s.seconds} speed={s.speed} wide={wide} tall={tall} ready={ready.has(s.clip)} sound={s.sound} run={s.run} each={s.each} />
              {places[i].overlap > 0 && <u style={{ width: places[i].overlap * pps }} />}{s.caption && wide > 40 && <span>{s.caption}</span>}</button>
            {s.key === picked && <><b className="left" title="Drag to trim the start" onPointerDown={grab("left", s, i)} onPointerMove={pull} onPointerUp={drop(i)} onPointerCancel={() => setDrag(null)} /><b className="right" title="Drag to trim the end" onPointerDown={grab("right", s, i)} onPointerMove={pull} onPointerUp={drop(i)} onPointerCancel={() => setDrag(null)} /></>}
          </div>;
        })}{edge !== null && <strong className="landing" style={{ left: X0 + edge * pps }} />}</div>
        {v.shots.some((s) => s.wall) && <div className="lane walls"><em>Pictures</em>{v.shots.map((s, i) => { if (!s.wall) return null; const wide = Math.max(8, s.seconds * pps - 2), fits = Math.max(1, Math.min(s.wall.length, Math.floor(wide / (small * 1.3))));
          return <button key={s.key} aria-pressed={s.key === picked} aria-label={`Wall of ${s.wall.length} pictures over shot ${i + 1}`} title="These pictures pop up over the shot. Click to open it and see every card." style={{ left: X0 + places[i].start * pps, width: wide }} onPointerDown={(e) => e.stopPropagation()} onClick={() => onPick(i)}>
            {Array.from({ length: fits }, (_, k) => <img key={k} src={`/files/${p.slug}/thumb/${s.wall![Math.floor((k * s.wall!.length) / fits)].clip}`} alt="" draggable={false} />)}{wide > 110 && <span>{s.wall.length} pictures</span>}</button>; })}</div>}
        {opened?.(pps)}
        {stuck && <div className="lane"><em>Stickers</em>{stuck(pps, total, [...cuts, ...v.texts.map((t) => t.start)])}</div>}
        {noises && <div className="lane"><em>Sounds</em>{noises(pps, total, [...cuts, ...v.layers.flatMap((l) => [l.at, l.at + l.seconds]), ...v.texts.map((t) => t.start)])}</div>}
        {v.music && <div className="lane music"><em>Music</em><button style={{ left: X0, width: total * pps - 2 }} onPointerDown={(e) => e.stopPropagation()} onClick={onMusic}><MusicNote aria-hidden />{nameOf(v.music)}</button></div>}
        <Needle head={head} pps={pps} />
      </div>
    </div></ContextMenuTrigger><ContextMenuContent className="min-w-56">{menu}</ContextMenuContent></ContextMenu>
  </footer>;
}
/** New length, and start for a left edge, after pulling an edge by some seconds. */
function trim(s: Pick<Shot, "start" | "seconds" | "speed" | "run">, c: Clip | undefined, side: "left" | "right", by: number): { start: number; seconds: number } {
  if (s.run) return { start: s.start, seconds: Math.max(MIN_SHOT, Math.min(20, frame(s.seconds + (side === "right" ? by : -by)))) };
  const photo = c?.kind === "photo", room = photo ? 10 : side === "right" ? ((c?.seconds ?? 0) - 0.05 - s.start) / s.speed : s.seconds + s.start / s.speed;
  const seconds = Math.max(MIN_SHOT, Math.min(20, Math.floor(room * FPS + 1e-6) / FPS, frame(s.seconds + (side === "right" ? by : -by))));
  return { seconds, start: photo ? 0 : side === "right" ? s.start : Math.max(0, s.start + (s.seconds - seconds) * s.speed) };
}
const code = (t: number) => { const f = Math.round(t * FPS); return `${Math.floor(f / FPS / 60)}:${String(Math.floor(f / FPS) % 60).padStart(2, "0")}.${String(f % FPS).padStart(2, "0")}`; };
function Now({ head, total }: { head: Playhead; total: number }) { const t = useTime(head); return <time title="Minutes, seconds and frames">{code(t)} <span>/ {clock(total)}</span></time>; }
function Needle({ head, pps }: { head: Playhead; pps: number }) { const t = useTime(head); return <b className="playhead" style={{ left: X0 + t * pps }} />; }
