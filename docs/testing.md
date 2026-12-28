# Testing and known traps

## A safe way to work
1. Work in a copy of the code when a change takes more than a moment: files saved here reach the user's open app at once.
2. Run it against a copy of a trip: `TRIPS=/some/folder PORT=4810 npm start`. On the Mac's disk, `cp -c -R` copies a trip using almost no space. The standing test space is `~/Movies/Trip Studio Tests`: `TRIPS="$HOME/Movies/Trip Studio Tests" PORT=4810 npm start`. Every test video goes there, never beside the user's own.
3. Look at the result in a real browser, and look at frames of a rendered film. Passing tests do not show whether a video looks right.
4. Copy the change over, restart 4800 only when nothing is being made, and check the real trip still lists the same clips and finished videos.

## The app
- Changing requests (`POST`, `PUT`) need the header `x-trip: 1`. Without it they are refused, and a script may report an old film as new.
- Hosts other than `localhost` and `127.0.0.1` are refused.
- Class names in `src/app/style.css` and `site/style.css` are global: `.clips`, `.films` and `.plain` have each clashed once. Scope new styles under their own page.
- shadcn tooltips overwrite `data-state`. Style selected controls by `aria-pressed` or `aria-checked`.
- Browsers allow about 16 live WebGL pictures. `GradeCanvas.tsx` shares one for all of them; keep it so.
- Animation times must land on whole frames, or a letter or picture drops out for one frame.
- Each shot runs 0.1 s on beneath the next. Without that, single black frames appear at cuts.
- Clips filmed on a phone can differ by 30 dB in loudness, so sound is levelled in `server/make.ts`.
- iPhone HDR must go through Apple's conversion, and upright HDR clips need turning by hand (`decode` in `server/footage.ts`).
- The person cut-out needs someone large in the picture.
- More than one Claude session may be working in this folder. Before copying files in from a working copy, compare each with the original it was made from, and merge if it changed.
- Render one video at a time. Two at once overload the Mac and fail with `ffmpeg_timeout`.
- The first cut-out of a person from a new clip can take several minutes; it is then kept.
- Claude Code cannot hear. `server/facts.ts` finds voices, but nothing judges whether sound is good. Ask the user to listen to anything with sound.

## Tools
- `agent-browser press <letter>` can fire thousands of key presses. Send one `KeyboardEvent` to `document.body` instead. Mouse positions must be whole numbers.
- Python's `http.server` cannot serve parts of a file, so videos do not seek. Use `npm run site`.
- macOS has no `timeout` command, and zsh does not split variables into words (`${=name}` does).
- Agents cannot read or empty the Trash.
- Fine texture such as grain can vanish in the final compression. Judge it in the finished file, not the preview.
