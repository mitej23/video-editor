import { STICKER_CSS } from "../core/stickers.ts";
import { SAY_CSS } from "../core/voices.ts";
import { SayOver, StickerOver, type StickerRow } from "./StickerTools.tsx";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent, type ReactNode, type RefObject } from "react";
import type { View } from "../../server/projects.ts";
import { cards, titleSize, typeOf } from "../core/compose.ts";
import { OVERLAY_CSS, arriving, pose } from "../core/overlay.ts";
import { dive, diving } from "../core/dive.ts";
import { fades, framing, layout, lengthOf, lookToGrade, pictureSize } from "../core/plan.ts";
import { NEUTRAL } from "../core/grade.ts";
import { type ClipGrade, SIZES, type Clip, type Layer, type Shot, type Video } from "../core/types.ts";
import { useGradeCanvas } from "./GradeCanvas.tsx";
import { needs, wallOf, urlOf } from "./sources.ts";
import { CARD_LIMITS, WALL_CSS, camera, drawWall, kneeOf, pull, seen, wall, type Card, type Change } from "../core/wall.ts";
import type { Effects } from "./SoundTools.tsx";
import { Overlay, type TextRow } from "./TextTools.tsx";

/** The playhead. Kept outside React state so playback does not redraw the whole editor. */
export class Playhead {
  t = 0; playing = false; loop = false; private subs = new Set<() => void>();
  set(t: number, playing = this.playing) { if (t === this.t && playing === this.playing) return; this.t = t; this.playing = playing; this.subs.forEach((f) => f()); }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
}
export const useTime = (h: Playhead) => useSyncExternalStore(h.subscribe, () => h.t);
export const usePlaying = (h: Playhead) => useSyncExternalStore(h.subscribe, () => h.playing);

