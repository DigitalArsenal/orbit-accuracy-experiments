// Statistics on per-sample errors. No orbit computation here.

export const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function quantile(xs, q) {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const h = (s.length - 1) * q, lo = Math.floor(h), hi = Math.ceil(h);
  return s[lo] + (s[hi] - s[lo]) * (h - lo);
}
export const median = (xs) => quantile(xs, 0.5);

export const rms = (xs) => Math.sqrt(xs.reduce((a, x) => a + x * x, 0) / xs.length);
export const norm3 = (e) => Math.hypot(e[0], e[1], e[2]);

// Deterministic PRNG (SplitMix32) so every interval is reproducible from its seed.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
}

// Two-way cluster ("pigeonhole") bootstrap, Owen (2007): rows and columns of
// the cluster grid (satellites × days) are resampled independently, and each
// cell is weighted by the product of its row and column draw counts.
// cells: [{row, col, ...sufficient statistics}]; statistic(weightedCells) -> number.
export function pigeonholeBootstrap(cells, statistic, { resamples, seed, confidence }) {
  const rows = [...new Set(cells.map((c) => c.row))];
  const cols = [...new Set(cells.map((c) => c.col))];
  const random = rng(seed);
  const draws = (keys) => {
    const count = new Map(keys.map((k) => [k, 0]));
    for (let i = 0; i < keys.length; ++i) {
      const k = keys[Math.floor(random() * keys.length)];
      count.set(k, count.get(k) + 1);
    }
    return count;
  };
  const values = [];
  for (let b = 0; b < resamples; ++b) {
    const r = draws(rows), c = draws(cols);
    const weighted = [];
    for (const cell of cells) {
      const w = r.get(cell.row) * c.get(cell.col);
      if (w) weighted.push({ ...cell, weight: w });
    }
    const v = statistic(weighted);
    if (Number.isFinite(v)) values.push(v);
  }
  const alpha = (1 - confidence) / 2;
  return {
    estimate: statistic(cells.map((c) => ({ ...c, weight: 1 }))),
    lower: quantile(values, alpha),
    upper: quantile(values, 1 - alpha),
    resamples: values.length,
    seed,
    confidence,
  };
}

// Weighted RMS of a 3-vector from cells carrying {n, sse} (sum of squared norms).
export const weightedRms = (cells) => {
  let n = 0, sse = 0;
  for (const c of cells) { n += c.weight * c.n; sse += c.weight * c.sse; }
  return Math.sqrt(sse / n);
};

// Student's t quantile for a whole number of degrees of freedom: the closed
// series of the central probability (Abramowitz & Stegun 26.7.3, 26.7.4),
// inverted by bisection on the angle theta = atan(t / sqrt(df)).
export function studentTQuantile(p, df) {
  if (!(Number.isInteger(df) && df >= 1)) throw new Error(`degrees of freedom: a whole number of at least 1, not ${df}`);
  if (!(p > 0 && p < 1)) throw new Error(`probability: between 0 and 1, not ${p}`);
  const odd = df % 2 === 1;
  const central = (theta) => {
    const c = Math.cos(theta), s = Math.sin(theta);
    let sum = 0, term = odd ? c : 1;
    for (let k = odd ? 1 : 0; k <= df - 2; k += 2) { sum += term; term *= c * c * (k + 1) / (k + 2); }
    return odd ? (2 / Math.PI) * (theta + s * sum) : s * sum;
  };
  const target = Math.abs(2 * p - 1);
  let lo = 0, hi = Math.PI / 2;
  for (let i = 0; i < 80; ++i) { const mid = (lo + hi) / 2; if (central(mid) < target) lo = mid; else hi = mid; }
  return Math.sign(p - 0.5) * Math.sqrt(df) * Math.tan(lo);
}

// Mean over clusters, each cluster one value of equal weight, with the standard
// error between clusters and its Student-t interval. One cluster says nothing
// about the spread between clusters: its error and interval are null, not zero.
export function clusteredMean(clusterValues, confidence = 0.95) {
  const n = clusterValues.length;
  if (!n) throw new Error('no clusters');
  const m = mean(clusterValues);
  if (n < 2) return { clusters: n, mean: m, standardError: null, lower: null, upper: null };
  const standardError = Math.sqrt(clusterValues.reduce((a, v) => a + (v - m) ** 2, 0) / (n - 1) / n);
  const half = studentTQuantile((1 + confidence) / 2, n - 1) * standardError;
  return { clusters: n, mean: m, standardError, lower: m - half, upper: m + half };
}
