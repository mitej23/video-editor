import type { Spot } from "./dive.ts";
import type { COLOURS, Effect, Entrance, Exit, StickerKind, TextKind, Transition, Voice } from "./catalogue.ts";
import type { Settings } from "./settings.ts";
import type { Change } from "./wall.ts";
import type { Grade } from "./grade.ts";
import type { SoundKind } from "./sounds.ts";

export type Aspect = "9:16" | "16:9" | "4:5" | "1:1";
export const SIZES: Record<Aspect, [number, number]> = { "9:16": [1080, 1920], "16:9": [1920, 1080], "4:5": [1080, 1350], "1:1": [1080, 1080] };
export const STYLES = ["editorial", "bold", "clean", "film", "wide"] as const;

export type Clip = {
  id: string; file: string; kind: "video" | "photo"; seconds: number; width: number; height: number; // as displayed
  rotation: number; hdr: boolean; audio: boolean; fps: number; taken: string | null; place: [number, number] | null;
};
export type Notes = {
  id: string; what: string; people: string; mood: string; quality: number; // 1-5
  moments: { start: number; end: number; why: string }[]; sound: "keep" | "mute"; skip: boolean;
};
/** One picture in a flash sequence. */
export type Piece = { clip: string; start: number; focusX: number; focusY: number };
export type Shot = {
  clip: string; start: number; seconds: number; speed: number; // seconds = time on screen
  focusX: number; focusY: number; fit: "fill" | "blur"; move: "none" | "push" | "pull"; sound: number; transition: Transition; effect: Effect;
  zoom: number; // 1 = the framing alone; more goes closer, around the focus
  caption: string;
  spot?: Spot; // only for a dive: where this shot sits inside the one before
  wall?: Piece[]; // pictures floating over this shot, which goes dark; at the end the film flies into the first one
  wallSet?: Settings; wallOwn?: Record<string, Change>; // how the wall is set, where it differs from the usual, and what was changed by hand on single cards, by card
  run?: Piece[]; each?: number; // a flash sequence: these pictures in turn, each on screen for this long, filling the shot and starting over if they run out
};
/** A clip on top of the main row. at is in film time; x and y are its centre and w and h its size, as parts of the frame. Higher tracks sit in front. */
export type Layer = Pick<Shot, "clip" | "start" | "seconds" | "speed" | "focusX" | "focusY" | "zoom" | "sound" | "run" | "each"> & { at: number; track: number; x: number; y: number; w: number; h: number; round: number; opacity: number; enter: Entrance;
  leave: Exit; come: number; go: number; // come and go = seconds it takes to arrive and leave
  person?: boolean }; // shows only the people in the clip
/** Words placed freely over the film. x and y are the centre, start is in film time. */
export type Text = { words: string; detail: string; kind: TextKind; start: number; seconds: number; x: number; y: number; size: number; colour: keyof typeof COLOURS; above?: string; tilt?: number }; // above = the small line over a scrambled title; tilt is in degrees
/** A cut-out, print, card or drawing over the film. size is its width as part of the frame, tilt is in degrees. Later ones lie on top. */
export type Sticker = { kind: StickerKind; at: number; seconds: number; x: number; y: number; size: number; tilt: number; words: string; colour: keyof typeof COLOURS; clip?: string; start?: number };
/** One spoken line. seconds, times (when each word starts) and file are filled in once it has been spoken. */
export type Line = { words: string; at: number; seconds: number; times: number[]; file: string };
export type Narration = { who: Voice; speed: number; captions: boolean; lines: Line[] };
/** A sound effect. at is in film time; every is the gap between ticks. */
export type Sound = { kind: SoundKind; at: number; seconds: number; volume: number; every: number };
export type Look = {
  exposure: number; contrast: number; warmth: number; saturation: number; blacks: number; shadows: number; mids: number; highlights: number;
  goldTeal: number; sepia: number;
};
export type Video = {
  id: string; title: string; subtitle: string; why: string; aspect: Aspect; style: (typeof STYLES)[number];
  music: string; musicStart: number; ending: string; look: Look; shots: Shot[]; texts: Text[]; layers: Layer[]; sounds: Sound[];
  bars?: boolean; // a widescreen picture between black bars, inside a taller frame
  stickers?: Sticker[]; voice?: Narration;
  untitled?: boolean; // leaves out the title at the start
  grades?: Record<string, ClipGrade>; // colours of clips in this video, by clip. They belong to the video, so its versions remember them and other videos are not touched
};
export type Plan = { summary: string; videos: Video[] };
export type Song = { file: string; seconds: number; bpm: number; first: number }; // first = time of the first beat

export type Built = { state: "waiting" | "cutting" | "rendering" | "done" | "failed"; progress: number; file?: string; seconds?: number; error?: string; version?: number; colours?: string; edit?: string };
export type ClipGrade = { grade: Grade; from?: string }; // from = the clip or reference it was matched to
export type Work = { step: "watching" | "planning" | "making" | "saving" | "colouring" | "scouting" | "matching"; done: number; total: number } | null;
export type Project = {
  slug: string; name: string; brief: string; clips: Clip[]; songs: Song[]; notes: Record<string, Notes>;
  plan: Plan | null; built: Record<string, Built>; work: Work; error: string | null; folder: string; ignored: string[];
  grades: Record<string, ClipGrade>; // colours of photos, by id. A clip here is only the start for videos it is added to
  tripLook: Grade | null; looks: Clip[]; // looks = reference pictures and videos, never edited into films
  refs: Record<string, string[]>; // which looks something is modelled on: a film's next version by film id, a photo by "photo:" and its id, "new" for a video not started yet, and "plan" for the shots to take on the trip
  prior: Record<string, { video: Video; n: number }>; // each film as it was before Claude last redid its edit; n counts those times
  sources: Record<string, { link: string; by: string }>; // where a look came from
  guide: Guide | null; guideWas: Guide | null; // the plan made before the trip, and the one before Claude last changed it
  saved: string | null; // last picture or clip saved
  finished: Made[]; origins: Record<string, Origin>; // origins are keyed by path inside Finished
};
/** One shot to come home with. */
export type Wanted = {
  id: string; name: string; kind: "video" | "photo"; place: string; what: string; how: string[]; light: string; use: string; // place = where you will be standing; use = its job in the video
  hold: "tall" | "wide"; seconds: number; count: number; must: boolean; // count = how many different ones to take
  from?: { ref: string; at: number; seconds: number }; // the moment of a reference that shows it
  got: boolean; clips: string[]; // got = ticked by hand; clips = footage Claude found for it
};
export type Guide = { summary: string; recipe: string[]; setup: string[]; look: string[]; shots: Wanted[] };
/** A file the app made. The id changes whenever the file does. */
export type Made = { id: string; file: string; name: string; group: "film" | "clip" | "earlier"; kind: "video" | "photo"; seconds: number; width: number; height: number; bytes: number; made: number } & Partial<Origin>;
/** Which video a file is a version of: a clip id, or "film:" and the planned video. */
export type Origin = { of: string; n: number; grade?: Grade; video?: Video; refs?: string[] }; // what it was made from, so it can be opened again. A film may since have been removed
export type Summary = { slug: string; name: string; clips: number; photos: number; videos: number; cover: string | null; from: string | null; to: string | null; working: boolean; planned: boolean; shots: { got: number; all: number } | null; films: { id: string; title: string; seconds: number; made: boolean; aspect: Video["aspect"] }[] };
