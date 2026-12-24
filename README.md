# Trip Studio

Put everything you shot on a trip into one project. Claude watches it, decides which videos are worth making, and edits each one from start to finish.

    npm start        # then open http://localhost:4800
    npm test

Needs macOS, ffmpeg and Claude Code (signed in). Projects live in `~/Movies/Trip Studio/<project>/`; finished videos are in its `Finished` folder.

## Two features, one project

Each project folder keeps the two sides apart: `Footage` is what you shot, `Finished` is what the app made (`Films`, `Graded clips`). The Finished tab shows only the second.

Nothing is overwritten. Saving a clip again or remaking a film adds a version; replaced films move to `Finished/Films/Earlier`. Versions of one video share a card, where they can be switched or played side by side.

- **Videos**: Claude plans and makes finished films from everything in the project.
- **Colour**: grade a clip by hand or match a picture you like. Save a single clip (into `Finished/Graded clips`) or a `.cube` file.

Films use a clip's own colours first, then the look for the whole trip, then the look Claude planned. A finished video whose clips were recoloured since offers a remake. Pictures added as colour references live in `References` and never appear in films.

## The editor

"Open in editor" on any film, or in Finished, opens it as a timeline. Drag shots to reorder them, pull their edges to trim, press S to split and T to add words. Click a clip in Footage to add it, or drag it to the timeline. Above the main row, clips stack in up to four layer rows, for small pictures, split screens and cutaways. Drag the picture to reframe it and pull a corner to zoom or resize. Pinch, or hold ⌘ and scroll, to zoom the view or the timeline. Right-click a shot or layer for its actions. Close the footage with the × on its panel or ⌘B, and bring it back with the Footage button at the top; the Shortcuts button lists the rest. Changes save as you go and play straight away from light copies; "Make new version" renders the film from the originals.

Text, transitions, effects and named looks are listed once in `src/core/catalogue.ts`, organised after Remotion's public elements, effects and LUTs. The menus, the checks on Claude's plans and Claude's instructions all read that list, so an entry added there reaches all three. `src/core/overlay.ts` draws them for both the preview and the finished film. Remotion itself is not used. Subtitles from speech, maps, charts and 3D are not included.

## References

Each version of a film can keep the reels, videos or pictures it was modelled on: the Reference tab in the editor for the next version, or under any film in Finished. Paste a link or add files. Making a version keeps its references with it, the next version starts with the same ones, and reopening an old version brings its own back. They are stored in `References`, can be used for colour matching, and never appear in films. Links are fetched by `server/link.ts` with yt-dlp (through `uvx`), without an account, so private posts do not work. "Redo it like this" has Claude study them (`server/refs.ts` makes contact sheets and measures picture changes and sound starts) and rebuild the edit; it stops before rendering, and the edit it replaced is kept in `prior` so the two can be switched.

## Fast reels

- **Flash sequence**: `run` and `each` on a shot or layer. Many pictures, one block on the timeline. The editor plays a prepared copy (`flashRun`), since a browser cannot switch clips this fast.
- **Coming and going**: `ENTRANCES` and `EXITS`, with `come` and `go` in seconds. `pose()` in `overlay.ts` drives the preview and `compose.ts` writes the same motion as tweens.
- **Only the person**: `person` on a layer. `native/person.swift` finds people with Apple's Vision on this Mac; it is compiled into `.cache` on first use and needs the command line tools. Results are kept in `.studio/people`. It needs a person who is large in the picture.
- **Sounds**: `core/sounds.ts` makes every effect from scratch, for the preview and the film alike.
- **Black bars**: `bars` keeps shots and layers inside a widescreen picture; `pictureSize()` gives its size. Texts still use the whole frame.

## How it works

1. `server/footage.ts` reads the folder: dates, rough places, HDR, duplicates, song tempo, and a sheet of still frames per clip.
2. `server/claude.ts` asks Claude Code for notes on every clip (kept, so clips are only watched once), then for a full edit plan.
3. `src/core/plan.ts` repairs or drops anything in the plan that cannot be built, and moves cuts onto the beat.
4. `server/make.ts` cuts, frames and grades each shot from the original, then HyperFrames renders `src/core/compose.ts`.

Still frames, dates, coordinates to about 1 km, file names of songs and the project name go to Claude. Video files do not. HyperFrames usage reporting is turned off.

## The interface

Controls are [shadcn/ui](https://ui.shadcn.com) components in `src/components/ui`, owned by this project and free to edit; add more with `npx shadcn add <name>`. `src/app/kit.tsx` composes them into the app's own controls, so screens use those rather than plain buttons and inputs. Colours are set once in `src/app/theme.css`. `src/app/style.css` holds layout and the parts with no ready-made equivalent: the timeline, the picture and the colour wheels.