type Slot = { box: HTMLDivElement | null; video: HTMLVideoElement | null; ok: boolean };
/** The clips a preview is playing, so the original beside it can show the very same frames. */
export type Shared = { slots: Slot[]; over: Map<number, Slot> };
export type LayerRow = Layer & { key: number };
type Framed = { clip: string; zoom: number; focusX: number; focusY: number; fit?: "fill" | "blur"; run?: Shot["run"]; person?: boolean };
/** A flash sequence, already cut and coloured by the app. The one before stays up while a change is prepared. */
function Flashes({ p, need, ready, slot, first }: { p: View; need: string; ready: boolean; slot: Slot; first: string }) {
  const [src, setSrc] = useState(ready ? need : "");
  useEffect(() => { if (ready) setSrc(need); }, [ready, need]);
  useEffect(() => { slot.ok = !!src; }, [slot, src]);
  return <>{src ? <video ref={(e) => { slot.video = e; return () => { slot.video = null; }; }} className="shown" src={urlOf(p.slug, src)} playsInline preload="auto" muted /> : <img className="source shown" src={`/files/${p.slug}/thumb/${first}`} alt="" />}
    {!ready && <span className="preparing">Preparing the flashes</span>}</>;
}
/** Makes one piece of the page the same as another, touching only what differs, so pictures already on screen do not blink. */
function match(a: Element, b: Element) {
  if (a.tagName !== b.tagName) return a.replaceWith(b);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  const next = [...b.children]; while (a.children.length > next.length) a.lastElementChild!.remove();
  next.forEach((k, i) => { if (a.children[i]) match(a.children[i], k); else a.append(k); });
}
export const Wall = memo(function Wall({ html }: { html: string }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const next = document.createElement("template"); next.innerHTML = html; const b = next.content.firstElementChild!, a = box.current!.firstElementChild; if (a) match(a, b); else box.current!.append(b); }, [html]);
  return <div className="wallbox" ref={box} />;
});
/** One graded clip inside a box. Shows a still until its light copy is ready. */
const Picture = memo(function Picture({ p, own, look, shot, clip, ready, slot, ratio, from, which }: { from?: { current: Shared | null }; which: number; p: View; own?: ClipGrade; look: Video["look"]; shot: Framed; clip: Clip; ready: boolean; slot: Slot; ratio: number }) {
  const key = JSON.stringify(from ? NEUTRAL : own?.grade ?? p.tripLook ?? lookToGrade(look));
  const src = urlOf(p.slug, shot.person ? `cut/${clip.id}` : clip.id);
  const { canvas, draw } = useGradeCanvas(useMemo(() => JSON.parse(key), [key]), 0, shot.person);
  useEffect(() => { slot.ok = ready; }, [slot, ready]);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  useEffect(() => { slot.video = video; return () => { slot.video = null; }; }, [video, slot]);
  useEffect(() => {
    if (!video) return;
    let handle = 0;
    const show = () => draw(video), next = () => { show(); handle = video.requestVideoFrameCallback(next); };
    handle = video.requestVideoFrameCallback(next);
    video.addEventListener("loadeddata", show); video.addEventListener("seeked", show);
    return () => { video.cancelVideoFrameCallback(handle); video.removeEventListener("loadeddata", show); video.removeEventListener("seeked", show); };
  }, [video, draw]);
  const shown = useRef(false); // the original has a real frame, so its still must not cover it
  // The original: draws whatever frame the coloured picture is on.
  useEffect(() => {
    if (!from) return;
    let raf = 0, last = "";
    const look = () => { raf = requestAnimationFrame(look); const s = from.current, film = (which < 0 ? s?.slots[-which - 1] : s?.over.get(which))?.video; if (!film || film.readyState < 2 || film.getAttribute("src") !== src) return; const now = `${film.currentTime} ${film.seeking}`; if (now !== last) { last = now; shown.current = true; draw(film); } };
    look(); return () => cancelAnimationFrame(raf);
  }, [from, which, src, draw]);
  const k = Math.min(1, 1280 / Math.max(clip.width, clip.height)), thumb = `/files/${p.slug}/thumb/${clip.id}`, moving = clip.kind === "video";
  const f = framing(clip.width / clip.height, ratio, shot), pc = (n: number) => `${n * 100}%`;
  return <>
    {shot.fit === "blur" && <img className="behind" src={thumb} alt="" draggable={false} />}
    {moving && !shot.person && <img key={`${clip.id}-still`} className="source" src={thumb} alt="" onLoad={(e) => { if (from ? !shown.current : !slot.video || slot.video.readyState < 2) draw(e.currentTarget); }} />}
    {ready && (moving ? !from && <video ref={setVideo} src={src} playsInline preload="auto" /> : <img className="source" src={src} alt="" onLoad={(e) => draw(e.currentTarget)} />)}
    <canvas ref={canvas} width={Math.round(clip.width * k)} height={Math.round(clip.height * k)} style={{ width: pc(f.w), height: pc(f.h), left: pc(f.x), top: pc(f.y) }} />
    {!ready && moving && <span className="preparing">{shot.person ? "Cutting out the person" : "Preparing this clip"}</span>}
  </>;
});

export const place = (l: Layer): CSSProperties => ({ left: `${(l.x - l.w / 2) * 100}%`, top: `${(l.y - l.h / 2) * 100}%`, width: `${l.w * 100}%`, height: `${l.h * 100}%` });
function LayerBox({ p, v, l, clip, ready, slots, from }: { from?: { current: Shared | null }; p: View; v: Video; l: LayerRow; clip: Clip; ready: Set<string>; slots: Map<number, Slot> }) {
  const slot = useRef<Slot>({ box: null, video: null, ok: false }).current, [w, h] = pictureSize(v), need = needs(p, v, l, !!from);
  useEffect(() => { slots.set(l.key, slot); return () => { slots.delete(l.key); }; }, [l.key, slots, slot]);
  return <div className="lay" style={{ ...place(l), zIndex: 10 + l.track, opacity: l.opacity }}><div className="layer" ref={(e) => { slot.box = e; }} style={{ visibility: "hidden", borderRadius: `calc(var(--px) * ${(l.round * Math.min(l.w * w, l.h * h)) / 2})` }}>
    {l.run ? <Flashes p={p} need={need} ready={ready.has(need)} slot={slot} first={l.clip} /> : <Picture from={from} which={l.key} key={l.person ? "person" : "clip"} p={p} own={v.grades?.[clip.id]} look={v.look} shot={l} clip={clip} ready={ready.has(need)} slot={slot} ratio={(l.w * w) / (l.h * h)} />}</div></div>;
}

