# Mecoster: Specification

Private-use party game for 2 to 10 players. Players scan QR cards with a phone to hear a 30s song clip, then place the card in their timeline by guessing its release year. First player with 10 correctly placed cards wins.

The game is called **Mecoster** (decided by the user on 2026-12-17). Card IDs keep the prefix `hg:`, and the repository and web address keep the name `music-timeline`, because a new address would cut off installed apps.

## 1. Constraints and decisions

| Area | Decision |
|---|---|
| Scope | Private use only. Nothing is sold or distributed. |
| Platform | PWA, installable on Android (current Chrome) and iPhone (iOS 18.4 or later, Safari, Add to Home Screen). Older phones are best effort. Friends' phones may host, so setup must be simple. |
| Stack | Vite + TypeScript, no UI framework. `vite-plugin-pwa` for the service worker. Vitest for tests. |
| Audio source | Apple/iTunes Search API 30s previews, downloaded once at build time (never at play time). |
| Audio format | AAC in `.m4a`, mono, 64 kbps, full 30s with a 2s fade-out, loudness-normalised so clips from different decades play at a similar volume. About 240 KB per clip, about 58 MB for 240 songs. |
| Audio delivery | Audio is NOT hosted online. It ships as `audio-pack.zip`, kept on the user's Drive or laptop. A host phone imports it once through a file picker, and the app stores it locally and plays offline. |
| Public hosting | GitHub Pages from a public repo named `music-timeline`, created at the start of M2. It serves code and `songs.json` only. |
| Year source | Earliest official release of that song by that artist on MusicBrainz, across all its recordings. Remasters, re-recordings and live versions never move the year. A cover takes the cover's own year. `year_override` in `data/songs.csv` wins over it. |
| QR content | Short ID only, for example `hg:042`. The ID-to-song mapping lives in the app. The `hg:` prefix is permanent, whatever the game is finally called. |
| Language | English everywhere (UI, cards, instructions). Song titles and artists stay as released. |
| Card style | Vinyl / retro, square. Record label colour by decade. Reference samples: artboard "Style B: Vinyl" on the canvas "Music timeline game: card style samples". |

## 2. Game rules

The main game is played with physical cards and tokens. The app can also track a player's score, or run the whole game without them (section 5.3). The rules are the same in every mode.

1. Each player starts with 1 random card face-up in their timeline and 2 tokens.
2. On your turn, scan the next card. The app plays the clip. Replay as often as needed.
3. Place the card face-down in your timeline between two existing cards (or at either end), then say your guess out loud.
4. Challenge: after you place, the next player in turn order may challenge, then the next, until someone does or all pass. Only one challenge per card. A challenger pays 1 token and puts that token on a different slot of your timeline to mark their guess. The card does not move.
5. Reveal by flipping the card. A card placed next to a card of the same year counts as correct.
   - Placement correct and no challenge: you keep the card.
   - Placement correct and challenged: you keep the card, and the challenger's token is lost.
   - Placement wrong and challenger correct: the challenger takes the card, adds it to their own timeline at its correct position (no guess needed), and the token is refunded.
   - Both wrong: the card is discarded, and the challenger's token is lost.
   - Placement wrong and no challenge: the card is discarded.
6. Naming artist and title correctly on your own turn earns +1 token (cap 5), whether or not the placement is correct. Say it before the flip. The card flip settles it, and the table judges what is close enough.
7. Spend 1 token to skip a song (scan a new card instead). Or, instead of scanning on your turn, spend 3 tokens to take a free card from the deck, placed correctly by flipping it.
8. First player with 10 cards in their timeline wins, starting card included. The win is immediate, also when the 10th card is stolen or bought.
9. If the deck runs out, reshuffle the discards.

Token numbers are constants (defined in `app/src/constants.ts` and imported by the How to play screen): `START_TOKENS=2`, `TOKEN_CAP=5`, `CHALLENGE_COST=1`, `SKIP_COST=1`, `FREE_CARD_COST=3`, `NAMING_REWARD=1`, `WIN_CARDS=10`. Expect to tune them after playtesting.

## 3. Repository layout

