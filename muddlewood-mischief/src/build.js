'use strict';
// Builds everything for Amazon KDP.
//   node src/build.js            -> all 5 books
//   node src/build.js 2          -> just book 2
//   MW_AUTHOR="Jane Doe" node src/build.js   -> put your name on the books
const path = require('path');
const fs = require('fs');
const CFG = require('./config');
const { css, storyPage, plain } = require('./pages');
const M = require('./matter');
const { coverHTML, frontHTML, dims } = require('./cover');
const R = require('./render');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'output');
const dirs = { print: path.join(OUT, 'print'), ebook: path.join(OUT, 'ebook'), preview: path.join(OUT, 'preview'), marketing: path.join(OUT, 'marketing'), story: path.join(ROOT, 'story') };
Object.values(dirs).forEach((d) => fs.mkdirSync(d, { recursive: true }));

// The 24 pages of a printed book (page 1 is a right-hand page)
function interiorPages(book, mode) {
  const pages = [];
  pages.push((n) => M.titlePage(mode, n, book));
  pages.push((n) => M.copyrightPage(mode, n, book));
  pages.push((n) => M.castPage(mode, n, book));
  book.pages.forEach((p) => pages.push((n) => storyPage(mode, n, p)));
  pages.push((n) => M.endPage(mode, n, book));
  pages.push((n) => M.huntPage(mode, n, book));
  if (mode === 'print') pages.push((n) => M.colouringPage(mode, n, book)); // no colouring page in the eBook
  pages.push((n) => M.spotPage(mode, n, book));
  pages.push((n) => M.seriesPage(mode, n, book));
  if (mode === 'print') pages.push((n) => M.endpaper(mode, n, book));
  return pages.map((fn, i) => fn(i + 1));
}

function docHTML(sections, w, h) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Muddlewood Mischief</title><style>${css(R.fontFaceCSS())} @page { size: ${w}in ${h}in; margin: 0 }</style></head><body>${sections.join('\n')}</body></html>`;
}

function storyMarkdown(book) {
  const lines = book.pages.map((p, i) => `${String(i + 1).padStart(2, ' ')}. ${plain(p.text)}`);
  return `# ${book.title}\n\n*${CFG.series} · Book ${book.id}*\n\n## The story (one line per page)\n\n${lines.join('\n')}\n\n**The End page:** ${book.end.say}\n\n## Back-cover blurb\n\n${book.blurb}\n\n## Colour hunt\n\n${book.hunt.map(([c, t]) => `- **${c}**: ${t}`).join('\n')}\n`;
}

(async () => {
  const which = process.argv[2] ? [Number(process.argv[2])] : [1, 2, 3, 4, 5];
  const report = [];
  for (const id of which) {
    const book = require(`./books/book${id}.js`);
    const t0 = Date.now();
    // 1) print interior (with bleed)
    const printPages = interiorPages(book, 'print');
    const PW = CFG.trim + CFG.bleed, PH = CFG.trim + 2 * CFG.bleed;
    const interiorPdf = path.join(dirs.print, `${book.slug}-interior.pdf`);
    await R.htmlToPdf(docHTML(printPages, PW, PH), interiorPdf, { widthIn: PW, heightIn: PH });
    // 2) cover (full wrap)
    const coverPdf = path.join(dirs.print, `${book.slug}-cover.pdf`);
    const d = dims(printPages.length);
    await R.htmlToPdf(coverHTML(book, printPages.length, R.fontFaceCSS()), coverPdf, { widthIn: d.W, heightIn: d.H });
    // 3) eBook interior (trim size, no bleed) + eBook cover JPG
    const ebookPages = interiorPages(book, 'ebook');
    const ebookPdf = path.join(dirs.ebook, `${book.slug}-ebook.pdf`);
    await R.htmlToPdf(docHTML(ebookPages, CFG.trim, CFG.trim), ebookPdf, { widthIn: CFG.trim, heightIn: CFG.trim });
    const coverJpg = path.join(dirs.ebook, `${book.slug}-ebook-cover.jpg`); // 2560 x 2560 px
    await R.htmlToPng(frontHTML(book, R.fontFaceCSS(), 1280), coverJpg, { width: 1280, height: 1280, scale: 2 });
    // a two-page spread for social media / listings
    const spread = `<!doctype html><html><head><meta charset="utf-8"><style>${css(R.fontFaceCSS())} body{margin:0;display:flex;background:#fff}.page{break-after:auto}</style></head><body>${ebookPages[3]}${ebookPages[4]}</body></html>`;
    await R.htmlToPng(spread, path.join(dirs.marketing, `book-${id}-inside-spread.jpg`), { width: 1632, height: 816, scale: 1 });
    // 4) small previews of every page (for checking / listings)
    const prevDir = path.join(dirs.preview, `book-${id}`);
    fs.mkdirSync(prevDir, { recursive: true });
    const names = ebookPages.map((_, i) => path.join(prevDir, `page-${String(i + 1).padStart(2, '0')}.jpg`));
    await R.htmlToPngs(docHTML(ebookPages, CFG.trim, CFG.trim), prevDir, 'section.page', names, { width: 820, height: 820, scale: 0.75 });
    await R.htmlToPng(frontHTML(book, R.fontFaceCSS(), 600), path.join(dirs.preview, `book-${id}-cover.jpg`), { width: 600, height: 600, scale: 1 });
    // 5) plain-text manuscript
    fs.writeFileSync(path.join(dirs.story, `book-${id}.md`), storyMarkdown(book));
    report.push({ id, pages: printPages.length, ebookPages: ebookPages.length, cover: `${d.W.toFixed(4)} x ${d.H.toFixed(4)} in (spine ${d.spine.toFixed(4)} in)`, secs: ((Date.now() - t0) / 1000).toFixed(1) });
    console.log(`Book ${id}: ${printPages.length} print pages, cover ${d.W.toFixed(4)}x${d.H.toFixed(4)}in, ${(Date.now() - t0) / 1000}s`);
  }
  // series banner (2x Amazon A+ 970x300) with all five covers
  if (which.length === 5) {
    const books = which.map((i) => require(`./books/book${i}.js`));
    const { renderArt } = require('./scene');
    const covers = books.map((b) => `<svg xmlns="http://www.w3.org/2000/svg" width="330" height="330" viewBox="0 0 1000 1000" style="border-radius:10px;box-shadow:0 8px 0 #2a1f3d;margin:0 14px">${renderArt({ art: M.frontArt(b) })}</svg>`).join('');
    const banner = `<!doctype html><html><head><meta charset="utf-8"><style>${css(R.fontFaceCSS())}
      body{margin:0;width:1940px;height:600px;background:linear-gradient(90deg,#9b4fe0,#ff5fa8,#ff8a1f);display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:'Luckiest Guy'}
      h1{margin:0 0 26px;font-weight:400;font-size:64px;color:#ffd21f;-webkit-text-stroke:9px #2a1f3d;paint-order:stroke fill;letter-spacing:2px} .row{display:flex}</style></head>
      <body><h1>Collect all 5 Muddlewood Mischief books!</h1><div class="row">${covers}</div></body></html>`;
    await R.htmlToPng(banner, path.join(dirs.marketing, 'series-banner-1940x600.jpg'), { width: 1940, height: 600, scale: 1 });
  }
  await R.close();
  fs.writeFileSync(path.join(OUT, 'build-report.json'), JSON.stringify(report, null, 2));
})().catch(async (e) => { console.error(e); await R.close(); process.exit(1); });
