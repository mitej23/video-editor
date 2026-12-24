import { CopySimple, Play, Trash } from "@phosphor-icons/react";
import { useRef, type PointerEvent, type ReactNode } from "react";
import { RATE, SOUNDS, play, type SoundKind } from "../core/sounds.ts";
import type { Sound } from "../core/types.ts";
import { Slider } from "./controls.tsx";
import { Act, Pick } from "./kit.tsx";
import type { Playhead } from "./Preview.tsx";
import { X0, settle } from "./Track.tsx";

export type SoundRow = Sound & { key: number };
const frame = (s: number) => Math.round(s * 30) / 30;
export const SOUND_NAMES = Object.entries(SOUNDS).map(([k, s]) => [k as SoundKind, s.name] as const);

/** Plays sound effects in time with the preview, from the same samples the film uses. */
export class Effects {
  private ctx: AudioContext | null = null; private kept = new Map<string, AudioBuffer>(); private on = new Set<AudioBufferSourceNode>(); private last = 0; private going = false;
  start(s: Pick<Sound, "kind" | "seconds" | "every" | "volume">, skip = 0) {
    const c = this.ctx ??= new AudioContext(); if (c.state === "suspended") c.resume();
    const key = `${s.kind}|${s.seconds}|${s.every}`;
    if (!this.kept.has(key)) { const x = play(s), b = c.createBuffer(1, x.length, RATE); b.getChannelData(0).set(x); this.kept.set(key, b); }
    const n = c.createBufferSource(), g = c.createGain(); n.buffer = this.kept.get(key)!; g.gain.value = s.volume; n.connect(g).connect(c.destination); n.start(0, skip); this.on.add(n); n.onended = () => this.on.delete(n);
  }
  stop() { for (const n of this.on) n.stop(); this.on.clear(); }
  /** Called for every drawn frame. */
  follow(t: number, playing: boolean, list: Sound[]) {
    const jumped = t < this.last || t - this.last > 0.25;
    if (!playing || jumped || !this.going) this.stop();
    if (playing) { const from = !this.going || jumped ? null : this.last;
      for (const s of list) if (from === null ? s.at <= t && s.at + s.seconds > t : s.at > from && s.at <= t) this.start(s, Math.min(s.seconds, Math.max(0, t - s.at))); }
    this.last = t; this.going = playing;
  }
  close() { this.stop(); this.ctx?.close(); this.ctx = null; this.kept.clear(); }
}

export function SoundLane({ sounds, picked, pps, total, spots, head, onPick, onGrab, onChange }: { sounds: SoundRow[]; picked: number; pps: number; total: number; spots: number[]; head: Playhead; onPick: (s: SoundRow) => void; onGrab: () => void; onChange: (key: number, patch: Partial<Sound>) => void }) {
  const drag = useRef<{ x: number; from: SoundRow; moved: boolean } | null>(null), rows: number[] = [], row = new Map<number, number>();
  for (const s of sounds.toSorted((a, b) => a.at - b.at)) { const wide = Math.max(s.seconds, 52 / pps); let r = rows.findIndex((end) => end <= s.at + 1e-3); if (r < 0) r = rows.length; rows[r] = s.at + wide; row.set(s.key, r); }
  const by = (s: SoundRow) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => { if (!e.isPrimary || e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, from: s, moved: false }; },
    onPointerMove: (e: PointerEvent<HTMLElement>) => { const d = drag.current; if (!d || !e.isPrimary) return; e.stopPropagation(); if (!d.moved) { if (Math.abs(e.clientX - d.x) < 4) return; d.moved = true; head.set(head.t, false); onGrab(); }
      onChange(d.from.key, { at: frame(Math.max(0, Math.min(total - 0.1, settle(d.from.at + (e.clientX - d.x) / pps, [...spots, head.t], pps)))) }); },
    onPointerUp: (e: PointerEvent<HTMLElement>) => { if (!drag.current) return; e.stopPropagation(); onPick(s); drag.current = null; }, onPointerCancel: () => { drag.current = null; } });
  return <div className="textlane" style={{ height: Math.max(1, rows.length) * 28 + 4 }}>{sounds.map((s) => <div key={s.key} className="textbox" data-on={s.key === picked} style={{ left: X0 + s.at * pps, width: Math.max(50, s.seconds * pps - 2), top: row.get(s.key)! * 28 + 2 }}>
    <button aria-pressed={s.key === picked} aria-label={`Sound: ${SOUNDS[s.kind].name} at ${s.at.toFixed(1)} seconds`} {...by(s)} onClick={(e) => { if (!e.detail) onPick(s); }}>{SOUNDS[s.kind].name}</button></div>)}</div>;
}

export function SoundPanel({ s, total, effects, onGrab, onChange, onCopy, onRemove, amount }: { s: SoundRow; total: number; effects: Effects; onGrab: () => void; onChange: (patch: Partial<Sound>) => void; onCopy: () => void; onRemove: () => void;
  amount: (label: string, hint: string, value: number, min: number, max: number, show: string, on: (x: number) => void) => ReactNode }) {
  const k = SOUNDS[s.kind];
  return <>
    <div className="row shotname"><h3>Sound effect</h3><Act label="Hear it" onClick={() => { effects.stop(); effects.start(s); }}><Play weight="fill" /></Act></div>
    <Pick label="Sound" value={s.kind} options={SOUND_NAMES} onChange={(kind) => { onGrab(); onChange({ kind, seconds: SOUNDS[kind].seconds }); effects.stop(); effects.start({ ...s, kind, seconds: SOUNDS[kind].seconds }); }} />
    {amount("Plays at", "When the sound starts", s.at, 0, Math.max(0.1, total - 0.1), `${s.at.toFixed(2)} s`, (at) => onChange({ at: frame(at) }))}
    {k.long && amount("Length", "How long the sound lasts", s.seconds, 0.2, 10, `${s.seconds.toFixed(1)} s`, (seconds) => onChange({ seconds }))}
    {s.kind === "ticks" && amount("One tick every", "Match this to the pace of a flash sequence", s.every, 1 / 30, 1, `${s.every.toFixed(2)} s`, (every) => onChange({ every }))}
    <Slider label="Volume" hint="How loud this sound is" min={0} max={1} rest={0} value={s.volume} onStart={onGrab} onChange={(volume) => onChange({ volume })} />
    <div className="acts"><Act onClick={onCopy} tip="Make a copy" keys="⌘D"><CopySimple aria-hidden />Duplicate</Act><Act onClick={onRemove} tip="Remove this sound" keys="Delete"><Trash aria-hidden />Remove</Act></div>
  </>;
}