```
/data
  songs.csv               source of truth, edited by hand (see 4.1)
  candidates.csv          proposed songs without IDs, waiting for approval
  songs.lock.json         generated: resolved year, iTunes id, flags (committed)
/pipeline                 Node + TypeScript CLI
/app                      the PWA
  public/songs.json       generated: ID -> {year, artist, title}, no audio
/cards                    PDF generators: cards, tokens, box face
/dist                     gitignored: audio-pack.zip, PDFs, previews
SPEC.md  CLAUDE.md
```

One root `package.json` covers all parts.

Audio files, `audio-pack.zip` and `/dist` are never committed (`.gitignore`).

## 4. Song pipeline (`/pipeline`)

### 4.1 Input: `data/songs.csv`

Columns: `id, artist, title, year_override, itunes_track_id_override, clip_start, notes`

- `id` is a zero-padded three-digit number (`001`). It is assigned when a song is approved and never changes or gets reused. Removed songs leave gaps. The QR code holds `hg:001`.
- `songs.csv` is the only source; there is no external sheet. Proposed songs wait in `data/candidates.csv` without an ID. The `approve` command shuffles the batch and appends it with the next IDs, so a number never hints at era.
- `clip_start` (seconds) applies only to manual audio: the 30s clip is cut from that point. Leave it empty otherwise.
- Only `artist` and `title` are required for new songs. The pipeline fills the rest into `songs.lock.json`.

### 4.2 Steps (each step is its own command and is re-runnable)

1. `resolve`: for each row, search the iTunes Search API (`entity=song`) in the Portuguese storefront first, then the US one, and pick the best match by artist and title. Prefer the original studio version, then a remaster of it. Never pick a live, re-recorded, remix or karaoke version automatically: if only those exist, flag `AMBIGUOUS`. Record `trackId`, `previewUrl`, the storefront and the matched names. Songs with no confident match or no `previewUrl` are flagged `NO_PREVIEW` or `AMBIGUOUS`.
2. `years`: look up all recordings of the song by that artist on MusicBrainz and take the earliest official release date. Flag the song when candidates disagree and none is clearly right. Respect the rate limit (at most 1 request per second) and send a descriptive `User-Agent`. Missing results are flagged `NO_YEAR`. `year_override` always wins, and a song that has one is not looked up.
3. `report`: print a table of every flagged song and any song whose iTunes `releaseDate` year is earlier than the MusicBrainz year, or more than 1 later, so the user can review. A year mismatch is a warning, cleared by writing the confirmed year into `year_override`. `NO_PREVIEW`, `AMBIGUOUS` and `NO_YEAR` block the song until an override or a manual audio file fixes it. Nothing is silently accepted.
4. `audio`: download each preview, re-encode with ffmpeg (mono, 64 kbps AAC, loudness normalisation, `afade=t=out:st=28:d=2`), name it `<id>.m4a`.
5. `pack`: write `dist/audio-pack.zip` containing `manifest.json` and all `<id>.m4a`. The manifest holds `version`, `generatedAt` and, per file, `id`, `bytes`, `sha256`. It also writes `app/public/songs.json`. `pack` and the card generator refuse to run while any song is blocked, and list each one with the fix it needs, so every printed card has working audio and a year. Unreviewed year mismatches are repeated as a warning.

### 4.3 Requirements

- Network calls are cached on disk, so re-runs do not refetch.
- Unit tests use fixtures and never hit the network.
- Songs with no usable preview can be given a local file `data/manual-audio/<id>.m4a`, which replaces the download. Any format ffmpeg reads is accepted (the extension may differ), and the file goes through the same encode: 30s from `clip_start`, same loudness and fade.

## 5. The PWA (`/app`)

### 5.1 Screens

