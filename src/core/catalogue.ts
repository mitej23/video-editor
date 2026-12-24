// Everything a film can be dressed with, in one list. The editor's menus, the checks on Claude's plans and Claude's own instructions all read from here.
// Organised after Remotion's public resources (remotion.dev/elements, /effects, /luts); `from` names the counterpart there. The drawing code is our own, for HyperFrames.
import { SOUNDS } from "./sounds.ts";
import type { Look } from "./types.ts";

type Entry = { name: string; use: string; from: string };
export const TEXTS = {
  plain: { name: "Plain", use: "a quiet line over the picture", from: "Basic Captions" },
  pill: { name: "Label", use: "a rounded label that stays readable over busy pictures", from: "Rounded Captions" },
  words: { name: "Word by word", use: "words that arrive one after another, for a punchy line", from: "Popping Word Captions" },
  type: { name: "Typewriter", use: "letters typed out, for a diary note or a time", from: "text animations" },
  marker: { name: "Marker", use: "a highlighter drawn behind the words", from: "Text Marker and Word Highlight" },
  underline: { name: "Underline", use: "a line drawn under the words", from: "rough-notation Underline" },
  circle: { name: "Circled", use: "a hand-drawn ring around one or two words", from: "Circle Marker" },
  place: { name: "Place name", use: "a place with a smaller line below it, usually low on the left", from: "Location Lower Third" },
  scramble: { name: "Scrambled title", use: "big wide letters that scramble into place one by one, between two tiny spaced-out lines, for the title of a fast reel", from: "text scramble" },
  message: { name: "Message", use: "a chat bubble, for something somebody might text", from: "On-Screen Messages" },
} as const satisfies Record<string, Entry>;
export const TRANSITIONS = {
  cut: { name: "A straight cut", use: "the default", from: "none" },
  dissolve: { name: "A soft dissolve", use: "a change of place or time", from: "fade" },
  wipe: { name: "A wipe", use: "a journey or a new chapter", from: "wipe and linear reveal" },
  slide: { name: "A slide", use: "quick, playful sequences", from: "slide" },
  iris: { name: "An opening circle", use: "a playful or old-film opening, once at most", from: "irisWipe" },
  blur: { name: "A blur", use: "a dreamy change or a night scene", from: "blur" },
} as const satisfies Record<string, Entry>;
export const EFFECTS = {
  none: { name: "None", use: "the default", from: "none" },
  vignette: { name: "Dark edges", use: "draws the eye to the middle", from: "vignette" },
  grain: { name: "Film grain", use: "texture on calm or nostalgic shots", from: "noise" },
  leak: { name: "Light leak", use: "a warm sweep of light over a sunny shot", from: "lightLeak and filmBurn" },
  oldfilm: { name: "Old film", use: "grain, dark edges and flicker, for a memory", from: "noise with vignette" },
} as const satisfies Record<string, Entry>;
/** How a layer comes in. */
export const ENTRANCES = {
  cut: { name: "At once", use: "for cutaways", from: "none" },
  fade: { name: "Fade", use: "calm", from: "fade" },
  pop: { name: "Grow", use: "playful, for small pictures", from: "spring scale" },
  slide: { name: "Slide up", use: "for halves of the screen", from: "slide" },
  flash: { name: "Flash of white", use: "for strips and stills that snap in on a beat, come 0.1 to 0.2", from: "flash" },
  open: { name: "Opening slit", use: "a thin band across the middle that opens to full height; make come long, such as 2 to 5 s, usually with a flash sequence", from: "linear reveal" },
} as const satisfies Record<string, Entry>;
export type Entrance = keyof typeof ENTRANCES;
export const EXITS = {
  cut: { name: "At once", use: "after a cut", from: "none" },
  fade: { name: "Fade", use: "calm", from: "fade" },
  flash: { name: "Flash to white", use: "turns white and vanishes, go about 0.15; striking on a cut-out person", from: "flash" },
  squeeze: { name: "Close to a line", use: "closes from top and bottom to a thin line, go about 1 to 2 s; for all strips together", from: "linear reveal" },
} as const satisfies Record<string, Entry>;
export type Exit = keyof typeof EXITS;
/** Ready-made places for a layer. */
export const PLACES = {
  corner: { name: "Small, top right", x: 0.74, y: 0.22, w: 0.4, h: 0.28, round: 0.12 },
  cornerLeft: { name: "Small, top left", x: 0.26, y: 0.22, w: 0.4, h: 0.28, round: 0.12 },
  middle: { name: "Card in the middle", x: 0.5, y: 0.45, w: 0.78, h: 0.5, round: 0.08 },
  full: { name: "Whole screen", x: 0.5, y: 0.5, w: 1, h: 1, round: 0 },
  top: { name: "Top half", x: 0.5, y: 0.25, w: 1, h: 0.5, round: 0 },
  bottom: { name: "Bottom half", x: 0.5, y: 0.75, w: 1, h: 0.5, round: 0 },
  left: { name: "Left half", x: 0.25, y: 0.5, w: 0.5, h: 1, round: 0 },
  right: { name: "Right half", x: 0.75, y: 0.5, w: 0.5, h: 1, round: 0 },
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [`strip${i + 1}`, { name: `Strip ${i + 1} of 6`, x: (i + 0.5) / 6, y: 0.5, w: 1 / 6, h: 1, round: 0 }])) as Record<`strip${1 | 2 | 3 | 4 | 5 | 6}`, { name: string; x: number; y: number; w: number; h: number; round: number }>,
} as const;
export const TRACKS = 8;
export type TextKind = keyof typeof TEXTS;
export type Transition = keyof typeof TRANSITIONS;
export type Effect = keyof typeof EFFECTS;

