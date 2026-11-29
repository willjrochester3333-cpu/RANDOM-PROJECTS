'use strict';
// BOOK 1 — The Evil Rabbit Steals the Colours
// Text markup: {red} = colour word, {text|colour} = coloured word, *BANG* = sound effect.

const SID = (K, x, y, s = 0.26, o = {}) => K.put('sid', Object.assign({ x, y, s, shadow: false }, o));
const forest = (K, seed, o = {}) => K.bg('day', Object.assign({ seed, horizon: 610, clouds: [[80, 280, 0.6], [640, 300, 0.5]] }, o));

module.exports = {
  id: 1,
  slug: 'book-1-the-evil-rabbit-steals-the-colours',
  title: 'The Evil Rabbit Steals the Colours',
  short: 'Steals the Colours',
  theme: '#9b4fe0',
  pages: [
    {
      text: 'In Muddlewood Forest, where wiggly trees grow,',
      art: (K) => forest(K, 11, { sun: { x: 860, y: 300, r: 44 }, path: [520, 470] }) +
        K.trees([[330, 690, 0.72, { col: '#a27ff0', seed: 8 }], [690, 680, 0.66, { col: '#2ec4a6', kind: 'swirl', seed: 9 }]]) +
        K.trees([[110, 900, 1.2, { col: '#ff8fc1', kind: 'swirl', seed: 3 }], [905, 880, 1.1, { col: '#ffa94d', seed: 5 }]]) +
        K.put('bluebird', { x: 470, y: 470, s: 0.38, wing: 'up', expr: 'talk' }) +
        K.put('bee', { x: 600, y: 600, s: 0.42, expr: 'happy' }) +
        K.put('fox', { x: 300, y: 905, s: 0.58, arms: 'wave', expr: 'happy' }) +
        K.put('frog', { x: 560, y: 930, s: 0.5, expr: 'laugh' }) +
        K.put('ladybird', { x: 745, y: 945, s: 0.45, arms: 'wave', flip: true, expr: 'happy' }) +
        SID(K, 905, 985),
    },
    {
      text: 'the colours all sparkle and shimmer and glow.',
      art: (K) => forest(K, 12, { horizon: 650, clouds: [[40, 560, 0.5], [860, 540, 0.5]], farCount: 7 }) +
        K.prop('rainbowArc', 1, 500, 760, 420, 26) +
        [[180, 420], [820, 400], [500, 300], [300, 560], [700, 560], [120, 640]].map(([x, y], i) => K.sparkle(x, y, 16 + (i % 3) * 6)).join('') +
        K.put('fox', { x: 190, y: 930, s: 0.56, arms: 'cheer', expr: 'cheer' }) +
        K.put('frog', { x: 410, y: 960, s: 0.5, arms: 'cheer', expr: 'cheer' }) +
        K.put('ladybird', { x: 600, y: 950, s: 0.46, arms: 'cheer', expr: 'cheer' }) +
        K.put('bluebird', { x: 800, y: 950, s: 0.48, wing: 'cheer', expr: 'cheer', flip: true }) +
        K.put('bee', { x: 520, y: 640, s: 0.45, arms: 'cheer', expr: 'laugh' }) +
        SID(K, 300, 975, 0.24),
    },
    {
      text: 'But the Evil Rabbit was grumpy and {grey}.',
      art: (K) => forest(K, 13, { horizon: 600, clouds: [[700, 260, 0.5]] }) +
        K.burrow(700, 840, 1.0, false) + K.signpost(905, 900, 0.85, [{ text: 'KEEP OUT!', dir: 0, col: '#f4e2c1' }]) +
        K.trees([[110, 880, 1.1, { col: '#ffd84d', seed: 21 }]]) +
        K.put('rabbit', { x: 430, y: 930, s: 0.78, expr: 'grumpy', arms: 'hips' }) +
        K.prop('rainCloud', 1, 380, 360, 1.1) +
        K.flower(250, 960, 1.2, '#ff6fa8') + K.flower(620, 975, 1.1, '#ffd23f') + K.flower(680, 950, 1, '#4dabf7') +
        SID(K, 930, 990, 0.24, { flip: true }),
    },
    {
      text: '“I HATE all these colours! I’ll take them away!”',
      art: (K) => forest(K, 14, { horizon: 620, sun: { x: 140, y: 300, r: 40 } }) +
        K.trees([[880, 890, 1.15, { col: '#2ec4a6', kind: 'swirl', seed: 31 }], [640, 700, 0.6, { col: '#ff8fc1', seed: 32 }]]) +
        K.put('rabbit', { x: 440, y: 960, s: 0.86, expr: 'angry', arms: 'cheer' }) +
        K.prop('steam', 1, 300, 470, 1.2) + K.prop('steam', 1, 560, 450, 1.2) +
        K.flower(160, 950, 1.3, '#ff6fa8') + K.flower(230, 980, 1.1, '#9b5de5') + K.flower(700, 960, 1.2, '#ffd23f') + K.flower(770, 985, 1, '#ff5d5d') +
        K.put('bee', { x: 720, y: 520, s: 0.4, expr: 'shock' }) +
        SID(K, 90, 990, 0.24),
    },
    {
      text: 'So he built a machine that went *SLURP!* and went *SHLOOP!*',
      art: (K) => forest(K, 15, { horizon: 600 }) +
        K.trees([[70, 860, 1.0, { col: '#a27ff0', seed: 41 }], [900, 760, 0.8, { col: '#5cbf4a', seed: 42 }]]) +
        K.machine(400, 930, 0.85, { tank: 'empty' }) +
        K.put('rabbit', { x: 170, y: 960, s: 0.6, expr: 'evil', arms: 'hold', held: K.prop('spanner', 1, 120, -200, 1, 10) }) +
        K.sfx('SLURP!', 820, 400, 74, { rot: -10, fill: '#ffd21f' }) + K.sfx('SHLOOP!', 800, 520, 62, { rot: 8, fill: '#ff8fc1' }) +
        K.prop('spanner', 1, 640, 975, 0.7, -70) +
        SID(K, 950, 985, 0.24, { flip: true }),
    },
    {
      text: 'and it gobbled the colours in one giant swoop!',
      art: (K) => forest(K, 16, { horizon: 620, sun: { x: 900, y: 300, r: 40 } }) +
        K.trees([[870, 900, 1.05, { col: '#ff8fc1', kind: 'swirl', seed: 51 }], [700, 720, 0.6, { col: '#ffd84d', seed: 52 }]]) +
        K.prop('streams', 1, [[880, 520, '#ff4d5e'], [760, 640, '#ffd93b'], [900, 700, '#3f8cff'], [640, 800, '#4cc35b'], [820, 860, '#9b5de5'], [960, 600, '#ff9a2e']], [600, 535]) +
        K.machine(300, 940, 0.85, { tank: 'half' }) +
        K.put('rabbit', { x: 120, y: 975, s: 0.55, expr: 'evillaugh', arms: 'cheer' }) +
        K.put('fox', { x: 770, y: 960, s: 0.5, expr: 'shock', arms: 'cheer', flip: true }) +
        SID(K, 520, 990, 0.24),
    },
    {
      text: 'It slurped up the {red} and the {orange} and {blue},',
      grey: ['red', 'orange', 'blue'],
      art: (K) => forest(K, 17, { horizon: 620, clouds: [[80, 280, 0.6]] }) +
        K.trees([[900, 880, 1.0, { col: '#5cbf4a', seed: 61 }], [60, 760, 0.8, { col: '#a27ff0', seed: 62 }]]) +
        K.prop('streams', 1, [[720, 820, '#ff4d5e'], [860, 760, '#ff9a2e'], [700, 330, '#3f8cff']], [560, 520]) +
        K.machine(260, 960, 0.82, { tank: 'half' }) +
        K.put('ladybird', { x: 700, y: 960, s: 0.5, expr: 'shock', arms: 'cheer', flip: true }) +
        K.put('fox', { x: 860, y: 950, s: 0.52, expr: 'shock', arms: 'cheer', flip: true }) +
        SID(K, 420, 990, 0.24),
    },
    {
      text: 'then the {yellow}, the {green}, and the {purple} ones too!',
      grey: ['all'],
      art: (K) => forest(K, 18, { horizon: 620, sun: { x: 880, y: 290, r: 40 } }) +
        K.trees([[80, 880, 1.0, { col: '#ff8fc1', seed: 71 }]]) +
        K.prop('streams', 1, [[880, 300, '#ffd93b'], [820, 600, '#ffd93b'], [760, 900, '#4cc35b'], [930, 820, '#4cc35b'], [220, 760, '#9b5de5']], [640, 520]) +
        K.machine(340, 960, 0.82, { tank: 'full' }) +
        K.put('rabbit', { x: 150, y: 975, s: 0.56, expr: 'evillaugh', arms: 'hips' }) +
        K.put('frog', { x: 800, y: 975, s: 0.46, expr: 'shock', arms: 'cheer' }) +
        K.put('bee', { x: 840, y: 600, s: 0.42, expr: 'shock', arms: 'cheer', flip: true }) +
        SID(K, 560, 992, 0.22),
    },
    {
      text: 'Now the forest was {grey}, from the ground to the sky,',
      grey: ['all'],
      art: (K) => forest(K, 19, { horizon: 600, clouds: [[60, 300, 0.7], [400, 260, 0.6], [740, 300, 0.7]] }) +
        K.trees([[100, 880, 1.15, { col: '#ff8fc1', kind: 'swirl', seed: 81 }], [900, 860, 1.05, { col: '#5cbf4a', seed: 82 }], [300, 700, 0.6, { col: '#ffd84d', seed: 83 }], [720, 690, 0.6, { col: '#a27ff0', seed: 84 }]]) +
        K.machine(500, 930, 0.72, { tank: 'full' }) +
        K.put('rabbit', { x: 330, y: 960, s: 0.5, expr: 'smug', arms: 'scheme' }) +
        K.put('frog', { x: 760, y: 975, s: 0.38, expr: 'sad' }) +
        SID(K, 880, 990, 0.24, { expr: 'sad' }),
    },
    {
      text: 'and the frog and the fox gave a big, soggy sigh.',
      grey: ['all'],
      art: (K) => forest(K, 20, { horizon: 620, clouds: [] }) +
        K.trees([[90, 880, 1.0, { col: '#5cbf4a', seed: 91 }], [920, 860, 0.95, { col: '#ffa94d', seed: 92 }]]) +
        K.prop('rainCloud', 1, 420, 330, 1.4) +
        K.prop('log', 1, 500, 930, 520, 1) +
        K.put('fox', { x: 400, y: 880, s: 0.66, expr: 'sad', shadow: false }) +
        K.put('frog', { x: 620, y: 885, s: 0.6, expr: 'sad', shadow: false }) +
        K.prop('tear', 1, 423, 712, 1.2) + K.prop('tear', 1, 448, 720, 1) + K.prop('tear', 1, 605, 808, 1.2) + K.prop('tear', 1, 655, 806, 1.1) +
        SID(K, 840, 975, 0.26, { expr: 'shock' }),
    },
    {
      text: 'Then Lord Magpire swooped down with a squawk and a shout:',
      grey: ['all'],
      art: (K) => forest(K, 21, { horizon: 640, clouds: [[60, 300, 0.6], [760, 560, 0.5]] }) +
        K.trees([[920, 900, 1.0, { col: '#2ec4a6', seed: 101 }]]) +
        K.prop('speedLines', 1, 200, 330, 180, 4, -1) +
        K.put('magpire', { x: 470, y: 640, s: 0.62, wing: 'flap', legs: 'fly', expr: 'squawk', rot: 12, shadow: false }) +
        K.sfx('SQUAWK!', 760, 330, 70, { rot: 8, fill: '#ffffff' }) +
        K.put('fox', { x: 180, y: 960, s: 0.45, expr: 'lookup' }) +
        K.put('frog', { x: 700, y: 980, s: 0.4, expr: 'lookup', flip: true }) +
        SID(K, 420, 992, 0.22, { look: [0.2, -1] }),
    },
    {
      text: '“My crown isn’t {golden|gold}! The shine has gone OUT!”',
      grey: ['all'],
      art: (K) => forest(K, 22, { horizon: 640, clouds: [[700, 300, 0.6]] }) +
        K.trees([[80, 900, 1.05, { col: '#ffd84d', seed: 111 }]]) +
        K.put('magpire', { x: 480, y: 960, s: 0.95, wing: 'hold', expr: 'sad', crown: false }) +
        K.crown(700, 690, 0.95, 18, true) +
        K.put('ladybird', { x: 840, y: 975, s: 0.42, expr: 'sad', flip: true }) +
        SID(K, 170, 992, 0.24, { expr: 'sad' }),
    },
    {
      text: 'He spied the machine, full of colours so bright…',
      grey: ['all'],
      art: (K) => forest(K, 23, { horizon: 620 }) +
        K.trees([[920, 880, 1.0, { col: '#5cbf4a', seed: 121 }]]) +
        K.machine(640, 950, 0.8, { tank: 'full' }) +
        K.put('magpire', { x: 250, y: 960, s: 0.66, wing: 'reach', expr: 'shiny' }) +
        K.put('rabbit', { x: 900, y: 975, s: 0.46, expr: 'sleep', legs: 'sit', arms: 'hug', flip: true }) +
        K.prop('zzz', 1, 930, 690, 34) +
        SID(K, 470, 992, 0.22),
    },
    {
      text: '“Ooh, SHINY!” He pecked it with all of his might!',
      grey: ['all'],
      art: (K) => forest(K, 24, { horizon: 620, clouds: [[60, 300, 0.6]] }) +
        K.machine(560, 960, 0.92, { tank: 'full', shake: true }) +
        K.prop('cracks', 1, 440, 620, 1.5) +
        K.put('magpire', { x: 300, y: 860, s: 0.62, wing: 'up', expr: 'squawk', rot: 12 }) +
        K.sfx('TAP!', 470, 420, 64, { rot: -12, fill: '#ffffff' }) + K.sfx('PECK!', 600, 330, 70, { rot: 6, fill: '#ffffff' }) +
        K.put('rabbit', { x: 900, y: 975, s: 0.5, expr: 'shock', arms: 'up', flip: true }) +
        SID(K, 110, 992, 0.22),
    },
    {
      text: '*KER-SPLAT!* Now that rabbit’s a {rainbow-y|rainbow} sight!',
      art: (K) => forest(K, 25, { horizon: 640, sun: { x: 880, y: 300, r: 44 } }) +
        K.trees([[80, 900, 1.05, { col: '#ff8fc1', kind: 'swirl', seed: 131 }], [930, 900, 1.0, { col: '#ffa94d', seed: 132 }]]) +
        K.prop('burst', 1, 520, 640, 380, 7) +
        K.machine(560, 975, 0.6, { tank: 'broken' }) +
        K.put('rabbit', { x: 440, y: 970, s: 0.78, expr: 'wow', arms: 'shrug', splats: true }) +
        K.put('magpire', { x: 800, y: 975, s: 0.52, expr: 'laugh', wing: 'wave', flip: true }) +
        K.put('fox', { x: 160, y: 975, s: 0.46, expr: 'laugh', arms: 'cheer' }) +
        SID(K, 660, 995, 0.22),
    },
  ],
  end: {
    say: 'Sid the Snail (arriving late): “Did I miss anything?”',
    art: (K) => forest(K, 26, { horizon: 640, sun: { x: 120, y: 300, r: 40 }, clouds: [[700, 300, 0.5]] }) +
      K.prop('rainbowArc', 1, 500, 760, 360, 22) +
      K.put('rabbit', { x: 420, y: 960, s: 0.66, expr: 'blush', arms: 'cover', splats: true }) +
      K.put('frog', { x: 160, y: 975, s: 0.42, expr: 'laugh' }) +
      K.put('ladybird', { x: 650, y: 980, s: 0.38, expr: 'laugh', arms: 'cheer' }) +
      K.put('sid', { x: 840, y: 985, s: 0.42, look: [0.6, -0.2], expr: 'talk', flip: false }) +
      K.bubble(640, 560, 330, 170, ['Did I miss', 'anything?'], [860, 870]),
  },
  cover: {
    lines: [[['The Evil Rabbit', '#ffffff']], [['Steals the ', '#ffffff'], ['Colours', 'rainbow']]],
    art: (K) => K.bg('day', { seed: 901, horizon: 650, sun: { x: 880, y: 500, r: 40 }, clouds: [[50, 500, 0.5]] }) +
      K.trees([[90, 950, 1.05, { col: '#ff8fc1', kind: 'swirl', seed: 3 }], [930, 940, 1.0, { col: '#ffa94d', seed: 5 }]]) +
      K.prop('streams', 1, [[860, 720, '#ff4d5e'], [950, 780, '#ffd93b'], [780, 860, '#3f8cff'], [900, 900, '#4cc35b'], [980, 650, '#9b5de5'], [720, 930, '#ff9a2e']], [655, 668]) +
      K.machine(400, 975, 0.72, { tank: 'full' }) +
      K.put('rabbit', { x: 170, y: 985, s: 0.6, expr: 'evil', arms: 'scheme' }) +
      K.put('magpire', { x: 760, y: 560, s: 0.36, wing: 'flap', legs: 'fly', expr: 'shock', rot: 10, shadow: false }) +
      K.put('sid', { x: 560, y: 995, s: 0.24, shadow: false }),
  },
  colouring: (K) => K.machine(560, 900, 0.75, { tank: 'empty' }) + K.put('rabbit', { x: 250, y: 920, s: 0.7, expr: 'evil', arms: 'scheme', shadow: false }) + K.put('sid', { x: 820, y: 920, s: 0.35, shadow: false }) + K.withLW(5, () => K.S.flower(120, 930, 1.3, '#fff') + K.S.flower(900, 930, 1.2, '#fff')),
  hunt: [
    ['red', 'a spotty ladybird'], ['orange', 'a fluffy fox tail'], ['yellow', 'a buzzy bee'], ['green', 'a happy frog'],
    ['blue', 'a little bluebird'], ['purple', 'a villain’s cape'], ['pink', 'a snail’s shell'], ['grey', 'a grumpy rabbit'],
  ],
  blurb: 'Muddlewood Forest is the most colourful place in the world... until the Evil Rabbit builds a machine that goes SLURP! and SHLOOP! and gobbles up every single colour. Can a very grand, very shiny-loving magpie called Lord Magpire save the day?',
};