1. **Setup**: shown until audio is imported. Explains the import in one sentence and has an "Import audio pack" button that opens a file picker for `audio-pack.zip`. Shows progress, then the song count and pack version ("240 songs ready"). On iPhone it refuses to import in a Safari tab and shows how to add the app to the Home Screen first, because the two keep separate storage. On Android, installing is recommended but not required. The record at the top spins. When the app is built with a name, the record also turns over every few seconds: the friends' logo on one side, and on the other the pink record with the name from the card inside the box (added on 2026-12-19). The name is given to the build as `VITE_DEDICATION` and is never in the repository.
2. **Scan**: in-app camera view with a QR reader. Reads IDs of the form `hg:NNN` and ignores anything else. Has a manual ID field as a fallback for damaged cards. A card with no stored audio shows "This card needs a newer audio pack"; a card unknown to the app shows "Update the app". A "Home" button returns to Setup.
3. **Playing**: spinning vinyl animation with no identifying information. The record label, here and on the app icon, shows the logo of the user's group of friends; it is not used on the cards. Large Play/Replay and Stop buttons, always visible, so a blocked or silent autoplay is one tap from working. The clip starts automatically after a successful scan. When it ends, a button returns to Scan. A "Home" button stops the song and returns to Setup.
4. **Reveal**: a backup for damaged cards and disputes, not part of a normal turn and not in the instructions. Built last in M2. Reached only by a long-press (about 1.5s) on a small control. Shows year, artist and title from `songs.json`, with the record from the card: label and year in the colour of the decade, or the special pink record for BLACKPINK and JENNIE (colours for every song added on 2026-12-17, because the cards were printed in black and white). These colours never appear on the Playing screen, where they would give the song away. A "Back" button returns to Playing, and "Scan next card" goes straight to Scan.
5. **How to play**: the instructions (section 7). Back returns to the screen it was opened from.

The game modes add four more screens: **Modes**, **Players**, **Board** and **Place** (section 5.3).

### 5.2 Technical requirements

- Offline-first: the app shell is precached by the service worker. Imported audio is stored locally and never fetched from the network. Use IndexedDB only, storing raw bytes (`ArrayBuffer`) and building the `Blob` at play time, and call `navigator.storage.persist()`.
- Audio playback uses one reused `HTMLAudioElement`, unlocked on a user gesture to satisfy iOS autoplay rules. Web Audio is not used because the iPhone mute switch silences it. The first tap (Import or Start) unlocks audio.
- QR scanning uses `barcode-detector`, with its WASM file bundled and precached (never loaded from a CDN). The camera is requested without the microphone. The app stays on one URL with no hash routing, because URL changes can re-trigger the iOS camera prompt. Verify it works on iOS Safari (standalone PWA mode) and Chrome on Android before committing to it.
- Validate the imported zip against `manifest.json` (file count and `sha256`) and show clear errors. Also support re-importing to repair or update.
- Screen should stay awake while playing if the Wake Lock API is available. Request it again when the app returns to the foreground.
- No analytics, no network calls other than loading the app itself.

### 5.3 Game modes

Asked for by the user on 2026-12-17. Tested on phones and approved by the user on the same day. Start asks for the mode. In the order of the menu, each with its own colour:

1. **Main game mode** (pink `#C2255C`): physical cards and tokens. Screens 1 to 5 as described above, with no score. Reveal stays hidden.
2. **Tracking game mode** (blue `#1B62B0`): physical cards, and everyone uses their own phone, which keeps only its owner's timeline and tokens. Phones are not connected. A phone without the audio pack can still do this ("Only keep my score"), because adding a card needs only `songs.json`.
3. **Digital game mode** (green `#12786B`): no physical cards or tokens and no scanning. 2 to 10 named players pass one phone around.

The colour of the mode is used in the menu and on Players, Board and Scan. It is never used on Playing, Place or Reveal, where it could be taken for the colour of a decade.

Tracking:

- It starts by scanning the player's starting card. Scanning a card to add it (starting card, bought or won) never plays it.
- "Hold to reveal" is a normal step here, after the real card is turned over. It still needs the long press. Reveal then asks Correct or Wrong, and whether the artist and title were named.
- Buying a card opens the camera, takes the tokens once the card is scanned, and ends the turn.
- A challenger who wins scans the card with "Add a card I won", and one who loses takes off a token by hand.

Digital:

- The app shuffles all the songs of the pack, deals one to each player, and plays the next one on each turn. The discards are shuffled again when the deck runs out.
- Place: the player hears the song and taps a place in their timeline. Then the others may challenge, in turn order, by tapping another place. "Show the answer" goes to Reveal, where the app judges both places. Only naming the artist and title is judged by the table.
- Buying a card adds the next song of the deck and ends the turn.

Both:

