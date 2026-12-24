import type { Guide, Wanted } from "./types.ts";

// The plan made before a trip: which shots to come home with, and how to take them.

const words = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");
const lines = (x: unknown, most: number, max = 200) => (Array.isArray(x) ? x.map((s) => words(s, max)).filter(Boolean).slice(0, most) : []);
const number = (x: unknown, lo: number, hi: number, rest: number) => (Number.isFinite(Number(x)) && x !== null ? Math.min(hi, Math.max(lo, Number(x))) : rest);

/** Repairs what Claude wrote. Shots keep their id through a change, so what was ticked stays ticked. `refs` gives the length of each reference, 0 for a picture. */
export function tidyGuide(raw: unknown, refs: Map<string, number>, before?: Guide | null): Guide | null {
  const g = (raw ?? {}) as Partial<Guide>, had = new Map((before?.shots ?? []).map((s) => [s.id, s])), used = new Set<string>();
  const shots = (Array.isArray(g.shots) ? g.shots : []).slice(0, 30).flatMap((s: Partial<Wanted>): Wanted[] => {
    const name = words(s?.name, 60), what = words(s?.what, 400); if (!name || !what) return [];
    let id = words(s.id, 40); if (!had.has(id) || used.has(id)) { let n = 1; while (used.has(`s${n}`) || had.has(`s${n}`)) n++; id = `s${n}`; } used.add(id);
    const long = refs.get(s.from?.ref ?? ""), kind = s.kind === "photo" ? "photo" : "video", old = had.get(id);
    const at = long ? number(s.from?.at, 0, Math.max(0, long - 0.1), 0) : 0;
    return [{ id, name, what, kind, place: words(s.place, 50) || "Anywhere", how: lines(s.how, 5), light: words(s.light, 160), use: words(s.use, 160), hold: s.hold === "wide" ? "wide" : "tall",
      seconds: kind === "photo" ? 0 : Math.round(number(s.seconds, 1, 60, 5)), count: Math.round(number(s.count, 1, 40, 1)), must: s.must === true,
      ...(long !== undefined && { from: { ref: s.from!.ref, at, seconds: long ? Math.min(long - at, number(s.from?.seconds, 0.5, 8, 2)) : 0 } }), got: old?.got ?? false, clips: old?.clips ?? [] }];
  });
  return shots.length ? { summary: words(g.summary, 600), recipe: lines(g.recipe, 8, 400), setup: lines(g.setup, 8, 300), look: lines(g.look, 10, 300), shots } : null;
}
export const isGot = (s: Wanted) => s.got || s.clips.length > 0;
/** Shots by where they are taken, in the order the plan first names each place. */
export const byPlace = (g: Guide) => { const m = new Map<string, Wanted[]>(); for (const s of g.shots) m.set(s.place, [...(m.get(s.place) ?? []), s]); return [...m]; };
export const facts = (s: Wanted) => [s.count > 1 ? `${s.count} different ${s.kind === "photo" ? "photos" : "clips"}` : s.kind === "photo" ? "Photo" : "Video", s.kind === "video" ? `${s.seconds} seconds${s.count > 1 ? " each" : ""}` : "", s.hold === "tall" ? "Phone upright" : "Phone sideways"].filter(Boolean).join(" · ");
