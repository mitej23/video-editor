import { Plus, SpeakerHigh, Trash } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { VOICES, type Voice } from "../core/catalogue.ts";
import { queue } from "../core/voices.ts";
import type { Narration } from "../core/types.ts";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "./controls.tsx";
import { Act, Pick } from "./kit.tsx";

const NEW: Narration = { who: "af_heart", speed: 1.1, captions: true, lines: [] };
/** Writing and speaking the story. Lines are spoken on this Mac when asked, because their length is only known then. */
export function VoicePanel({ slug, voice, total, at, onChange, onError }: { slug: string; voice: Narration | undefined; total: number; at: () => number; onChange: (v: Narration | undefined) => void; onError: (m: string) => void }) {
  const [d, setD] = useState(voice ?? NEW), [busy, setBusy] = useState(false), waiting = d.lines.some((l) => !l.file); useEffect(() => { setD(voice ?? NEW); }, [voice]);
  const line = (i: number, patch: Partial<Narration["lines"][number]>) => setD({ ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const again = (patch: Partial<Narration>) => setD({ ...d, ...patch, lines: d.lines.map((l) => ({ ...l, file: "", times: [], seconds: 0 })) });
  const say = async () => {
    setBusy(true);
    try {
      const r = await fetch(`/api/projects/${slug}/speak`, { method: "POST", headers: { "content-type": "application/json", "x-trip": "1" }, body: JSON.stringify({ voice: d }) }), x = await r.json(); if (!r.ok) throw new Error(x.error);
      onChange(x.voice ? { ...x.voice, lines: queue(x.voice.lines, total) } : undefined);
    } catch (e) { onError((e as Error).message || "The voice could not be made. Try again."); } finally { setBusy(false); }
  };
  return <>
    <h3>Voice</h3><p className="dim small">Write what the voice should say. It is spoken on this Mac, free and offline. The first time it fetches the voice, about 500 MB.</p>
    <Pick label="Who speaks" value={d.who} options={Object.entries(VOICES).map(([k, x]) => [k as Voice, `${x.name}, ${x.use}`] as const)} onChange={(who) => again({ who })} />
    <Slider label="Pace" hint="How fast the voice talks" min={0.8} max={1.3} rest={1.1} value={d.speed} onStart={() => {}} onChange={(speed) => again({ speed })} />
    {d.lines.map((l, i) => <div key={i} className="my-2 flex items-start gap-1.5"><span className="dim small w-9 pt-2 tabular-nums">{l.at.toFixed(1)} s</span><Textarea aria-label={`Line ${i + 1}`} rows={2} maxLength={220} value={l.words} onChange={(e) => line(i, { words: e.target.value, file: "", times: [], seconds: 0 })} /><Act label="Remove this line" size="icon-sm" onClick={() => { const lines = d.lines.filter((_, j) => j !== i); setD({ ...d, lines }); if (!lines.length) onChange(undefined); else if (!waiting) onChange({ ...d, lines }); }}><Trash /></Act></div>)}
    <div className="acts"><Act onClick={() => setD({ ...d, lines: [...d.lines, { words: "", at: Math.min(total - 0.5, at()), seconds: 0, times: [], file: "" }] })}><Plus aria-hidden />Line at the playhead</Act>
      <Act variant={waiting ? "secondary" : "ghost"} disabled={busy || !waiting} onClick={say}><SpeakerHigh aria-hidden />{busy ? "Speaking…" : "Speak it"}</Act></div>
    {d.lines.length > 0 && <Act className="w-full" onClick={() => { const next = { ...d, captions: !d.captions }; setD(next); if (!waiting) onChange(next); }}>{d.captions ? "Hide the spoken words" : "Show the spoken words"}</Act>}
  </>;
}