export type Hands = {
  texts: TextRow[]; text: number; onText: (t: TextRow) => void; onPlaceText: (key: number, x: number, y: number) => void; onTurnText: (key: number, tilt: number) => void; onTurnSticker: (key: number, tilt: number) => void;
  layers: LayerRow[]; layer: number; onLayer: (l: LayerRow) => void; onChangeLayer: (key: number, patch: Partial<Layer>) => void;
  stickers: StickerRow[]; sticker: number; onSticker: (s: StickerRow) => void; onPlaceSticker: (key: number, x: number, y: number) => void;
  shot: number; onShot: (i: number) => void; onChangeShot: (i: number, patch: Partial<Shot>) => void; card: number; onCard: (id: number) => void; onChangeCard: (id: number, patch: Change) => void; onGrab: () => void;
};
/** Plays the edit live from light copies: cuts, layers, transitions, framing, colour, sound and text. */
export function Preview({ p, v, head, ready, hands, muted, effects, share, from, children, stage }: { share?: { current: Shared | null }; from?: { current: Shared | null }; children?: ReactNode; stage?: RefObject<HTMLDivElement | null>; p: View; v: Video; head: Playhead; ready: Set<string>; hands: Hands; muted: boolean; effects: Effects }) {
  const [w, h] = SIZES[v.aspect], [pw, ph] = pictureSize(v), clips = useMemo(() => new Map(p.clips.map((c) => [c.id, c])), [p.clips]);
  const slots = useRef<Slot[]>([0, 1, 2, 3].map(() => ({ box: null, video: null, ok: false }))).current, over = useRef(new Map<number, Slot>()).current;
  const told = useRef(new Map<number, HTMLAudioElement>()).current; // the spoken lines
  if (share) share.current = { slots, over };
  const [held, setHeld] = useState<number[]>([0, 1]); // which shot each picture holds: the current one and its neighbour, or up to four in a dive
  const [near, setNear] = useState(""); // layers on screen now or in a moment
  const music = useRef<HTMLAudioElement>(null), layers = hands.layers;
  const live = useRef({ v, held, clips, layers, near, muted }); live.current = { v, held, clips, layers, near, muted };

  useEffect(() => {
    let raf = 0, before = performance.now();
    const follow = (video: HTMLVideoElement, target: number, play: boolean, speed: number, sound: number) => {
      const off = Math.abs(video.currentTime - target);
      video.volume = live.current.v.voice ? sound * 0.35 : sound; video.muted = !!from || live.current.muted;
      if (video.playbackRate !== speed) video.playbackRate = speed;
      if (play) {
        if (off > (from ? 0.06 : 0.2) && !video.seeking) video.currentTime = target;
        if (video.paused) video.play().catch(() => {});
      } else {
        if (!video.paused) video.pause();
        if (off > 0.02 && !video.seeking) video.currentTime = target;
      }
      return video.readyState < 3 || (video.seeking && off > 0.2);
    };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - before) / 1000); before = now;
      const { v, held, clips, layers, near: shown, muted } = live.current, places = layout(v.shots), total = lengthOf(v.shots);
      const t = Math.min(head.t, total - 1 / 60);
      const cur = Math.max(0, places.findLastIndex((x) => x.start <= t + 1e-4));
      const mixing = cur > 0 && t < places[cur].start + places[cur].overlap;
      const near = mixing ? cur - 1 : cur + 1, deep = diving(v.shots, cur) ? dive(v.shots, cur, Math.min(1, (t - places[cur].start) / places[cur].seconds)) : null;
      let want = cur % 2 ? [near, cur] : [cur, near];
      if (deep) { want = [0, 1, 2, 3].map((k) => (deep.some((o) => o.i === held[k]) ? held[k] : -1)); for (const o of deep) if (!want.includes(o.i)) want[want.indexOf(-1)] = o.i; } // a picture stays where it was drawn
      const soon = layers.filter((l) => t > l.at - 1.5 && t < l.at + l.seconds).map((l) => l.key).join();
      if (soon !== shown) setNear(soon);
      if (want.join() !== held.join()) { setHeld(want); return; }
      let waiting = false;
      want.forEach((i, k) => {
        const s = v.shots[i], x = places[i], { box, video } = slots[k];
        if (!s || !box) return;
        const o = deep?.find((x) => x.i === i);
        if (o && deep) { box.style.zIndex = String(2 + deep.indexOf(o)); box.style.opacity = "1"; box.style.clipPath = box.style.filter = box.style.translate = ""; box.style.transformOrigin = "0 0"; box.style.transform = `translate(${o.x * 100}%, ${o.y * 100}%) scale(${o.s})`; } else box.style.transformOrigin = "";
        const inside = i === cur || (mixing && i === near), at = Math.max(0, Math.min(s.seconds, t - x.start));
        const come = i === cur && mixing ? arriving(s.transition, (t - x.start) / x.overlap) : {};
        if (!o) box.style.zIndex = String(i === cur ? 2 : 1);
        if (!o) box.style.opacity = !inside ? "0" : String(come.opacity ?? 1);
        if (!o) box.style.clipPath = come.clipPath ?? ""; if (!o) box.style.filter = come.filter ?? ""; if (!o) box.style.translate = come.xPercent ? `${come.xPercent}% 0` : "";
        const part = at / s.seconds;
        const cards = s.wall && box.querySelector<HTMLElement>(".wall"); if (cards) { cards.style.setProperty("--t", at.toFixed(4)); cards.style.setProperty("--cam", String(camera(part, kneeOf(s)))); }
        box.querySelector<HTMLElement>(".fx")?.style.setProperty("--k", part.toFixed(4));
        if (!o) box.style.transform = s.move === "push" ? `scale(${1 + 0.06 * part})` : s.move === "pull" ? `scale(${1.06 - 0.06 * part})` : "";
        // A clip still being prepared shows its still, and the film plays on.
        if ((!s.run && clips.get(s.clip)?.kind === "photo") || !video || !slots[k].ok) return;
        if (follow(video, (s.run ? 0 : s.start) + at * s.speed, inside && head.playing, s.speed, s.sound) && i === cur) waiting = true;
      });
      for (const l of layers) {
        const slot = over.get(l.key), at = t - l.at, inside = at >= 0 && at < l.seconds;
        if (!slot?.box) continue;
        const e = pose(l, Math.max(0, Math.min(l.seconds, at)));
        slot.box.style.visibility = inside ? "visible" : "hidden";
        slot.box.style.opacity = String(e.opacity); slot.box.style.clipPath = e.clipPath ?? ""; slot.box.style.filter = e.filter ?? ""; slot.box.style.transform = `translateY(${e.yPercent}%) scale(${e.scale})`;
        if (slot.video && slot.ok) follow(slot.video, (l.run ? 0 : l.start) + Math.max(0, Math.min(l.seconds, at)) * l.speed, inside && head.playing, l.speed, l.sound);
      }
      if (from) return; // the original only watches: time, music and effects are kept by the coloured one
      effects.follow(t, head.playing && !muted, v.sounds);
      for (const [i, sound] of told) { const l = v.voice?.lines[i]; if (!l) continue; const at = t - l.at, on = at >= 0 && at < l.seconds && head.playing; sound.muted = muted;
        if (on) { if (Math.abs(sound.currentTime - at) > 0.15) sound.currentTime = at; if (sound.paused) sound.play().catch(() => {}); } else if (!sound.paused) sound.pause(); }
      const song = music.current; if (song) song.volume = v.voice ? 0.3 : 0.85;
      if (song) {
        const target = v.musicStart + t;
        song.muted = muted;
        if (head.playing && !waiting) { if (song.paused) song.play().catch(() => {}); if (Math.abs(song.currentTime - target) > 0.15) song.currentTime = target; } else if (!song.paused) song.pause();
      }
      if (head.playing && !waiting) { const next = head.t + dt; if (next < total) head.set(next); else if (head.loop) head.set(0); else head.set(total - 1 / 30, false); }
      else if (head.t > total) head.set(Math.max(0, total - 1 / 30));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [head, slots, over, effects, from]);

  const song = p.songs.findIndex((s) => s.file === v.music), soon = new Set(near.split(",").map(Number));
  return <div className="view" style={{ "--ratio": w / h } as CSSProperties}><div className="stage film" ref={stage} style={{ "--px": `calc(100cqw / ${w})` } as CSSProperties}>
    <div className="pic" style={{ top: `${(50 * (h - ph)) / h}%`, height: `${(100 * ph) / h}%` }}>
    {[0, 1, 2, 3].map((k) => { const s = v.shots[held[k]], c = s && clips.get(s.clip); return c && <div key={k} className="layer" ref={(e) => { slots[k].box = e; }}>
      {s.run ? <Flashes key={`run${held[k]}`} p={p} need={needs(p, v, s, !!from)} ready={ready.has(needs(p, v, s, !!from))} slot={slots[k]} first={c.id} /> : <Picture from={from} which={-k - 1} p={p} own={v.grades?.[c.id]} look={v.look} shot={s} clip={c} ready={ready.has(c.id)} slot={slots[k]} ratio={pw / ph} />}
      {s.wall && <Wall html={drawWall(wallOf(p, v, s, !!from).map((x) => x.replaceAll("&", "&amp;")), s.seconds, [pw, ph], s)} />}
      {s.effect !== "none" && <div className={`fx fx-${s.effect}`} style={{ "--n": Math.round(s.seconds * 30) } as CSSProperties} />}
      {s.caption && diving(v.shots, held[k]) && <p className="tag">{s.caption}</p>}</div>; })}
    {layers.map((l) => { const c = clips.get(l.clip); return c && soon.has(l.key) && <LayerBox from={from} key={l.key} p={p} v={v} l={l} clip={c} ready={ready} slots={over} />; })}
    {!from && <Grips v={v} head={head} clips={clips} hands={hands} />}</div>
    <style>{OVERLAY_CSS + STICKER_CSS + SAY_CSS + WALL_CSS}</style>
    {hands.stickers.map((s) => <StickerOver key={s.key} s={s} slug={p.slug} v={v} head={head} on={s.key === hands.sticker} onPick={() => hands.onSticker(s)} onGrab={hands.onGrab} onPlace={(x, y) => hands.onPlaceSticker(s.key, x, y)} onTurn={(n) => hands.onTurnSticker(s.key, n)} />)}
    {v.voice?.captions && v.voice.lines.map((l, i) => <SayOver key={i} l={l} i={i} head={head} />)}
    <Texts v={v} head={head} />
    {hands.texts.map((t) => <Overlay key={t.key} t={t} v={v} head={head} on={t.key === hands.text} onPick={() => hands.onText(t)} onGrab={hands.onGrab} onPlace={(x, y) => hands.onPlaceText(t.key, x, y)} onTurn={(n) => hands.onTurnText(t.key, n)} />)}
    {!from && v.voice?.lines.map((l, i) => l.file && <audio key={l.file + i} ref={(e) => { if (e) told.set(i, e); else told.delete(i); }} src={`/files/${p.slug}/voice/${l.file}`} preload="auto" />)}
    {song >= 0 && !from && <audio ref={music} src={`/files/${p.slug}/song/${song}`} preload="auto" />}
    {children}
  </div></div>;
}

