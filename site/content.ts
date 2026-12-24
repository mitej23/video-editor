// The words and facts on the website. The examples were made in the app; the requests are the exact words used.
type Example = { media: string; w: number; h: number; title: string; seconds: number; clips: number; wish: string; why: string; facts: string };
export const EXAMPLES: [Example, Example] = [
  { media: "film-wide", w: 1280, h: 720, title: "Krabi to Phuket", seconds: 22, clips: 15, facts: "Widescreen, 22 seconds, 7 shots",
    wish: "A calm, cinematic film of about 22 seconds: from the plane, through the cliffs and jungle, out to the boats and islands, ending on the evening light with the longtail boats. Slow, wide, confident. One title near the start, Krabi to Phuket. No captions on shots.",
    why: "A calm journey from above the clouds, past Krabi’s cliffs and jungle, out by boat to the islands and into the evening light over the longtails." },
  { media: "film-tall", w: 608, h: 1080, title: "Islands at Full Speed", seconds: 14, clips: 15, facts: "Vertical, 14 seconds, 9 layers and a flash sequence of 20 pictures",
    wish: "A fast vertical reel of about 14 seconds. Open on two or three calm shots with several layers sliding in as tall strips, then a big title ISLANDS, then a flash sequence of many quick pictures, and end on the evening sea. Bold and energetic.",
    why: "A fast fourteen-second rush from the plane window through cliffs, spray and jungle roads to a quiet evening sea off Phuket." },
];
/** The recording at the top. `at` is where each part starts, in seconds; `look` is the part of the window a phone shows. */
export const CHAPTERS = [
  { name: "Plan", at: 0, look: 50, what: "A list of shots before you leave" },
  { name: "Ask", at: 7.45, look: 60, what: "Describe the film you want" },
  { name: "Edit", at: 15.05, look: 46, what: "Move through the first cut" },
  { name: "Layer", at: 25.35, look: 96, what: "Shape strips, titles and sound" },
  { name: "Colour", at: 33.25, look: 70, what: "Match a picture you love" },
];
/** The picture of the timeline, and where the film starts and ends across it (0 to 1). */
export const LINE = { w: 2888, h: 792, from: 0.0485, to: 0.9848 };
export const CROPS = { plan: [2300, 1690], layers: [1560, 1110], ask: [624, 620] } as const;
export const QUESTIONS = [
  ["Do I need to know how to edit?", "No. Say what you want in plain words and start from a finished first cut. Change as much or as little as you like after that."],
  ["What does it cost?", "Trip Studio is free. It uses your own Claude Code account, so a Claude plan or API key is needed for planning, first cuts and requests."],
  ["Can I use it without Claude?", "Yes, to edit, colour and export by hand."],
  ["Which clips work?", "Videos and photos straight from your phone, upright or sideways."],
  ["Can I go back?", "Yes. Every version of a video is kept, and each trip is backed up by itself."],
  ["Does it run on Windows?", "Not yet. It is made for a Mac."],
] as const;
export const KEYS = [["Space", "Play or pause"], ["← →", "One frame, or one second with Shift"], ["S", "Split at the playhead"], ["T", "Add text"], ["C", "Compare with the original"], ["Delete", "Remove what is selected"], ["⌘D", "Duplicate"], ["⌘C ⌘V", "Copy and paste at the playhead"], ["⌘Z ⇧⌘Z", "Undo and redo"], ["⌘S", "Save now. Changes also save by themselves"], ["+ − 0", "Zoom the view in, out, fit"], ["Pinch ⌘Scroll", "Zoom the picture or the timeline"], ["⌘B", "Hide or show the footage"], ["⌃`", "Hide or show the timeline"], ["M", "Mute the preview"], ["Esc", "Select nothing on top"]] as const;
export const NEWS = [
  { title: "A new look for the front pages", on: "2026-12-25", day: "25 December 2026", items: ["This website shows the real editor at work, with a timeline you can drag.", "The app’s first page plays your latest video, and shows every trip and video at a glance."] },
  { title: "Two home pages", on: "2026-12-25", day: "25 December 2026", items: ["The app opens on what you were last working on, with your trips and recent videos below.", "Start a trip by planning it, or by adding footage.", "This website."] },
  { title: "Download, and a timeline that closes", on: "2026-12-25", day: "25 December 2026", items: ["Download a video from the editor. If the edit has changed, the new version can be made first and downloads when it is ready.", "Drag the timeline to any height, or close it with <kbd>⌃`</kbd> (Control and the ~ key).", "A video that was stopped halfway no longer looks up to date."] },
  { title: "Plans and backups", on: "2026-12-25", day: "25 December 2026", items: ["Plan a trip from reels you like, with a page for every shot and a list to tick off.", "Check your footage against the plan, and start a video from it.", "Every trip is backed up by itself. Go back to an earlier save, or bring back a deleted trip."] },
  { title: "Compare while you edit", on: "2026-12-25", day: "25 December 2026", items: ["See the original next to your colours, side by side or under a slider, for one clip or the whole video."] },
  { title: "Many videos and photos in one trip", on: "2026-12-25", day: "25 December 2026", items: ["Make as many videos as you like in each trip, each with its own colours and versions.", "A photo editor, for one photo or a whole set."] },
];
