'use strict';
// ======================================================================
//  EDIT ME: details printed on the title page, copyright page and covers
// ======================================================================
module.exports = {
  author: process.env.MW_AUTHOR || 'Your Name', // <- your name or pen name
  publisher: process.env.MW_PUBLISHER || '', // optional imprint name, e.g. "Muddlewood Books"
  year: 2026,
  series: 'Muddlewood Mischief',
  ageRange: 'Ages 2-6',
  dedication: 'For every little reader who loves a bit of mischief.',

  // ---- print specs (Amazon KDP paperback, premium colour, 8.5" x 8.5", with bleed)
  trim: 8.5, // inches (square)
  bleed: 0.125, // inches
  paperPerPage: 0.002347, // KDP premium colour paper thickness per page (inches)
};