const CORNERS = [[0, 0], [1, 0], [0, 1], [1, 1]] as const, limit = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
/** Direct handling on the picture: drag to move, pull a corner to resize. For the main shot that means reframing and zoom. */
function Grips({ v, head, clips, hands }: { v: Video; head: Playhead; clips: Map<string, Clip>; hands: Hands }) {
  const t = useTime(head), playing = usePlaying(head), [w, h] = pictureSize(v);
  const cur = Math.max(0, layout(v.shots).findLastIndex((x) => x.start <= t + 1e-4)), shot = v.shots[cur], clip = clips.get(shot.clip);
  const drag = useRef<{ x: number; y: number; from: Layer | Shot; corner: boolean; moved: boolean } | null>(null), root = useRef<HTMLDivElement>(null);
  const at = (e: PointerEvent) => { const r = root.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  const start = (from: Layer | Shot, corner: boolean, pick: () => void) => (e: PointerEvent<HTMLElement>) => { if (!e.isPrimary || e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); head.set(head.t, false); drag.current = { ...at(e), from, corner, moved: false }; pick(); };
  const go = (apply: (d: { from: Layer | Shot; dx: number; dy: number; grow: number; corner: boolean }) => void, cx: number, cy: number) => (e: PointerEvent<HTMLElement>) => {
    const d = drag.current; if (!d || !e.isPrimary) return;
    e.stopPropagation();
    const now = at(e), dx = now.x - d.x, dy = now.y - d.y;
    if (!d.moved) { if (Math.hypot(dx, dy) < 0.006) return; d.moved = true; hands.onGrab(); }
    const reach = (x: number, y: number) => Math.hypot((x - cx) * w, (y - cy) * h);
    apply({ from: d.from, dx, dy, grow: reach(now.x, now.y) / Math.max(1, reach(d.x, d.y)), corner: d.corner });
  };
  const end = { onPointerUp: () => { drag.current = null; }, onPointerCancel: () => { drag.current = null; } };
  const reframe = go(({ from, dx, dy, grow, corner }) => {
    const s = from as Shot; if (!clip) return;
    if (s.run && !corner) return;
    if (corner) return hands.onChangeShot(cur, { zoom: limit(s.zoom * grow, 1, 4) });
    const f = framing(clip.width / clip.height, w / h, s), slide = (focus: number, size: number, d: number) => (size > 1.001 ? limit(focus - d / (size - 1), 0, 1) : focus);
    hands.onChangeShot(cur, { focusX: slide(s.focusX, f.w, dx), focusY: slide(s.focusY, f.h, dy) });
  }, 0.5, 0.5);
  const near = (x: number, spots: number[]) => spots.find((s) => Math.abs(s - x) < 0.015) ?? x;
  // The cards of a selected wall can be handled one by one. Nearer ones lie on top.
  const open = !!shot.wall && hands.shot === cur && !hands.text && !hands.layer && !hands.sticker, cardsOf = useMemo(() => (open ? wall(shot.wall!.length, shot.seconds, w / h, shot) : []), [open, shot, w, h]), within = t - layout(v.shots)[cur].start, part = Math.min(1, within / shot.seconds), knee = kneeOf(shot);
  const onScreen = playing ? [] : cardsOf.flatMap((c) => { const o = c.look.at <= within ? seen(c, part, knee) : null; return o && o.w < 1.2 ? [{ c, o }] : []; }).sort((a, b) => b.o.d - a.o.d);
  return <div className="grips" ref={root} data-playing={playing}>
    <div className="grip" data-on={!hands.text && !hands.layer && hands.card < 0 && hands.shot === cur} title="Drag to choose which part shows. Pull a corner to zoom." onPointerDown={start(shot, false, () => hands.onShot(cur))} onPointerMove={reframe} {...end}>
      {CORNERS.map(([x, y]) => <b key={`${x}${y}`} style={{ left: x ? undefined : 0, right: x ? 0 : undefined, top: y ? undefined : 0, bottom: y ? 0 : undefined, cursor: x === y ? "nwse-resize" : "nesw-resize" }} onPointerDown={start(shot, true, () => hands.onShot(cur))} onPointerMove={reframe} {...end} />)}</div>
    {onScreen.map(({ c, o }) => {
      const cx = o.x + 0.5, cy = (o.y * w) / h + 0.5, from = c.look as never, move = go(({ from, dx, dy, grow, corner }) => {
        const l = from as unknown as Card["look"], k = pull(c, part, shot.seconds, knee); if (!c.id) return;
        hands.onChangeCard(c.id, corner ? { w: limit(l.w * grow, ...CARD_LIMITS.w) } : { x: limit(l.x + dx * k, 0, 1), y: limit(l.y + dy * k, 0, 1) });
      }, cx, cy), pick = () => hands.onCard(c.id);
      return <div key={`card${c.id}`} className="grip card" data-on={hands.card === c.id} style={{ left: `${cx * 100}%`, top: `${cy * 100}%`, width: `${o.w * 100}%`, height: `${o.w * 100}%`, translate: "-50% -50%" }} title={c.id ? "Drag to move this card. Pull a corner to resize." : "The film flies into this card"} onPointerDown={start(from, false, pick)} onPointerMove={move} {...end}>
        {!!c.id && CORNERS.map(([x, y]) => <b key={`${x}${y}`} style={{ left: x ? undefined : 0, right: x ? 0 : undefined, top: y ? undefined : 0, bottom: y ? 0 : undefined, "--out-x": x ? "50%" : "-50%", "--out-y": y ? "50%" : "-50%", cursor: x === y ? "nwse-resize" : "nesw-resize" } as CSSProperties} onPointerDown={start(from, true, pick)} onPointerMove={move} {...end} />)}</div>;
    })}
    {hands.layers.filter((l) => t >= l.at && t < l.at + l.seconds).toSorted((a, b) => a.track - b.track).map((l) => {
      const move = go(({ from, dx, dy, grow, corner }) => {
        const o = from as Layer;
        if (corner) { const k = limit(grow, Math.max(0.1 / o.w, 0.05 / o.h), Math.min(1 / o.w, 1 / o.h)); return hands.onChangeLayer(l.key, { w: o.w * k, h: o.h * k }); }
        hands.onChangeLayer(l.key, { x: limit(near(o.x + dx, [0.5, o.w / 2, 1 - o.w / 2]), 0, 1), y: limit(near(o.y + dy, [0.5, o.h / 2, 1 - o.h / 2]), 0, 1) });
      }, l.x, l.y);
      return <div key={l.key} className="grip" data-on={hands.layer === l.key} style={place(l)} title="Drag to move. Pull a corner to resize." onPointerDown={start(l, false, () => hands.onLayer(l))} onPointerMove={move} {...end}>
        {CORNERS.map(([x, y]) => <b key={`${x}${y}`} style={{ left: x ? undefined : 0, right: x ? 0 : undefined, top: y ? undefined : 0, bottom: y ? 0 : undefined, cursor: x === y ? "nwse-resize" : "nesw-resize" }} onPointerDown={start(l, true, () => hands.onLayer(l))} onPointerMove={move} {...end} />)}</div>;
    })}
  </div>;
}

function Texts({ v, head }: { v: Video; head: Playhead }) {
  const t = useTime(head), list = useMemo(() => cards(v), [v]), f = typeOf(v), total = lengthOf(v.shots), wide = v.aspect === "16:9";
  const heading = (size: number): CSSProperties => ({ fontFamily: f.title, fontWeight: f.weight, fontStretch: f.stretch, letterSpacing: f.spacing, textTransform: f.caps, fontSize: `calc(var(--px) * ${size})` });
  return <>
    {list.filter((c) => t >= c.start && t < c.start + c.seconds).map((c) => {
      const o = Math.min(1, Math.max(0, (t - c.start - 0.05) / 0.45), Math.max(0, (c.start + c.seconds - t) / 0.3));
      return <div key={c.id} className={`words ${c.kind}${wide && c.kind === "title" ? " low" : ""}`} data-tall={v.aspect === "9:16"} style={{ opacity: c.kind === "caption" ? 1 : Math.max(o, 0.01) }}><div style={{ opacity: o }}>
        {c.kind === "title" ? <><b style={heading(titleSize(v))}>{v.title}</b>{v.subtitle && <span>{v.subtitle}</span>}</> : c.kind === "ending" ? <b style={heading(84)}>{v.ending}</b> : <em>{v.shots[c.shot!].caption}</em>}</div></div>;
    })}
    <div className="fade" style={{ opacity: !fades(v) ? 0 : Math.max(0, 1 - (total - t) / 0.6) }} />
  </>;
}