const base: Look = { exposure: 0, contrast: 0, warmth: 0, saturation: 1, blacks: 0, shadows: 0, mids: 0, highlights: 0, goldTeal: 0, sepia: 0 };
/** Named looks, matching the moods of Remotion's twelve LUTs. Written for our own colour engine, so they stay adjustable. */
export const LOOKS: Record<string, { name: string; look: Look }> = {
  natural: { name: "Natural", look: base },
  warm: { name: "Warm", look: { ...base, warmth: 0.18, highlights: -0.02, saturation: 1.06 } },
  cool: { name: "Cool", look: { ...base, warmth: -0.18, contrast: 0.08 } },
  tealOrange: { name: "Teal and orange", look: { ...base, goldTeal: 0.9, contrast: 0.22, saturation: 1.12 } },
  film: { name: "Film", look: { ...base, contrast: 0.1, highlights: -0.05, blacks: 0.02, saturation: 0.92, goldTeal: 0.25 } },
  matte: { name: "Matte", look: { ...base, blacks: 0.07, shadows: 0.03, saturation: 0.82 } },
  highContrast: { name: "High contrast", look: { ...base, contrast: 0.5, saturation: 1.15 } },
  blackAndWhite: { name: "Black and white", look: { ...base, saturation: 0, contrast: 0.28 } },
  sepia: { name: "Sepia", look: { ...base, saturation: 0, sepia: 0.8, contrast: 0.1, blacks: 0.02 } },
  bleachBypass: { name: "Bleach bypass", look: { ...base, saturation: 0.5, contrast: 0.45 } },
  dayForNight: { name: "Day for night", look: { ...base, exposure: -0.65, warmth: -0.35, saturation: 0.6, contrast: 0.15 } },
  vintage: { name: "Vintage", look: { ...base, blacks: 0.05, warmth: 0.16, saturation: 0.8, highlights: -0.04, sepia: 0.15 } },
  moody: { name: "Moody", look: { ...base, exposure: -0.15, mids: -0.04, contrast: 0.2, saturation: 0.82, goldTeal: 0.35 } },
};
export const COLOURS = { white: "#ffffff", ink: "#15171a", sun: "#ffd84a", coral: "#ff7a59", sea: "#3fd0c0", sky: "#8cc8ff" };

