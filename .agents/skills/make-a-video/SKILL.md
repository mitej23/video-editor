---
name: make-a-video
description: The whole order of work for turning trip footage into a video in Trip Studio, and which part is done by code and which by a model. Start here when making, changing or fixing how videos are made, with any coding agent or model.
---

A model only looks at still frames and fills in an edit plan. Code does all cutting, colour, effects and rendering. Never edit video files directly.

| Step | Who | Where |
|---|---|---|
| 1. Sheets of still frames; each clip's tone, person size and voices | code | `server/footage.ts`, `server/facts.ts` |
| 2. Notes on every clip, 8 clips a call, 3 calls at once | model | skill `watch-footage` |
| 3. Reference: frames with times, measured picture changes | code | `server/refs.ts` |
| 4. The edit plan | model | skills `edit-video` and `follow-a-reference`; effects in `src/core/catalogue.ts` |
| 5. Repairs of what cannot be built | code | `src/core/plan.ts` |
| 6. Fixes with one right answer: held ending, repeated flashes, title too wide, stray voices, white flash on the cut-out person | code | `settle` in `src/core/check.ts` |
| 7. What is still weak | code | `problems` in `src/core/check.ts` |
| 8. One correction, only if step 7 found something | model | skill `correct-a-draft` |
| 9. Rendering, when the user asks for it | code | `server/make.ts` |

- The app decides the order and what runs at the same time. No subagents are needed, so it works in a harness without them.
- The app puts the skill files into its prompts itself (`server/skills.ts`). Change know-how in the skill, never in a copy of it.
- A fact that can be measured belongs in `check.ts` or the prompt data. Judgement belongs in a skill.
- Every model reply must be a filled-in form that matches the schema in `server/claude.ts`, and is still repaired afterwards. Only `ask` in that file knows which harness is used.
- Watching needs less skill than editing: a small model did it nearly as well. For editing, small models missed whole parts of a reference. See `research/2026-12-27-model-tests.md`.
- Never test on real trips. See `docs/testing.md`, and `research/model-tests/` for comparing models.
