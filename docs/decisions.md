# Decisions

What was chosen and why, so it is not reopened by accident. Newest last. "User" means the user asked for it or agreed to it.

| Decision | Why |
|---|---|
| **One app** for colour and editing (user) | A separate colour app, Grade Studio, came first. It was merged in and deleted. |
| **Colour is inside each editor**, not a tab (user) | A trip has videos and photos, and both need colour, references and an Ask box. |
| **No Finished tab** (user) | "A video is a video." The same film showed in two places with different counts. Versions sit on their own video. |
| **A single clip opens in the same video editor** (user) | One kind of thing, one set of tabs. Tabs that changed with the "kind" of video felt random. |
| **Colours belong to the video**, not the clip | Recolouring a clip in one video used to change the others. |
| **Adding a video never changes the others** | "Plan again" used to replace everything. |
| **References and versions stay together** (user) | Each version remembers the reels it was modelled on. |
| **Compare shows the clip itself**, or the whole video, following the Colour switch (user) | Colour is judged on one clip. The whole-film view was too small. |
| **The plan is separate from videos** (user) | Only a video started from the plan uses it. Existing videos are never linked. |
| **The plan is in the app, not a PDF** (user) | The PDF's page layout was liked and kept; the PDF was removed. |
| **Automatic backups** (user) | In case of a mistaken delete or an agent going wrong. |
| **Keys like VS Code**: ⌃` timeline, ⌘B footage (user) | Not ⌘J. The timeline closes like a terminal panel. |
| **shadcn components** for controls (user) | Production-grade parts we own and can edit. |
| **HyperFrames renders; Remotion is not used** | Remotion's engine is free for small teams, but its Editor Starter ($600) and Timeline ($300) are paid. Their public feature list served as a checklist; the effects are our own. |
| **People are cut out with Apple Vision, and HDR is converted by Apple's tools** | Best results, free and local. It also ties the app to the Mac. |
| **The public website shows scenery only** (user) | Privacy of the people in the footage. |
| **Website: light, travel magazine. App first page: dark, matching the editor** (user) | See `.impeccable.md`. |
| **MIT licence for the code, not the footage** (user) | |
| **Other people never run on the owner's Claude account** | Anthropic's rules. Others use their own Claude Code, or an API key if this becomes a product. |
| **Pi as the harness later, with DeepSeek, Haiku or Sonnet through their APIs** (user) | Customers cannot use the owner's Claude login, and the user wants to be able to change models. Not built yet. |
| **Know-how in skill files, facts and checks in code** (user) | Both move to another harness or model. The app reads the same skill files as coding agents, so there is one copy. |
| **The app runs the steps, not subagents** | The order never changes, and Pi has no subagents built in. |
| **At most one automatic correction, by Sonnet, and only when a check fails** | A correction costs about as much as the edit itself, and most drafts need none. |
| **No clip sound in videos that follow a reference** (user) | A stranger's shout ended up in a test video. Such reels are carried by effects or a song. Elsewhere, voices are silenced unless asked for. |
| **The cut-out person must be large, match the reference's pose, and leave in a white flash** (user) | A tiny figure, or one who just disappears, is what made cheap edits look poor beside Opus. |
| **The voice is Kokoro, on this Mac** (user) | Free, offline and open (Apache 2.0). The timed version of the model says when each word is spoken, so captions need no second tool. |
| **Stickers come from the traveller's own clips first**, then a few public-domain photos | It is their trip, and the app can be given to others without asking anyone. |
| **Haiku watches and Sonnet edits** (user, after seeing the second round) | Close to Opus once the checks and skills are in place, and cheaper. Colours and shot lists stay on Opus until compared. |
| **Reels are chosen by their picture, never by file name; an Ideas page holds reels and recipes** (user, 2026-12-29) | A list of file names says nothing. People choose a look by seeing it move. One word, "recipe", for anything ready to use; "Effects" in the editor stays for single pieces. |
| **Anything a video has must be possible to make and change in the editor** (user) | An effect only code or a model can make is a dead end for the person editing. The wall of pictures broke this rule. Agreed on 2026-12-29: effects are recipes, saved as data, that can be opened, changed and used again. Plan: `research/2026-12-29-editable-effects.md`. |
