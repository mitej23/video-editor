export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** The days a trip covers, as short as they can be said. */
export function dates(from: string | null, to: string | null) {
  if (!from || !to) return "";
  const f = (s: string, o: Intl.DateTimeFormatOptions) => new Date(`${s.slice(0, 10)}T12:00`).toLocaleDateString("en-GB", o);
  const full = { day: "numeric", month: "short", year: "numeric" } as const;
  return from.slice(0, 10) === to.slice(0, 10) ? f(to, full) : `${f(from, from.slice(0, 7) === to.slice(0, 7) ? { day: "numeric" } : from.slice(0, 4) === to.slice(0, 4) ? { day: "numeric", month: "short" } : full)} – ${f(to, full)}`;
}
