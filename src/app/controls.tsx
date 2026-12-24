import type { PointerEvent } from "react";
import { Slider as Bar } from "@/components/ui/slider";
import type { Zone } from "../core/grade.ts";
import { tintName } from "../core/explain.ts";
import { Tip } from "./kit.tsx";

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
