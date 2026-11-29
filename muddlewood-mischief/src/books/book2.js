'use strict';
// BOOK 2 — Lord Magpire Loses His Crown
// Running joke: Sid the Snail is wearing the missing crown on EVERY page. Nobody notices... except the reader!

const SID = (K, x, y, s = 0.44, o = {}) => K.put('sid', Object.assign({ x, y, s, crown: true, shadow: false }, o));
const wood = (K, seed, o = {}) => K.bg(o.kind || 'day', Object.assign({ seed, horizon: 620, clouds: [[70, 290, 0.55], [660, 300, 0.5]] }, o));
// Lord Magpire the detective (magnifying glass in his wing)
const DETECTIVE = (K, s) => K.prop('magnifier', 1, 236, -150, 0.9, 24);

module.exports = {
  id: 2,
  slug: 'book-2-lord-magpire-loses-his-crown',
  title: 'Lord Magpire Loses His Crown',
  short: 'Loses His Crown',
  theme: '#e8394a',
  pages: [
    {
      text: 'One morning, Lord Magpire woke up with a *SHRIEK!*',
      art: (K) => wood(K, 201, { kind: 'morning', sun: { x: 860, y: 520, r: 50 }, clouds: [[620, 300, 0.5]] }) +
        K.nestTree(250, 1000, 0.86, { col: '#4cb963' }) +
        K.put('magpire', { x: 470, y: 690, s: 0.48, expr: 'shock', wing: 'up', hat: 'nightcap', crown: false, shadow: false }) +
        K.nest(470, 712, 1.05, true) +
        K.sfx('SHRIEK!', 720, 420, 72, { rot: 8, fill: '#ff8fc1' }) +
        SID(K, 720, 975, 0.5),
    },
    {
      text: '“My crown has gone missing! Who took it? Speak, SPEAK!”',
      art: (K) => wood(K, 202, { kind: 'morning', sun: { x: 120, y: 540, r: 44 } }) +
        K.trees([[900, 890, 1.05, { col: '#ff8fc1', seed: 11 }], [120, 760, 0.6, { col: '#ffd84d', seed: 12 }]]) +
        K.put('magpire', { x: 430, y: 975, s: 0.92, expr: 'squawk', wing: 'up', hat: 'nightcap', crown: false }) +
        SID(K, 800, 975, 0.46),
    },
    {
      text: 'He asked the {red} ladybird, covered in dots.',
      art: (K) => wood(K, 203) +
        K.trees([[90, 870, 1.0, { col: '#a27ff0', seed: 21 }], [910, 760, 0.7, { col: '#2ec4a6', seed: 22 }]]) +
        K.mushroom(690, 975, 3.0, '#ff8a3d') +
        K.put('ladybird', { x: 690, y: 800, s: 0.62, expr: 'happy', flip: true, shadow: false }) +
        K.put('magpire', { x: 330, y: 975, s: 0.7, expr: 'sneaky', wing: 'hold', crown: false, held: DETECTIVE(K) }) +
        SID(K, 120, 985, 0.42),
    },
    {
      text: '“Not ME! I’ve been busy just counting my spots!”',
      art: (K) => wood(K, 204, { clouds: [[80, 300, 0.5]] }) +
        K.trees([[900, 880, 1.0, { col: '#ffa94d', seed: 31 }]]) +
        K.put('ladybird', { x: 470, y: 975, s: 1.15, expr: 'talk', arms: 'count' }) +
        [['1', 190, 560], ['2', 250, 450], ['3', 340, 380], ['4', 450, 350], ['5', 560, 360], ['6', 660, 410], ['7', 740, 500]].map(([t, x, y]) => K.prop('numbers', 1, x, y, [t], 70)).join('') +
        K.put('magpire', { x: 850, y: 985, s: 0.46, expr: 'glum', crown: false, flip: true }) +
        SID(K, 160, 990, 0.44),
    },
    {
      text: 'He asked the big fox with the {orange-y|orange} tail.',
      art: (K) => wood(K, 205, { sun: { x: 880, y: 300, r: 40 } }) +
        K.trees([[100, 860, 1.0, { col: '#5cbf4a', seed: 41 }]]) +
        K.put('fox', { x: 640, y: 960, s: 0.78, expr: 'shock', flip: true, arms: 'down' }) +
        K.put('magpire', { x: 320, y: 975, s: 0.62, expr: 'sneaky', wing: 'hold', crown: false, held: DETECTIVE(K) }) +
        SID(K, 880, 990, 0.44, { flip: true }),
    },
    {
      text: '“Not ME! I’ve been knitting a scarf for a snail!”',
      art: (K) => wood(K, 206) +
        K.trees([[880, 880, 1.05, { col: '#a27ff0', kind: 'swirl', seed: 51 }]]) +
        K.prop('log', 1, 420, 975, 300, 0.9) +
        K.put('fox', { x: 420, y: 925, s: 0.9, expr: 'laugh', arms: 'knit', shadow: false }) +
        K.withLW(5, () => K.L.circ(600, 950, 34, '#ff9f43') + K.L.line('M 576,936 Q 600,930 624,940 M 572,954 Q 600,948 628,958', '#d9781f', 3)) +
        K.put('magpire', { x: 800, y: 985, s: 0.5, expr: 'glum', crown: false, flip: true }) +
        SID(K, 130, 990, 0.44),
    },
    {
      text: 'He asked the {green} frog and the bee, black and {yellow}.',
      art: (K) => wood(K, 207, { horizon: 600 }) +
        K.pond(560, 880, 380, 110, { pads: false }) +
        K.reeds(200, 860, 1) + K.reeds(930, 870, 1.1) +
        K.withLW(5, () => K.L.ell(560, 900, 120, 34, '#4cb963')) +
        K.put('frog', { x: 560, y: 905, s: 0.7, expr: 'happy', flip: true, shadow: false }) +
        K.put('bee', { x: 780, y: 640, s: 0.6, expr: 'happy', flip: true }) +
        K.put('magpire', { x: 200, y: 990, s: 0.55, expr: 'sneaky', wing: 'hold', crown: false, held: DETECTIVE(K) }) +
        SID(K, 880, 995, 0.42, { flip: true }),
    },
    {
      text: '“Not US!” they both said. “We’ve been playing the cello!”',
      art: (K) => wood(K, 208, { horizon: 600 }) +
        K.trees([[90, 860, 1.0, { col: '#ff8fc1', seed: 61 }], [920, 860, 1.0, { col: '#ffd84d', seed: 62 }]]) +
        K.put('frog', { x: 400, y: 985, s: 1.2, expr: 'laugh', arms: 'cello', held: K.prop('cello', 1, 70, -96, 0.9, 8) }) +
        K.put('bee', { x: 690, y: 690, s: 0.75, expr: 'laugh', arms: 'bow', flip: true }) +
        K.withLW(5, () => K.prop('bow', 1, 640, 700, 520, 800)) +
        K.prop('notes', 1, 220, 520, 1.2, '#9b5de5') + K.prop('notes', 1, 700, 440, 1, '#ff6fa8') +
        SID(K, 830, 990, 0.44, { expr: 'laugh' }),
    },
    {
      text: 'He asked the small bluebird, as {blue} as the sky.',
      art: (K) => wood(K, 209, { sun: { x: 140, y: 300, r: 40 } }) +
        K.trees([[880, 880, 1.15, { col: '#2ec4a6', seed: 71 }]]) +
        K.put('bluebird', { x: 640, y: 965, s: 1.2, expr: 'happy', flip: true }) +
        K.put('magpire', { x: 260, y: 975, s: 0.62, expr: 'sneaky', wing: 'hold', crown: false, held: DETECTIVE(K) }) +
        SID(K, 900, 990, 0.42, { flip: true }),
    },
    {
      text: '“Not ME! I’ve been baking a {blueberry|blue} pie!”',
      art: (K) => wood(K, 210, { clouds: [[100, 300, 0.5]] }) +
        K.trees([[100, 880, 1.0, { col: '#ffa94d', seed: 81 }]]) +
        K.put('bluebird', { x: 520, y: 975, s: 1.15, expr: 'talk', wing: 'hold' }) +
        K.prop('pie', 1, 640, 840, 1.25) +
        K.put('magpire', { x: 860, y: 985, s: 0.46, expr: 'happy', crown: false, flip: true }) +
        SID(K, 200, 990, 0.42),
    },
    {
      text: '“Then it’s YOU!” he squawked at the rabbit in {grey}.',
      art: (K) => wood(K, 211) +
        K.trees([[920, 880, 1.0, { col: '#a27ff0', seed: 91 }]]) +
        K.put('magpire', { x: 270, y: 975, s: 0.72, expr: 'squawk', wing: 'point', crown: false }) +
        K.put('rabbit', { x: 720, y: 975, s: 0.72, expr: 'shock', arms: 'up', flip: true }) +
        SID(K, 470, 992, 0.44),
    },
    {
      text: '“For ONCE, it’s not ME!” laughed the rabbit. “Hooray!”',
      art: (K) => wood(K, 212, { sun: { x: 870, y: 300, r: 40 } }) +
        K.trees([[90, 880, 1.0, { col: '#ffd84d', seed: 101 }]]) +
        K.prop('confetti', 1, 5, 30, [200, 300, 800, 700]) +
        K.put('rabbit', { x: 500, y: 975, s: 0.85, expr: 'laugh', arms: 'cheer', tilt: -6 }) +
        K.put('magpire', { x: 830, y: 985, s: 0.48, expr: 'glum', crown: false, flip: true }) +
        SID(K, 230, 990, 0.44),
    },
    {
      text: 'Then along slithered Sid, at a snail’s slowest pace,',
      art: (K) => wood(K, 213, { horizon: 600 }) +
        K.trees([[120, 760, 0.7, { col: '#ff8fc1', seed: 111 }], [880, 760, 0.7, { col: '#2ec4a6', seed: 112 }]]) +
        K.put('fox', { x: 260, y: 790, s: 0.4, expr: 'shock' }) + K.put('ladybird', { x: 380, y: 790, s: 0.32, expr: 'shock' }) +
        K.put('magpire', { x: 600, y: 795, s: 0.42, expr: 'shock', crown: false, flip: true }) + K.put('rabbit', { x: 760, y: 795, s: 0.4, expr: 'shock', flip: true }) +
        K.withLW(5, () => K.L.path('M -40,960 C 100,950 250,955 380,945', 'none', { stroke: '#d9f2b0', sw: 26 })) +
        K.put('sid', { x: 520, y: 975, s: 0.95, crown: true, expr: 'happy' }),
    },
    {
      text: 'with a crown on his shell and a grin on his face!',
      art: (K) => wood(K, 214, { horizon: 640, clouds: [[80, 300, 0.5], [740, 280, 0.5]] }) +
        [[230, 450], [720, 420], [610, 330], [300, 330]].map(([x, y], i) => K.sparkle(x, y, 18 + (i % 2) * 8)).join('') +
        K.put('sid', { x: 470, y: 960, s: 2.2, crown: true, expr: 'laugh' }) +
        K.put('magpire', { x: 930, y: 990, s: 0.46, expr: 'shock', wing: 'up', crown: false, flip: true }),
    },
    {
      text: '“You found it!” Lord Magpire cried. “Sid, you’re an ACE!”',
      art: (K) => wood(K, 215, { sun: { x: 860, y: 300, r: 42 } }) +
        K.prop('confetti', 1, 9, 36, [60, 280, 940, 760]) +
        K.put('magpire', { x: 430, y: 975, s: 0.85, expr: 'laugh', wing: 'wave' }) +
        K.put('sid', { x: 690, y: 975, s: 0.6, expr: 'laugh', flip: true }) +
        K.put('fox', { x: 120, y: 985, s: 0.45, expr: 'cheer', arms: 'cheer' }) +
        K.put('ladybird', { x: 880, y: 990, s: 0.38, expr: 'cheer', arms: 'cheer', flip: true }),
    },
  ],
  end: {
    say: 'Lord Magpire: “Now… where’s my MONOCLE?” (Sid is wearing it!)',
    art: (K) => wood(K, 216, { sun: { x: 120, y: 300, r: 40 } }) +
      K.put('magpire', { x: 300, y: 975, s: 0.8, expr: 'shock', wing: 'up', monocle: false }) +
      K.put('sid', { x: 760, y: 980, s: 0.62, monocle: true, scarf: true, expr: 'happy', flip: true }) +
      K.bubble(450, 470, 420, 190, ['Now… where’s', 'my MONOCLE?'], [400, 680]),
  },
  cover: {
    lines: [[['Lord Magpire', '#ffffff']], [['Loses His ', '#ffffff'], ['Crown', '#ffd21f']]],
    art: (K) => K.bg('day', { seed: 902, horizon: 660, clouds: [[60, 520, 0.5], [820, 520, 0.45]] }) +
      K.trees([[80, 960, 1.0, { col: '#a27ff0', seed: 21 }], [940, 950, 0.95, { col: '#2ec4a6', kind: 'swirl', seed: 22 }]]) +
      K.put('magpire', { x: 420, y: 985, s: 0.78, expr: 'sneaky', wing: 'hold', crown: false, held: K.prop('magnifier', 1, 236, -150, 0.9, 24) }) +
      K.put('sid', { x: 790, y: 985, s: 0.62, crown: true, expr: 'happy', shadow: false }) +
      K.sparkle(760, 820, 18) + K.sparkle(850, 780, 12),
  },
  colouring: (K) => K.put('magpire', { x: 360, y: 930, s: 0.95, expr: 'pompous', shadow: false }) + K.put('sid', { x: 760, y: 930, s: 0.7, crown: true, shadow: false }),
  hunt: [
    ['red', 'a ladybird counting spots'], ['orange', 'a fox’s bushy tail'], ['yellow', 'a buzzy bee'], ['green', 'a frog with a cello'],
    ['blue', 'a blueberry pie'], ['purple', 'a villain’s cape'], ['pink', 'a snail’s shell'], ['gold', 'a missing crown'],
  ],
  blurb: 'Lord Magpire has lost his golden crown! The grandest bird in Muddlewood hunts high and low, asking a red ladybird, an orange fox, a yellow bee and a blue bluebird. Was it the Evil Rabbit? (For once... no!) Can YOU spot the crown before he does?',
};
