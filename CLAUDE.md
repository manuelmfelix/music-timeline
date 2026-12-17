# CLAUDE.md

Read `SPEC.md` first. It is the source of truth for scope, rules and decisions. If the code and the spec disagree, tell the user before changing either.

## What this is

A private-use, Hitster-style music timeline party game. A PWA scans QR cards (`hg:NNN`), plays a bundled 30s clip with no identifying information, and has a hidden long-press Reveal. In the main mode timelines, tokens and turns are physical. A tracking mode and a fully digital mode are in `SPEC.md` section 5.3, with the rules in `app/src/game.ts`.

## Hard rules

- **Never commit audio.** No `.m4a`, `.mp3`, `.zip` or anything in `/dist` or `data/manual-audio`. Keep them in `.gitignore`. The public app must contain code and `songs.json` only.
- **Card IDs are permanent.** Never renumber, reuse or reorder IDs in `data/songs.csv`. Only append. Removed songs leave a gap. Shuffle an approved batch before appending it, so IDs never hint at era.
- **No network at play time.** The app must work in airplane mode once installed and imported. Do not add runtime fetches, analytics or third-party scripts. Bundle the QR decoder's WASM file; never load it from a CDN.
- **Constants live in one place.** Game numbers are in `app/src/constants.ts`. The How to play screen (`app/src/rules.ts`) imports them. Never hard-code token numbers elsewhere.
- **Nothing identifying on the Playing screen.** No title, artist, year, album art or file name, and no identifying text in the page title or media session metadata.
- **Do not guess years.** The year is the earliest official release of the song by that artist, never a remaster or live date. If MusicBrainz has no confident result, flag it. Never fall back silently to the iTunes year.
- **Every printed card must work.** `pack` and `cards` refuse to run while any song is blocked (`NO_PREVIEW`, `AMBIGUOUS`, `NO_YEAR`). A year mismatch is only a warning.

## Stack and commands

- Node 22.12+ (Vitest needs it), TypeScript, Vite, Vitest. `ffmpeg` must be installed for the pipeline.
- `npm run dev` (app dev server), `npm run build`, `npm test`, `npm run typecheck`
- `npm run pipeline -- approve|resolve|years|report|audio|pack` (`approve` gives candidates their permanent IDs; the other steps are re-runnable and cached)
- Set `PIPELINE_ROOT` to another folder to try songs without touching the real deck.
- `npm run preview` serves the built app with its service worker. `npm run test-cards` writes `dist/test-cards.html`, QR codes to scan from a screen. The phone checklist is `app/TESTING.md`.
- Pushing to `main` publishes the app to GitHub Pages (`.github/workflows/publish.yml`).
- `npm run publish-test` publishes the code in this folder, on any branch, as a second app called "Mecoster Test" (<https://manuelmfelix.github.io/mecoster-test/>, public repository `mecoster-test`). It never changes the real app.
- `npm run cards -- [IDs] [--size 60]` writes the card PDFs and a preview to `dist/` (printing: see `README.md`).
- `npm run extras -- [--for NAME] [--title TEXT] [--pack-link URL]` writes the tokens, the box face and the cards for inside the box to `dist/`. Never commit the name or the link: the repository is public.

## Conventions

- Plain TypeScript with no UI framework. Keep the app to the screens in the spec, on one URL with no hash routing.
- Small modules, pure functions for ID parsing, manifest validation and zip handling, so they are unit-testable.
- Tests never hit the network. Use fixtures.
- MusicBrainz: at most 1 request per second and a descriptive `User-Agent`. Cache all responses.
- Language is English. Use plain, short UI strings.
- Do not add dependencies without a reason. Prefer small, maintained libraries and check iOS Safari support for anything touching camera, audio or storage.

## Working agreement

- Build in the milestone order from `SPEC.md` section 8. Finish each slice end to end before widening.
- After each milestone, summarise what works, what was verified on a real device, and what was not.
- Never claim iOS or Android behaviour works without a device test. Say "untested on device" instead.
- Ask the user before changing game rules, the card design or any decision in `SPEC.md` section 1.
