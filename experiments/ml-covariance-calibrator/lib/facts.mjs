// Facts of an input that is known at the cutoff. Statistics of given states, no orbit is propagated.
const MU = 398600.4418, RE = 6378.137, DAY = 86400;
// The mean height over each quarter day of a trajectory from the energy with the Earth's flattening, as the producer's own covariance.mjs `heights` has it;
// here also its slope over the last day and how far the end lies from the start.
export function heights(states) {
  const bins = [];
  for (const [t, x, y, z, ...v] of states) {
    const r = Math.hypot(x, y, z), energy = (v[0] ** 2 + v[1] ** 2 + v[2] ** 2) / 2 - MU / r + MU * 1.08262668e-3 * RE ** 2 / (2 * r ** 3) * (3 * (z / r) ** 2 - 1);
    (bins[Math.floor((t - states[0][0]) / (DAY / 4))] ??= []).push(-MU / 2 / energy);
  }
  const m = bins.map((b, i) => (b?.length > 5 ? [i / 4, b.reduce((n, x) => n + x, 0) / b.length] : null)).filter(Boolean), v = m.map((x) => x[1]), last = m.filter((x) => x[0] >= m.at(-1)[0] - 1);
  const mt = last.reduce((s, x) => s + x[0], 0) / last.length, mv = last.reduce((s, x) => s + x[1], 0) / last.length, q = last.reduce((s, x) => s + (x[0] - mt) ** 2, 0);
  return { a: v.reduce((n, x) => n + x, 0) / v.length, change: Math.max(...v) - Math.min(...v), net: v.at(-1) - v[0], slope: q ? last.reduce((s, x) => s + (x[0] - mt) * (x[1] - mv), 0) / q : 0 };
}
// Height of the public sets [norad, epoch, created, n, ...] received before the cutoff: spread and trend (km, km/day) of the last 14 and 3 days.
export function setHistory(sets, cutoff) {
  const s = sets.filter((x) => x[2] < cutoff && x[1] > cutoff - 14 * DAY).map((x) => [(x[1] - cutoff) / DAY, (MU / (x[3] * 2 * Math.PI / DAY) ** 2) ** (1 / 3)]).sort((a, b) => a[0] - b[0]);
  const slope = (l) => { if (l.length < 3) return null; const mt = l.reduce((q, x) => q + x[0], 0) / l.length, ma = l.reduce((q, x) => q + x[1], 0) / l.length, v = l.reduce((q, x) => q + (x[0] - mt) ** 2, 0); return v > 0.01 ? l.reduce((q, x) => q + (x[0] - mt) * (x[1] - ma), 0) / v : null; };
  if (!s.length) return { sets: 0, span: null, trend14: null, trend3: null };
  const h = s.map((x) => x[1]).sort((a, b) => a - b), at = (q) => h[Math.min(h.length - 1, Math.floor(q * h.length))];
  return { sets: s.length, span: at(0.9) - at(0.1), trend14: slope(s), trend3: slope(s.filter((x) => x[0] > -4)) };
}
// Space weather as the input of that day states it: mean Ap of the last three measured days, largest forecast Ap of the days ahead, and F10.7.
export function weatherOf({ weather, lastMeasuredMjd }, cutoff) {
  const day = Math.floor(cutoff / DAY + 40587), past = weather.filter((w) => w.mjd <= Math.min(day - 1, lastMeasuredMjd ?? 1e9)).slice(-3), next = weather.filter((w) => w.mjd >= day && w.mjd <= day + 6);
  const recent = past.reduce((s, w) => s + w.ap, 0) / past.length, max = Math.max(...next.map((w) => w.ap));
  return { recentAp: recent, forecastApMax: max, apJump: max - recent, f107: past.at(-1)?.f107 ?? null };
}
