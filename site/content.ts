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
export const SHOTS = [
  { name: "Terraces in layers", meta: "Ubud and the rice terraces · 3 clips, phone upright", what: "Leaves close to you, steps of rice in the middle, and palms and sky far behind. Go soon after sunrise, when there may be mist and the light comes in from the side." },
  { name: "Path leading away", meta: "Ubud and the rice terraces · 3 clips, phone upright", what: "A path, bridge or set of steps runs from your feet into the green. Film it empty once, then once with your friend walking away." },
  { name: "Spray beside the boat", meta: "Boat and Nusa Penida · 4 clips, phone upright", what: "White spray races past the side of your boat, with sea, land and open sky behind. Keep clear sky above for the title." },
];
export const KEYS = [["Space", "Play or pause"], ["← →", "One frame, or one second with Shift"], ["S", "Split at the playhead"], ["T", "Add text"], ["C", "Compare with the original"], ["Delete", "Remove what is selected"], ["⌘D", "Duplicate"], ["⌘C ⌘V", "Copy and paste at the playhead"], ["⌘Z ⇧⌘Z", "Undo and redo"], ["⌘S", "Save now. Changes also save by themselves"], ["+ − 0", "Zoom the view in, out, fit"], ["Pinch ⌘Scroll", "Zoom the picture or the timeline"], ["⌘B", "Hide or show the footage"], ["⌃`", "Hide or show the timeline"], ["M", "Mute the preview"], ["Esc", "Select nothing on top"]] as const;
export const NEWS = [
  { title: "Two home pages", on: "2026-12-25", day: "25 December 2026", items: ["The app opens on what you were last working on, with your trips and recent videos below.", "Start a trip by planning it, or by adding footage.", "This website."] },
  { title: "Download, and a timeline that closes", on: "2026-12-25", day: "25 December 2026", items: ["Download a video from the editor. If the edit has changed, the new version can be made first and downloads when it is ready.", "Drag the timeline to any height, or close it with <kbd>⌃`</kbd> (Control and the ~ key).", "A video that was stopped halfway no longer looks up to date."] },
  { title: "Plans and backups", on: "2026-12-25", day: "25 December 2026", items: ["Plan a trip from reels you like, with a page for every shot and a list to tick off.", "Check your footage against the plan, and start a video from it.", "Every trip is backed up by itself. Go back to an earlier save, or bring back a deleted trip."] },
  { title: "Compare while you edit", on: "2026-12-25", day: "25 December 2026", items: ["See the original next to your colours, side by side or under a slider, for one clip or the whole video."] },
  { title: "Many videos and photos in one trip", on: "2026-12-25", day: "25 December 2026", items: ["Make as many videos as you like in each trip, each with its own colours and versions.", "A photo editor, for one photo or a whole set."] },
];
