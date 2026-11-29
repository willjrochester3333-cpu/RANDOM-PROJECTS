'use strict';
// BOOK 3 — The Evil Rabbit and the Rainbow Cake
// Look closely: the friends (in party hats!) are hiding in the bushes the whole time.

const SID = (K, x, y, s = 0.26, o = {}) => K.put('sid', Object.assign({ x, y, s, shadow: false }, o));
const party = (K, seed, o = {}) => K.bg('party', Object.assign({ seed, horizon: 620, clouds: [[60, 290, 0.55], [700, 300, 0.5]] }, o));
const TABLE = (K, x = 600, y = 760, w = 440) => K.prop('table', 1, x, y, w, 1);
// friends peeking out of a bush, wearing party hats (the surprise!)
const HIDERS = (K, x, y, s = 1) =>
  K.put('fox', { x: x - 60 * s, y: y - 20 * s, s: 0.36 * s, expr: 'wink', hat: 'party', shadow: false, flip: true }) +
  K.put('frog', { x: x + 50 * s, y: y - 10 * s, s: 0.34 * s, expr: 'laugh', hat: 'party', shadow: false, flip: true }) +
  K.bush(x, y + 40 * s, 1.1 * s, '#3fae5a', '#ff4f6d', 9);

module.exports = {
  id: 3,
  slug: 'book-3-the-evil-rabbit-and-the-rainbow-cake',
  title: 'The Evil Rabbit and the Rainbow Cake',
  short: 'and the Rainbow Cake',
  theme: '#ff5fa8',
  pages: [
    {
      text: 'In Muddlewood Forest, the friends baked a cake —',
      art: (K) => party(K, 301, { sun: { x: 880, y: 300, r: 42 } }) +
        K.prop('bunting', 1, -40, 330, 1040, 330, 40) +
        K.put('fox', { x: 330, y: 790, s: 0.62, expr: 'happy', arms: 'hold', shadow: false }) +
        K.put('bluebird', { x: 760, y: 780, s: 0.5, expr: 'talk', flip: true, shadow: false }) +
        TABLE(K, 520, 790, 440) +
        K.prop('bowl', 1, 430, 780, 0.8, '#4dabf7') + K.prop('bowl', 1, 640, 780, 0.65, '#ff8fc1', '#d6b4ff') +
        K.put('bee', { x: 540, y: 560, s: 0.5, expr: 'laugh', arms: 'hold' }) +
        K.put('frog', { x: 150, y: 975, s: 0.52, expr: 'laugh', arms: 'cheer' }) +
        K.put('ladybird', { x: 860, y: 985, s: 0.42, expr: 'happy', arms: 'wave', flip: true }) +
        SID(K, 520, 985, 0.24),
    },
    {
      text: 'the most colourful cake that a forest could make!',
      art: (K) => party(K, 302, { clouds: [[80, 290, 0.5]] }) +
        K.prop('bunting', 1, -40, 320, 1040, 320, 40) +
        TABLE(K, 500, 820, 520) +
        K.prop('cake', 1, 500, 810, 1.25, {}) +
        [[250, 470], [760, 450], [330, 640], [690, 620]].map(([x, y], i) => K.sparkle(x, y, 16 + (i % 2) * 8)).join('') +
        K.put('fox', { x: 120, y: 985, s: 0.5, expr: 'proud', arms: 'cheer' }) + K.put('bluebird', { x: 870, y: 990, s: 0.45, expr: 'cheer', wing: 'cheer', flip: true }) +
        SID(K, 300, 992, 0.24),
    },
    {
      text: 'There was {red}, and then {orange}, then {yellow}, then {green},',
      art: (K) => party(K, 303, { horizon: 720, clouds: [] }) +
        K.prop('cake', 1, 500, 1000, 1.85, { candles: false }) +
        K.put('ladybird', { x: 110, y: 975, s: 0.55, expr: 'talk', arms: 'wave' }) +
        K.put('fox', { x: 880, y: 985, s: 0.52, expr: 'happy', arms: 'point', flip: true }) +
        K.put('bee', { x: 120, y: 560, s: 0.48, expr: 'happy', arms: 'wave' }) +
        K.put('frog', { x: 890, y: 640, s: 0.42, expr: 'laugh', legs: 'jump', arms: 'cheer', flip: true, shadow: false }) +
        SID(K, 440, 430, 0.24, { look: [0.6, 0.4] }),
    },
    {
      text: 'with {blue}, and the {purpliest|purple} icing you’ve seen!',
      art: (K) => party(K, 304, { clouds: [[700, 300, 0.5]] }) +
        TABLE(K, 470, 840, 520) +
        K.prop('cake', 1, 470, 830, 1.3, {}) +
        K.put('bluebird', { x: 820, y: 985, s: 0.7, expr: 'talk', wing: 'wave', flip: true }) +
        K.put('bee', { x: 250, y: 420, s: 0.55, expr: 'laugh', arms: 'cheer' }) +
        K.withLW(5, () => K.L.path('M 300,440 C 350,450 380,470 400,500', 'none', { stroke: '#9b5de5', sw: 14 })) +
        SID(K, 120, 990, 0.24),
    },
    {
      text: 'But the Evil Rabbit crept up with a grin:',
      art: (K) => party(K, 305, { sun: { x: 120, y: 300, r: 38 } }) +
        HIDERS(K, 860, 840, 1) +
        TABLE(K, 640, 800, 360) + K.prop('cake', 1, 640, 790, 0.85, {}) +
        K.tree(110, 900, 1.05, { col: '#a27ff0', seed: 51 }) +
        K.put('rabbit', { x: 330, y: 975, s: 0.72, expr: 'sneaky', arms: 'sneak', legs: 'tiptoe' }) +
        SID(K, 520, 990, 0.24),
    },
    {
      text: '“That cake will be MINE! Let the sneaking begin!”',
      art: (K) => party(K, 306, { clouds: [[60, 300, 0.5]] }) +
        K.bush(880, 975, 1.4, '#3fae5a', '#ff4f6d', 4) +
        K.cloud(560, 320, 1.4, '#ffffff', '#2a1f3d') + K.L.circ(470, 470, 22, '#ffffff', { sw: 4 }) + K.L.circ(430, 520, 14, '#ffffff', { sw: 4 }) +
        K.prop('cake', 1, 640, 360, 0.42, { candles: false }) +
        K.put('rabbit', { x: 400, y: 1010, s: 1.08, expr: 'evil', arms: 'scheme' }) +
        SID(K, 90, 990, 0.24),
    },
    {
      text: 'He dressed as a bush… but his ears poked right through.',
      art: (K) => party(K, 307) +
        TABLE(K, 760, 820, 360) + K.prop('cake', 1, 760, 810, 0.85, {}) +
        K.tree(120, 880, 1.0, { col: '#ffd84d', seed: 71 }) +
        K.prop('bushDisguise', 1, 420, 980, 1.05, {}) +
        HIDERS(K, 150, 940, 0.95) +
        SID(K, 620, 992, 0.24),
    },
    {
      text: 'He dressed as a granny… with whiskers. (Who knew?)',
      art: (K) => party(K, 308, { sun: { x: 880, y: 300, r: 40 } }) +
        TABLE(K, 780, 820, 340) + K.prop('cake', 1, 780, 810, 0.8, {}) +
        K.put('rabbit', { x: 400, y: 975, s: 0.9, expr: 'smug', costume: 'granny', arms: 'down' }) +
        K.put('bluebird', { x: 120, y: 985, s: 0.48, expr: 'wink' }) +
        SID(K, 620, 990, 0.24),
    },
    {
      text: 'He dressed as Lord Magpire, with feathers and all…',
      art: (K) => party(K, 309) +
        TABLE(K, 640, 760, 300) + K.prop('cake', 1, 640, 750, 0.7, {}) +
        K.put('rabbit', { x: 330, y: 975, s: 0.84, expr: 'sneaky', costume: 'magpie', arms: 'point' }) +
        K.put('magpire', { x: 830, y: 990, s: 0.62, expr: 'pompous', flip: true }) +
        SID(K, 120, 992, 0.24),
    },
    {
      text: 'but he tripped on his tail-feathers — *CRASH!* What a fall!',
      art: (K) => party(K, 310, { clouds: [[80, 300, 0.5]] }) +
        TABLE(K, 720, 860, 380) + K.prop('cake', 1, 720, 850, 0.9, {}) +
        K.put('rabbit', { x: 380, y: 760, s: 0.72, expr: 'shock', costume: 'magpie', arms: 'up', rot: 58, shadow: false }) +
        K.prop('motion', 1, 150, 520, 2, -1) +
        [[180, 400, 30], [260, 330, -20], [120, 620, 60]].map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})">` + K.L.path('M 0,0 C 10,-30 40,-40 60,-36 C 44,-20 30,-4 0,0 Z', '#2b2840', { sw: 4 }) + '</g>').join('') +
        K.sfx('CRASH!', 640, 440, 84, { rot: -8, fill: '#ff8a1f' }) +
        SID(K, 460, 992, 0.24),
    },
    {
      text: 'He landed face-first in the cake with a *SPLAT!*',
      art: (K) => party(K, 311) +
        TABLE(K, 500, 860, 520) +
        K.prop('cake', 1, 500, 850, 1.2, { squashed: true }) +
        K.put('rabbit', { x: 500, y: 800, s: 0.78, expr: 'shock', caked: true, costume: 'magpie', arms: 'shrug', shadow: false }) +
        [[220, 560, '#ff8fc1'], [800, 520, '#b28bf0'], [180, 760, '#ffd93b'], [830, 740, '#4dabf7']].map(([x, y, c], i) => K.prop('splatShape', 1, x, y, 28, c, i + 2)).join('') +
        K.sfx('SPLAT!', 500, 330, 96, { rot: -4, fill: '#ff5fa8' }) +
        SID(K, 900, 992, 0.24, { flip: true }),
    },
    {
      text: 'Then out jumped his friends, every one in a hat!',
      art: (K) => party(K, 312, { sun: { x: 880, y: 300, r: 40 } }) +
        K.prop('confetti', 1, 12, 40, [40, 260, 960, 700]) +
        K.bush(130, 1000, 1.3, '#3fae5a', '#ff4f6d', 2) + K.bush(880, 1000, 1.3, '#3fae5a', '#ffd23f', 3) +
        K.put('fox', { x: 160, y: 820, s: 0.6, expr: 'cheer', arms: 'cheer', hat: 'party', shadow: false }) +
        K.put('frog', { x: 830, y: 860, s: 0.56, expr: 'cheer', arms: 'cheer', hat: 'party', legs: 'jump', shadow: false, flip: true }) +
        K.put('bluebird', { x: 340, y: 600, s: 0.46, expr: 'cheer', wing: 'cheer', hat: 'party' }) +
        K.put('ladybird', { x: 680, y: 640, s: 0.42, expr: 'cheer', arms: 'cheer', hat: 'party', shadow: false }) +
        K.put('bee', { x: 520, y: 470, s: 0.42, expr: 'cheer', arms: 'cheer', hat: 'party' }) +
        K.put('rabbit', { x: 500, y: 990, s: 0.6, expr: 'shock', caked: true, arms: 'up' }),
    },
    {
      text: '“SURPRISE!” they all cheered. “Happy birthday to YOU!”',
      art: (K) => party(K, 313, { clouds: [] }) +
        K.prop('banner', 1, 500, 260, 660, 84, 'HAPPY BIRTHDAY, EVIL RABBIT!', '#ff5fa8', 34) +
        K.prop('balloons', 1, 110, 900, 0.8, ['#ff4d5e', '#ffd93b', '#3f8cff']) + K.prop('balloons', 1, 900, 900, 0.8, ['#4cc35b', '#9b5de5', '#ff9a2e']) +
        K.put('rabbit', { x: 500, y: 975, s: 0.8, expr: 'shock', caked: true, arms: 'shrug', hat: 'party' }) +
        K.put('fox', { x: 230, y: 985, s: 0.46, expr: 'cheer', arms: 'cheer', hat: 'party' }) +
        K.put('frog', { x: 780, y: 990, s: 0.42, expr: 'cheer', arms: 'cheer', hat: 'party', flip: true }) +
        K.put('bee', { x: 300, y: 520, s: 0.36, expr: 'cheer', arms: 'cheer', hat: 'party' }) +
        SID(K, 640, 995, 0.22, { hat: 'party' }),
    },
    {
      text: 'And the Evil Rabbit turned {pink}. “Is it TRUE?”',
      art: (K) => party(K, 314, { clouds: [[80, 300, 0.5], [760, 300, 0.4]] }) +
        K.prop('bunting', 1, -40, 300, 1040, 300, 40) +
        K.prop('present', 1, 180, 990, 1.4, '#3f8cff', '#ffd93b') + K.prop('present', 1, 820, 990, 1.2, '#4cc35b', '#ff5fa8') + K.prop('present', 1, 900, 1000, 0.9, '#ffd93b', '#9b5de5') +
        K.put('rabbit', { x: 500, y: 1030, s: 1.25, expr: 'blush', pink: true, arms: 'cover', hat: 'party', shadow: false }) +
        SID(K, 90, 860, 0.22, { hat: 'party' }),
    },
    {
      text: '“A cake just for ME? Mwa-ha-ha… I mean… THANK YOU!”',
      art: (K) => party(K, 315, { sun: { x: 870, y: 300, r: 40 } }) +
        K.prop('bunting', 1, -40, 330, 1040, 330, 40) +
        K.prop('balloons', 1, 900, 760, 0.7, ['#ff4d5e', '#3f8cff', '#ffd93b']) +
        K.put('fox', { x: 230, y: 960, s: 0.6, expr: 'laugh', arms: 'cheer', hat: 'party' }) +
        K.put('rabbit', { x: 480, y: 975, s: 0.78, expr: 'thankyou', arms: 'hug', hat: 'party', pink: true }) +
        K.put('frog', { x: 720, y: 975, s: 0.55, expr: 'laugh', hat: 'party', flip: true }) +
        K.put('magpire', { x: 890, y: 985, s: 0.42, expr: 'shiny', hat: 'party', flip: true }) +
        K.put('bee', { x: 340, y: 520, s: 0.4, expr: 'laugh', arms: 'cheer', hat: 'party' }) +
        SID(K, 100, 992, 0.24),
    },
  ],
  end: {
    say: 'Sid the Snail (arriving late): “Did I miss the cake?”',
    art: (K) => party(K, 316, { clouds: [[700, 300, 0.4]] }) +
      K.prop('bunting', 1, -40, 330, 1040, 330, 40) +
      TABLE(K, 360, 860, 420) + K.prop('cake', 1, 360, 850, 0.9, { squashed: true }) +
      K.put('rabbit', { x: 260, y: 985, s: 0.5, expr: 'sleep', legs: 'sit', arms: 'hug', hat: 'party', caked: true }) +
      K.put('sid', { x: 780, y: 985, s: 0.5, hat: 'party', expr: 'talk', flip: true }) +
      K.bubble(560, 520, 360, 170, ['Did I miss', 'the cake?'], [740, 860]),
  },
  cover: {
    lines: [[['The Evil Rabbit', '#ffffff']], [['and the ', '#ffffff'], ['Rainbow Cake', 'rainbow']]],
    art: (K) => K.bg('party', { seed: 903, horizon: 660, clouds: [[60, 520, 0.5]] }) +
      K.prop('bunting', 1, -40, 470, 1040, 470, 30) +
      K.prop('table', 1, 690, 800, 400, 1) + K.prop('cake', 1, 690, 790, 1.0, {}) +
      K.put('rabbit', { x: 280, y: 985, s: 0.78, expr: 'smug', costume: 'granny' }) +
      K.bush(930, 1010, 1.0, '#3fae5a', '#ff4f6d', 9) +
      K.put('fox', { x: 900, y: 950, s: 0.3, expr: 'wink', hat: 'party', shadow: false, flip: true }) +
      K.bush(900, 1040, 0.9, '#3fae5a', '#ffd23f', 3) +
      K.put('sid', { x: 520, y: 995, s: 0.24, shadow: false }),
  },
  colouring: (K) => K.prop('table', 1, 620, 800, 420, 1) + K.prop('cake', 1, 620, 790, 1.0, {}) + K.put('rabbit', { x: 230, y: 940, s: 0.8, expr: 'sneaky', arms: 'sneak', legs: 'tiptoe', shadow: false }),
  hunt: [
    ['red', 'the bottom of the cake'], ['orange', 'a fox in a party hat'], ['yellow', 'a candle flame'], ['green', 'a hiding frog'],
    ['blue', 'a present with a bow'], ['purple', 'the purpliest icing'], ['pink', 'a blushing rabbit'], ['white', 'a granny’s whiskers'],
  ],
  blurb: 'The friends of Muddlewood have baked the most colourful cake ever: red, orange, yellow, green, blue and the purpliest icing you’ve ever seen! The Evil Rabbit wants it ALL for himself. He tries a bush disguise, a granny disguise, even a Lord Magpire disguise... but who is the cake really for?',
};
