'use strict';
// BOOK 5 — The Great Muddlewood Race (series finale: slow-and-steady Sid finally wins!)

const field = (K, seed, o = {}) => K.bg('day', Object.assign({ seed, horizon: 610, clouds: [[60, 290, 0.55], [680, 300, 0.5]] }, o));
const RED = '#ff3b4e', BLUE = '#2f7dff', GREEN = '#38c24a';
const SID = (K, x, y, s, o = {}) => K.put('sid', Object.assign({ x, y, s, sash: RED, shadow: false }, o));

module.exports = {
  id: 5,
  slug: 'book-5-the-great-muddlewood-race',
  title: 'The Great Muddlewood Race',
  short: 'The Great Race',
  theme: '#38c24a',
  pages: [
    {
      text: 'It was race day in Muddlewood! Everyone came',
      art: (K) => field(K, 501, { sun: { x: 870, y: 300, r: 42 } }) +
        K.prop('raceBanner', 1, 500, 880, 700, 'START', RED, { h: 420 }) +
        K.prop('bunting', 1, -40, 340, 1040, 340, 30) +
        K.put('fox', { x: 290, y: 940, s: 0.5, expr: 'happy', arms: 'wave', sash: GREEN }) +
        K.put('rabbit', { x: 490, y: 950, s: 0.55, expr: 'evil', arms: 'hips', sash: RED }) +
        K.put('magpire', { x: 700, y: 950, s: 0.48, expr: 'pompous', sash: BLUE }) +
        K.put('bee', { x: 120, y: 620, s: 0.4, expr: 'laugh', arms: 'cheer' }) +
        K.put('ladybird', { x: 880, y: 985, s: 0.38, expr: 'cheer', arms: 'cheer', flip: true }) +
        SID(K, 110, 990, 0.3),
    },
    {
      text: 'in ribbons of {red}, {blue} and {green} for the game.',
      art: (K) => field(K, 502, { clouds: [[80, 300, 0.5]] }) +
        K.withLW(5, () => K.L.line('M -40,960 L 1040,960', '#ffffff', 12)) +
        K.put('rabbit', { x: 180, y: 955, s: 0.6, expr: 'smug', arms: 'hips', sash: RED }) +
        K.put('magpire', { x: 420, y: 960, s: 0.56, expr: 'proud', sash: BLUE }) +
        K.put('fox', { x: 640, y: 955, s: 0.56, expr: 'happy', sash: GREEN }) +
        K.put('bluebird', { x: 840, y: 960, s: 0.5, expr: 'happy', sash: BLUE, flip: true }) +
        SID(K, 960, 985, 0.22, { flip: true }),
    },
    {
      text: 'The prize was a trophy, all shiny and {gold}.',
      art: (K) => field(K, 503, { sun: { x: 140, y: 300, r: 40 } }) +
        K.L.rect(380, 760, 240, 220, 12, '#ffffff', { sw: 5 }) + `<text x="500" y="900" text-anchor="middle" font-family="Luckiest Guy" font-size="96" fill="#ffd21f" stroke="#2a1f3d" stroke-width="12" paint-order="stroke">1</text>` +
        K.prop('trophy', 1, 500, 760, 1.25) +
        [[300, 420], [700, 380], [760, 600], [240, 640]].map(([x, y], i) => K.sparkle(x, y, 16 + (i % 2) * 10)).join('') +
        K.put('frog', { x: 180, y: 985, s: 0.48, expr: 'cheer', arms: 'point' }) +
        K.put('bee', { x: 820, y: 560, s: 0.42, expr: 'shock', flip: true }) +
        SID(K, 860, 990, 0.28, { flip: true, look: [-0.5, -0.6] }),
    },
    {
      text: '“It’s MINE!” squawked Lord Magpire, so pompous and bold.',
      art: (K) => field(K, 504) +
        K.L.rect(560, 800, 200, 190, 12, '#ffffff', { sw: 5 }) +
        K.prop('trophy', 1, 660, 800, 1.0) +
        K.put('magpire', { x: 330, y: 975, s: 0.95, expr: 'shiny', wing: 'point', sash: BLUE }) +
        SID(K, 880, 992, 0.26, { flip: true }),
    },
    {
      text: '“Mwa-ha-ha!” laughed the rabbit. “I’ll win it, you’ll see!”',
      art: (K) => field(K, 505, { sun: { x: 870, y: 300, r: 40 } }) +
        K.trees([[110, 880, 1.0, { col: '#ff8fc1', kind: 'swirl', seed: 51 }]]) +
        K.put('rabbit', { x: 520, y: 975, s: 0.98, expr: 'evillaugh', arms: 'hips', sash: RED }) +
        SID(K, 880, 992, 0.26, { flip: true }),
    },
    {
      text: 'And the snail at the back whispered, “Wait… wait for me…”',
      art: (K) => field(K, 506, { clouds: [[80, 300, 0.5]] }) +
        K.withLW(5, () => K.L.line('M -40,900 L 1040,900', '#ffffff', 12)) +
        K.put('fox', { x: 760, y: 895, s: 0.42, expr: 'happy', sash: GREEN }) +
        K.put('rabbit', { x: 560, y: 895, s: 0.46, expr: 'smug', arms: 'hips', sash: RED }) +
        K.put('magpire', { x: 380, y: 895, s: 0.42, expr: 'pompous', sash: BLUE }) +
        K.put('ladybird', { x: 900, y: 900, s: 0.34, expr: 'happy', sash: BLUE }) +
        SID(K, 140, 985, 0.42, { expr: 'shock' }) + K.prop('tear', 1, 205, 900, 1.1),
    },
    {
      text: '“Get ready… get steady…” the frog shouted, “*GO!*”',
      art: (K) => field(K, 507, { sun: { x: 130, y: 300, r: 40 } }) +
        K.put('frog', { x: 430, y: 975, s: 1.0, expr: 'cheer', arms: 'shout', held: K.prop('flagPole', 1, 108, -150, 0.9, '#38c24a') }) +
        K.sfx('GO!', 760, 520, 150, { rot: 8, fill: '#38c24a' }) +
        SID(K, 880, 992, 0.26, { flip: true }),
    },
    {
      text: 'And off they all zoomed — except Sid, who was slow.',
      art: (K) => field(K, 508, { clouds: [[680, 300, 0.5]] }) +
        K.prop('speedLines', 1, 520, 760, 220, 4, -1) +
        K.put('rabbit', { x: 820, y: 940, s: 0.5, expr: 'evil', arms: 'run', legs: 'run', sash: RED }) +
        K.put('fox', { x: 600, y: 950, s: 0.46, expr: 'laugh', arms: 'run', legs: 'run', sash: GREEN }) +
        K.put('magpire', { x: 700, y: 640, s: 0.42, expr: 'happy', wing: 'flap', legs: 'fly', sash: BLUE, rot: 10 }) +
        K.put('bluebird', { x: 420, y: 600, s: 0.36, expr: 'cheer', wing: 'up', sash: BLUE }) +
        [[440, 960], [380, 940], [330, 965]].map(([x, y], i) => K.cloud(x, y, 0.35 - i * 0.06, '#f1e6d2', '#c8b69a')).join('') +
        K.prop('raceBanner', 1, 140, 980, 220, 'START', RED, { h: 360 }) +
        SID(K, 140, 990, 0.34),
    },
    {
      text: 'The rabbit was sneaky: he turned round a sign,',
      art: (K) => field(K, 509, { sun: { x: 860, y: 300, r: 40 } }) +
        K.trees([[880, 900, 1.05, { col: '#2ec4a6', seed: 91 }]]) +
        K.signpost(560, 975, 1.25, [{ text: 'FINISH', dir: -1, col: '#f4e2c1', rot: -12 }]) +
        K.put('rabbit', { x: 330, y: 975, s: 0.8, expr: 'sneaky', arms: 'holdup', sash: RED }) +
        K.prop('motion', 1, 680, 700, 1.4, 1) +
        SID(K, 100, 992, 0.24),
    },
    {
      text: 'and the racers got lost in a tangle of vine!',
      art: (K) => field(K, 510, { horizon: 600 }) +
        K.trees([[90, 860, 1.0, { col: '#5cbf4a', seed: 101 }], [920, 860, 1.0, { col: '#35ad6a', seed: 102 }]]) +
        K.put('fox', { x: 280, y: 975, s: 0.62, expr: 'shock', arms: 'tangled', tangled: true, sash: GREEN }) +
        K.put('bluebird', { x: 560, y: 960, s: 0.6, expr: 'worried', wing: 'up', sash: BLUE }) +
        K.put('ladybird', { x: 760, y: 975, s: 0.5, expr: 'laugh', arms: 'cheer', sash: BLUE }) +
        K.prop('vines', 1, 420, 820, 520, 220, 7) +
        K.sfx('OOPS!', 620, 380, 72, { rot: -8, fill: '#ff8fc1' }) +
        SID(K, 120, 992, 0.24),
    },
    {
      text: 'Lord Magpire flew fast… till he spotted a spoon.',
      art: (K) => field(K, 511, { sun: { x: 140, y: 300, r: 40 } }) +
        K.prop('speedLines', 1, 260, 440, 200, 4, -1) +
        K.put('magpire', { x: 520, y: 620, s: 0.62, expr: 'shiny', wing: 'flap', legs: 'fly', rot: 6, sash: BLUE, shadow: false }) +
        K.prop('spoon', 1, 800, 930, 1.3, 70) +
        K.sparkle(860, 820, 22) + K.sparkle(760, 860, 14) +
        SID(K, 120, 992, 0.24),
    },
    {
      text: '“Ooh, SHINY!” he squawked — and he stopped there till noon.',
      art: (K) => field(K, 512, { sun: { x: 500, y: 320, r: 56 }, clouds: [[60, 300, 0.5], [800, 300, 0.5]] }) +
        K.prop('shinyPile', 1, 520, 970, 2.2) +
        K.put('magpire', { x: 500, y: 900, s: 0.8, expr: 'shiny', wing: 'hold', sash: BLUE, shadow: false, held: K.prop('spoon', 1, 200, -150, 0.9, 30) }) +
        SID(K, 880, 992, 0.24, { flip: true }),
    },
    {
      text: 'The rabbit, so sure he would win, had a doze…',
      art: (K) => field(K, 513, { sun: { x: 860, y: 300, r: 40 }, horizon: 600 }) +
        K.prop('raceBanner', 1, 760, 820, 380, 'FINISH', GREEN, { h: 320, tape: true }) +
        K.tree(220, 930, 1.2, { col: '#ffd84d', seed: 131 }) +
        K.put('rabbit', { x: 250, y: 975, s: 0.72, expr: 'sleep', legs: 'sit', arms: 'hug', sash: RED }) +
        K.prop('zzz', 1, 360, 640, 48) +
        SID(K, 40, 992, 0.24),
    },
    {
      text: 'while Sid slid right past him, on tippy-snail-toes!',
      art: (K) => field(K, 514, { sun: { x: 860, y: 300, r: 40 }, horizon: 600 }) +
        K.prop('raceBanner', 1, 820, 820, 320, 'FINISH', GREEN, { h: 320, tape: true }) +
        K.tree(120, 930, 1.15, { col: '#ffd84d', seed: 131 }) +
        K.put('rabbit', { x: 180, y: 975, s: 0.62, expr: 'sleep', legs: 'sit', arms: 'hug', sash: RED }) +
        K.prop('zzz', 1, 270, 680, 40) +
        K.withLW(5, () => K.L.path('M 200,1000 C 320,995 420,990 480,985', 'none', { stroke: '#d9f2b0', sw: 22 })) +
        SID(K, 560, 990, 0.62, { look: [-0.8, 0] }),
    },
    {
      text: 'And Sid won the race! And the whole forest goes…',
      art: (K) => field(K, 515, { sun: { x: 140, y: 300, r: 40 } }) +
        K.prop('confetti', 1, 3, 40, [60, 260, 940, 700]) +
        K.prop('raceBanner', 1, 500, 900, 560, 'FINISH', GREEN, { h: 420 }) +
        K.withLW(5, () => K.L.path('M 220,780 Q 300,800 380,860 L 384,876 Q 300,820 220,796 Z', '#ffd93b', { sw: 4 }) + K.L.path('M 780,780 Q 700,800 640,850 L 636,866 Q 700,820 780,796 Z', '#ffd93b', { sw: 4 })) +
        SID(K, 500, 975, 0.8, { expr: 'shock' }) +
        K.put('rabbit', { x: 880, y: 985, s: 0.46, expr: 'shock', arms: 'up', sash: RED, flip: true }) +
        K.put('fox', { x: 110, y: 985, s: 0.42, expr: 'shock', arms: 'cheer', sash: GREEN }),
    },
  ],
  end: {
    say: 'HOORAY! — Sid the Snail, holding the trophy: “Did I… WIN?”',
    heading: 'HOORAY!',
    art: (K) => field(K, 516, { clouds: [[80, 330, 0.4]] }) +
      K.prop('confetti', 1, 8, 50, [40, 300, 960, 760]) +
      K.prop('bunting', 1, -40, 360, 1040, 360, 30) +
      K.L.rect(400, 800, 200, 190, 12, '#ffffff', { sw: 5 }) + `<text x="500" y="935" text-anchor="middle" font-family="Luckiest Guy" font-size="96" fill="#ffd21f" stroke="#2a1f3d" stroke-width="12" paint-order="stroke">1</text>` +
      K.prop('trophy', 1, 440, 800, 0.6) +
      SID(K, 560, 800, 0.4, { expr: 'laugh' }) +
      K.put('rabbit', { x: 200, y: 985, s: 0.52, expr: 'laugh', arms: 'cheer', sash: RED }) +
      K.put('magpire', { x: 800, y: 985, s: 0.46, expr: 'laugh', wing: 'wave', sash: BLUE, flip: true }) +
      K.put('frog', { x: 330, y: 990, s: 0.34, expr: 'cheer', arms: 'cheer' }) + K.put('ladybird', { x: 660, y: 990, s: 0.32, expr: 'cheer', arms: 'cheer' }) +
      K.bubble(600, 520, 300, 150, ['Did I…', 'WIN?'], [600, 700]),
  },
  cover: {
    lines: [[['The Great', '#ffffff']], [['Muddlewood ', '#ffffff'], ['Race', '#5cff6e']]],
    art: (K) => K.bg('day', { seed: 905, horizon: 660, sun: { x: 120, y: 520, r: 36 }, clouds: [[780, 520, 0.45]] }) +
      K.prop('raceBanner', 1, 740, 900, 420, 'FINISH', '#38c24a', { h: 360, tape: true }) +
      K.tree(150, 960, 0.9, { col: '#ffd84d', seed: 131 }) +
      K.put('rabbit', { x: 190, y: 985, s: 0.5, expr: 'sleep', legs: 'sit', arms: 'hug', sash: '#ff3b4e' }) + K.prop('zzz', 1, 260, 740, 34) +
      K.put('sid', { x: 520, y: 985, s: 0.85, expr: 'happy', sash: '#ff3b4e', shadow: false }) +
      K.put('magpire', { x: 420, y: 560, s: 0.3, expr: 'shiny', wing: 'flap', legs: 'fly', shadow: false, sash: '#2f7dff' }),
  },
  colouring: (K) => K.prop('trophy', 1, 700, 900, 1.2) + K.put('sid', { x: 360, y: 930, s: 1.1, expr: 'laugh', shadow: false }),
  hunt: [
    ['red', 'a racing ribbon'], ['blue', 'another racing ribbon'], ['green', 'the FINISH banner'], ['gold', 'a shiny trophy'],
    ['orange', 'a fox in a tangle'], ['yellow', 'a sleepy tree'], ['silver', 'a shiny spoon'], ['pink', 'the winner’s shell'],
  ],
  blurb: 'It’s race day in Muddlewood! Everyone wants the shiny gold trophy. The Evil Rabbit plays sneaky tricks, Lord Magpire gets distracted by a spoon, and the racers get tangled in vines. And little Sid the Snail, slow and steady at the very back? Well... you’ll never guess who wins!',
};
