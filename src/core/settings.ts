// The settings of an effect, declared once beside the effect. The editor's sliders, the checks on what is saved, and the form and words Claude gets are all made from the same list.
/** `rest` is the value when nothing was chosen; it may depend on how long the shot is. `press` makes it a button that tries the next number, for a choice without a scale. */
export type Field = { name: string; hint: string; min: number; max: number; step?: number; rest: number | ((seconds: number) => number); unit: "count" | "seconds" | "percent" | "degrees"; press?: true };
export type Fields = Record<string, Field>;
export type Settings = Record<string, number>;

export const restOf = (f: Field, seconds: number) => (typeof f.rest === "number" ? f.rest : f.rest(seconds));
export const valueOf = (all: Fields, set: Settings | undefined, key: string, seconds: number) => set?.[key] ?? restOf(all[key], seconds);
/** Keeps known settings inside their limits. What equals the resting value is left out, so it goes on following the shot's length. */
export function tidySettings(all: Fields, raw: unknown, seconds: number): Settings | undefined {
  const given = (raw ?? {}) as Record<string, unknown>, out: Settings = {};
  for (const [k, f] of Object.entries(all)) {
    const x = given[k]; if (typeof x !== "number" || !Number.isFinite(x)) continue;
    const y = Math.min(f.max, Math.max(f.min, f.unit === "count" ? Math.round(x) : x)); if (Math.abs(y - restOf(f, seconds)) > 1e-6) out[k] = y;
  }
  return Object.keys(out).length ? out : undefined;
}
export const showing = (f: Field, x: number) => (f.unit === "count" ? `${Math.round(x)}` : f.unit === "seconds" ? `${x.toFixed(2)} s` : f.unit === "degrees" ? `${Math.round(x)}°` : `${Math.round(x * 100)}%`);
/** The same list, in words, for Claude. */
export const inWords = (all: Fields) => Object.entries(all).filter(([, f]) => !f.press).map(([k, f]) => `${k} ${f.min} to ${f.max} (${f.hint.toLowerCase()}${typeof f.rest === "number" ? `; usually ${f.rest}` : ""})`).join(", ");
