import { CornersOut, Pause, Play, SpeakerHigh, SpeakerSlash } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Slider } from "@/components/ui/slider";
import { clock } from "./api.ts";
import { Act, Flip, inControl } from "./kit.tsx";

export type Source = { key: string; src: string; label: string; poster?: string };
type Clock = { time: number; playing: boolean };

/** Shows one source. When it changes, the old picture stays until the new one has reached the same moment. */
function Pane({ source, photo, muted, now, onVideo }: { source: Source; photo: boolean; muted: boolean; now: Clock; onVideo: (v: HTMLVideoElement | null) => void }) {
  const [shown, setShown] = useState(source);
  const [failed, setFailed] = useState("");
  const layers = shown.key === source.key ? [source] : [shown, source];
  return <div className="pane">
    {layers.map((s) => photo ? <img key={s.key} src={s.src} alt={s.label} onLoad={() => setShown(s)} />
      : <video poster={s.poster} key={s.key} src={s.src} playsInline preload="auto" aria-label={s.label} muted={muted || s.key !== source.key} style={{ opacity: s.key === shown.key ? 1 : 0 }}
        ref={(v) => { if (v && s.key === source.key && s.key === shown.key) onVideo(v); }}
        onError={() => setFailed(s.key)}
        onLoadedMetadata={(e) => { e.currentTarget.currentTime = Math.min(now.time, Math.max(0, e.currentTarget.duration - 0.05)); }}
        onSeeked={(e) => { if (s.key === source.key && s.key !== shown.key) { if (now.playing) e.currentTarget.play().catch(() => {}); setFailed(""); setShown(s); } }} />)}
    {failed === source.key && <p className="wait" role="alert">This version could not be played.</p>}
  </div>;
}

/** Plays one or two versions from a single set of controls. Sound comes from the first. */
export function SyncPlayer({ sources, photo, heads }: { sources: Source[]; photo: boolean; heads?: ReactNode[] }) {
  const now = useRef<Clock>({ time: 0, playing: false });
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState({ time: 0, total: 0, playing: false });
  const [muted, setMuted] = useState(false);
  const active = () => videos.current.slice(0, sources.length).filter((v): v is HTMLVideoElement => !!v?.isConnected);

  useEffect(() => {
    if (photo) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const [lead, ...rest] = active();
      if (!lead) return;
      if (now.current.playing) {
        // The longest one decides when playback ends.
        const guide = [lead, ...rest].find((v) => !v.ended) ?? lead;
        now.current.time = guide.currentTime;
        if ([lead, ...rest].every((v) => v.ended)) now.current.playing = false;
        for (const v of rest) {
          if (v === guide || v.ended || v.seeking || guide.currentTime >= v.duration) continue;
          const behind = guide.currentTime - v.currentTime;
          // Seeking while playing costs time and falls behind again, so small gaps are closed by speed instead.
          if (Math.abs(behind) > 1) v.currentTime = guide.currentTime;
          else v.playbackRate = Math.abs(behind) < 0.01 ? 1 : 1 + Math.max(-0.5, Math.min(0.5, behind * 4));
        }
      }
      const next = { time: now.current.time, total: Math.max(...[lead, ...rest].map((v) => v.duration || 0)), playing: now.current.playing };
      setState((s) => (s.time === next.time && s.total === next.total && s.playing === next.playing ? s : next));
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [photo, sources.length]);

  const seek = (t: number) => { now.current.time = t; for (const v of active()) { v.playbackRate = 1; v.currentTime = Math.min(t, v.duration - 0.02); if (now.current.playing && t < v.duration) v.play().catch(() => {}); } };
  const toggle = () => {
    const on = !now.current.playing;
    if (on && now.current.time >= state.total - 0.1) seek(0);
    now.current.playing = on;
    for (const v of active()) if (!on) v.pause(); else if (now.current.time < v.duration - 0.05) v.play().catch(() => { now.current.playing = false; });
    if (!on) seek(now.current.time); // both stop on the same moment
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === " " && !photo && !inControl(e) && !(e.target as HTMLElement).closest("button, a")) { e.preventDefault(); toggle(); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  return <div className="sync" ref={box}>
    <div className="panes" data-two={sources.length > 1}>{sources.map((s, i) => <div key={i}>{heads?.[i]}<Pane source={s} photo={photo} muted={muted || i > 0} now={now.current} onVideo={(v) => { videos.current[i] = v; }} /></div>)}</div>
    {!photo && <div className="controls">
      <Act label={state.playing ? "Pause" : "Play"} keys="Space" onClick={toggle}>{state.playing ? <Pause weight="fill" /> : <Play weight="fill" />}</Act>
      <time>{clock(state.time)} <span>/ {clock(state.total)}</span></time>
      <Slider className="flex-1" aria-label="Position" aria-valuetext={clock(state.time)} min={0} max={state.total || 1} step={0.01} value={state.time} onValueChange={seek} />
      <Flip label="Mute" on={muted} onChange={setMuted}>{muted ? <SpeakerSlash /> : <SpeakerHigh />}</Flip>
      <Act label="Full screen" onClick={() => { if (document.fullscreenElement) document.exitFullscreen(); else box.current?.requestFullscreen(); }}><CornersOut /></Act>
    </div>}
  </div>;
}
