# Mecoster

A private hobby project: a party game where you scan a card, hear 30 seconds of a song and place it in your timeline by year. The app plays the clips offline; everything else happens on the table.

This repository holds code and the song list only. It contains no audio.

- [SPEC.md](SPEC.md): rules, decisions and how everything fits together
- [app/TESTING.md](app/TESTING.md): the phone checklist

## Printing the tokens and the box face

```
npm run extras
```

- `dist/tokens.pdf`: 35 tokens of 3 cm on one A4 page. Page 2 is only for double-sided printing.
- `dist/box-face.pdf`: the 18 x 8.5 cm picture for the box, on landscape A4 with cutting marks. `box-face.png` is the same picture without the paper around it.

- `dist/box-inserts.pdf`: the "Start here" card for inside the box. Add `-- --for NAME` for a dedication card (`--title TEXT` changes its large text), and `-- --pack-link https://…` for a code that downloads the audio pack.

Print them at **100%**. The name and the link are only written to `dist/`, so they stay out of this public repository.

## Printing the cards

```
npm run cards
```

This writes three files to `dist/`. It refuses to run while a song is blocked, and reads every QR code and text back from the PDF before saving it.

| File | For |
|---|---|
| `cards-home.pdf` | Printing at home on A4, 12 cards per sheet, with cutting marks |
| `cards-print-shop.pdf` | A print shop: one card side per page, scan side then song side, with 3 mm bleed |
| `cards-preview.png` | A quick look at the design |

To print only some cards, give their numbers: `npm run cards -- 007 014`. To change the card size, add `--size 65` (millimetres, 60 by default). This replaces the files above.

### At home

1. Use thick paper, 200 g/m² or more if the printer takes it. Through thin paper the year can be seen from the scan side.
2. Print `cards-home.pdf` at **100%** or "Actual size", never "Fit to page". Choose **double-sided, flip on the long edge**.
3. Print sheet 1 first (pages 1 and 2) and check it:
   - the line at the bottom is exactly 50 mm long;
   - held against the light, both sides line up to within about 2 mm.
4. Cut with a ruler from mark to mark. There are 4 mm between cards, so each edge has its own cut.

**No double-sided printing?** Print page 1, put the sheet back so that the same long edge leads and the blank side gets printed, then print page 2. Try it with one sheet first. Every page with QR codes is followed by the page that belongs behind it.

### At a print shop

Send `cards-print-shop.pdf` and say: 60 x 60 mm square cards, printed on both sides, 3 mm bleed included, every card different, pages in the order front, back, front, back. Colours are RGB.

## Adding songs later

1. Add the new songs to `data/candidates.csv`: `artist` and `title`, and the other columns if you know them.
2. `npm run pipeline -- approve` gives them their permanent numbers, in random order. The existing cards do not change.
3. Run `npm run pipeline -- resolve`, `years` and `report`, fix what the report lists, then run `audio` and `pack`.
4. Print only the new cards, for example `npm run cards -- 243 244 245`.
5. Push to `main` to publish the new song list. On each phone, update the app and import the new `dist/audio-pack.zip`. It replaces the old pack.
