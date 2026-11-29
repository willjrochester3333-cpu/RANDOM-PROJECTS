# Muddlewood Mischief

A five-book series of funny, rhyming, colour-learning picture books for ages 2 to 6, starring **the Evil Rabbit**, **Lord Magpire** and the colourful animals of Muddlewood Forest. All five are print-ready for **Amazon KDP**, as paperbacks and as Kindle eBooks.

| | | | | |
|---|---|---|---|---|
| ![](output/preview/book-1-cover.jpg) | ![](output/preview/book-2-cover.jpg) | ![](output/preview/book-3-cover.jpg) | ![](output/preview/book-4-cover.jpg) | ![](output/preview/book-5-cover.jpg) |
| **1. The Evil Rabbit Steals the Colours** | **2. Lord Magpire Loses His Crown** | **3. The Evil Rabbit and the Rainbow Cake** | **4. Lord Magpire Wants the Moon** | **5. The Great Muddlewood Race** |
| His Slurp-o-Matic sucks the colours out of the forest. The world goes grey, page by page. | The crown has vanished. He questions a red ladybird, an orange fox, a green frog... | Bush, granny and magpie disguises to steal a rainbow cake. Twist: it was his birthday cake. | A wobbly tower of a red box, blue bucket, teapot and hat... KER-SPLOSH! | Sneaky tricks, a shiny spoon, a tangle of vines, and slow-and-steady Sid wins. |

**Every book has**
- 15 story pages, with one rhyming line (half a sentence) per page. Each two-page spread is a rhyming couplet.
- Colour words printed in colour: the Evil Rabbit is grey, Lord Magpire black, white and gold, Flo the Fox orange, Freddie the Frog green, Bea the Bee yellow, Lottie the Ladybird red, Bluebell the Bluebird blue, Sid the Snail pink.
- **Sid the Snail** hidden on every page, a running "Did I miss anything?" gag, and in the last book he wins the race.
- A title page with "This book belongs to", a copyright page, "Meet the Muddlewood Gang", The End, a Colour Hunt, a colouring page, a "Did you spot Sid?" page, a "Collect all 5" page and an endpaper. That makes **24 pages, KDP's minimum** for paperbacks.

## What's in this folder

| Path | What it is | Use it for |
|---|---|---|
| `output/print/book-N-…-interior.pdf` | 24-page interior, 8.625 × 8.75 in (8.5 × 8.5 trim + bleed) | KDP paperback **manuscript** |
| `output/print/book-N-…-cover.pdf` | Full-wrap cover (back + spine + front), 17.3063 × 8.75 in | KDP paperback **cover** |
| `output/ebook/book-N-…-ebook.pdf` | 22-page eBook edition, 8.5 × 8.5 in, no bleed, no colouring page | Import into **Kindle Create** |
| `output/ebook/book-N-…-ebook-cover.jpg` | 2560 × 2560 px front cover | KDP **eBook cover** |
| `output/marketing/` | Series banner, inside spreads | A+ Content, social media |
| `output/preview/` | Every page as a small JPG | Proof-reading, sharing |
| `story/book-N.md` | The words of each book | Reading, editing, translating |
| `LISTING.md` | Descriptions, keywords, categories and prices for each book | Copy-paste into KDP |
| `src/` | The program that draws and lays out everything | Changing anything (see below) |

`output/pdf-check.json` records the automatic checks every file passed: exact page sizes, no transparency, and all fonts embedded.

## Before you publish: 3 must-dos

1. **Put your name on the books.** They currently say **"by Your Name"** (cover, title page, copyright page). KDP requires the author name in the files to match the name you enter. Either ask Claude to rebuild with your name, or edit `src/config.js` and run the build (see *Changing things*).
2. **Tick "AI-generated content: Yes" in KDP.** The text and illustrations were generated with AI (Claude), and KDP requires you to disclose AI-generated text and images when you publish. Also be aware that, in some countries (for example the US), purely AI-generated material may not be protected by copyright.
3. **Order a printed proof** (KDP → Bookshelf → "Request printed proofs") before you click Publish. Screens and paper show colours differently.

## Publishing the paperback on KDP (do this for each book)