- Going back from a song without a result costs nothing and keeps the turn, and in a digital game the same song comes back. Skip costs a token.
- The Board shows timelines in order of year, in the decade colours. Undo takes back up to 30 steps.
- The game is saved on the phone after every step and can be continued. Only the last game is kept. Names never leave the phone.
- The rules are pure functions in `app/src/game.ts`.

## 6. Card generator (`/cards`)

- Input: `data/songs.lock.json` plus the vinyl style.
- Output: `cards-home.pdf` (A4 sheets), `cards-print-shop.pdf` (one card side per page) and `cards-preview.png`. Every QR code and text is read back from the print-shop PDF before the files are saved.
- Card size: 60 x 60 mm by default (configurable), 3 mm bleed for the print shop, 2 mm bleed and crop marks in the home-print variant.
- Design follows the vinyl style samples: cream sleeve, black record with grooves, label colour by decade: before 1950 `#5F3A22`, 1950s `#8E1B1B`, 1960s `#8F6A00`, 1970s `#C8581A`, 1980s `#C2255C`, 1990s `#12786B`, 2000s `#1B62B0`, 2010s `#5B3FD6`, 2020s `#3E4A57` (approved on 2026-12-16). Long titles and artists shrink or wrap, and are never cut off. BLACKPINK and JENNIE cards have a special pink record (added on 2026-12-17). It is on the song side only, so it gives nothing away. Fonts: Abril Fatface for the year, DM Sans for text (both open licence).
- QR: error correction M, encoding `hg:NNN`, at least 28 mm square on the card, dark modules on a light panel with a quiet zone of four modules. Print the three-digit ID in very small text above the panel (1.2 mm on a 60 mm card, changed on 2026-12-17): it is only for manual entry, and must be hard to read and remember during play. Nothing on the scan side may depend on the song or its decade, and the game's name does not appear on the cards. Check scannability by decoding the generated PNGs in a test.
- Backs must be ordered so duplex printing lines up: provide the back pages mirrored for flip-on-long-edge printing, and document it in the README.
- Approach: the PDFs are drawn directly with `pdfkit`, so no headless browser is needed.

## 7. Instructions, tokens and box

- **Instructions** are in the app, not on paper (decided by the user on 2026-12-17): a "How to play" screen, opened from Setup and Scan, never from Playing. The text is in `app/src/rules.ts`, follows section 2 and takes its numbers from the constants file, so they cannot drift.
- **Tokens:** 30 tokens of 3 cm, the record with the friends' logo. `tokens.pdf` has 35 on an A4 page, so there are 5 spares. A second, equal page allows double-sided printing.
- **Box face:** 18 x 8.5 cm (the user measured the box on 2026-12-17), glued on an existing box. The record with the logo appears only in the top right corner. One stripe per decade, in the card colours.
- **Inside the box:** two 17.8 x 8.5 cm cards. "Start here" has a code for the app, the setup steps and, if a link is given, a code to download the audio pack. The other is a personal dedication.
- The repository is public, so the name in the dedication and the download link are given on the command line and never committed.
- `npm run extras -- [--for NAME] [--title TEXT] [--pack-link URL]` writes `tokens.pdf`, `box-face.pdf`, `box-face.png` and `box-inserts.pdf` to `dist/`.

## 8. Milestones

1. **M1, pipeline slice:** 20 songs, all five steps, `audio-pack.zip` and `songs.json`.
2. **M2, PWA slice:** import, scan, play, reveal working on one Android and one iPhone, offline.
3. **M3, cards:** PDF generator with the 20 songs, test print, check QR scanning on paper.
4. **M4, scale up:** grow to about 240 songs (seeds from the user, filler proposed by Claude in `data/candidates.csv`, approved by the user), reprint.
5. **M5, instructions in the app, tokens, box face and polish.**

## 9. Open items and defaults

- Defaults assumed: three-digit IDs, a same-year card counts as correct, one random starting card per player.
- Settled by the test print on 2026-12-16 (reported by the user): home printing, cutting and scanning on paper work at 60 x 60 mm.
- Still open: whether the full deck is printed at home or by a print service.
- Risk to watch: Apple preview clips are not always the recognisable part of the song. Flag such songs during review, and use `manual-audio` for them.
- Risk to watch: iOS may evict stored data for unused PWAs. The app should detect missing audio on launch and ask to re-import, not fail silently.
