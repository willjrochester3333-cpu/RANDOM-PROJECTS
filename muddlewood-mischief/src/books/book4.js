'use strict';
// BOOK 4 — Lord Magpire Wants the Moon (a bedtime adventure)

const SID = (K, x, y, s = 0.26, o = {}) => K.put('sid', Object.assign({ x, y, s, shadow: false }, o));
const night = (K, seed, o = {}) => K.bg('night', Object.assign({ seed, horizon: 640, fireflies: 4, scatter: { flowers: 3, mushrooms: 1 } }, o));
const NT = (K, list) => K.trees(list.map(([x, y, s, o]) => [x, y, s, Object.assign({ col: '#2f5f9e', trunk: '#4a3a5c', fruit: '#fff3b0' }, o || {})]));
// the junk tower: red box, blue bucket, yellow teapot, green hat
function tower(K, x, y, s = 1, rot = 0) {
  const inner = K.prop('box', 1, 0, 0, 200, 150, '#e8394a') + K.prop('bucket', 1, 0, -150, 140, 120, '#3f8cff') +
    K.prop('teapot', 1, 0, -270, 0.95, '#ffd93b') + K.prop('bobbleHat', 1, 0, -386, 0.9, '#4cc35b');
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">${inner}</g>`;
}
// pond whose front edge hides the lower half of anyone standing in it
const POND = (K, cx, cy, rx, ry) => K.pond(cx, cy, rx, ry, { night: true, pads: [[-0.7, 0.1], [0.72, 0.2]] });
const WATER_FRONT = (K, cx, cy, rx, ry) => K.withLW(5, () => K.L.clipTo(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`, `<rect x="${cx - rx}" y="${cy - ry * 0.1}" width="${rx * 2}" height="${ry * 2}" fill="#2f5fb5"/>` + K.L.line(`M ${cx - rx * 0.6},${cy + ry * 0.3} q 40,-10 80,0 M ${cx + rx * 0.1},${cy + ry * 0.5} q 40,-10 80,0`, '#6f9be0', 4)) + K.L.ell(cx, cy, rx, ry, 'none', { sw: 4 }));

module.exports = {
  id: 4,
  slug: 'book-4-lord-magpire-wants-the-moon',
  title: 'Lord Magpire Wants the Moon',
  short: 'Wants the Moon',
  theme: '#2f4fb5',
  night: true,
  pages: [
    {
      text: 'One night, when the sky was a deep, dreamy {blue},',
      textLight: true,
      art: (K) => night(K, 401, { moon: { x: 780, y: 360, r: 92, face: 'sleep' } }) +
        NT(K, [[120, 900, 1.15, { seed: 3 }], [900, 920, 0.9, { seed: 4, col: '#3d4fa8' }]]) +
        K.tree(420, 760, 0.6, { col: '#28508c', trunk: '#4a3a5c', seed: 5, fruit: '#fff3b0' }) +
        K.put('magpire', { x: 480, y: 975, s: 0.62, expr: 'sleep', hat: 'nightcap', crown: false }) +
        SID(K, 860, 992, 0.24),
    },
    {
      text: 'Lord Magpire looked up and said, “Ooh! Who are YOU?”',
      textLight: true,
      art: (K) => night(K, 402, { moon: { x: 720, y: 400, r: 120, face: 'smile' }, horizon: 700 }) +
        NT(K, [[90, 940, 1.0, { seed: 6 }]]) +
        K.put('magpire', { x: 330, y: 975, s: 0.86, expr: 'lookup', wing: 'point' }) +
        SID(K, 880, 992, 0.24, { look: [0, -1] }),
    },
    {
      text: 'The moon was bright {silver}, the stars twinkled {gold}.',
      textLight: true,
      art: (K) => night(K, 403, { moon: { x: 500, y: 470, r: 150, face: 'smile' }, horizon: 760, stars: 34 }) +
        K.stars(55, 10, [0, 240, 1000, 640], '#ffd84a') +
        K.put('magpire', { x: 300, y: 950, s: 0.36, expr: 'lookup' }) + K.put('frog', { x: 700, y: 965, s: 0.3, expr: 'lookup' }) +
        SID(K, 860, 985, 0.2, { look: [0, -1] }),
    },
    {
      text: '“That moon will be MINE — mine to have and to hold!”',
      textLight: true,
      art: (K) => night(K, 404, { moon: { x: 800, y: 380, r: 100, face: 'o' } }) +
        NT(K, [[100, 900, 1.0, { seed: 7 }]]) +
        [[620, 330], [700, 520], [560, 450]].map(([x, y], i) => K.sparkle(x, y, 14 + i * 4)).join('') +
        K.put('magpire', { x: 430, y: 975, s: 0.9, expr: 'shiny', wing: 'up', farWing: true }) +
        SID(K, 900, 992, 0.24, { flip: true }),
    },
    {
      text: '“Oh no, it’s not YOURS!” said the Evil Rabbit.',
      textLight: true,
      art: (K) => night(K, 405, { moon: { x: 160, y: 360, r: 80, face: 'o' } }) +
        K.put('magpire', { x: 250, y: 975, s: 0.62, expr: 'shock', wing: 'up' }) +
        K.bush(760, 1010, 1.6, '#2f7a52', '#ff8fc1', 5) +
        K.put('rabbit', { x: 740, y: 935, s: 0.74, expr: 'angry', arms: 'point', flip: true, shadow: false }) +
        K.bush(700, 1040, 1.2, '#2f7a52', '#ff8fc1', 6) +
        SID(K, 460, 992, 0.24),
    },
    {
      text: '“That moon will be MINE! I’m the one who will GRAB it!”',
      textLight: true,
      art: (K) => night(K, 406, { moon: { x: 780, y: 360, r: 100, face: 'o' } }) +
        NT(K, [[920, 920, 0.9, { seed: 8 }]]) +
        K.withLW(5, () => K.L.ell(470, 975, 110, 18, '#24573f', { stroke: false })) +
        K.put('rabbit', { x: 470, y: 880, s: 0.8, expr: 'evil', arms: 'up', legs: 'jump', shadow: false }) +
        K.prop('motion', 1, 420, 930, 1.4, 1) +
        K.put('magpire', { x: 150, y: 975, s: 0.5, expr: 'angry', wing: 'hips' }) +
        SID(K, 780, 992, 0.24),
    },
    {
      text: 'So they built a tall tower: a box that was {red},',
      textLight: true,
      art: (K) => night(K, 407, { moon: { x: 820, y: 330, r: 80, face: 'smile' } }) +
        K.prop('box', 1, 470, 960, 230, 170, '#e8394a') +
        K.put('rabbit', { x: 230, y: 975, s: 0.66, expr: 'evil', arms: 'hold' }) +
        K.put('magpire', { x: 760, y: 975, s: 0.52, expr: 'pompous', wing: 'hold', flip: true, held: K.prop('bucket', 1, 210, -120, 120, 100, '#3f8cff') }) +
        K.prop('teapot', 1, 920, 990, 0.6, '#ffd93b') + K.prop('bobbleHat', 1, 90, 995, 0.6, '#4cc35b', -10) +
        SID(K, 610, 992, 0.24),
    },
    {
      text: 'a {blue} bucket, a teapot, a hat on its head!',
      textLight: true,
      art: (K) => night(K, 408, { moon: { x: 820, y: 330, r: 80, face: 'o' } }) +
        tower(K, 500, 975, 1.05) +
        K.put('rabbit', { x: 220, y: 980, s: 0.6, expr: 'happy', arms: 'cheer' }) +
        K.put('magpire', { x: 790, y: 980, s: 0.5, expr: 'proud', flip: true }) +
        SID(K, 650, 992, 0.22),
    },
    {
      text: 'They climbed up together, as high as could be…',
      textLight: true,
      art: (K) => night(K, 409, { moon: { x: 820, y: 330, r: 95, face: 'o' }, horizon: 700 }) +
        tower(K, 420, 1000, 0.95) +
        K.put('rabbit', { x: 420, y: 560, s: 0.5, expr: 'happy', arms: 'up', shadow: false }) +
        K.put('magpire', { x: 430, y: 405, s: 0.36, expr: 'lookup', wing: 'reach', shadow: false }) +
        SID(K, 720, 992, 0.24, { look: [-0.4, -1] }),
    },
    {
      text: 'then it wibbled, and wobbled, and toppled — *WHEEEE!*',
      textLight: true,
      art: (K) => night(K, 410, { moon: { x: 830, y: 330, r: 80, face: 'o' } }) +
        K.prop('box', 1, 260, 1000, 200, 150, '#e8394a') +
        `<g transform="translate(520 600) rotate(40)">${K.prop('bucket', 1, 0, 0, 140, 120, '#3f8cff')}</g>` +
        K.prop('teapot', 1, 760, 520, 0.9, '#ffd93b') + K.prop('bobbleHat', 1, 160, 520, 0.8, '#4cc35b', -40) +
        K.put('rabbit', { x: 430, y: 480, s: 0.5, expr: 'shock', arms: 'up', rot: -30, shadow: false }) +
        K.put('magpire', { x: 700, y: 760, s: 0.44, expr: 'shock', wing: 'flap', legs: 'fly', rot: 30, shadow: false }) +
        K.sfx('WHEEEE!', 560, 330, 80, { rot: -6, fill: '#8fd3ff' }) +
        SID(K, 900, 992, 0.24, { expr: 'shock', flip: true }),
    },
    {
      text: 'They landed — *KER-SPLOSH!* — in the pond, soaking wet,',
      textLight: true,
      art: (K) => night(K, 411, { moon: { x: 820, y: 330, r: 80, face: 'o' }, horizon: 620 }) +
        POND(K, 500, 880, 420, 110) +
        K.put('rabbit', { x: 420, y: 930, s: 0.6, expr: 'shock', arms: 'up', wet: true, shadow: false }) +
        K.put('magpire', { x: 640, y: 930, s: 0.48, expr: 'squawk', wing: 'up', wet: true, flip: true, shadow: false }) +
        WATER_FRONT(K, 500, 880, 420, 110) +
        K.prop('splash', 1, 520, 900, 1.25, '#bfe6ff') + K.prop('splash', 1, 340, 905, 0.7, '#bfe6ff') + K.prop('splash', 1, 700, 905, 0.7, '#bfe6ff') +
        K.sfx('KER-SPLOSH!', 500, 380, 76, { rot: -4, fill: '#8fd3ff' }) +
        K.reeds(90, 900, 1.1) + SID(K, 900, 990, 0.24, { expr: 'shock', flip: true }),
    },
    {
      text: 'and there in the water… the moon! “Quick, a NET!”',
      textLight: true,
      art: (K) => night(K, 412, { moon: { x: 160, y: 330, r: 70, face: 'smile' }, horizon: 600 }) +
        POND(K, 520, 860, 440, 140) +
        K.put('rabbit', { x: 300, y: 900, s: 0.6, expr: 'wow', arms: 'point', wet: true, shadow: false }) +
        K.put('magpire', { x: 800, y: 905, s: 0.5, expr: 'shiny', wing: 'hold', wet: true, flip: true, shadow: false, held: K.prop('net', 1, 190, -120, 0.9, -40) }) +
        WATER_FRONT(K, 520, 860, 440, 140) +
        `<g transform="translate(545 905) scale(1 0.6)">${K.moon(0, 0, 60, 'smile').replace(/#2b3f93|#3e57ad|#5a74c4/g, '#2f5fb5')}</g>` + K.ripples(545, 905, 70, '#8fb8ff') +
        K.reeds(70, 900, 1.1) + SID(K, 920, 990, 0.24, { flip: true }),
    },
    {
      text: 'They splished and they splashed, but each time that they tried,',
      textLight: true,
      art: (K) => night(K, 413, { moon: { x: 840, y: 320, r: 70, face: 'smile' }, horizon: 600 }) +
        POND(K, 500, 860, 450, 140) +
        K.ripples(520, 880, 90, '#8fb8ff') +
        K.put('rabbit', { x: 380, y: 900, s: 0.6, expr: 'evil', arms: 'hold', wet: true, shadow: false, held: K.prop('net', 1, 150, -60, 0.9, 60) }) +
        K.put('magpire', { x: 690, y: 905, s: 0.5, expr: 'squawk', wing: 'flap', wet: true, flip: true, shadow: false }) +
        WATER_FRONT(K, 500, 860, 450, 140) +
        K.prop('splash', 1, 540, 900, 0.8, '#bfe6ff') + K.prop('splash', 1, 280, 920, 0.5, '#bfe6ff') +
        SID(K, 100, 990, 0.24),
    },
    {
      text: 'the moon in the pond wibbled off to one side.',
      textLight: true,
      art: (K) => night(K, 414, { moon: { x: 160, y: 320, r: 70, face: 'smile' }, horizon: 600 }) +
        POND(K, 500, 860, 450, 140) +
        K.put('rabbit', { x: 300, y: 900, s: 0.6, expr: 'shock', arms: 'shrug', wet: true, shadow: false }) +
        K.put('magpire', { x: 500, y: 905, s: 0.48, expr: 'shock', wing: 'up', wet: true, shadow: false }) +
        WATER_FRONT(K, 500, 860, 450, 140) +
        `<g transform="translate(790 905) rotate(-8) scale(1.5 0.42)">${K.moon(0, 0, 56, 'smile').replace(/#2b3f93|#3e57ad|#5a74c4/g, '#2f5fb5')}</g>` +
        K.ripples(790, 905, 80, '#8fb8ff') +
        SID(K, 920, 990, 0.24, { flip: true }),
    },
    {
      text: 'And the real moon, up high, laughed and laughed till it cried!',
      textLight: true,
      art: (K) => night(K, 415, { moon: { x: 500, y: 420, r: 145, face: 'laugh' }, horizon: 790 }) +
        POND(K, 500, 900, 440, 100) +
        K.put('rabbit', { x: 380, y: 935, s: 0.5, expr: 'grumpy', arms: 'down', wet: true, shadow: false }) +
        K.put('magpire', { x: 600, y: 940, s: 0.42, expr: 'glum', wet: true, flip: true, shadow: false }) +
        WATER_FRONT(K, 500, 900, 440, 100) +
        K.put('frog', { x: 120, y: 985, s: 0.42, expr: 'laugh' }) + K.put('fox', { x: 900, y: 985, s: 0.42, expr: 'laugh', flip: true }) +
        SID(K, 760, 995, 0.22, { expr: 'laugh' }),
    },
  ],
  end: {
    say: 'Sid the Snail (arriving late): “Did I miss the moon?”',
    textLight: true,
    art: (K) => night(K, 416, { moon: { x: 760, y: 360, r: 100, face: 'smile' }, horizon: 680 }) +
      K.prop('log', 1, 360, 975, 460, 1) +
      K.put('rabbit', { x: 270, y: 915, s: 0.5, expr: 'happy', arms: 'hug', legs: 'sit', shadow: false, extra: K.prop('towel', 1, 10, -120, 1.1, '#ff8fc1') }) +
      K.put('magpire', { x: 440, y: 920, s: 0.42, expr: 'happy', shadow: false, extra: K.prop('towel', 1, 20, -150, 1.0, '#8fd3ff') }) +
      K.put('sid', { x: 800, y: 985, s: 0.46, expr: 'talk', flip: true, look: [0.2, -0.6] }) +
      K.bubble(560, 560, 360, 170, ['Did I miss', 'the moon?'], [760, 840]),
  },
  cover: {
    lines: [[['Lord Magpire', '#ffffff']], [['Wants the ', '#ffffff'], ['Moon', '#ffe98a']]],
    art: (K) => K.bg('night', { seed: 904, horizon: 760, moon: { x: 760, y: 560, r: 115, face: 'smile' }, fireflies: 3, stars: 30, scatter: { flowers: 3, mushrooms: 1 } }) +
      `<g transform="translate(300 1010) scale(0.74)">` + K.prop('box', 1, 0, 0, 200, 150, '#e8394a') + K.prop('bucket', 1, 0, -150, 140, 120, '#3f8cff') + K.prop('teapot', 1, 0, -270, 0.95, '#ffd93b') + K.prop('bobbleHat', 1, 0, -386, 0.9, '#4cc35b') + '</g>' +
      K.put('rabbit', { x: 300, y: 664, s: 0.4, expr: 'happy', arms: 'up', shadow: false }) +
      K.put('magpire', { x: 312, y: 532, s: 0.3, expr: 'shiny', wing: 'reach', shadow: false }) +
      K.put('sid', { x: 640, y: 995, s: 0.24, shadow: false, look: [0, -1] }),
  },
  colouring: (K) => K.withLW(5, () => K.S.moon(720, 420, 120, 'smile').replace(/#2b3f93|#3e57ad|#5a74c4/g, '#ffffff')) + K.put('magpire', { x: 340, y: 930, s: 0.9, expr: 'lookup', wing: 'point', shadow: false }),
  hunt: [
    ['blue', 'the deep, dreamy sky'], ['silver', 'the moon'], ['gold', 'a twinkly star'], ['red', 'a big box'],
    ['yellow', 'a teapot'], ['green', 'a bobble hat'], ['white', 'a magpie’s tummy'], ['pink', 'a cosy towel'],
  ],
  blurb: 'One deep, dreamy blue night, Lord Magpire spots the shiniest thing he has ever seen: the MOON! But the Evil Rabbit wants it too. So they build a wibbly, wobbly tower of a red box, a blue bucket, a teapot and a hat... What could possibly go wrong?',
};
