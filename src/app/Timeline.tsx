import { Pause, Play, SkipBack, SkipForward, SpeakerHigh, SpeakerSlash } from "@phosphor-icons/react";
import { useEffect, useState, type PointerEvent, type ReactNode } from "react";
import type { Clip } from "../core/types.ts";
import { clock } from "./api.ts";
import { Act, Flip } from "./kit.tsx";

const STRIP = 16;
/** Transport and filmstrip. Keeps the time itself so playback does not re-render the editor. */
export function Timeline({ clip, strip, video, left, right }: { clip: Clip; strip: string; video: HTMLVideoElement | null; left: ReactNode; right: ReactNode }) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const total = clip.seconds;

  useEffect(() => {
    if (!video) return;
    let raf = 0;
    const tick = () => { setTime(video.currentTime); setPlaying(!video.paused); if (!video.paused) raf = requestAnimationFrame(tick); };
    const wake = () => { cancelAnimationFrame(raf); tick(); };
    const events = ["play", "pause", "seeking", "seeked", "loadedmetadata"];
    events.forEach((e) => video.addEventListener(e, wake));
    wake();
    return () => { cancelAnimationFrame(raf); events.forEach((e) => video.removeEventListener(e, wake)); };
  }, [video]);

  const seek = (t: number) => { if (video) video.currentTime = Math.min(total - 0.02, Math.max(0, t)); };
  const scrub = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * total); };
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => total / s <= 12) ?? 1200;

  return (
    <footer>
      <div className="transport">
        <div>{clip.kind === "video" && <time>{clock(time)} <span>/ {clock(total)}</span></time>}{left}</div>
        {clip.kind === "video" && <div>
          <Act label="Go to start" onClick={() => seek(0)}><SkipBack /></Act>
          <Act label={playing ? "Pause" : "Play"} keys="Space" onClick={() => { if (playing) video?.pause(); else video?.play(); }}>{playing ? <Pause weight="fill" /> : <Play weight="fill" />}</Act>
          <Act label="Go to end" onClick={() => seek(total)}><SkipForward /></Act>
          {clip.audio && <Flip label="Mute" tip="Mute while previewing" on={muted} onChange={(on) => { if (video) video.muted = on; setMuted(on); }}>{muted ? <SpeakerSlash /> : <SpeakerHigh />}</Flip>}
        </div>}
        <div>{right}</div>
      </div>
      {clip.kind === "video" && <div className="lanes" role="slider" tabIndex={0} aria-label="Position" aria-valuemin={0} aria-valuemax={total} aria-valuenow={time} aria-valuetext={clock(time)}
        onPointerDown={(e) => { if (e.isPrimary) { e.currentTarget.setPointerCapture(e.pointerId); video?.pause(); scrub(e); } }}
        onPointerMove={(e) => { if (e.isPrimary && e.buttons) scrub(e); }}
        onKeyDown={(e) => { const t = { Home: 0, End: total }[e.key]; if (t !== undefined) { e.preventDefault(); seek(t); } }}>
        <div className="ruler">{Array.from({ length: Math.ceil(total / step) }, (_, i) => i * step).map((t) => <i key={t} style={{ left: `${(t / total) * 100}%` }}>{t < 60 ? `${t}s` : clock(t)}</i>)}</div>
        <div className="strip">{video && Array.from({ length: STRIP }, (_, i) => <i key={i} style={{ backgroundImage: `url(${strip})`, backgroundPosition: `${(i / (STRIP - 1)) * 100}% 0` }} />)}</div>
        <b className="playhead" style={{ left: `${(time / total) * 100}%` }} />
      </div>}
    </footer>
  );
}
