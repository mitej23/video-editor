import { ArrowClockwise, ArrowCounterClockwise, ArrowLeft, ArrowsLeftRight, CaretLeft, CaretRight, CopySimple, Keyboard, Minus, Palette, Plus, Scissors, Sparkle, SquaresFour, StackPlus, StackMinus, TextT, Trash } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { View } from "../../server/projects.ts";
import { EFFECTS, ENTRANCES, EXITS, LOOKS, PLACES, TRANSITIONS, type Effect, type Entrance, type Exit, type TextKind, type Transition } from "../core/catalogue.ts";
import { MIN_SHOT, clipsOf, framing, freeTrack, layout, lengthOf, lookToGrade, pickFlashes, pictureSize, slowestFor } from "../core/plan.ts";
import { SOUNDS, type SoundKind } from "../core/sounds.ts";
import { queue } from "../core/voices.ts";
import { DIVE, SPOT, loops, type Spot } from "../core/dive.ts";
import { showing } from "../core/settings.ts";
import type { Parts, Recipe } from "../core/recipes.ts";
import { wall, type Change } from "../core/wall.ts";
import { SIZES, STYLES, type Aspect, type Clip, type ClipGrade, type Layer, type Look, type Shot, type Sound, type Sticker, type Text, type Video } from "../core/types.ts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ContextMenuItem, ContextMenuSeparator, ContextMenuShortcut } from "@/components/ui/context-menu";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { nameOf } from "./api.ts";
import { Slider } from "./controls.tsx";
import { FlashPanel } from "./FlashTools.tsx";
import { Effects, SOUND_NAMES, SoundLane, SoundPanel, type SoundRow } from "./SoundTools.tsx";
import { needs, urlOf } from "./sources.ts";
import { Act, Choice, Option, Pick as Chooser, Words, inControl } from "./kit.tsx";
import { Playhead, Preview, type Hands, type LayerRow, type Shared, useTime, usePlaying } from "./Preview.tsx";
import { Ask } from "./Ask.tsx";
import { ClipCompare } from "./ClipCompare.tsx";
import { CompareControl, Label, Wipe, type Comparing } from "./Compare.tsx";
import { DownloadVideo } from "./Download.tsx";
import { GradeTools, TOOLS, type ColourPanel } from "./GradeTools.tsx";
import { noteSpot, spotOf } from "./places.ts";
import { SAMPLES, TextLane, TextPanel, type TextRow } from "./TextTools.tsx";
import { Track, type Row } from "./Track.tsx";
import { STICKERS, kindInfo, type StickerKind } from "../core/catalogue.ts";
import { STICKER_NAMES, StickerLane, StickerPanel, type StickerRow } from "./StickerTools.tsx";
import { VoicePanel } from "./VoicePanel.tsx";
import { WallLane, WallPanel } from "./WallTools.tsx";
import { KeepRecipe, useMyRecipes } from "./MyRecipes.tsx";
import { RecipeDialog, type Where } from "./Recipes.tsx";

type Send = (url: string, body?: unknown) => Promise<boolean>;
export type AddClip = { current: ((id: string, top: boolean) => void) | null };
const frame = (s: number) => Math.round(s * 30) / 30;
const STYLE_NAMES = { editorial: "Elegant", bold: "Bold", clean: "Clean", film: "Film", wide: "Wide" };
const SHAPES: Record<Aspect, string> = { "9:16": "Vertical, for phones", "4:5": "Tall post", "1:1": "Square", "16:9": "Widescreen" };
let keyed = 0;
type Edit = Omit<Video, "shots" | "texts" | "layers" | "sounds" | "stickers"> & { stickers: StickerRow[]; shots: Row[]; texts: TextRow[]; layers: LayerRow[]; sounds: SoundRow[] }; // each with a stable identity while things move about
const strip = (v: Edit): Video => ({ ...v, shots: v.shots.map(({ key: _k, ...s }) => s), texts: v.texts.map(({ key: _k, ...t }) => t), layers: v.layers.map(({ key: _k, ...l }) => l), sounds: v.sounds.map(({ key: _k, ...s }) => s), stickers: v.stickers.map(({ key: _k, ...s }) => s) });
const named = (all: Record<string, { name: string }>) => Object.entries(all).map(([k, e]) => [k, e.name] as [string, string]);
/** Replaces the shots, keeping each text and layer with the shot it started on. */
function withShots(v: Edit, shots: Row[]): Edit {
  if (shots[0].transition !== "cut" && !loops(shots)) shots = [{ ...shots[0], transition: "cut" }, ...shots.slice(1)];
  const before = layout(v.shots), after = layout(shots), total = lengthOf(shots);
  const shift = (from: number, seconds: number) => {
    const i = before.findLastIndex((x) => x.start <= from + 1e-3), j = shots.findIndex((s) => s.key === v.shots[i]?.key);
    const start = frame(Math.max(0, Math.min(total - 0.5, j < 0 ? from : after[j].start + from - before[i].start)));
    return [start, Math.min(seconds, frame(total - start))] as const;
  };
  const layers: LayerRow[] = [];
  for (const l of v.layers) { const [at, seconds] = shift(l.at, l.seconds), track = freeTrack(layers, at, seconds, l.track); layers.push({ ...l, at, seconds, track: track < 0 ? l.track : track }); }
  return { ...v, shots, layers, texts: v.texts.map((t) => { const [start, seconds] = shift(t.start, t.seconds); return { ...t, start, seconds }; }), sounds: v.sounds.map((s) => ({ ...s, at: shift(s.at, s.seconds)[0] })), stickers: v.stickers.map((s) => { const [at, seconds] = shift(s.at, s.seconds); return { ...s, at, seconds }; }),
    ...(v.voice && { voice: { ...v.voice, lines: queue(v.voice.lines.map((l) => ({ ...l, at: shift(l.at, l.seconds)[0] })), total) } }) };
}

