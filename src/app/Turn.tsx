import { Angle, ArrowsClockwise } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Input } from "@/components/ui/input";
import { Slider } from "./controls.tsx";
import { Act, Tip } from "./kit.tsx";

const round = (n: number) => Math.round(n * 10) / 10;
/** Between -180 and 180. */
export const turned = (n: number) => round(((((n + 180) % 360) + 360) % 360) - 180);
/** Settles on level, upright and the corners when close. */
const near = (n: number) => { const spot = Math.round(n / 45) * 45; return Math.abs(n - spot) <= 4 ? spot : Math.round(n); };

/** The handle on the picture. It turns whatever `host` holds around its middle. */
export function TurnHandle({ host, x, y, tilt, onGrab, onTurn }: { host: RefObject<HTMLDivElement | null>; x: number; y: number; tilt: number; onGrab: () => void; onTurn: (tilt: number) => void }) {
  const me = useRef<HTMLDivElement>(null), drag = useRef<{ from: number; at: number; moved: boolean } | null>(null), [far, setFar] = useState(0), [busy, setBusy] = useState(false);
  useLayoutEffect(() => {
    const piece = host.current?.querySelector<HTMLElement>(".tx, .sk"), stage = me.current?.parentElement; if (!piece || !stage) return;
    const reach = piece.offsetHeight / 2 + 24, up = y * stage.clientHeight - reach > 12; setFar(up ? -reach : reach); // below when there is no room above
  });
  const angle = (e: React.PointerEvent) => { const r = me.current!.getBoundingClientRect(); return (Math.atan2(e.clientY - r.top, e.clientX - r.left) * 180) / Math.PI; };
  const end = () => { drag.current = null; setBusy(false); };
  return <div ref={me} className="turner" style={{ left: `${x * 100}%`, top: `${y * 100}%` }}><div style={{ rotate: `${tilt}deg` }}>
    <button type="button" aria-label={`Turn, now ${round(tilt)} degrees`} title="Drag to turn. It settles when level. Double-click to straighten." style={{ top: far }} data-level={tilt === 0}
      onPointerDown={(e) => { if (!e.isPrimary || e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { from: tilt, at: angle(e), moved: false }; }}
      onPointerMove={(e) => { const d = drag.current; if (!d || !e.isPrimary) return; const by = angle(e) - d.at; if (!d.moved) { if (Math.abs(by) < 1) return; d.moved = true; setBusy(true); onGrab(); } onTurn(turned(e.shiftKey ? Math.round((d.from + by) / 15) * 15 : near(turned(d.from + by)))); }}
      onPointerUp={end} onPointerCancel={end} onDoubleClick={() => { onGrab(); onTurn(0); }}><ArrowsClockwise weight="bold" aria-hidden /></button>
    {busy && <output style={{ top: far, rotate: `${-tilt}deg` }}>{round(tilt)}°</output>}</div></div>;
}

/** The exact angle, in the panel. */
export function TurnControl({ tilt, onGrab, onTurn }: { tilt: number; onGrab: () => void; onTurn: (tilt: number) => void }) {
  const [typed, setTyped] = useState(`${round(tilt)}`), at = useRef(tilt); useEffect(() => { if (at.current !== tilt) { at.current = tilt; setTyped(`${round(tilt)}`); } }, [tilt]);
  const set = (n: number) => { at.current = n; onTurn(n); };
  return <div>
    <Slider label="Angle" hint="Turns it. You can also drag the round handle on the picture" min={-180} max={180} rest={0} step={1} show={tilt ? `${round(tilt)}°` : "Level"} value={tilt} onStart={onGrab} onChange={(n) => set(near(n))} />
    <div className="mt-1 mb-3 flex items-center gap-2"><Tip text="Degrees. 0 is exactly level"><span className="text-muted-foreground"><Angle size={18} aria-hidden /></span></Tip>
      <Input aria-label="Angle in degrees" inputMode="decimal" className="w-20 tabular-nums" value={typed} onFocus={onGrab} onChange={(e) => { setTyped(e.target.value); const n = Number(e.target.value.replace(",", ".")); if (e.target.value.trim() && Number.isFinite(n)) set(turned(n)); }} onBlur={() => setTyped(`${round(at.current)}`)} />
      <Act variant="secondary" size="sm" className="ml-auto" disabled={!tilt} onClick={() => { onGrab(); set(0); setTyped("0"); }}>Straighten</Act></div></div>;
}
