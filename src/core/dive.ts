// A dive: the next picture sits small inside this one, and the film zooms into it without stopping. The preview and the film both place pictures from here.
import type { Fields } from "./settings.ts";
import type { Shot } from "./types.ts";

/** Where a picture sits inside the one before: its centre and its width, as parts of the frame. */
export type Spot = { x: number; y: number; size: number; jumps?: number };
export const SPOT: Spot = { x: 0.76, y: 0.24, size: 0.13 };
/** What can be set for it. */
export const DIVE: Fields = {
  x: { name: "Small picture across", hint: "Where this picture waits inside the one before it, from left to right", min: 0, max: 1, rest: SPOT.x, unit: "percent" },
  y: { name: "Small picture down", hint: "Where this picture waits inside the one before it, from top to bottom", min: 0, max: 1, rest: SPOT.y, unit: "percent" },
  jumps: { name: "Jumps a second", hint: "0 zooms smoothly. 6 to 10 moves in small jumps, like stop motion, and rests a moment on each whole picture", min: 0, max: 15, rest: 0, unit: "count" },
  size: { name: "Small picture size", hint: "How large it is while it waits. Smaller means a faster zoom", min: 0.05, max: 0.5, rest: SPOT.size, unit: "percent" },
};
type Run = (Pick<Shot, "transition" | "spot"> & { seconds?: number })[];

/** A film whose first shot is also a dive ends by diving back into it, so it can play round and round. */
export const loops = (shots: Run) => shots.length > 3 && shots[0].transition === "dive";
/** The shot waiting inside this one, or -1. */
const inner = (shots: Run, i: number) => { const j = i + 1 < shots.length ? i + 1 : loops(shots) ? 0 : -1; return j >= 0 && shots[j].transition === "dive" ? j : -1; };
export const diving = (shots: Run, i: number) => (shots[i].transition === "dive" && (i > 0 || loops(shots))) || inner(shots, i) >= 0;
/** How many times the picture grows while this shot is on. */
export const growth = (shots: Run, i: number) => { const j = inner(shots, i); return j < 0 ? 1 : 1 / (shots[j].spot ?? SPOT).size; };

/** In how many steps the zoom inside this shot is drawn; 0 is smooth. */
export const hops = (shots: Run, i: number) => { const j = inner(shots, i), a = j < 0 ? 0 : shots[j].spot?.jumps ?? 0; return a ? Math.max(3, Math.round(a * (shots[i].seconds ?? 2))) : 0; };
/** How far a zoom of n steps is. The first and last step stand still, so a whole picture rests for two of them. The film's own script uses this text too. */
export const hop = (k: number, n: number) => (n ? Math.min(1, Math.floor(k * n + 1e-3) / (n - 1)) : k);

/** Every picture on screen when shot `i` is a part `p` of the way through, outermost first. x and y are the top left corner, s the size, as parts of the frame. */
export function dive(shots: Run, i: number, p: number): { i: number; x: number; y: number; s: number }[] {
  const at = (j: number) => { const o = shots[j].spot ?? SPOT, edge = (c: number) => Math.min(1 - o.size, Math.max(0, c - o.size / 2)); return { x: edge(o.x), y: edge(o.y), s: o.size }; };
  const first = inner(shots, i); if (first < 0) return [{ i, x: 0, y: 0, s: 1 }];
  const goal = at(first), S = growth(shots, i) ** hop(p, hops(shots, i)), still = (c: number) => c / (1 - goal.s); // the point that does not move
  const out = [{ i, x: still(goal.x) * (1 - S), y: still(goal.y) * (1 - S), s: S }];
  for (let j = first; j >= 0 && out.length < 4 && !out.some((o) => o.i === j); j = inner(shots, j)) {
    const o = out.at(-1)!, a = at(j); out.push({ i: j, x: o.x + a.x * o.s, y: o.y + a.y * o.s, s: o.s * a.s });
  }
  return out;
}
