# Trip Studio

A Mac app for people who film trips on a phone and have never edited. One project per destination, in the order of a real trip: **Plan** (a shot list made from reels they want to recreate) → **Videos** (Claude makes the first edit, then a timeline editor) → **Photos**. Claude only looks at still frames and fills in an edit plan; this app's own code does the cutting, colour, effects and rendering.

@research/README.md

## Where to look
- `README.md`: how every part works. Read it before changing behaviour, and update it when behaviour changes.
- `docs/status.md`: what is done, what is open, and what was offered but not answered. Read it when starting work.
- `docs/decisions.md`: choices already made and why. Check it before proposing a new flow, tab or library.
- `docs/testing.md`: how to test in the real app, and traps already hit.
- `.impeccable.md`: design rules. `FEATURES.md`: ideas agreed for later.
- `CLAUDE.local.md`: private notes, not in Git.

## Commands
- `npm start`: the app, at http://localhost:4800. `npm run site`: the public website, at http://localhost:4900.
- `npm test` and `npm run typecheck`: run both before saying work is done. One file: `node --test test/reel.test.ts`.
- Safe copy: `TRIPS=/some/folder PORT=4810 npm start` uses other trips, and keeps its backups there too.

## Research
Whenever the user asks for research, a comparison, a cost or "can we do X", save it in `research/` before finishing the answer, without being asked. The rules and the list of topics are in `research/README.md`. Look there first, so nothing is researched twice.

## Working with the user
- They are a beginner at filming, editing and hardware. Use plain words, lead with the answer, and say what was really tested and what was not.
- Ask before every `git commit` and every `git push`, each time. Stage, show what changed and the message, then wait.
- "Push to prod" means pushing to `main`. Pushing anything in `site/` also publishes the public website.
- When something looks wrong to them, find the cause in the data flow rather than patching the screen. They want one consistent model, not special cases.
- Keep `docs/status.md` current when something ships, is decided or is dropped.

## Rules that are easy to break
- **The repository is public.** No footage, faces, names, emails, keys or trip details. The website shows scenery only, with nobody recognisable.
- **Trips are real and hard to replace.** They live in `~/Movies/Trip Studio/`. Never test on them; use a copy. `.studio` inside a trip holds its edits, plan and colours: never delete it.
- Nothing is overwritten: remaking a video adds a version. Keep it that way.
- Files saved in `src/` reach the user's open app at once. Changes in `server/` or `src/core/` also need a restart of port 4800. Before that, check nothing is being made, and stop only that process, never with a broad `pkill`.
- Text styles, transitions, effects and looks are listed once, in `src/core/catalogue.ts`. The menus, the checks and Claude's instructions all read it.
- The preview and the finished film must match. Both draw through `src/core/overlay.ts`; `src/core/compose.ts` writes the film.
- Claude's replies are never trusted as they are: `src/core/plan.ts` and `guide.ts` repair or drop what cannot be built, and `check.ts` goes over each new edit.
- The app must be able to leave Claude Code. A fact that can be measured goes in `src/core/check.ts`, know-how in `.agents/skills/` (which the app itself reads), and nothing about the harness outside `ask`. Put what you learn there, not only in a chat or in `research/`.
- The app calls Claude Code locked down (`ask` in `server/claude.ts`): it can only read the picture folder. Do not loosen that.
