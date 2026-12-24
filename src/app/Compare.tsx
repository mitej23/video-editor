import { SquareSplitHorizontal } from "@phosphor-icons/react";
import type { RefObject } from "react";
import { Choice, Flip } from "./kit.tsx";

/** Seeing the original beside the colours. Every editor compares the same way. */
export type Comparing = "off" | "side" | "slider";
export function CompareControl({ value, onChange }: { value: Comparing; onChange: (x: Comparing) => void }) {
  return <div className="comparing">{value !== "off" && <Choice className="[&>*]:flex-none" label="How to compare" value={value} options={[["side", "Side by side"], ["slider", "Slider"]]} onChange={onChange} />}
    <Flip on={value !== "off"} onChange={(on) => onChange(on ? "side" : "off")} tip="See the original next to your colours" keys="C"><SquareSplitHorizontal aria-hidden /><span>Compare</span></Flip></div>;
}
export const Label = ({ children }: { children: string }) => <b className="which">{children}</b>;

/** The line between before and after. */
export function Wipe({ at, stage, onChange }: { at: number; stage: RefObject<HTMLElement | null>; onChange: (x: number) => void }) {
  const go = (x: number) => onChange(Math.min(0.98, Math.max(0.02, x)));
  return <div className="wipe" role="slider" tabIndex={0} aria-label="Before and after divider" aria-valuemin={2} aria-valuemax={98} aria-valuenow={Math.round(at * 100)} style={{ left: `${at * 100}%` }}
    onPointerDown={(e) => { if (!e.isPrimary) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={(e) => { const r = stage.current?.getBoundingClientRect(); if (e.isPrimary && e.buttons && r) go((e.clientX - r.left) / r.width); }}
    onKeyDown={(e) => { const d = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); go(at + d); } }}><b>Before</b><b>After</b></div>;
}
