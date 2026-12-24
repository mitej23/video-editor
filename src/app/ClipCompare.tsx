import { useEffect, useRef, type CSSProperties } from "react";
import { NEUTRAL, type Grade } from "../core/grade.ts";
import type { Clip, Layer, Shot } from "../core/types.ts";
import { Label, Wipe, type Comparing } from "./Compare.tsx";
import { useGradeCanvas } from "./GradeCanvas.tsx";
import { type Playhead } from "./Preview.tsx";
import type { Effects } from "./SoundTools.tsx";
import { urlOf } from "./sources.ts";

/** One clip on its own, whole and uncropped, as shot and with its colours. Both pictures are drawn from the same frame, and play only the part the video uses. */
export function ClipCompare({ slug, clip, piece, from, grade, how, wipe, onWipe, head, ready, muted, effects }: { slug: string; clip: Clip; piece: Shot | Layer; from: number; grade: Grade; how: Comparing; wipe: number; onWipe: (x: number) => void; head: Playhead; ready: boolean; muted: boolean; effects: Effects }) {
  const side = how === "side", moving = clip.kind === "video", stage = useRef<HTMLDivElement>(null), film = useRef<HTMLVideoElement>(null), still = useRef<HTMLImageElement>(null);
  const before = useGradeCanvas(NEUTRAL, 0), after = useGradeCanvas(grade, side ? 0 : wipe);
  const live = useRef({ piece, from, muted }); live.current = { piece, from, muted };
  const show = (s: HTMLVideoElement | HTMLImageElement) => { before.draw(s); after.draw(s); };
  const first = () => { const i = still.current; if (i?.complete && i.naturalWidth && !(film.current && film.current.readyState >= 2)) show(i); };
  useEffect(first, [side]);
  useEffect(() => { const v = film.current; if (v && v.readyState >= 2) show(v); }, [side]);
  useEffect(() => {
    effects.follow(head.t, false, []);
    let raf = 0, last = performance.now(), drawn = "";
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000), { piece, from, muted } = live.current, end = from + piece.seconds - 1 / 30, v = film.current; last = now;
      const goal = () => piece.start + Math.max(0, Math.min(end, head.t) - from) * piece.speed;
      if (head.playing && (head.t < from - 0.01 || head.t >= end)) { head.set(from + 0.001); if (v) v.currentTime = goal(); }
      if (v) {
        v.muted = muted; v.volume = Math.min(1, piece.sound); if (v.playbackRate !== piece.speed) v.playbackRate = piece.speed;
        if (head.playing) {
          if (v.paused) { if (Math.abs(v.currentTime - goal()) > 0.05) v.currentTime = goal(); v.play().catch(() => {}); }
          else if (Math.abs(v.currentTime - goal()) > 0.3 && !v.seeking) v.currentTime = goal(); // the playhead was moved
          else if (!v.seeking && v.readyState >= 3) step(from + (v.currentTime - piece.start) / piece.speed, v.ended);
        } else { if (!v.paused) v.pause(); if (Math.abs(v.currentTime - goal()) > 0.02 && !v.seeking) v.currentTime = goal(); }
        const at = `${v.currentTime} ${v.seeking}`; if (v.readyState >= 2 && at !== drawn) { drawn = at; show(v); }
      } else if (head.playing) step(head.t + dt, false);
      function step(t: number, over: boolean) { if (!over && t < end) head.set(t); else if (head.loop) { head.set(from + 0.001); if (v) v.currentTime = goal(); } else head.set(end - 0.001, false); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [head, effects]);
  const k = Math.min(1, 1600 / Math.max(clip.width, clip.height)), size = { width: Math.round(clip.width * k), height: Math.round(clip.height * k) };
  return <div className="duo" data-two={side} style={{ "--ratio": clip.width / clip.height } as CSSProperties}>
    <img ref={still} hidden src={ready && !moving ? urlOf(slug, clip.id) : `/files/${slug}/thumb/${clip.id}`} alt="" onLoad={first} />
    {ready && moving && <video ref={film} hidden src={urlOf(slug, clip.id)} playsInline preload="auto" />}
    {side && <div className="stage"><canvas ref={before.canvas} {...size} aria-label="The clip as you shot it" /><Label>Original</Label></div>}
    <div className="stage" ref={stage}><canvas ref={after.canvas} {...size} aria-label="The clip with your colours" />{side ? <Label>Your colours</Label> : <Wipe at={wipe} stage={stage} onChange={onWipe} />}
      {!ready && <span className="preparing">Preparing this clip</span>}</div>
  </div>;
}