1. Sign in at **kdp.amazon.com** and complete your account and tax details.
2. **+ Create → Paperback.**
3. **Paperback details:** fill these in from `LISTING.md` (title, series, author, description, keywords, categories, age 2 to 6). Leave the subtitle blank.
4. **Paperback content:**
   - ISBN: choose **Get a free KDP ISBN**.
   - Print options: **Premium Color**, white paper, trim **8.5 × 8.5 in**, **Bleed**, Glossy cover.
   - Manuscript: upload `output/print/book-N-…-interior.pdf`.
   - Cover: **Upload a cover you already have** → `output/print/book-N-…-cover.pdf`. The bottom-right of the back cover is left clear on purpose; KDP prints the barcode there.
   - Answer the AI-content question (**Yes**), then click **Launch Previewer** and check every page.
5. **Rights & pricing:** Worldwide rights; set your price (see `LISTING.md`). Then publish, ideally after approving a proof copy.

The cover's spine width (0.0563 in) is calculated for **24 pages on premium colour paper**. If you ever change the page count, rebuild and the cover resizes automatically. Spine text is only allowed from 79 pages, so the spine is plain colour.

## Publishing the Kindle eBook

Amazon has retired Kindle Kids' Book Creator; picture books now go through **Kindle Create** (free, Windows and Mac).

1. Open Kindle Create, start a new project, and choose the **fixed layout / comics & illustrated** option.
2. Import `output/ebook/book-N-…-ebook.pdf`, check the pages, then **Publish** to save a `.kpf` file.
3. In KDP: **+ Create → Kindle eBook**, reuse the details from `LISTING.md`, upload the `.kpf` as the manuscript and `…-ebook-cover.jpg` as the cover. KDP links the eBook and paperback automatically when the title and author match.

## Changing things (the books are fully editable)

Everything is drawn by code, so the art is vector, prints sharp at any size, and is easy to change:

| To change… | Edit… |
|---|---|
| Your name, publisher, dedication, year | `src/config.js` |
| The words on any page | `src/books/bookN.js` → `text:` (`{red}` makes a coloured word, `*SPLAT!*` makes a sound effect) |
| What a page shows | The `art:` function next to the text |
| Back-cover blurb, colour hunt | `blurb:` and `hunt:` in the same file |
| How characters look | `src/characters.js` (each character has expressions and poses) |
| Covers | `cover:` in each book file, `src/cover.js` |

**To rebuild** (you need [Node.js](https://nodejs.org) and Python 3):

```bash
npm install
```

```bash
npx playwright install chromium
```

```bash
pip install pypdf
```

```bash
MW_AUTHOR="Jane Smith" npm run build
```

That regenerates every PDF, cover, image and story file in about 30 seconds, then re-runs the KDP checks. To build just one book, run `node src/build.js 3` followed by `python3 src/finalize.py output`. To check a few pages quickly without the full build, run `node src/preview.js 2 previews 1-5`.

## Series bible (for writing book 6 and beyond)

- **The Evil Rabbit**: grey, purple cape with red lining, one floppy ear, villain eyebrows. Laughs "Mwa-ha-ha!" and his plans always backfire. Secretly sweet (he blushes pink).
- **Lord Magpire**: black, white and iridescent blue, gold crown, monocle, royal red cape. Pompous. Instantly distracted by anything shiny ("Ooh, SHINY!").
- **Flo the Fox** (orange, knits), **Freddie the Frog** (green, plays the cello), **Bea the Bee** (yellow), **Lottie the Ladybird** (red, seven spots), **Bluebell the Bluebird** (blue, bakes pies).
- **Sid the Snail**: pink shell, very slow, hidden on every page, turns up at the end asking "Did I miss…?"
- **Format:** 15 story lines in bouncy four-beat rhyme (da-da-DUM ×4). Lines 1–14 are seven couplets, one per spread. Line 15 is a page-turn punchline that rhymes with the couplet before it. Colour words go in every book.

## Technical notes

- Trim 8.5 × 8.5 in; bleed 0.125 in on the top, bottom and outside edge (mirrored on left and right pages). Text stays at least 0.46 in from the trim and the gutter, inside KDP's 0.375 in minimum.
- No transparency, filters or blend modes (nothing needs flattening). All fonts are embedded.
- Fonts: **Grandstander** and **Luckiest Guy**, both under the SIL Open Font License, which allows commercial use. The licences are in `assets/fonts/`.