const lines = (all: Record<string, Entry>) => Object.entries(all).map(([k, e]) => `  ${k}: ${e.use}`).join("\n");
/** What Claude is told it may use. Anything else is dropped when the plan is checked. */
export const TOOLKIT = `What you can put on a film. Use these exact names, and only when they earn their place:
- texts: words placed freely over the film, apart from captions. start and seconds are in film time, x and y are the centre of the words (0 to 1), size 1 is normal, colour is one of ${Object.keys(COLOURS).join(", ")}. detail is the small second line of a "place", otherwise "". Keep y between 0.12 and 0.72 on vertical video and away from faces. Do not put a text over the title, the closing words or a caption. A calm film needs none to three. kind is one of:
${lines(TEXTS)}
  For scramble, words is one or two short words, above and detail are the tiny lines over and under it (or ""), and it needs at least 1.5 s.
- layers: clips stacked on top of the main row of shots, playing at the same time. Use one for a small picture in a corner, a cutaway that covers the main shot while its sound carries on (full size, sound 0), or two for a split screen (top and bottom halves over the same seconds). at is film time; start, seconds and speed work as for shots; at + seconds must stay inside the film. x, y are the centre and w, h the size, as parts of the frame. track 0 to ${TRACKS - 1}: higher is in front, and layers on one track must not overlap in time. round 0 to 1 rounds the corners, opacity 1 is solid. Usually none; only where two pictures say more than one. Places that work: ${Object.values(PLACES).map((p) => `${p.name} x ${p.x} y ${p.y} w ${p.w} h ${p.h}`).join("; ")}. enter is one of:
${lines(ENTRANCES)}
  leave is one of:
${lines(EXITS)}
  come and go are how many seconds arriving and leaving take (usually 0.4 and 0.25).
  person true shows only the people in the clip, cut out of their background. Put it over the same clip, same start, same place and same seconds as the shot below, on a higher track than anything that should pass behind the person. Only works when the person is large in the picture and it is a video.
- run and each, on a shot or layer: a flash sequence. run is a list of pictures { clip, start, focusX, focusY } shown in turn, each for \`each\` seconds (0.1 to 0.3; 0.167 is fast), for the whole length of the shot. Set clip and start to the first one, sound 0 and speed 1. Always use this for anything quicker than 0.5 s a picture, never many tiny shots. Neighbours should differ strongly in colour, scale and subject.
- sounds: effects placed in film time. at, seconds, volume 0 to 1, every (gap between ticks, else 0.07). Line them up exactly with what they belong to. None in calm films. kind is one of:
${Object.entries(SOUNDS).map(([k, e]) => `  ${k}: ${e.use}`).join("\n")}
- bars: true puts a widescreen picture between black bars inside a vertical frame. Positions of shots and layers are then parts of that widescreen picture, while texts still use the whole frame, where the picture runs from y 0.34 to 0.66. Suits landscape footage and cinematic reels.
- untitled: true leaves out the usual title at the start, when the film opens in its own way or has a scrambled title.
- zoom on a shot or layer: 1 is normal, up to 4 goes closer around focusX and focusY. Above 2 looks soft.
- transition: how a shot starts.
${lines(TRANSITIONS)}
- effect: on a single shot, rarely.
${lines(EFFECTS)}
- look: these settings give known moods; start from one and adjust.
${Object.values(LOOKS).map((l) => `  ${l.name}: ${Object.entries(l.look).filter(([k, v]) => v !== base[k as keyof Look]).map(([k, v]) => `${k} ${v}`).join(", ") || "all neutral"}`).join("\n")}
Maps, charts, number counters, 3D and social-media end cards are not available. If asked for one, use the nearest thing above.`;