export function Editor({ p, video, send, adder, onError }: { p: View; video: Video; send: Send; adder: AddClip; onError: (m: string) => void }) {
  const [spot] = useState(() => spotOf(p.slug, video.id)); // where it was left
  const [v, setV] = useState<Edit>(() => ({ ...video, shots: video.shots.map((s) => ({ ...s, key: ++keyed })), texts: video.texts.map((t) => ({ ...t, key: ++keyed })), layers: video.layers.map((l) => ({ ...l, key: ++keyed })), sounds: video.sounds.map((s) => ({ ...s, key: ++keyed })), stickers: (video.stickers ?? []).map((s) => ({ ...s, key: ++keyed })) }));
  const [stick, setStick] = useState(() => (spot.kind === "sticker" ? v.stickers[spot.index]?.key ?? 0 : 0)); // the selected sticker
  const [noise, setNoise] = useState(() => (spot.kind === "sound" ? v.sounds[spot.index]?.key ?? 0 : 0)), effects = useRef<Effects>(null!); effects.current ??= new Effects(); // the selected sound effect
  useEffect(() => () => effects.current.close(), []);
  const [round] = useState(p.prior[video.id]?.n ?? 0), [adding, setAdding] = useState(false);
  const was = <T extends { key: number }>(kind: string, all: T[]) => (spot.kind === kind ? all[spot.index]?.key ?? 0 : 0);
  const [over, setOver] = useState(() => was("layer", v.layers)); // the selected layer
  const [comparing, setComparing] = useState<Comparing>("off"), [wipe, setWipe] = useState(0.5), shared = useRef<Shared | null>(null), frame0 = useRef<HTMLDivElement>(null);
  const [muted, setMuted] = useState(false), [view, setView] = useState(spot.view), copied = useRef<{ shot?: Shot; text?: TextRow; layer?: LayerRow; sound?: SoundRow }>({});
  const [word, setWord] = useState(() => was("text", v.texts)); // the selected text
  const [picked, setPicked] = useState(() => was("shot", v.shots) || v.shots[0].key);
  const [panel, setPanel] = useState<PanelId>(() => (PANELS.includes(spot.panel as PanelId) ? spot.panel as PanelId : "shot"));
  const [tone, setTone] = useState<ColourPanel | "whole">("match");
  const [history, setHistory] = useState<{ past: Edit[]; future: Edit[] }>({ past: [], future: [] });
  const [saved, setSaved] = useState(true);
  const head = useRef<Playhead>(null!); if (!head.current) { head.current = new Playhead(); head.current.t = Math.max(0, Math.min(spot.t, lengthOf(video.shots) - 1 / 30)); }
  const h = head.current, stage = useRef<HTMLDivElement>(null);
  // Notes where things are, so coming back finds them the same.
  useEffect(() => {
    const [kind, index] = stick ? ["sticker", v.stickers.findIndex((s) => s.key === stick)] as const : noise ? ["sound", v.sounds.findIndex((s) => s.key === noise)] as const : word ? ["text", v.texts.findIndex((s) => s.key === word)] as const : over ? ["layer", v.layers.findIndex((s) => s.key === over)] as const : ["shot", v.shots.findIndex((s) => s.key === picked)] as const;
    noteSpot(p.slug, video.id, { panel, kind, index: Math.max(0, index), view });
  }, [panel, stick, noise, word, over, picked, view, v]);
  useEffect(() => {
    let due: ReturnType<typeof setTimeout> | undefined; const note = () => { due = undefined; noteSpot(p.slug, video.id, { t: h.t }); }, stop = h.subscribe(() => { due ??= setTimeout(note, 250); });
    return () => { stop(); if (due) { clearTimeout(due); note(); } };
  }, []);
  const clips = useMemo(() => new Map(p.clips.map((c) => [c.id, c])), [p.clips]);
  const plain = useMemo(() => strip(v), [v]), places = useMemo(() => layout(v.shots), [v.shots]);
  const at = Math.max(0, v.shots.findIndex((s) => s.key === picked)), shot = v.shots[at], clip = clips.get(shot.clip);
  // Flash sequences are only prepared once a change has settled.
  const [settled, setSettled] = useState(plain); useEffect(() => { const t = setTimeout(() => setSettled(plain), 450); return () => clearTimeout(t); }, [plain]);
  const needOf = (s: Shot | Layer) => needs(p, settled, s);
  const own = (([x]) => (x.run ? "" : x.clip))([v.layers.find((l) => l.key === over) ?? shot]); // comparing shows this clip whole, even when the video only uses a cut-out of it
  const used = useMemo(() => [...[...settled.shots, ...settled.layers].map(needOf), ...(comparing === "off" ? [] : [...settled.shots, ...settled.layers].filter((s) => s.run).map((s) => needs(p, settled, s, true))), ...(comparing !== "off" && own ? [own] : [])], [settled, p.plan, p.tripLook, comparing, own]), needed = new Set(used);
  // Clips are prepared from the playhead onwards, so the part being looked at is ready first.
  const ready = useProxies(p, used, () => { const i = Math.max(0, places.findLastIndex((x) => x.start <= h.t)); return [...v.layers.filter((l) => h.t < l.at + l.seconds && h.t > l.at - 3).map(needOf), ...v.shots.slice(i).map(needOf)]; }), done = [...needed].filter((id) => ready.has(id)).length;

  // Saves shortly after the last change, and at once when leaving. Rendering waits for "Make new version".
  const unsaved = useRef<Edit | null>(null), flush = useRef(async () => {});
  flush.current = async () => {
    const u = unsaved.current; if (!u) return; unsaved.current = null; const ok = await send("/edit", { id: v.id, video: strip(u), round }); if (!ok) unsaved.current ??= u; setSaved(ok && !unsaved.current); };
  const put = (raw: Edit) => {
    // A photo or clip that was already coloured brings its colours when it joins the video.
    const had = new Set(clipsOf(v)), joined = clipsOf(raw).filter((id) => !had.has(id) && p.grades[id] && !raw.grades?.[id]), next = joined.length ? { ...raw, grades: { ...raw.grades, ...Object.fromEntries(joined.map((id) => [id, p.grades[id]])) } } : raw;
    unsaved.current = next; setSaved(false); setV(next); };
  useEffect(() => { const t = setTimeout(() => flush.current(), 500); return () => clearTimeout(t); }, [v]);
  useEffect(() => { const go = () => { flush.current(); }; addEventListener("pagehide", go); return () => { removeEventListener("pagehide", go); go(); }; }, []);

  const remember = () => setHistory((x) => ({ past: [...x.past.slice(-99), v], future: [] }));
  const undo = () => { const last = history.past.at(-1); if (last) { setHistory({ past: history.past.slice(0, -1), future: [v, ...history.future] }); put(last); } };
  const redo = () => { const next = history.future[0]; if (next) { setHistory({ past: [...history.past, v], future: history.future.slice(1) }); put(next); } };
  const paint = (all: Record<string, ClipGrade | null>) => put({ ...v, grades: Object.fromEntries(Object.entries({ ...v.grades, ...all }).filter((x): x is [string, ClipGrade] => !!x[1])) });
  const change = (patch: Partial<Shot>, key = shot.key) => put(withShots(v, v.shots.map((s) => (s.key === key ? { ...s, ...patch } : s))));
  const step = (patch: Partial<Shot>) => { remember(); change(patch); };
  const film = (patch: Partial<Edit>) => put({ ...v, ...patch });
  const [idle, setIdle] = useState(false); // nothing is selected
  const [card, setCard] = useState(-1), kept = useMyRecipes(onError), [shelf, setShelf] = useState(false); // the selected card of an open wall
  const [wide0, tall0] = pictureSize(v), open = !!shot.wall && !shot.run && !idle && !word && !over && !noise && !stick, wallCards = useMemo(() => (open ? wall(shot.wall!.length, shot.seconds, wide0 / tall0, shot) : []), [open, shot, wide0, tall0]);
  const changeCard = (id: number, patch: Change | null) => {
    const { [id]: was, ...rest } = shot.wallOwn ?? {}, next = patch && Object.fromEntries(Object.entries({ ...was, ...patch }).filter(([, x]) => x !== undefined)) as Change;
    const all = next && Object.keys(next).length ? { ...rest, [id]: next } : rest; change({ wallOwn: Object.keys(all).length ? all : undefined }); if (patch?.off) setCard(-1); };
  /** Selects a card and, if it is not on screen, goes to a moment when it is. */
  const pickCard = (id: number) => { setCard(id); const c = wallCards.find((x) => x.id === id), from = places[at].start; if (c && (h.t < from + c.look.at || h.t > from + shot.seconds * 0.9)) h.set(from + Math.min(shot.seconds * 0.9, c.look.at + 0.35), false); };
  const clear = () => { setIdle(true); setCard(-1); setStick(0); setWord(0); setOver(0); setNoise(0); if (panel === "text") setPanel("shot"); };
  const select = (kind: "shot" | "text" | "layer" | "sound" | "sticker", key: number) => { setIdle(false); setCard(-1); setStick(kind === "sticker" ? key : 0); setNoise(kind === "sound" ? key : 0); if (kind === "shot") setPicked(key); setWord(kind === "text" ? key : 0); setOver(kind === "layer" ? key : 0); setPanel(kind === "text" ? "text" : "shot"); };
  const pick = (i: number) => { const s = v.shots[i]; if (!s) return; select("shot", s.key); if (h.t < places[i].start || h.t >= places[i].start + s.seconds) h.set(places[i].start + (places[i].overlap || 0) + 0.001, false); };
  const layer = v.layers.find((l) => l.key === over);
  const relayer = (patch: Partial<Layer>, key = over) => put({ ...v, layers: v.layers.map((l) => (l.key === key ? { ...l, ...patch } : l)) });
  const stepLayer = (patch: Partial<Layer>) => { remember(); relayer(patch); };
  const pickLayer = (l: LayerRow) => { select("layer", l.key); if (h.t < l.at || h.t >= l.at + l.seconds) h.set(l.at + Math.min(0.5, l.seconds / 2), false); };
  /** Puts a piece of a clip on top, on the first row with room. */
  const addLayer = (piece: Pick<Shot, "clip" | "start" | "seconds" | "speed" | "focusX" | "focusY" | "zoom" | "sound" | "run" | "each">, at: number, want = 0, extra: Partial<Layer> = PLACES.corner, base = v) => {
    const total = lengthOf(base.shots), from = frame(Math.max(0, Math.min(at, total - MIN_SHOT))), seconds = Math.min(piece.seconds, frame(total - from)), track = freeTrack(base.layers, from, seconds, want);
    if (track < 0) return;
    const { x, y, w, h: tall, round, opacity = 1, enter = "fade", leave = enter === "cut" ? "cut" : "fade", come = Math.min(0.4, seconds / 2), go = Math.min(0.25, seconds / 2), person } = { ...PLACES.corner, ...extra } as Layer;
    const l: LayerRow = { key: ++keyed, clip: piece.clip, start: piece.start, seconds, speed: piece.speed, focusX: piece.focusX, focusY: piece.focusY, zoom: piece.zoom, sound: piece.sound, at: from, track, x, y, w, h: tall, round, opacity, enter, leave, come, go, ...(person && { person }), ...(piece.run && { run: piece.run, each: piece.each }) };
    remember(); put({ ...base, layers: [...base.layers, l] }); select("layer", l.key); if (h.t < from || h.t >= from + seconds) h.set(from + 0.5, false);
  };
  const dropLayer = () => { remember(); put({ ...v, layers: v.layers.filter((l) => l.key !== over) }); setOver(0); };

  const move = (from: number, to: number) => { if (to < 0 || to >= v.shots.length || to === from) return; remember(); const shots = [...v.shots], [s] = shots.splice(from, 1); shots.splice(to, 0, s); put(withShots(v, shots)); };
  const remove = () => { if (v.shots.length < 2) return; remember(); const shots = v.shots.filter((s) => s !== shot); put(withShots(v, shots)); setPicked((shots[at] ?? shots[at - 1]).key); };
  const insert = (s: Shot, index = at + 1) => { remember(); const row = { ...s, key: ++keyed }; put(withShots(v, v.shots.toSpliced(index, 0, row))); select("shot", row.key); };
  const text = v.texts.find((t) => t.key === word);
  const retext = (patch: Partial<Text>, key = word) => put({ ...v, texts: v.texts.map((t) => (t.key === key ? { ...t, ...patch } : t)) });
  const pickText = (t: TextRow) => { select("text", t.key); if (h.t < t.start || h.t >= t.start + t.seconds) h.set(t.start + Math.min(1.3, t.seconds * 0.6), false); };
  const addText = (kind: TextKind, from?: TextRow) => {
    remember();
    const total = lengthOf(v.shots), start = frame(Math.max(0, Math.min(h.t, total - 1.5))), low = kind === "place" || kind === "message";
    const t: TextRow = from ? { ...from, key: ++keyed, y: Math.min(0.9, from.y + 0.08) } : { key: ++keyed, words: SAMPLES[kind], detail: kind === "place" ? p.name : "", kind, start, seconds: frame(Math.min(3, total - start)), x: low ? 0.36 : 0.5, y: low ? 0.68 : 0.42, size: 1, colour: kind === "marker" || kind === "circle" || kind === "underline" ? "sun" : "white" };
    put({ ...v, texts: [...v.texts, t] }); select("text", t.key); h.set(t.start + Math.min(1.3, t.seconds * 0.6), false);
  };
  const sticker = v.stickers.find((s) => s.key === stick), restick = (patch: Partial<Sticker>, key = stick) => put({ ...v, stickers: v.stickers.map((s) => (s.key === key ? { ...s, ...patch } : s)) });
  const pickSticker = (s: StickerRow) => { select("sticker", s.key); if (h.t < s.at || h.t >= s.at + s.seconds) h.set(s.at + Math.min(0.5, s.seconds * 0.6), false); };
  const addSticker = (kind: StickerKind, from?: StickerRow) => {
    const end = lengthOf(v.shots), at = frame(Math.max(0, Math.min(h.t, end - 0.5))), s0 = v.shots[Math.max(0, places.findLastIndex((x) => x.start <= at))], x0 = places[v.shots.indexOf(s0)].start, k = kindInfo(kind);
    const s: StickerRow = from ? { ...from, key: ++keyed, x: Math.min(0.95, from.x + 0.06), y: Math.min(0.95, from.y + 0.04) } : { key: ++keyed, kind, at, seconds: frame(Math.min(3, end - at)), x: 0.5, y: 0.45, size: kind === "postcard" ? 0.8 : kind === "print" ? 0.6 : kind === "cutout" ? 0.45 : 0.25, tilt: kind === "arrow" || kind === "cloth" ? 0 : -6, words: k.words ?? "", colour: kind === "arrow" ? "lilac" : "pink", ...(k.clip && { clip: s0.clip, start: s0.start + (at - x0) * s0.speed }) };
    remember(); put({ ...v, stickers: kind === "cloth" && !from ? [s, ...v.stickers] : [...v.stickers, s] }); select("sticker", s.key); };
  const dropSticker = () => { remember(); put({ ...v, stickers: v.stickers.filter((s) => s.key !== stick) }); setStick(0); };
  const dropText = () => { remember(); put({ ...v, texts: v.texts.filter((t) => t.key !== word) }); setWord(0); };
  const pieceOf = (id: string): Shot | null => {
    const c = clips.get(id); if (!c) return null;
    const m = p.notes[id]?.moments[0], start = c.kind === "photo" ? 0 : Math.min(m?.start ?? 0, Math.max(0, c.seconds - 0.6));
    const seconds = frame(c.kind === "photo" ? 2.5 : Math.min(2.5, m ? Math.max(1, m.end - m.start) : 2.5, c.seconds - start - 0.1));
    return { clip: id, start, seconds, speed: 1, focusX: 0.5, focusY: 0.5, fit: "fill", move: "none", sound: c.audio ? 0.8 : 0, transition: "cut", effect: "none", zoom: 1, caption: "" };
  };
  // A layer starts silent, so it does not talk over the film.
  adder.current = (id, top) => { const s = pieceOf(id); if (!s) return; if (top) addLayer({ ...s, sound: 0 }, h.t); else insert(s); };
  const dropClip = (id: string, to: { index: number } | { at: number; track: number }) => { const s = pieceOf(id); if (!s) return; if ("index" in to) insert(s, to.index); else addLayer({ ...s, sound: 0 }, to.at, to.track); };
  const lift = () => { if (v.shots.length < 2) return; const base = withShots(v, v.shots.filter((s) => s !== shot)); addLayer(shot, Math.min(places[at].start, lengthOf(base.shots) - shot.seconds), 0, PLACES.corner, base); };
  const lower = () => { if (!layer) return; const i = places.findIndex((x) => x.start >= layer.at - 0.01), { clip, start, seconds, speed, focusX, focusY, zoom, sound, run, each } = layer; remember();
    const row: Row = { key: ++keyed, clip, start, seconds, speed, focusX, focusY, zoom, sound, fit: "fill", move: "none", transition: "cut", effect: "none", caption: "", ...(run && { run, each }) };
    put(withShots({ ...v, layers: v.layers.filter((l) => l !== layer) }, v.shots.toSpliced(i < 0 ? v.shots.length : i, 0, row))); select("shot", row.key); };
  // Ready-made pieces, built from the traveller's own best moments.
  const total = lengthOf(v.shots), flash = (count: number) => pickFlashes(p.clips, p.notes, count, v.shots.length + v.layers.length), here = () => frame(Math.max(0, Math.min(h.t, total - 0.5)));
  const runOf = (seconds: number): Shot => { const run = flash(Math.min(80, Math.ceil(seconds * 6))); return { clip: run[0].clip, start: run[0].start, seconds: frame(seconds), speed: 1, focusX: 0.5, focusY: 0.5, fit: "fill", move: "none", sound: 0, transition: "cut", effect: "none", zoom: 1, caption: "", run, each: 1 / 6 }; };
  const addSlit = () => { const at = here(), s = runOf(Math.min(5, total - at)); addLayer(s, at, 0, { ...PLACES.full, opacity: 1, enter: "open", leave: "cut", come: Math.max(0.1, s.seconds * 0.7), go: 0.25 }); };
  const addStrips = () => {
    const at = here(), end = Math.min(total, at + 3.4), gap = Math.min(0.15, (end - at) / 12), layers = [...v.layers];
    flash(6).forEach((x, i) => { const from = frame(at + i * gap), seconds = frame(end - from), track = freeTrack(layers, from, seconds, 0), c = clips.get(x.clip)!; if (track < 0 || seconds < MIN_SHOT) return;
      const start = c.kind === "photo" ? 0 : Math.max(0, Math.min(x.start, c.seconds - seconds - 0.1)), fits = c.kind === "photo" || c.seconds > seconds + 0.1, { name: _n, ...spot } = PLACES[`strip${i + 1}` as "strip1"];
      layers.push({ key: ++keyed, clip: x.clip, start, seconds: fits ? seconds : frame(c.seconds - 0.1), speed: 1, focusX: 0.5, focusY: 0.5, zoom: 1, sound: 0, at: from, track, ...spot, opacity: 1, enter: "flash", leave: "squeeze", come: Math.min(0.13, seconds / 2), go: Math.min(1.2, seconds / 2) }); });
    remember(); put({ ...v, layers }); if (layers.length > v.layers.length) select("layer", layers[v.layers.length].key);
  };
  /** Adds a recipe, already filled with words and pictures. */
  const addRecipe = (_r: Recipe, made: Parts, where: Where) => {
    if (v.shots.length + made.shots.length > 150 || v.layers.length + made.layers.length > 40 || v.texts.length + made.texts.length > 40) return onError("This video is too full for that recipe. Remove some layers or texts first.");
    const index = where === "start" ? 0 : where === "end" ? v.shots.length : at + 1, keep = <T extends object>(all: T[]) => all.map((x) => ({ ...x, key: ++keyed })), rows = keep(made.shots); if (!index) rows[0] = { ...rows[0], transition: "cut", spot: undefined };
    const base = withShots(v, v.shots.toSpliced(index, 0, ...rows)), from = layout(base.shots)[index].start, layers = [...base.layers];
    for (const l of keep(made.layers)) { const when = frame(from + l.at), track = freeTrack(layers, when, l.seconds, l.track); if (track >= 0) layers.push({ ...l, at: when, track }); }
    remember(); put({ ...base, layers, texts: [...base.texts, ...keep(made.texts).map((t) => ({ ...t, start: frame(from + t.start) }))], sounds: [...base.sounds, ...keep(made.sounds).map((s) => ({ ...s, at: from + s.at }))], stickers: [...base.stickers, ...keep(made.stickers ?? []).map((s) => ({ ...s, at: frame(from + s.at) }))], ...(made.grades && { grades: { ...made.grades, ...base.grades } }) });
    setShelf(false); select("shot", rows[0].key); h.set(from + 0.01, false);
  };
  const under = () => { const i = Math.max(0, places.findLastIndex((x) => x.start <= h.t)); return { s: v.shots[i], x: places[i] }; };
  const addPerson = () => { const { s, x } = under(), { run: _r, ...plain } = s; addLayer({ ...plain, sound: 0 }, x.start, 7, { ...PLACES.full, opacity: 1, enter: "cut", leave: "cut", person: true }); };
  const addSound = (kind: SoundKind, from?: SoundRow) => { remember(); const s: SoundRow = { ...(from ?? { kind, seconds: SOUNDS[kind].seconds, volume: 0.6, every: 1 / 15 }), at: from ? frame(Math.min(total - 0.1, from.at + from.seconds)) : here(), key: ++keyed }; put({ ...v, sounds: [...v.sounds, s] }); select("sound", s.key); effects.current.stop(); effects.current.start(s); };
  const sound = v.sounds.find((s) => s.key === noise), resound = (patch: Partial<Sound>, key = noise) => put({ ...v, sounds: v.sounds.map((s) => (s.key === key ? { ...s, ...patch } : s)) });
  const dropSound = () => { remember(); put({ ...v, sounds: v.sounds.filter((s) => s.key !== noise) }); setNoise(0); };
  const pickSound = (s: SoundRow) => { select("sound", s.key); h.set(Math.min(total - 1 / 30, s.at), false); };
  const copy = () => { if (idle) return; copied.current = sound ? { sound } : text ? { text } : layer ? { layer } : { shot: strip({ ...v, shots: [shot] }).shots[0] }; };
  const paste = (c = copied.current, beside = false) => { if (c.sound) addSound(c.sound.kind, beside ? c.sound : { ...c.sound, at: h.t - c.sound.seconds }); else if (c.text) addText(c.text.kind, beside ? c.text : { ...c.text, start: frame(Math.min(h.t, lengthOf(v.shots) - 0.5)) }); else if (c.layer) addLayer(c.layer, beside ? c.layer.at + c.layer.seconds : h.t, c.layer.track, c.layer); else if (c.shot) insert(c.shot); };
  const twin = () => { if (idle) return; if (sticker) return addSticker(sticker.kind, sticker); const keep = copied.current; copy(); paste(copied.current, true); copied.current = keep; };
  useEffect(() => () => { adder.current = null; }, [adder]);
  /** The pictures of a flash sequence still to come after a split. */
  const rest = (s: Pick<Shot, "run" | "each">, first: number) => { if (!s.run) return {}; const n = Math.round(first / s.each!) % s.run.length; return { run: [...s.run.slice(n), ...s.run.slice(0, n)] }; };
  const split = () => {
    if (layer) {
      const first = frame(h.t - layer.at); if (first < MIN_SHOT || layer.seconds - first < MIN_SHOT) return;
      const second: LayerRow = { ...layer, key: ++keyed, at: frame(layer.at + first), seconds: frame(layer.seconds - first), start: clips.get(layer.clip)?.kind === "photo" || layer.run ? layer.start : layer.start + first * layer.speed, enter: "cut", ...rest(layer, first) };
      remember(); put({ ...v, layers: v.layers.flatMap((l) => (l === layer ? [{ ...l, seconds: first, leave: "cut" as const, come: Math.min(l.come, first) }, { ...second, go: Math.min(l.go, second.seconds) }] : [l])) }); return select("layer", second.key);
    }
    const i = Math.max(0, places.findLastIndex((x) => x.start <= h.t)), s = v.shots[i], first = frame(h.t - places[i].start);
    if (first < MIN_SHOT || s.seconds - first < MIN_SHOT) return;
    remember();
    const second = { ...s, key: ++keyed, start: clips.get(s.clip)?.kind === "photo" || s.run ? s.start : s.start + first * s.speed, wall: undefined, wallSet: undefined, wallOwn: undefined, ...rest(s, first), seconds: frame(s.seconds - first), transition: "cut" as const, caption: "" };
    put(withShots(v, v.shots.toSpliced(i, 1, { ...s, seconds: first }, second))); select("shot", second.key);
  };
  const toggle = () => { if (!h.playing && h.t >= lengthOf(v.shots) - 0.1) h.set(0, true); else h.set(h.t, !h.playing); };

  // The view: how closely the picture is looked at. It never changes the film.
  const zoomView = (z: number, cx = 0, cy = 0) => setView((o) => { const next = Math.max(0.25, Math.min(8, z)), k = next / o.z; return next <= 1 ? { z: next, x: 0, y: 0 } : { z: next, x: cx - (cx - o.x) * k, y: cy - (cy - o.y) * k }; });
  const wheel = useRef((_: WheelEvent) => {});
  wheel.current = (e) => {
    const r = stage.current!.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomView(view.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.004)), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); }
    else if (view.z > 1) { e.preventDefault(); setView((o) => ({ ...o, x: Math.max(-r.width * o.z / 2, Math.min(r.width * o.z / 2, o.x - e.deltaX)), y: Math.max(-r.height * o.z / 2, Math.min(r.height * o.z / 2, o.y - e.deltaY)) })); }
  };
  useEffect(() => { const b = stage.current!, go = (e: WheelEvent) => wheel.current(e); b.addEventListener("wheel", go, { passive: false }); return () => b.removeEventListener("wheel", go); }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, mod = e.metaKey || e.ctrlKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === "s") { e.preventDefault(); flush.current(); return; } // instead of the browser saving the page
      if (inControl(e)) return;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); twin(); }
      else if (mod && e.key.toLowerCase() === "c") { if (!getSelection()?.toString()) copy(); }
      else if (mod && e.key.toLowerCase() === "v") paste();
      else if (mod) return;
      else if (e.key === " " && !el.closest("button:not(.shot), a")) { e.preventDefault(); toggle(); }
      else if (e.key.toLowerCase() === "s") split();
      else if (e.key.toLowerCase() === "c") compare(comparing === "off" ? "side" : "off");
      else if (e.key.toLowerCase() === "t") { setWord(0); setOver(0); setPanel("text"); }
      else if (e.key === "Backspace" || e.key === "Delete") { e.preventDefault(); if (card > 0) { remember(); changeCard(card, { off: true }); } else if (card === 0) return; else if (stick) dropSticker(); else if (noise) dropSound(); else if (word) dropText(); else if (over) dropLayer(); else if (!idle) remove(); }
      else if (e.key === "+" || e.key === "=") zoomView(view.z * 1.25);
      else if (e.key === "-") zoomView(view.z / 1.25);
      else if (e.key === "0") setView({ z: 1, x: 0, y: 0 });
      else if (e.key.toLowerCase() === "m") setMuted(!muted);
      else if (e.key === "Escape") { if (card >= 0) setCard(-1); else clear(); }
      else if (/^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); h.set(Math.max(0, Math.min(lengthOf(v.shots) - 1 / 30, h.t + ((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 30 : 1)) / 30)), false); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  const [w, hh] = pictureSize(v);
  const room = shot.run ? 0 : clip && clip.kind === "video" ? clip.seconds - 0.05 : 0;
  const longest = shot.run ? 20 : clip?.kind === "photo" ? 10 : Math.min(120, (room - shot.start) / shot.speed);
  const slider = (label: string, hint: string, key: "sound", rest: number) => <Slider label={label} hint={hint} min={0} max={1} rest={rest} value={shot[key]} onStart={remember} onChange={(x) => change({ [key]: x })} />;
  const look = (label: string, hint: string, key: keyof Look, min: number, max: number, rest: number) => <Slider label={label} hint={hint} min={min} max={max} rest={rest} value={v.look[key]} onStart={remember} onChange={(x) => film({ look: { ...v.look, [key]: x } })} />;
  const words = (label: string, value: string, max: number, on: (s: string) => void, hint = "") => <Words label={label} value={value} maxLength={max} placeholder={hint} onFocus={remember} onChange={(e) => on(e.target.value)} />;
  const choose = <T extends string>(label: string, value: T, options: [T, string][], on: (x: T) => void, off = false) => <Chooser label={label} value={value} disabled={off} options={options} onChange={on} />;
  const toColour = () => {
    // Colours the picture on screen: if what is selected is not showing, the shot at the playhead is taken instead.
    const [from, long] = layer ? [layer.at, layer.seconds] : [places[at].start, shot.seconds];
    if (h.t < from - 0.01 || h.t >= from + long) select("shot", v.shots[Math.max(0, places.findLastIndex((x) => x.start <= h.t))].key);
    setPanel("colour"); if (tone === "whole") setTone("match"); };
  // Colours belong to a clip, so comparing starts with the one being coloured.
  const compare = (x: Comparing) => { if (x !== "off" && comparing === "off" && (panel !== "colour" || tone !== "whole")) toColour(); setComparing(x); };
  // The selected layer or shot is what the colour tools change. A flash sequence has many clips, so it only follows the whole video.
  const toned = layer ?? shot, tonedClip = toned.run ? undefined : clips.get(toned.clip), all = clipsOf(plain), base = p.tripLook ?? lookToGrade(v.look), mine = tonedClip ? v.grades?.[tonedClip.id] ?? null : null, whole = tone === "whole" || !tonedClip;
  const alone = comparing !== "off" && !whole;
  const still: Hands = { texts: v.texts, text: 0, onText: () => {}, onPlaceText: () => {}, layers: v.layers, layer: 0, onLayer: () => {}, onChangeLayer: () => {}, stickers: v.stickers, sticker: 0, onSticker: () => {}, onPlaceSticker: () => {}, onTurnText: () => {}, onTurnSticker: () => {}, shot: -1, onShot: () => {}, onChangeShot: () => {}, card: -1, onCard: () => {}, onChangeCard: () => {}, onGrab: () => {} };
  const shows = { p, v: plain, head: h, ready, muted, effects: effects.current, hands: still };
  const changed = p.stale.includes(v.id) || !saved, built = p.built[v.id], finished = p.finished.some((m) => m.of === `film:${v.id}`);

  return (
    <div className="editor">
      <RecipeDialog p={p} mine={kept} open={shelf} video={plain} onOpen={setShelf} onUse={addRecipe} />
      <div className="viewer">
        <div className="titlebar"><Act asChild size="sm"><a href={`#/${p.slug}`}><ArrowLeft aria-hidden />Videos</a></Act><strong>{v.title || "Untitled"}</strong><span className="dim small" role="status">{done < needed.size ? `Preparing clips, ${done} of ${needed.size}` : saved ? "All changes saved" : "Saving…"}</span>
          <CompareControl value={comparing} onChange={compare} />
          <div className="viewzoom" role="group" aria-label="Zoom the view"><Act label="Zoom out" tip="Zoom the view out" keys="−" size="icon-sm" onClick={() => zoomView(view.z / 1.25)}><Minus /></Act><Act size="sm" className="w-13 tabular-nums" tip="Fit the picture. You can also pinch, or hold ⌘ and scroll. This only changes your view." keys="0" onClick={() => setView({ z: 1, x: 0, y: 0 })}>{Math.round(view.z * 100)}%</Act><Act label="Zoom in" tip="Zoom the view in" keys="+" size="icon-sm" onClick={() => zoomView(view.z * 1.25)}><Plus /></Act></div>
          <DownloadVideo p={p} id={v.id} changed={changed} save={async () => { h.set(h.t, false); await flush.current(); }} send={send} /></div>
        <div className="screenbox" ref={stage} onPointerDown={(e) => { if (e.isPrimary && !e.button && !(e.target as HTMLElement).closest(".stage, button")) clear(); }}><div className="pan" data-two={comparing === "side"} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, "--vz": view.z } as CSSProperties}>{alone && <ClipCompare key={tonedClip.id} slug={p.slug} clip={tonedClip} piece={toned} from={layer ? layer.at : places[at].start} grade={mine?.grade ?? base} how={comparing} wipe={wipe} onWipe={setWipe} head={h} ready={ready.has(tonedClip.id)} muted={muted} effects={effects.current} />}
          {comparing !== "off" && <Follow head={h} from={layer ? layer.at : places[at].start} seconds={toned.seconds} onLeave={() => { const s = v.shots[Math.max(0, places.findLastIndex((x) => x.start <= h.t))]; setNoise(0); setWord(0); setOver(0); setPicked(s.key); }} />}
          {!alone && <>{comparing === "side" && <div className="half" inert><Preview from={shared} {...shows}><Label>Original</Label></Preview></div>}
          <div className="half"><Preview share={shared} stage={frame0} {...shows} hands={{ texts: v.texts, text: word, onText: pickText, onPlaceText: (key, x, y) => retext({ x, y }, key), layers: v.layers, layer: over, onLayer: pickLayer, onChangeLayer: (key, patch) => relayer(patch, key), stickers: v.stickers, sticker: stick, onSticker: pickSticker, onPlaceSticker: (key, x, y) => restick({ x, y }, key), onTurnText: (key, tilt) => retext({ tilt: tilt || undefined }, key), onTurnSticker: (key, tilt) => restick({ tilt }, key),
          shot: idle ? -1 : at, onShot: (i) => { if (stick || word || over || noise) clear(); else if (v.shots[i]) select("shot", v.shots[i].key); }, onChangeShot: (i, patch) => change(patch, v.shots[i].key), card, onCard: pickCard, onChangeCard: changeCard, onGrab: remember }} >
            {comparing === "slider" && <><div className="before" inert style={{ clipPath: `inset(0 ${100 - wipe * 100}% 0 0)` }}><Preview from={shared} {...shows} /></div><Wipe at={wipe} stage={frame0} onChange={setWipe} /></>}{comparing === "side" && <Label>Your colours</Label>}</Preview></div></>}</div></div>
        <Track v={v} p={p} zoom0={spot.zoom} onZoom={(zoom) => noteSpot(p.slug, video.id, { zoom })} clips={clips} places={places} head={h} onClear={clear} picked={idle || word || over || noise || stick ? 0 : shot.key} over={over} ready={ready} muted={muted} onMute={() => setMuted(!muted)} onPick={pick} onLayer={pickLayer} onLayerChange={(key, patch) => relayer(patch, key)} onDropClip={dropClip} onMusic={() => setPanel("film")}
          menu={<><ContextMenuItem onSelect={split}><Scissors />Split at the playhead<ContextMenuShortcut>S</ContextMenuShortcut></ContextMenuItem><ContextMenuItem onSelect={twin}><CopySimple />Duplicate<ContextMenuShortcut>⌘D</ContextMenuShortcut></ContextMenuItem>
            {layer ? <ContextMenuItem onSelect={lower}><StackMinus />Put in main row</ContextMenuItem> : <ContextMenuItem onSelect={lift} disabled={v.shots.length < 2}><StackPlus />Put on top</ContextMenuItem>}
            <ContextMenuItem onSelect={() => toColour()}><Palette />Colour</ContextMenuItem><ContextMenuSeparator /><ContextMenuItem variant="destructive" onSelect={layer ? dropLayer : remove} disabled={!layer && v.shots.length < 2}><Trash />Remove<ContextMenuShortcut>Delete</ContextMenuShortcut></ContextMenuItem></>}
          opened={open ? (pps) => <WallLane p={p} s={shot} cards={wallCards} from={places[at].start} card={card} pps={pps} onCard={pickCard} onCardChange={changeCard} onGrab={remember} /> : null}
          noises={v.sounds.length ? (pps, total, spots) => <SoundLane sounds={v.sounds} picked={noise} pps={pps} total={total} spots={spots} head={h} onPick={pickSound} onGrab={remember} onChange={(key, patch) => resound(patch, key)} /> : null}
          stuck={v.stickers.length ? (pps, total, spots) => <StickerLane stickers={v.stickers} picked={stick} pps={pps} total={total} spots={spots} head={h} onPick={pickSticker} onGrab={remember} onChange={(key, patch) => restick(patch, key)} /> : null}
          lane={(pps, total, spots) => <TextLane texts={v.texts} picked={word} pps={pps} total={total} spots={spots} head={h} onPick={pickText} onGrab={remember} onChange={(key, patch) => retext(patch, key)} />} onMove={move}
          onTrim={(key, patch) => change(patch, key)} onGrab={remember}
          tools={<><Act label="Undo" keys="⌘Z" onClick={undo} disabled={!history.past.length}><ArrowCounterClockwise /></Act>
            <Act label="Redo" keys="⇧⌘Z" onClick={redo} disabled={!history.future.length}><ArrowClockwise /></Act>
            <Act className="worded" onClick={split} aria-label="Split" tip="Cut the shot or selected layer in two at the playhead" keys="S"><Scissors aria-hidden /><span>Split</span></Act>
            <Act className="worded" onClick={() => { setWord(0); setOver(0); setPanel("text"); }} aria-label="Text" tip="Add words to the picture" keys="T"><TextT aria-hidden /><span>Text</span></Act>
            <Act className="worded always" onClick={() => { h.set(h.t, false); setShelf(true); }} aria-label="Recipes" tip="Ready-made openings, endings and whole videos, shown with your pictures"><SquaresFour aria-hidden /><span>Recipes</span></Act>
            <Popover open={adding} onOpenChange={setAdding}><PopoverTrigger asChild><Act className="worded" aria-label="Add effects" tip="Single pieces: a wall, strips, stickers, sounds"><Sparkle aria-hidden /><span>Effects</span></Act></PopoverTrigger>
              <PopoverContent align="start" collisionPadding={12} className="max-h-[min(70vh,var(--radix-popover-content-available-height))] w-[440px] max-w-[92vw] gap-0 overflow-auto p-2" onClick={(e) => { if ((e.target as HTMLElement).closest("button")) setAdding(false); }}><PopoverTitle className="px-2.5 pt-1 pb-1.5">Add one piece at the playhead</PopoverTitle>
                <Option title="Flash sequence" text="Your best moments, six a second, as one shot" onClick={() => insert(runOf(3))} />
                <Option title="Wall of pictures" text="Your best moments float over this shot, then the film flies into one" disabled={!!under().s.run} onClick={() => { const { s } = under(); remember(); change({ wall: flash(36) }, (s as Row).key); select("shot", (s as Row).key); }} />
                <Option title="Opening slit" text="A thin band that opens, with flashes inside" onClick={addSlit} />
                <Option title="Six strips" text="Tall strips that snap in, then close to a line" disabled={v.layers.length > 34} onClick={addStrips} />
                <Option title="Keep the person in front" text="Cuts them out of this shot, so layers pass behind" disabled={!!under().s.run || clips.get(under().s.clip)?.kind !== "video"} onClick={addPerson} />
                <Option title="Scrambled title" text="Big wide letters that scramble into place" onClick={() => addText("scramble")} />
                <PopoverTitle className="px-2.5 pt-3 pb-1.5">Stickers</PopoverTitle>
                <Option title="Cut-out from this clip" text="The main thing in the picture, with a white edge" disabled={!!under().s.run} onClick={() => addSticker("cutout")} />
                <div className="grid grid-cols-3">{STICKER_NAMES.filter(([k]) => k !== "cutout").map(([k, n]) => <Act key={k} className="justify-start" tip={STICKERS[k].use.split(/[.,:]/)[0]} disabled={!!kindInfo(k).clip && !!under().s.run} onClick={() => addSticker(k)}>{n}</Act>)}</div>
                <PopoverTitle className="px-2.5 pt-3 pb-1.5">Sounds</PopoverTitle><div className="grid grid-cols-3">{SOUND_NAMES.map(([k, n]) => <Act key={k} className="justify-start" onClick={() => addSound(k)}>{n}</Act>)}</div></PopoverContent></Popover></>}
          onToggle={toggle} onFull={() => { setView({ z: 1, x: 0, y: 0 }); if (document.fullscreenElement) document.exitFullscreen(); else stage.current?.requestFullscreen(); }} />
      </div>
      <div className="inspector">
        <Tabs value={panel} onValueChange={(x) => (x === "colour" ? toColour() : setPanel(x as PanelId))} className="panels"><TabsList className="mx-4 mt-3.5 w-auto shrink-0 [&>*]:px-1.5" aria-label="What to edit">{([["ask", "Ask"], ["shot", stick ? "Sticker" : noise ? "Sound" : over ? "Layer" : "Shot"], ["text", "Text"], ["colour", "Colour"], ["film", "Video"]] as const).map(([id, label]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}</TabsList>
        <TabsContent value={panel} className="scroll">
          {panel === "shot" && sticker && <StickerPanel s={sticker} total={total} length={clips.get(sticker.clip ?? "")?.kind === "video" ? clips.get(sticker.clip!)!.seconds : 0} onGrab={remember} onChange={(x) => restick(x)} onCopy={twin} onRemove={dropSticker} onStep={() => { remember(); put({ ...v, stickers: [...v.stickers.filter((s) => s !== sticker), sticker] }); }} amount={(label, hint, value, min, max, show, on) => <Amount label={label} hint={hint} value={value} min={min} max={max} show={show} onStart={remember} onChange={on} />} />}
          {panel === "shot" && sound && <SoundPanel s={sound} total={total} effects={effects.current} onGrab={remember} onChange={(x) => resound(x)} onCopy={twin} onRemove={dropSound} amount={(label, hint, value, min, max, show, on) => <Amount label={label} hint={hint} value={value} min={min} max={max} show={show} onStart={remember} onChange={on} />} />}
          {panel === "shot" && layer && <LayerPanel p={p} v={v} l={layer} clip={clips.get(layer.clip)} what={p.notes[layer.clip]?.what ?? ""} aspect={v.aspect} onColour={toColour} onGrab={remember} onChange={(x) => relayer(x)} onStep={stepLayer} onCopy={twin} onLower={lower} onRemove={dropLayer} choose={choose} />}
          {panel === "shot" && idle && <p className="dim small">Nothing is selected. Click a shot, text, sticker or layer to change it.</p>}
          {panel === "shot" && !idle && !layer && !sound && !sticker && clip && <>
            <div className="row shotname"><h3>Shot {at + 1} of {v.shots.length}</h3>
              <Act label="Move earlier" disabled={!at} onClick={() => move(at, at - 1)}><CaretLeft /></Act><Act label="Move later" disabled={at === v.shots.length - 1} onClick={() => move(at, at + 1)}><CaretRight /></Act></div>
            {!shot.run && <p className="dim small what">{p.notes[clip.id]?.what || nameOf(clip.file)}</p>}
            {words("Caption", shot.caption, 70, (caption) => change({ caption }), "No caption")}
            {!shot.run && clip.kind === "video" && room - shot.seconds * shot.speed > 0.05 && <Amount label="Part of the clip" hint="Slides through the clip without changing the length" value={shot.start} min={0} max={Math.max(0.01, room - shot.seconds * shot.speed)} show={`from ${shot.start.toFixed(1)} s`} onStart={remember} onChange={(start) => { change({ start }); h.set(places[at].start + places[at].overlap + 0.001, false); }} />}
            <Amount label="Length" hint="How long this shot is on screen" value={shot.seconds} min={MIN_SHOT} max={Math.max(MIN_SHOT + 0.1, longest)} show={`${shot.seconds.toFixed(1)} s`} onStart={remember} onChange={(x) => change({ seconds: Math.min(frame(x), Math.floor(longest * 30) / 30) })} />
            {shot.run && <FlashPanel key={shot.key} p={p} s={shot} music={v.music} onGrab={remember} onChange={(x) => change(x)} />}
            {open && <WallPanel key={`wall${shot.key}`} p={p} s={shot} cards={wallCards} card={card} onCard={(id) => (id < 0 ? setCard(-1) : pickCard(id))} onCardChange={changeCard} onGrab={remember} onChange={(x) => change(x)} />}
            <h3>Picture</h3>
            {choose("Framing", shot.fit, [["fill", "Fill the screen"], ["blur", "Whole picture, blurred edges"]], (fit) => step({ fit }))}
            <Zoomed s={shot} clip={clip} box={[w, hh]} fit={shot.fit} still={!!shot.run} onGrab={remember} onChange={(x) => change(x)} />
            {choose("Movement", shot.move, [["none", "None"], ["push", "Slowly closer"], ["pull", "Slowly wider"]], (x) => step({ move: x }))}
            {at > 0 ? choose("Starts with", shot.transition as string, named(TRANSITIONS), (x) => step({ transition: x as Transition, spot: x === "dive" ? shot.spot ?? SPOT : undefined }))
              : v.shots.length > 3 && choose("At the end", shot.transition as string, [["cut", "The film stops"], ["dive", "Dives back in here"]], (x) => step({ transition: x as Transition, spot: x === "dive" ? shot.spot ?? SPOT : undefined }))}
            {shot.transition === "dive" && Object.entries(DIVE).map(([k, f]) => { const o = shot.spot ?? SPOT, x = o[k as keyof Spot] ?? 0;
              return <Slider key={k} label={f.name} hint={k === "jumps" ? `${f.hint}. Changes every picture in the zoom` : f.hint} min={f.min} max={f.max} value={x} show={k === "jumps" && !x ? "Smooth" : showing(f, x)} onStart={remember} step={f.unit === "count" ? 1 : undefined} onChange={(n) => (k === "jumps" ? put(withShots(v, v.shots.map((s) => (s.transition === "dive" ? { ...s, spot: { ...(s.spot ?? SPOT), jumps: Math.round(n) } } : s)))) : change({ spot: { ...o, [k]: n } }))} />; })}
            {choose("Effect", shot.effect as string, named(EFFECTS), (x) => step({ effect: x as Effect }))}
            {!shot.run && clip.kind === "video" && choose("Speed", String(shot.speed), [["0.25", "Quarter speed"], ["0.5", "Half speed"], ["1", "Normal"], ["1.5", "1.5 times"], ["2", "Double"], ["4", "4 times"]].filter(([x]) => Number(x) >= slowestFor(clip)).concat([0.25, 0.5, 1, 1.5, 2, 4].includes(shot.speed) ? [] : [[String(shot.speed), `${shot.speed} times`]]) as [string, string][],
              (x) => { const speed = Number(x); step({ speed, sound: speed === 1 ? shot.sound : 0, seconds: Math.max(MIN_SHOT, Math.min(shot.seconds, Math.floor(((room - shot.start) / speed) * 30) / 30)) }); })}
            {!shot.run && <h3>Sound</h3>}
            {shot.run ? null : !clip.audio ? <p className="dim small">This clip has no sound.</p> : shot.speed !== 1 ? <p className="dim small">Sound is off when the speed is changed.</p> : slider("Volume", "How loud this clip is", "sound", 0)}
            <div className="acts"><Act onClick={toColour} tip="Change this shot's colours"><Palette aria-hidden />Colour</Act><Act onClick={lift} disabled={v.shots.length < 2} tip="Take this shot out of the main row and show it on top of the film"><StackPlus aria-hidden />Put on top</Act><KeepRecipe v={plain} at={at} mine={kept} /><Act onClick={twin} tip="Make a copy" keys="⌘D"><CopySimple aria-hidden />Duplicate</Act><Act onClick={remove} disabled={v.shots.length < 2} tip="Remove from this video. The clip stays in your footage." keys="Delete"><Trash aria-hidden />Remove</Act></div>
          </>}
          {panel === "text" && <TextPanel t={text} total={lengthOf(v.shots)} onAdd={(k) => addText(k)} onGrab={remember} onChange={(patch) => retext(patch)} onCopy={() => text && addText(text.kind, text)} onRemove={dropText}
            amount={(label, hint, value, min, max, show, on) => <Amount label={label} hint={hint} value={value} min={min} max={max} show={show} onStart={remember} onChange={on} />} />}
          {panel === "ask" && <><Ask p={p} title="What should change?" hint="Shorter, start with the boat, warmer colours" follow="Redo it like the reference" draft={`video.${v.id}`} to={{ film: v.id }} ids={p.refs[v.id] ?? []} about={`version ${(built?.version ?? 0) + 1}`} send={send}
            note="Claude redoes this edit: shots, text, sound or colour. Small still frames go to Claude, your videos stay on this Mac. Nothing is rendered until you make the version."
            onAsk={async (wish) => { h.set(h.t, false); await flush.current(); return send("/change", { id: v.id, note: wish, draft: true }); }} />
            {p.prior[v.id] && <><h3>Your other edit</h3><p className="dim small">The edit from before Claude's last change is kept. You can go back and forth.</p><Act className="mt-2" variant="secondary" disabled={!!p.work} onClick={async () => { await flush.current(); await send("/goback", { id: v.id }); }}><ArrowsLeftRight aria-hidden />Switch to the other edit</Act></>}</>}
          {panel === "colour" && <>
            <Choice className="w-full" label="What to colour" value={whole ? "whole" : "one"} options={[["one", layer ? "This layer" : "This shot"], ["whole", "Whole video"]]} onChange={(x) => { if (x === "whole") setTone("whole"); else if (tonedClip) setTone("match"); }} />
            {whole ? <>{!tonedClip && <p className="dim small">A flash sequence follows the whole video. Clips in it that have their own colours keep them.</p>}
              {p.tripLook ? <><p className="dim small">One look is on for the whole trip, so it is used here.</p><Act className="mt-2" variant="secondary" onClick={() => send("/triplook", { grade: null })}>Stop using it</Act></> : <>
            {choose("Look", Object.keys(LOOKS).find((k) => JSON.stringify(LOOKS[k].look) === JSON.stringify(v.look)) ?? "own", [...(Object.values(LOOKS).some((l) => JSON.stringify(l.look) === JSON.stringify(v.look)) ? [] : [["own", "Your own mix"] as [string, string]]), ...named(LOOKS)], (k) => { if (LOOKS[k]) { remember(); film({ look: LOOKS[k].look }); } })}
            {look("Brightness", "Overall brightness", "exposure", -0.7, 0.7, 0)}{look("Contrast", "The gap between dark and bright", "contrast", -0.5, 0.7, 0)}{look("Warmth", "Cool to warm", "warmth", -0.4, 0.4, 0)}{look("Saturation", "How strong the colours are", "saturation", 0, 1.4, 1)}{look("Golden teal", "Warm highlights and cool shadows", "goldTeal", 0, 1, 0)}
            <p className="dim small">Clips with their own colours keep them.</p>
              </>}</> : <>
              <div className="toned"><img src={`/files/${p.slug}/thumb/${tonedClip.id}`} alt="" /><p className="dim small">{mine ? "This clip has its own colours in this video." : "Follows the whole video until you change something."}</p></div>
              <Choice className="w-full" label="Colour tools" value={tone as ColourPanel} options={TOOLS} onChange={setTone} />
              <div className="mt-4"><GradeTools p={p} made={{ ...p.grades, ...v.grades }} clip={tonedClip} panel={tone as ColourPanel} own={mine} base={base} to={{ film: v.id }} send={send} onGrab={remember} onChange={(g) => paint({ [tonedClip.id]: g })} onError={onError} /></div>
              <div className="acts"><Act disabled={!mine || all.length < 2} tip="Gives every clip in this video the same colours. Undo brings theirs back." onClick={() => { remember(); paint(Object.fromEntries(all.map((id) => [id, mine]))); }}>Use on every shot</Act><Act disabled={!mine} tip="Follow the whole video again" onClick={() => { remember(); paint({ [tonedClip.id]: null }); }}>Reset</Act></div>
              <ColourWish key={tonedClip.id} busy={!!p.work} name={layer ? "layer" : "shot"} onAsk={async (wish) => { h.set(h.t, false); await flush.current(); return send("/askcolour", { ids: [tonedClip.id], wish, film: v.id }); }} />
            </>}
          </>}
          {panel === "film" && <>
            <VoicePanel slug={p.slug} voice={v.voice} total={lengthOf(v.shots)} at={() => h.t} onChange={(voice) => { remember(); film({ voice }); }} onError={onError} />
            <h3>The video</h3>
            {words("Title", v.title, 40, (title) => film({ title }))}
            {words("Under the title", v.subtitle, 60, (subtitle) => film({ subtitle }), "Nothing")}
            {words("Closing words", v.ending, 40, (ending) => film({ ending }), "Nothing")}
            {choose("Lettering", v.style, STYLES.map((s) => [s, STYLE_NAMES[s]]), (style) => { remember(); film({ style }); })}
            {choose("Shape", v.aspect, Object.entries(SHAPES) as [Aspect, string][], (aspect) => { remember(); film({ aspect }); })}
            {v.aspect !== "16:9" && choose("Picture", v.bars ? "wide" : "full", [["full", "Fills the frame"], ["wide", "Widescreen, black bars"]], (x) => { remember(); film({ bars: x === "wide" || undefined }); })}
            {choose("Title at the start", v.untitled ? "off" : "on", [["on", "Shown"], ["off", "Left out"]], (x) => { remember(); film({ untitled: x === "off" || undefined }); })}
            {choose("Music", v.music, [["", "None, natural sound"], ...p.songs.map((s) => [s.file, nameOf(s.file)] as [string, string])], (music) => { remember(); film({ music, musicStart: 0 }); })}
            {(() => { const song = p.songs.find((s) => s.file === v.music); return song && song.seconds > 6 && <Slider label="Song starts from" hint="Skips the beginning of the song" min={0} max={song.seconds - 5} step={0.1} value={v.musicStart} show={`${v.musicStart.toFixed(1)} s`} onStart={remember} onChange={(musicStart) => film({ musicStart })} />; })()}
            {!p.songs.length && <p className="dim small">Add a song to your footage to use it here.</p>}
          </>}
        </TabsContent></Tabs>
        <Popover><PopoverTrigger asChild><Act size="sm" className="mx-2.5 mb-1 self-start"><Keyboard aria-hidden />Shortcuts</Act></PopoverTrigger>
          <PopoverContent align="end" className="w-88 p-4"><PopoverTitle>Shortcuts</PopoverTitle><dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5 text-[13px]">{KEYS.map(([k, what]) => <div key={k} className="contents"><dt className="flex gap-1">{k.split(" ").map((x) => <Kbd key={x}>{x}</Kbd>)}</dt><dd className="text-muted-foreground">{what}</dd></div>)}</dl></PopoverContent></Popover>
        <div className="apply">
          <p className="dim small">{p.work ? "Working on it now. You can keep editing." : changed ? "The finished video does not have your changes yet." : finished ? "The finished video matches this edit." : "This video has not been made yet."} {!p.work && changed && finished ? "Your earlier version is kept." : ""}</p>
          <Act variant="default" size="lg" disabled={!!p.work || (!changed && built?.state === "done")} onClick={async () => { h.set(h.t, false); await flush.current(); await send("/build", { id: v.id }); }}>{finished ? "Make new version" : "Make this video"}</Act>
        </div>
      </div>
    </div>
  );
}

/** Asking for one shot's colours in words. */
function ColourWish({ busy, name, onAsk }: { busy: boolean; name: string; onAsk: (wish: string) => Promise<boolean> }) {
  const [wish, setWish] = useState("");
  return <form className="mt-4" onSubmit={async (e) => { e.preventDefault(); if (wish.trim() && !busy && await onAsk(wish.trim())) setWish(""); }}><Words label={`Or tell Claude how this ${name} should look`} value={wish} maxLength={600} placeholder="Softer, golden evening light" onChange={(e) => setWish(e.target.value)} />
    <Act type="submit" variant="secondary" disabled={busy || !wish.trim()}><Sparkle aria-hidden />Ask Claude</Act></form>;
}

const PANELS = ["ask", "shot", "text", "colour", "film"] as const;
type PanelId = (typeof PANELS)[number];
/** A slider for a plain quantity, such as seconds. */
const Amount = (a: { label: string; hint: string; value: number; min: number; max: number; show: string; onStart: () => void; onChange: (x: number) => void }) => <Slider {...a} step={1 / 30} />;

const KEYS = [["Space", "Play or pause"], ["← →", "One frame, or one second with Shift"], ["S", "Split at the playhead"], ["T", "Add text"], ["C", "Compare with the original"], ["Delete", "Remove what is selected"], ["⌘D", "Duplicate"], ["⌘C ⌘V", "Copy and paste at the playhead"], ["⌘Z ⇧⌘Z", "Undo and redo"], ["⌘S", "Save now. Changes also save by themselves"], ["+ − 0", "Zoom the view in, out, fit"], ["Pinch ⌘Scroll", "Zoom the picture or the timeline"], ["⌘B", "Hide or show the footage"], ["⌃`", "Hide or show the timeline"], ["M", "Mute the preview"], ["Esc", "Select nothing on top"]] as const;

/** Zoom and position of a picture inside its box, with a word about sharpness. */
function Zoomed({ s, clip, box, fit, still, onGrab, onChange }: { s: Pick<Shot, "zoom" | "focusX" | "focusY">; clip: Clip; box: [number, number]; fit: "fill" | "blur"; still?: boolean; onGrab: () => void; onChange: (x: Partial<Pick<Shot, "zoom" | "focusX" | "focusY">>) => void }) {
  const f = framing(clip.width / clip.height, box[0] / box[1], { ...s, fit }), soft = (f.w * box[0]) / clip.width > 1.35;
  return <>
    <Slider label="Zoom" hint="How close to go. You can also pull a corner of the picture." min={1} max={4} rest={1} value={s.zoom} onStart={onGrab} onChange={(zoom) => onChange({ zoom })} />
    {soft && <Alert className="my-2"><AlertDescription>This is closer than the clip was filmed, so it will look soft.</AlertDescription></Alert>}
    {!still && f.w > 1.001 && <Slider label="Left to right" hint="Which part to show. You can also drag the picture." min={0} max={1} rest={0.5} value={s.focusX} onStart={onGrab} onChange={(focusX) => onChange({ focusX })} />}
    {!still && f.h > 1.001 && <Slider label="Top to bottom" hint="Which part to show. You can also drag the picture." min={0} max={1} rest={0.5} value={s.focusY} onStart={onGrab} onChange={(focusY) => onChange({ focusY })} />}
  </>;
}

function LayerPanel({ p, v, l, clip, what, aspect, onColour, onGrab, onChange, onStep, onCopy, onLower, onRemove, choose }: { p: View; v: Pick<Video, "aspect" | "bars" | "music">; l: LayerRow; clip: Clip | undefined; what: string; aspect: Aspect; onColour: () => void; onGrab: () => void; onChange: (x: Partial<Layer>) => void; onStep: (x: Partial<Layer>) => void; onCopy: () => void; onLower: () => void; onRemove: () => void;
  choose: (label: string, value: string, options: [string, string][], on: (x: string) => void) => React.ReactNode }) {
  const [w, h] = pictureSize({ aspect, bars: v.bars }); if (!clip) return null;
  const spot = Object.entries(PLACES).find(([, q]) => (["x", "y", "w", "h"] as const).every((k) => Math.abs(q[k] - l[k]) < 0.004))?.[0] ?? "own", room = clip.kind === "video" && !l.run ? clip.seconds - 0.05 - l.seconds * l.speed : 0;
  const part = (label: string, hint: string, key: "x" | "y" | "w" | "h" | "round" | "opacity" | "sound", min: number, rest: number) => <Slider label={label} hint={hint} min={min} max={1} rest={rest} value={l[key]} onStart={onGrab} onChange={(x) => onChange({ [key]: x })} />;
  return <>
    <h3>Layer {l.track + 1}, on top of the film</h3>
    {!l.run && <p className="dim small what">{what || nameOf(clip.file)}</p>}
    {l.run && <FlashPanel key={l.key} p={p} s={l} music={v.music} onGrab={onGrab} onChange={onChange} />}
    {choose("Place", spot, [...(spot === "own" ? [["own", "Your own"] as [string, string]] : []), ...named(PLACES)], (k) => { const q = PLACES[k as keyof typeof PLACES]; if (q) onStep({ x: q.x, y: q.y, w: q.w, h: q.h, round: q.round }); })}
    {part("Width", "Pull a corner on the picture to resize both ways", "w", 0.1, 0.1)}{part("Height", "Pull a corner on the picture to resize both ways", "h", 0.05, 0.05)}{part("Round corners", "Square to fully round", "round", 0, 0)}{part("Solid", "Lower lets the film show through", "opacity", 0.05, 0.05)}
    {!l.run && clip.kind === "video" && choose("Shows", l.person ? "person" : "all", [["all", "Everything"], ["person", "Only the person"]], (x) => onStep({ person: x === "person" || undefined }))}
    {l.person && <p className="dim small">The person stays in front of the layers below. This works best when they are large in the picture. Preparing it takes up to a minute the first time.</p>}
    {choose("Comes in", l.enter, named(ENTRANCES), (x) => onStep({ enter: x as Entrance, come: x === "open" ? Math.min(3, l.seconds) : x === "flash" ? Math.min(0.13, l.seconds) : Math.min(0.4, l.seconds / 2) }))}
    {l.enter !== "cut" && <Amount label="Takes" hint="How long it takes to arrive" value={l.come} min={1 / 30} max={l.seconds} show={`${l.come.toFixed(1)} s`} onStart={onGrab} onChange={(come) => onChange({ come })} />}
    {choose("Leaves", l.leave, named(EXITS), (x) => onStep({ leave: x as Exit, go: x === "squeeze" ? Math.min(1.2, l.seconds) : x === "flash" ? Math.min(0.17, l.seconds) : Math.min(0.25, l.seconds / 2) }))}
    {l.leave !== "cut" && <Amount label="Takes" hint="How long it takes to leave" value={l.go} min={1 / 30} max={l.seconds} show={`${l.go.toFixed(1)} s`} onStart={onGrab} onChange={(go) => onChange({ go })} />}
    <h3>Picture</h3>
    <Zoomed s={l} clip={clip} box={[l.w * w, l.h * h]} fit="fill" still={!!l.run} onGrab={onGrab} onChange={onChange} />
    {room > 0.05 && <Amount label="Part of the clip" hint="Slides through the clip without changing the length" value={l.start} min={0} max={room} show={`from ${l.start.toFixed(1)} s`} onStart={onGrab} onChange={(start) => onChange({ start })} />}
    {!l.run && <h3>Sound</h3>}
    {l.run ? null : !clip.audio ? <p className="dim small">This clip has no sound.</p> : l.speed !== 1 ? <p className="dim small">Sound is off when the speed is changed.</p> : part("Volume", "How loud this layer is", "sound", 0, 0)}
    <div className="acts"><Act onClick={onColour} tip="Change this layer's colours"><Palette aria-hidden />Colour</Act><Act onClick={onLower} tip="Make this a shot in the main row"><StackMinus aria-hidden />Put in main row</Act><Act onClick={onCopy} tip="Make a copy" keys="⌘D"><CopySimple aria-hidden />Duplicate</Act><Act onClick={onRemove} tip="Remove from this video. The clip stays in your footage." keys="Delete"><Trash aria-hidden />Remove</Act></div>
  </>;
}

/** Has the light copies made two at a time, so opening a long film does not swamp the Mac. */
function useProxies(p: View, ids: string[], first: () => string[]) {
  const wanted = useRef(first); wanted.current = first;
  const [ready, setReady] = useState(new Set<string>());
  const asked = useRef(new Set<string>()), queue = useRef<string[]>([]), running = useRef(0), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const key = [...new Set(ids)].join("\n");
  useEffect(() => {
    for (const id of key.split("\n")) if (!asked.current.has(id)) { asked.current.add(id); queue.current.push(id); }
    const next = async (): Promise<void> => {
      const at = Math.max(0, queue.current.indexOf(wanted.current().find((x) => queue.current.includes(x)) ?? "")), [id] = queue.current.splice(at, 1);
      if (!id || !alive.current) return;
      const ok = await fetch(urlOf(p.slug, id), { method: "HEAD" }).then((r) => r.ok, () => false);
      if (ok && alive.current) setReady((r) => new Set(r).add(id));
      return next();
    };
    while (running.current < 2 && queue.current.length) { running.current++; next().finally(() => { running.current--; }); }
  }, [key, p.slug]);
  return ready;
}

/** While comparing, moving the playhead to another shot compares that one. */
function Follow({ head, from, seconds, onLeave }: { head: Playhead; from: number; seconds: number; onLeave: () => void }) {
  const t = useTime(head), playing = usePlaying(head), away = !playing && (t < from - 0.01 || t >= from + seconds);
  useEffect(() => { if (away) onLeave(); }, [away, t]);
  return null;
}
