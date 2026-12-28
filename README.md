# Trip Studio

Plan what to film before a trip, then turn what you shot into finished videos and photos. It runs on your Mac, and Claude does the planning and the first edit.

1. **Plan**: add reels you want to recreate, and get a list of shots to take, with how to take each one.
2. **Videos**: Claude edits your footage into videos, which you can change on a timeline.
3. **Photos**: colour photos one at a time or as a set.

## Getting started

You need macOS, Node 24, ffmpeg and [Claude Code](https://claude.com/claude-code), signed in. Pasting links to reels also needs [uv](https://docs.astral.sh/uv/).

    git clone https://github.com/mitej23/video-editor.git && cd video-editor
    npm install
    npm start        # then open http://localhost:4800
    npm test

Type a place on the first page, then plan it or add footage. You can also copy files into the project's `Footage` folder. Projects live in `~/Movies/Trip Studio/<project>/`, outside this repository.

## Plan, videos and photos

Each project folder keeps things apart: `Footage` is what you shot, `References` is what you want to learn from, and `Finished` is what the app made (`Films`, `Graded clips`). In the app, everything made sits with the video or photo it belongs to.

Nothing is overwritten. Saving a clip again or remaking a film adds a version; replaced films move to `Finished/Films/Earlier`. Versions of one video share a card, where they can be switched or played side by side.

- **Plan**: before the trip. Add reels you want to make yourself and say where you are going; Claude studies how they were shot and lists the shots to take, each with steps, light and the moment of the reference that shows it. The plan is a list to tick off, with a page for each shot; the arrow keys turn the pages. Back home, "Check my footage" shows what you have for each shot and "Make the video" starts a new video from the plan and its references. Other videos never see the plan.
- **Videos**: as many as you like per trip. Describe one to Claude, follow a reference, or start by hand; each opens in the video editor. A video can be a single clip; it opens in the same editor, and is saved at the size it was filmed until something is added to it. Each card leads to its versions, to watch and compare. Adding a video never changes the others; one you remove moves to Removed, where it can be brought back if it was ever made.
- **Photos**: edit one in the photo editor, or colour many together and save full-size copies. Originals are never changed.

Colour is part of both editors rather than a section of its own. Each editor has an Ask box for Claude with references beside it. Compare (or C) shows the original next to your colours, side by side or under a slider, while you edit. In a video it compares the clip being coloured, or the whole video, following the switch in Colour. The app also remembers where you were: sections, the playhead, the selection and what you were typing.

The colour engine (`src/core/grade.ts`) can also change one colour on its own (`hues`: shade, strength and brightness for red, orange, yellow, green, aqua, blue and purple), as film looks do. There are no sliders for it yet. Film grain is sized with the picture, so the preview and the film show the same.

Colours belong to the video or photo they were set in: recolouring a clip in one video never changes another, and each version remembers its own. A shot uses its own colours first, then the look for the whole trip, then the look of the whole video. Pictures added as colour references live in `References` and never appear in films.

## Backups

`server/backup.ts` keeps every trip outside the trips folder, in `~/Library/Application Support/Trip Studio/Backups`: the edits every few minutes and before anything large is replaced, and a copy of each footage, reference and finished file. On the Mac's own disk those copies share space with the originals until an original is deleted. The clock at the top of a trip goes back to an earlier save; a trip whose whole folder was deleted can be brought back from the first page. This does not protect against losing the Mac or its disk, so keep a copy elsewhere too.

## The editor

Clicking a video opens it as a timeline. Drag shots to reorder them, pull their edges to trim, press S to split and T to add words. Click a clip in Footage to add it, or drag it to the timeline. Above the main row, clips stack in up to 8 layer rows, for small pictures, split screens and cutaways. Drag the picture to reframe it and pull a corner to zoom or resize. Pinch, or hold ⌘ and scroll, to zoom the view or the timeline. Right-click a shot or layer for its actions. Close the footage with the × on its panel or ⌘B, and bring it back with the Footage button at the top. The timeline resizes from its top edge like a terminal panel: drag it to the bottom, press ⌃` (Control and the ~ key) or use the arrow at its right to close it, leaving the play controls; the Shortcuts button lists the rest. Changes save as you go and play straight away from light copies; "Make new version" renders the film from the originals. Download, at the top of the editor, saves the finished video to your Downloads; if the edit has changed since, it can make the new version first and download it when ready.

Text, transitions, effects and named looks are listed once in `src/core/catalogue.ts`, organised after Remotion's public elements, effects and LUTs. The menus, the checks on Claude's plans and Claude's instructions all read that list, so an entry added there reaches all three. `src/core/overlay.ts` draws them for both the preview and the finished film. Remotion itself is not used. Subtitles from speech, maps, charts and 3D are not included.

## References

Each version of a film can keep the reels, videos or pictures it was modelled on: the Ask tab in the editor for the next version, or under any finished version. Paste a link or add files. Making a version keeps its references with it, the next version starts with the same ones, and reopening an old version brings its own back. They are stored in `References`, can be used for colour matching, and never appear in films. A plan has references of its own. Links are fetched by `server/link.ts` with yt-dlp (through `uvx`), without an account, so private posts do not work. "Redo it like this" has Claude study them (`server/refs.ts` makes contact sheets with the time printed on every frame, and measures picture changes and sound starts) and rebuild the edit; it stops before rendering, and the edit it replaced is kept in `prior` so the two can be switched.

## Fast reels

- **Flash sequence**: `run` and `each` on a shot or layer. Many pictures, one block on the timeline. The editor plays a prepared copy (`flashRun`), since a browser cannot switch clips this fast.
- **Coming and going**: `ENTRANCES` and `EXITS`, with `come` and `go` in seconds. `pose()` in `overlay.ts` drives the preview and `compose.ts` writes the same motion as tweens.
- **Only the person**: `person` on a layer. `native/person.swift` finds people with Apple's Vision on this Mac; it is compiled into `.cache` on first use and needs the command line tools. Results are kept in `.studio/people`. It needs a person who is large in the picture.
- **Sounds**: `core/sounds.ts` makes every effect from scratch, for the preview and the film alike.
- **Black bars**: `bars` keeps shots and layers inside a widescreen picture; `pictureSize()` gives its size. Texts still use the whole frame.

## Scrapbook films and a voice

- **Stickers**: `STICKERS` in the catalogue, drawn by `core/stickers.ts` for the preview and the film alike. They lie over the pictures and under the words. `native/subject.swift` cuts the main thing out of a clip with Apple's Vision, on this Mac; stills are kept in `.studio/stickers`. The food and flower photos in `stickers/` are in the public domain.
- **Paper**: a print (black and white, wavy edge), a postcard, a ticket and a tartan cloth to lay them on are stickers too.
- **Lettering**: "Flourished script" (Ballet) and "Round letters" (Comfortaa), both open fonts.
- **Angle**: a selected text or sticker has a round handle on the picture (`app/Turn.tsx`). It settles when level, Shift moves in steps of 15 degrees, and a double-click straightens. The panel takes an exact angle.
- **Wall of pictures** (`src/core/wall.ts`, under Effects): pictures pop up as white cards at different depths over a darkened shot, change now and then, and at the end the film flies into the first one. The preview and the film draw the same cards and the same coloured stills (`wallStill`); only the time and the camera are set from outside. In the timeline it has its own Pictures row under the shot; clicking it opens the wall. Every card then shows in a Cards row at the moment it pops up, and can be dragged there or on the picture, resized, turned, given one picture to keep, hidden, and put back. The arrangement is always calculated from a few settings (`wallSet`, only where they differ from the usual) and changes by hand lie on top (`wallOwn`, by card), so changing one card never moves another. When Claude redoes an edit and keeps the wall, the changes stay.
- **Settings of an effect** are declared once, as `Fields` beside the effect (`WALL`, `DIVE`): name, hint, limits and usual value. The sliders (`SettingList`), the checks (`tidySettings`), and the form and words Claude gets are made from that list. A new setting needs nothing else.
- **Recipes** (`src/core/recipes.ts`, `server/effects.ts`): "Save as recipe" keeps a shot, or several from it on, with every layer, text, sticker and sound over them, as a recipe with holes where the pictures were. Adding it, in any trip, fills the holes with that trip's best moments that are long enough, and somebody in the picture where a person was cut out. Recipes live in `my-effects.json` in the trips folder and hold no pictures or clip names; removed ones stay in the file. Music and the spoken voice are not part of a recipe.
- **Ideas** (`src/app/Ideas.tsx`): the page that answers "what could my video look like?". On top are the reels kept with the trip (`Reels.tsx`), shown as moving pictures with who made them and which videos copied them; below are recipes (`Recipes.tsx`) by the part they play: openings, middle, endings, whole videos, and your own. A cover plays with stills of this trip (`Mini.tsx`), so a page can hold many. Opening a recipe lets you change words and pictures first, then start a video from it or, from Recipes in the editor, add it at the start, after this shot or at the end. One Undo takes it out. The same reels appear in a window wherever a video can follow one. The recipes that come with the app are in `src/core/library.ts`, taken out of finished videos with neutral words; `{trip}` becomes the trip's name.
- **A dive into it** (`src/core/dive.ts`): the next shot waits as a small picture inside this one and the film zooms into it without stopping. Its caption becomes a label on the picture. "Jumps a second" (`spot.jumps`) draws the zoom in even steps, like stop motion, with a rest on each whole picture; 0 is smooth. When a reference is studied, `movementOf` in `server/refs.ts` measures whether it moves in jumps and tells Claude, since still frames cannot show it. When the first shot is a dive too, the film ends inside its first picture and loops, without a fade to black. The preview and the film both place pictures with `dive()`. Square (1:1) films are possible.
- **Unselecting**: a click beside the picture, on an empty part of it or of the timeline, or Esc. With nothing selected, Delete does nothing.
- **Inside the frame**: `fit`, `clearOf` and `inside` in `core/check.ts` move the words and stickers of a new edit so that nothing runs over an edge or into the curls of a script title. What a person places by hand is left alone.
- **Voice**: lines in `voice`, spoken by Kokoro on this Mac (`server/voice.ts`, `native/voice.py`). The first use needs uv and fetches about 500 MB, once, into `~/Library/Application Support/Trip Studio/voice`. It reports when each word starts, which times the words on screen. Lines are kept in `.studio/voice`. Clips, songs and effects get quieter while a film has a voice, and voices in clips are silenced. `prepare` in `server/projects.ts` speaks a new edit before the checks, so a line too long for its pictures is found. In the editor, the voice is under Video.

## How it works

A plan comes from `scout` in `server/claude.ts`; `src/core/guide.ts` repairs it. A video is made like this:

1. `server/footage.ts` reads the folder: dates, rough places, HDR, duplicates, song tempo, and a sheet of still frames per clip.
2. `server/claude.ts` asks Claude Code for notes on every clip (kept, so clips are only watched once), then for a full edit plan.
3. `src/core/plan.ts` repairs or drops anything in the plan that cannot be built, and moves cuts onto the beat.
4. `src/core/check.ts` goes over an edit Claude has just made. `settle` repairs what has one right answer: a last picture that is not held, the same clip twice in a row, a title too wide, words that come late because soft transitions shorten the film, voices nobody asked for, the sound of hidden shots, and a cut-out person who leaves without the white flash. In a video that follows a reference, no clip is heard. In a flash sequence, signs and busy pictures move to after the title, and an almost empty picture gives its time to its neighbour. `problems` lists what needs judgement: strips that look alike, a cut-out person who is too small, a length far from the reference, a title on a black bar. Those go back to Claude once; if that fails, the first draft is kept. Edits made by hand, and changes asked for in words, are never touched.
5. `server/make.ts` cuts, frames and grades each shot from the original, then HyperFrames renders `src/core/compose.ts`.

`server/facts.ts` measures each clip once, on this Mac and without a model: its colour, how large the largest person is, where there is lettering and how much detail each part has (`native/frames.swift`) and where voices are heard (`native/voices.swift`). The results are kept in `.studio/facts` and are part of what Claude reads about each clip.

The know-how is in skill files, `.agents/skills/<name>/SKILL.md`: watching footage, editing, following a reference, correcting a draft, colour, and planning a shoot. The app reads them into its prompts (`server/skills.ts`), and coding agents that support the open skill format can find the same files; `.claude/skills` is a link to them. `make-a-video` is the overview. Only `ask` in `server/claude.ts` knows that Claude Code is behind it.

## What leaves the Mac

Still frames of footage and references, what you type, dates, coordinates to about 1 km, file names of songs and the project name go to Claude. Video files do not. HyperFrames usage reporting is turned off.

## The website

`site/` holds the public pages: home, guide, examples and what's new. `npm run site` builds them into `site/dist` and shows them at http://localhost:4900. They are plain files with relative links, so they can be hosted anywhere. Pushing a change in `site/` to `main` publishes it to https://mitej23.github.io/video-editor/ (`.github/workflows/site.yml`). Words are in `site/pages.ts` and `site/content.ts`. The pictures and videos in `site/media` are the only media kept in this repository; they were made in the app from scenery clips. The film at the top is a recording of the real app, with its chapter times in `site/content.ts`. Design rules are in `.impeccable.md`, and ideas for later in `FEATURES.md`. Add a note in `site/content.ts` when something new ships.

## The interface

Controls are [shadcn/ui](https://ui.shadcn.com) components in `src/components/ui`, owned by this project and free to edit; add more with `npx shadcn add <name>`. `src/app/kit.tsx` composes them into the app's own controls, so screens use those rather than plain buttons and inputs. Colours are set once in `src/app/theme.css`. `src/app/style.css` holds layout and the parts with no ready-made equivalent: the timeline, the picture and the colour wheels.

## Licence

The code is under the [MIT licence](LICENSE). The pictures and videos in `site/media` are personal travel footage and are not covered by it.
