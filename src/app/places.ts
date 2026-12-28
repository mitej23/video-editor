import { useEffect, useRef, useState } from "react";

// Where the traveller was, so coming back to a page finds it as it was left.

export const read = <T,>(key: string, rest: T): T => { try { return { ...rest, ...JSON.parse(localStorage.getItem(key) ?? "null") }; } catch { return rest; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is full or off: only the place is lost */ } };

export type Section = "plan" | "ideas" | "videos" | "photos";
type Places = { at: Partial<Record<Section, string>>; last: string; name: string };
const NOWHERE: Places = { at: {}, last: "", name: "" };
export const placesOf = (slug: string) => read<Places>(`trip.places.${slug}`, NOWHERE);
/** Notes the page being looked at. `name` is set only when it is something half done, to offer on the home page. */
export function notePlace(slug: string, section: Section, route: string, name: string) {
  const p = placesOf(slug); write(`trip.places.${slug}`, { at: { ...p.at, [section]: route }, last: name ? route : p.last, name: name || p.name });
}

export type Spot = { t: number; panel: string; kind: "shot" | "text" | "layer" | "sound" | "sticker"; index: number; view: { z: number; x: number; y: number }; zoom: number };
export const spotOf = (slug: string, id: string) => read<Spot>(`trip.spot.${slug}.${id}`, { t: 0, panel: "shot", kind: "shot", index: 0, view: { z: 1, x: 0, y: 0 }, zoom: 1 });
export const noteSpot = (slug: string, id: string, patch: Partial<Spot>) => write(`trip.spot.${slug}.${id}`, { ...spotOf(slug, id), ...patch });

/** Text being typed, kept until it is used. */
export function useDraft(key: string) {
  const [text, setText] = useState(() => read(`trip.draft.${key}`, { text: "" }).text);
  useEffect(() => { if (text) write(`trip.draft.${key}`, { text }); else localStorage.removeItem(`trip.draft.${key}`); }, [key, text]);
  return [text, setText] as const;
}

const heights = new Map<string, number>();
/** Keeps how far down a page was scrolled. */
export function useScroll<T extends HTMLElement>(key: string) {
  const box = useRef<T>(null);
  useEffect(() => {
    const b = box.current; if (!b) return;
    b.scrollTop = heights.get(key) ?? 0;
    const note = () => { heights.set(key, b.scrollTop); };
    b.addEventListener("scroll", note, { passive: true });
    return () => b.removeEventListener("scroll", note);
  }, [key]);
  return box;
}
