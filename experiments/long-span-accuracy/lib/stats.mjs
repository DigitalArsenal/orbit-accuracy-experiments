// Statistics, covariance Mahalanobis checks, handover continuity, and block-bootstrap intervals.
export const CHI2_3_68 = 3.505926;
export const CHI2_3_95 = 7.814728;
export const CHI2_3_997 = 14.156368;

export function quantile(xs, q) {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const h = (s.length - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return s[lo] + (s[hi] - s[lo]) * (h - lo);
}

export const median = (xs) => quantile(xs, 0.5);
export const p95 = (xs) => quantile(xs, 0.95);
export const rms = (xs) => (xs.length ? Math.sqrt(xs.reduce((a, x) => a + x * x, 0) / xs.length) : NaN);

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

// Mahalanobis d^2 = e^T (P_ap + P_truth)^-1 e in GCRF (km, km^2).
export function mahalanobis3d(cm, truthP3, errKm) {
  if (!cm) return { ok: false, reason: "missing" };
  let a = cm.CX_X, b = cm.CY_X, c = cm.CY_Y, d = cm.CZ_X, f = cm.CZ_Y, g = cm.CZ_Z;
  if (truthP3 && truthP3.every(Number.isFinite)) {
    a += truthP3[0]; b += truthP3[1]; c += truthP3[2];
    d += truthP3[3]; f += truthP3[4]; g += truthP3[5];
  }
  if (![a, b, c, d, f, g].every(Number.isFinite)) return { ok: false, reason: "non-finite" };
  const det = a * (c * g - f * f) - b * (b * g - f * d) + d * (b * f - c * d);
  if (!(det > 0)) return { ok: false, reason: "non-pd" };
  const i00 = (c * g - f * f) / det, i01 = (d * f - b * g) / det, i02 = (b * f - c * d) / det;
  const i11 = (a * g - d * d) / det, i12 = (b * d - a * f) / det, i22 = (a * c - b * b) / det;
  const d2 =
    errKm[0] * (i00 * errKm[0] + i01 * errKm[1] + i02 * errKm[2]) +
    errKm[1] * (i01 * errKm[0] + i11 * errKm[1] + i12 * errKm[2]) +
    errKm[2] * (i02 * errKm[0] + i12 * errKm[1] + i22 * errKm[2]);
  const trace = a + c + g;
  if (!Number.isFinite(d2) || d2 < 0 || !(trace > 0)) return { ok: false, reason: "non-pd" };
  return { ok: true, d2, sig3dM: Math.sqrt(trace) * 1000 };
}

// Handover continuity metric across record epochs `handoverMsList` on an evenly spaced 600s OEM block.
// Compares second-difference position discontinuity |r(t_k) - 0.5*(r(t_k - dt) + r(t_k + dt))|
// and velocity step change |v(t_k+) - v(t_k)| - |v(t_k) - v(t_k-)| around each handover epoch.
export function measureHandoverContinuity(lines, handoverMsList, stepMs = 600_000, utcMsFn) {
  const byMs = new Map();
  for (const l of lines) byMs.set(utcMsFn(l.EPOCH), l);
  const sortedTimes = [...byMs.keys()].sort((a, b) => a - b);
  const posJumpsM = [];
  const velJumpsMmS = [];

  for (let i = 1; i < handoverMsList.length; i++) {
    const tH = handoverMsList[i];
    // Find first grid sample at or immediately after tH
    let idx = sortedTimes.findIndex((t) => t >= tH);
    if (idx <= 1 || idx >= sortedTimes.length - 1) continue;
    // Measure max 2nd-difference curvature anomaly inside [tH - stepMs, tH + 3600s] vs baseline adjacent steps
    const lPrev = byMs.get(sortedTimes[idx - 1]);
    const lCurr = byMs.get(sortedTimes[idx]);
    const lNext = byMs.get(sortedTimes[idx + 1]);
    const lBefore = byMs.get(sortedTimes[idx - 2]);
    if (!lPrev || !lCurr || !lNext || !lBefore) continue;
    const dt1 = (sortedTimes[idx] - sortedTimes[idx - 1]) / 1000;
    const dt0 = (sortedTimes[idx - 1] - sortedTimes[idx - 2]) / 1000;
    if (Math.abs(dt1 - stepMs / 1000) > 5 || Math.abs(dt0 - stepMs / 1000) > 5) continue;
    // Linear extrapolation discrepancy across handover: |r_curr - (r_prev + v_prev * dt)|
    const rx = lCurr.X - (lPrev.X + 0.5 * (lPrev.X_DOT + lCurr.X_DOT) * dt1);
    const ry = lCurr.Y - (lPrev.Y + 0.5 * (lPrev.Y_DOT + lCurr.Y_DOT) * dt1);
    const rz = lCurr.Z - (lPrev.Z + 0.5 * (lPrev.Z_DOT + lCurr.Z_DOT) * dt1);
    const baseRx = lPrev.X - (lBefore.X + 0.5 * (lBefore.X_DOT + lPrev.X_DOT) * dt0);
    const baseRy = lPrev.Y - (lBefore.Y + 0.5 * (lBefore.Y_DOT + lPrev.Y_DOT) * dt0);
    const baseRz = lPrev.Z - (lBefore.Z + 0.5 * (lBefore.Z_DOT + lPrev.Z_DOT) * dt0);
    const jumpM = Math.max(0, Math.hypot(rx, ry, rz) - Math.hypot(baseRx, baseRy, baseRz)) * 1000;

    // Velocity acceleration jump across handover step vs preceding step
    const dvH = Math.hypot(lCurr.X_DOT - lPrev.X_DOT, lCurr.Y_DOT - lPrev.Y_DOT, lCurr.Z_DOT - lPrev.Z_DOT);
    const dv0 = Math.hypot(lPrev.X_DOT - lBefore.X_DOT, lPrev.Y_DOT - lBefore.Y_DOT, lPrev.Z_DOT - lBefore.Z_DOT);
    const vJumpMmS = Math.abs(dvH - dv0) * 1e6;
    posJumpsM.push(jumpM);
    velJumpsMmS.push(vJumpMmS);
  }
  return { posJumpsM, velJumpsMmS };
}

export function weightedQuantile(pairs, q) {
  const valid = pairs.filter((p) => Number.isFinite(p.v) && p.w > 0).sort((a, b) => a.v - b.v);
  if (!valid.length) return NaN;
  const total = valid.reduce((s, p) => s + p.w, 0);
  const target = total * q;
  let acc = 0;
  for (const p of valid) {
    acc += p.w;
    if (acc >= target) return p.v;
  }
  return valid.at(-1).v;
}

// Block-cluster bootstrap for 2-way (object x 10d time block) or 1-way (object) cells.
export function blockBootstrapStats(cells, { resamples = 1000, seed = 20260813, confidence = 0.95, twoWay = true } = {}) {
  if (!cells.length) return null;
  const rows = [...new Set(cells.map((c) => c.row))];
  const cols = [...new Set(cells.map((c) => c.col))];
  const random = rng(seed);
  const drawCounts = (keys) => {
    const m = new Map(keys.map((k) => [k, 0]));
    for (let i = 0; i < keys.length; i++) {
      const k = keys[Math.floor(random() * keys.length)];
      m.set(k, m.get(k) + 1);
    }
    return m;
  };

  const compute = (weighted) => {
    const medPairs = [];
    let n = 0, sseM2 = 0, covN = 0, cov68 = 0, cov95 = 0, cov997 = 0, d2Sum = 0;
    for (const c of weighted) {
      const w = c.weight;
      medPairs.push({ v: c.medianM, w });
      n += w * c.n;
      sseM2 += w * c.sseM2;
      if (c.covN > 0) {
        covN += w * c.covN;
        cov68 += w * c.cov68;
        cov95 += w * c.cov95;
        cov997 += w * c.cov997;
        d2Sum += w * c.d2Sum;
      }
    }
    return {
      medianM: weightedQuantile(medPairs, 0.5),
      rmsM: n > 0 ? Math.sqrt(sseM2 / n) : NaN,
      cov68Pct: covN > 0 ? (100 * cov68) / covN : null,
      cov95Pct: covN > 0 ? (100 * cov95) / covN : null,
      cov997Pct: covN > 0 ? (100 * cov997) / covN : null,
      meanD2Over3: covN > 0 ? d2Sum / (3 * covN) : null,
    };
  };

  const base = compute(cells.map((c) => ({ ...c, weight: 1 })));
  const medBoot = [], rmsBoot = [], c95Boot = [];
  for (let b = 0; b < resamples; b++) {
    const rDraw = drawCounts(rows);
    const cDraw = twoWay ? drawCounts(cols) : null;
    const weighted = [];
    for (const c of cells) {
      const w = twoWay ? rDraw.get(c.row) * cDraw.get(c.col) : rDraw.get(c.row);
      if (w > 0) weighted.push({ ...c, weight: w });
    }
    if (!weighted.length) continue;
    const st = compute(weighted);
    if (Number.isFinite(st.medianM)) medBoot.push(st.medianM);
    if (Number.isFinite(st.rmsM)) rmsBoot.push(st.rmsM);
    if (st.cov95Pct !== null && Number.isFinite(st.cov95Pct)) c95Boot.push(st.cov95Pct);
  }
  const loQ = (1 - confidence) / 2;
  const hiQ = 1 - loQ;
  const round2 = (x) => (Number.isFinite(x) ? Number(x.toFixed(2)) : null);
  return {
    objects: rows.length,
    blocks: twoWay ? cols.length : rows.length,
    cells: cells.length,
    samples: cells.reduce((s, c) => s + c.n, 0),
    medianM: round2(base.medianM),
    medianCi95M: [round2(quantile(medBoot, loQ)), round2(quantile(medBoot, hiQ))],
    rmsM: round2(base.rmsM),
    rmsCi95M: [round2(quantile(rmsBoot, loQ)), round2(quantile(rmsBoot, hiQ))],
    covSamples: cells.reduce((s, c) => s + c.covN, 0),
    cov68Pct: round2(base.cov68Pct),
    cov95Pct: round2(base.cov95Pct),
    cov95Ci95Pct: c95Boot.length ? [round2(quantile(c95Boot, loQ)), round2(quantile(c95Boot, hiQ))] : null,
    cov997Pct: round2(base.cov997Pct),
    meanD2Over3: base.meanD2Over3 !== null ? Number(base.meanD2Over3.toFixed(3)) : null,
  };
}
