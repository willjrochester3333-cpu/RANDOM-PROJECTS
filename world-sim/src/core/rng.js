// Seeded, serializable pseudo-random number generator (sfc32).
// The whole simulation uses these so a world is reproducible from its seed,
// and the RNG state is a plain array that can be saved with the world.

export function hashString(str) {
  // cyrb128 -> four 32-bit hashes
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0, k; i < str.length; i++) {
    k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= (h2 ^ h3 ^ h4); h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export class RNG {
  /** @param {number[]|string|number} seedOrState */
  constructor(seedOrState) {
    if (Array.isArray(seedOrState)) {
      this.s = seedOrState; // shares the array (so saving the owner saves the RNG)
    } else {
      this.s = hashString(String(seedOrState));
      for (let i = 0; i < 15; i++) this.u32(); // warm up
    }
  }

  u32() {
    const s = this.s;
    let a = s[0] >>> 0, b = s[1] >>> 0, c = s[2] >>> 0, d = s[3] >>> 0;
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0;
    c = (c + t) >>> 0;
    s[0] = a >>> 0; s[1] = b >>> 0; s[2] = c; s[3] = d;
    return t;
  }

  /** float in [0,1) */
  next() { return this.u32() / 4294967296; }
  random() { return this.next(); }

  /** float in [a,b) */
  range(a, b) { return a + (b - a) * this.next(); }

  /** integer in [a,b] inclusive */
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }

  chance(p) { return this.next() < p; }

  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }

  /** pick with weights; weights can be array of numbers or function(item, i) */
  weighted(arr, weights) {
    let total = 0;
    const w = new Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      const v = typeof weights === 'function' ? weights(arr[i], i) : weights[i];
      w[i] = v > 0 && isFinite(v) ? v : 0;
      total += w[i];
    }
    if (total <= 0) return arr.length ? arr[Math.floor(this.next() * arr.length)] : undefined;
    let r = this.next() * total;
    for (let i = 0; i < arr.length; i++) {
      r -= w[i];
      if (r < 0) return arr[i];
    }
    return arr[arr.length - 1];
  }

  /** index pick with weights array */
  weightedIndex(weights) {
    let total = 0;
    for (const v of weights) total += v > 0 ? v : 0;
    if (total <= 0) return Math.floor(this.next() * weights.length);
    let r = this.next() * total;
    for (let i = 0; i < weights.length; i++) {
      if (weights[i] > 0) { r -= weights[i]; if (r < 0) return i; }
    }
    return weights.length - 1;
  }

  /** standard normal */
  gauss(mean = 0, sd = 1) {
    let u = 0, v = 0;
    while (u === 0) u = this.next();
    while (v === 0) v = this.next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /** Poisson-distributed integer (small lambda) */
  poisson(lambda) {
    if (lambda <= 0) return 0;
    if (lambda > 30) return Math.max(0, Math.round(this.gauss(lambda, Math.sqrt(lambda))));
    const L = Math.exp(-lambda);
    let k = 0, p = 1;
    do { k++; p *= this.next(); } while (p > L);
    return k - 1;
  }

  /** derive an independent generator from this one plus a label */
  fork(label = '') {
    return new RNG(`${this.u32()}:${this.u32()}:${label}`);
  }
}
