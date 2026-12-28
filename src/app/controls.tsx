import type { PointerEvent } from "react";
import { Slider as Bar } from "@/components/ui/slider";
import type { Zone } from "../core/grade.ts";
import { tintName } from "../core/explain.ts";
import { Act, Tip } from "./kit.tsx";
import { restOf, showing, valueOf, type Fields, type Settings } from "../core/settings.ts";

type SliderProps = { label: string; hint: string; value: number; min: number; max: number; rest?: number; show?: string; track?: string; step?: number; onStart: () => void; onChange: (v: number) => void };

/** A named slider. With `rest` it fills from its neutral point, counts from there, and a double-click returns to it. */
export function Slider({ label, hint, value, min, max, rest, show, track, step = (max - min) / 200, onStart, onChange }: SliderProps) {
  const n = rest === undefined ? 0 : Math.round(((value - rest) / Math.max(max - rest, rest - min)) * 100), said = show ?? (n > 0 && rest! > min ? `+${n}` : `${n}`);
  return (
    <div className="slider">
      <Tip text={hint}><span>{label}</span></Tip><output>{said}</output>
      <Bar min={min} max={max} step={step} value={value} origin={rest} track={track} aria-label={label} aria-valuetext={said} aria-description={hint}
        onPointerDown={onStart} onKeyDown={(e) => { if (/^(Arrow|Page|Home|End)/.test(e.key) && !e.repeat) onStart(); }} onDoubleClick={() => { if (rest !== undefined) onChange(rest); }} onValueChange={onChange} />
    </div>
  );
}

/** Every setting of an effect, straight from its list. A new setting appears here by itself. Double-click a slider to go back to the usual. */
export function SettingList({ all, set, seconds, onGrab, onChange }: { all: Fields; set: Settings | undefined; seconds: number; onGrab: () => void; onChange: (x: Settings | undefined) => void }) {
  const put = (k: string, x: number) => { const { [k]: _was, ...rest } = set ?? {}, next = Math.abs(x - restOf(all[k], seconds)) < 1e-6 ? rest : { ...rest, [k]: x }; onChange(Object.keys(next).length ? next : undefined); };
  const fields = Object.entries(all);
  return <>{fields.filter(([, f]) => !f.press).map(([k, f]) => { const x = valueOf(all, set, k, seconds); return <Slider key={k} label={f.name} hint={f.hint} min={f.min} max={f.max} step={f.step} rest={restOf(f, seconds)} value={x} show={showing(f, x)} onStart={onGrab} onChange={(y) => put(k, y)} />; })}
    <div className="acts">{fields.filter(([, f]) => f.press).map(([k, f]) => <Act key={k} tip={f.hint} onClick={() => { onGrab(); const x = valueOf(all, set, k, seconds); put(k, x >= f.max ? f.min : x + 1); }}>{f.name}</Act>)}
      <Act disabled={!set} tip="Back to how the effect usually is" onClick={() => { onGrab(); onChange(undefined); }}>Reset settings</Act></div></>;
}

const REACH = 0.08;
export function TintPad({ label, value, onStart, onChange }: { label: string; value: Zone; onStart: () => void; onChange: (z: Zone) => void }) {
  const amount = Math.hypot(value.a, value.b);
  const move = (a: number, b: number) => {
    const k = Math.min(1, REACH / (Math.hypot(a, b) || 1));
    onChange({ a: a * k, b: b * k });
  };
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    move((((e.clientX - r.left) / r.width) * 2 - 1) * REACH, -(((e.clientY - r.top) / r.height) * 2 - 1) * REACH);
  };
  return (
    <div className="tint">
      <div className="pad" role="group" tabIndex={0} aria-label={`${label} tint. Arrow keys move it, Delete clears it.`}
        onPointerDown={(e) => { if (!e.isPrimary) return; onStart(); e.currentTarget.setPointerCapture(e.pointerId); drag(e); }}
        onPointerMove={(e) => { if (e.isPrimary && e.buttons) drag(e); }}
        onDoubleClick={() => onChange({ a: 0, b: 0 })}
        onKeyDown={(e) => {
          const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
          if (d) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) onStart(); move(value.a + d[0] * 0.003, value.b + d[1] * 0.003); }
          if (e.key === "Delete" || e.key === "Backspace") { onStart(); onChange({ a: 0, b: 0 }); }
        }}>
        <i style={{ left: `${50 + (value.a / REACH) * 50}%`, top: `${50 - (value.b / REACH) * 50}%` }} />
      </div>
      <span>{label}</span>
      <small>{amount < 0.004 ? "No tint" : `${tintName(value)} ${Math.round((amount / REACH) * 100)}`}</small>
    </div>
  );
}
