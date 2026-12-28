import { memo, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import type { View } from "../../server/projects.ts";
import { dive, diving } from "../core/dive.ts";
import { OVERLAY_CSS, arriving, pose } from "../core/overlay.ts";
import { flashes, framing, layout, lengthOf, pictureSize } from "../core/plan.ts";
import { STICKER_CSS } from "../core/stickers.ts";
import { SIZES, type Clip, type Layer, type Shot, type Video } from "../core/types.ts";
import { WALL_CSS, camera, drawWall, kneeOf } from "../core/wall.ts";
import { Playhead, Wall, place, useTime } from "./Preview.tsx";
import { StickerOver } from "./StickerTools.tsx";
import { Overlay } from "./TextTools.tsx";

export const MINI_CSS = OVERLAY_CSS + STICKER_CSS + WALL_CSS;
const nothing = () => {}, pc = (x: number) => `${x * 100}%`;
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs a film round and round while `on`, and otherwise rests at the moment that shows it best. */
export function useRound(total: number, show: number, on: boolean): Playhead {
  const head = useRef<Playhead>(null!); if (!head.current) { head.current = new Playhead(); head.current.t = show; }
  useEffect(() => {
    const h = head.current; if (!on) { h.set(Math.min(show, total), false); return; }
    let raf = 0, last = performance.now(); h.set(0, true);
    const tick = (now: number) => { raf = requestAnimationFrame(tick); h.set((h.t + Math.min(0.1, (now - last) / 1000)) % total); last = now; };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [total, show, on]);
  return head.current;
}

const Still = memo(function Still({ slug, clip, box, s }: { slug: string; clip: Clip | undefined; box: number; s: { zoom: number; focusX: number; focusY: number; fit?: "fill" | "blur" } }) {
  if (!clip) return null; const f = framing(clip.width / clip.height, box, s), src = `/files/${slug}/thumb/${clip.id}`;
  return <>{s.fit === "blur" && <img className="behind" src={src} alt="" />}<img src={src} alt="" draggable={false} style={{ position: "absolute", maxWidth: "none", width: pc(f.w), height: pc(f.h), left: pc(f.x), top: pc(f.y) }} /></>;
});
/** What a shot or layer shows at a moment: its picture, or the one of a flash sequence. */
const shown = (s: Shot | Layer, at: number) => { const x = s.run && flashes(s).findLast((f) => f.from / 30 <= at + 1e-4)?.piece; return x ? { ...x, zoom: s.zoom } : s; };
let made = 1e6; // apart from the editor's own

/** A film played with still pictures. It needs no prepared clips and no graphics card, so a page can hold many. The movement is the film's own. */
export function Mini({ p, v, head }: { p: View; v: Video; head: Playhead }) {
  const total = lengthOf(v.shots), t = Math.min(useTime(head), total - 1 / 60), [w, h] = SIZES[v.aspect], [pw, ph] = pictureSize(v), root = useRef<HTMLDivElement>(null);
  const clips = useMemo(() => new Map(p.clips.map((c) => [c.id, c])), [p.clips]), places = useMemo(() => layout(v.shots), [v]), keyed = useMemo(() => ({ texts: v.texts.map((x) => ({ ...x, key: ++made })), stickers: (v.stickers ?? []).filter((x) => x.kind !== "cutout").map((x) => ({ ...x, key: ++made })) }), [v]);
  const cur = Math.max(0, places.findLastIndex((x) => x.start <= t + 1e-4)), mixing = cur > 0 && t < places[cur].start + places[cur].overlap;
  const pictures: { i: number; style: CSSProperties }[] = diving(v.shots, cur)
    ? dive(v.shots, cur, Math.min(1, (t - places[cur].start) / places[cur].seconds)).map((o) => ({ i: o.i, style: { transformOrigin: "0 0", transform: `translate(${pc(o.x)}, ${pc(o.y)}) scale(${o.s})` } }))
    : [...(mixing ? [{ i: cur - 1, style: {} }] : []), { i: cur, style: mixing ? (({ xPercent, ...a }) => ({ ...a, ...(xPercent && { translate: `${xPercent}% 0` }) }))(arriving(v.shots[cur].transition, (t - places[cur].start) / places[cur].overlap)) : {} }];
  const walls = useMemo(() => new Map(v.shots.flatMap((s, i) => (s.wall ? [[i, drawWall(s.wall.map((x) => `/files/${p.slug}/thumb/${x.clip}`), s.seconds, [pw, ph], s)] as const] : []))), [v, pw, ph, p.slug]);
  useLayoutEffect(() => { const s = v.shots[cur], x = root.current?.querySelector<HTMLElement>(`[data-shot="${cur}"] .wall`), at = t - places[cur].start; if (x) { x.style.setProperty("--t", at.toFixed(4)); x.style.setProperty("--cam", String(camera(Math.min(1, at / s.seconds), kneeOf(s)))); } });
  return <div className="stage film mini" ref={root} inert aria-hidden style={{ "--ratio": w / h, "--px": `calc(100cqw / ${w})` } as CSSProperties}>
    <div className="pic" style={{ top: pc((h - ph) / h / 2), height: pc(ph / h) }}>
      {pictures.map(({ i, style }) => { const s = v.shots[i], at = Math.max(0, Math.min(s.seconds, t - places[i].start)), k = at / s.seconds, x = shown(s, at), move = s.move === "push" ? 1 + 0.06 * k : s.move === "pull" ? 1.06 - 0.06 * k : 0;
        return <div key={i} data-shot={i} className="layer" style={{ ...(move && { transform: `scale(${move})` }), ...style }}><Still slug={p.slug} clip={clips.get(x.clip)} box={pw / ph} s={x} />{walls.has(i) && <Wall html={walls.get(i)!} />}{s.effect !== "none" && <div className={`fx fx-${s.effect}`} style={{ "--n": Math.round(s.seconds * 30), "--k": k.toFixed(4) } as CSSProperties} />}</div>; })}
      {v.layers.filter((l) => !l.person && t >= l.at && t < l.at + l.seconds).map((l, i) => { const e = pose(l, t - l.at), x = shown(l, t - l.at);
        return <div key={`${l.at}${l.track}${i}`} className="lay" style={{ ...place(l), zIndex: 10 + l.track, opacity: l.opacity }}><div className="layer" style={{ opacity: e.opacity, clipPath: e.clipPath, filter: e.filter, transform: `translateY(${e.yPercent}%) scale(${e.scale})`, borderRadius: `calc(var(--px) * ${(l.round * Math.min(l.w * pw, l.h * ph)) / 2})` }}><Still slug={p.slug} clip={clips.get(x.clip)} box={(l.w * pw) / (l.h * ph)} s={x} /></div></div>; })}</div>
    {keyed.stickers.map((s) => <StickerOver key={s.key} s={s} still={s.clip ? `/files/${p.slug}/thumb/${s.clip}` : undefined} slug={p.slug} v={v} head={head} on={false} onPick={nothing} onGrab={nothing} onPlace={nothing} onTurn={nothing} />)}
    {keyed.texts.map((x) => <Overlay key={x.key} t={x} v={v} head={head} on={false} onPick={nothing} onGrab={nothing} onPlace={nothing} onTurn={nothing} />)}
  </div>;
}
