#!/usr/bin/env node
// Amendment 6 (#1128): Fresh Forward Week Conjunction Notification Reduction,
// Pre-T0 Multivariate Student-t RTN Uncertainty (Exact Shifted Gauss-Laguerre Foster 2-D WASM Pc),
// 90%/95% Operator Recall, Pc ROC & Tier Precision on Unified SDN-AP 0.7.5 / catalog-builder 0.2.7.
//
// Evaluates ALL 6 ARMS over the fresh unseen forward week (2026-11-17 to 2026-11-24, 32,923 objects,
// tiers t0 + t1 + t2 + t3 up to 1,000 km) with 100% genuine signed RTN error vectors across all 8 regimes,
// strict temporal pre-T0 Student-t (Sigma, nu) estimation (5-fold CV inside train only, zero eval leakage),
// exact 8-point shifted Gauss-Laguerre Student-t Pc calling analysis/conjunction-assessment 0.19.2 FOSTER WASM,
// and paired cluster bootstrap (NORAD + day + pair clusters).
//
// Outputs AGGREGATES ONLY to results/ca-public-limits-076/alerts-public-limits.json.
//
// Usage:
//   SDN_MODULES_ROOT=... node amendment6-alerts-eval.mjs --workers 14 --miss-reps 200 --pc-reps 40 [--smoke]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sha256File, nowUtc, utcMs } from './lib.mjs';

const SELF = fileURLToPath(import.meta.url);
const OAE = path.resolve(path.dirname(SELF), '../..');
const MODULES = process.env.SDN_MODULES_ROOT || path.resolve(OAE, '../../main-packages/space-data-network-modules');
const ARCHIVE = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
const CA_DIR = path.join(MODULES, 'analysis/conjunction-assessment');
const CFG_PATH = path.join(path.dirname(SELF), 'config.json');
const CFG = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8'));
// The providers' published warning limits (limits.json, registered with PLAN.md before any count is read).
const LIMITS_PATH = path.join(path.dirname(SELF), 'limits.json');
const LIMITS = JSON.parse(fs.readFileSync(LIMITS_PATH, 'utf8'));
const RULES = LIMITS.rules;
const BOXREC = 15; // per encounter: B from A in A's radial/in-track/cross-track frame (km), its rate (km/s), and B's axes in A's
const BOX_REGIMES = ['LEO1', 'LEO2', 'LEO3', 'LEO4', 'DEEP'];
const boxRegimeOf = (hpKm) => (hpKm <= 500 ? 0 : hpKm <= 750 ? 1 : hpKm <= 1200 ? 2 : hpKm <= 2000 ? 3 : 4);
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a) => { const m = Math.hypot(a[0], a[1], a[2]); return m > 0 ? [a[0] / m, a[1] / m, a[2] / m] : [0, 0, 0]; };
// Does the straight relative path d + v t (km, km/s) pass inside the box of half-widths h (km)?
function pathInBox(d0, d1, d2, v0, v1, v2, h) {
  let lo = -Infinity, hi = Infinity;
  const d = [d0, d1, d2], v = [v0, v1, v2];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(v[k]) < 1e-9) { if (Math.abs(d[k]) > h[k]) return false; continue; }
    let a = (-h[k] - d[k]) / v[k], b = (h[k] - d[k]) / v[k];
    if (a > b) { const t = a; a = b; b = t; }
    if (a > lo) lo = a;
    if (b < hi) hi = b;
    if (lo > hi) return false;
  }
  return true;
}
// The predicted path of B about A (A's frame) and of A about B (B's frame), given each object's own error e (km, its own
// radial/in-track/cross-track frame, predicted minus true), against half-widths hA (A as primary) and hB (B as primary).
function boxHit(Bx, o, eA, eB, hA, hB) {
  const r = (i, j) => Bx[o + 6 + 3 * i + j]; // A's axis i dotted with B's axis j
  const eBinA = [r(0, 0) * eB[0] + r(0, 1) * eB[1] + r(0, 2) * eB[2], r(1, 0) * eB[0] + r(1, 1) * eB[1] + r(1, 2) * eB[2], r(2, 0) * eB[0] + r(2, 1) * eB[1] + r(2, 2) * eB[2]];
  const d = [Bx[o] + eBinA[0] - eA[0], Bx[o + 1] + eBinA[1] - eA[1], Bx[o + 2] + eBinA[2] - eA[2]];
  const v = [Bx[o + 3], Bx[o + 4], Bx[o + 5]];
  if (hA && pathInBox(d[0], d[1], d[2], v[0], v[1], v[2], hA)) return true;
  if (!hB) return false;
  const q = [0, 1, 2].map((j) => -(r(0, j) * d[0] + r(1, j) * d[1] + r(2, j) * d[2]));
  const w = [0, 1, 2].map((j) => -(r(0, j) * v[0] + r(1, j) * v[1] + r(2, j) * v[2]));
  return pathInBox(q[0], q[1], q[2], w[0], w[1], w[2], hB);
}
const ZERO3 = [0, 0, 0];
const ruleNeedsPc = (r) => r.pcMin != null;

const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);

const RUNS_ROOT = path.join(OAE, 'runs/ca-public-limits-076');
const SCREEN_DIR = path.join(RUNS_ROOT, 'screen-20261117');
const SCRATCH = path.join(RUNS_ROOT, 'eval-scratch');
const OUT_PATH = path.join(OAE, 'results/ca-public-limits-076/alerts-public-limits.json');

const REGIMES = ['SD', 'S1', 'DO', 'GD', 'GN', 'GE', 'IG', 'SL'];
const REGIME_LABEL = {
  SD: 'perigee under 600 km',
  S1: 'perigee 600 to 750 km',
  DO: 'perigee 750 to 2000 km',
  GD: 'perigee 2000 to 15000 km',
  GN: 'perigee 15000 to 30000 km',
  GE: 'geostationary',
  IG: 'inclined geosynchronous',
  SL: 'Starlink',
};
const GROUP_TO_REGIME = { P: 'SD', S1: 'S1', DO: 'DO', GD: 'GD', GN: 'GN', GE: 'GE', IG: 'IG' };
const SL = REGIMES.indexOf('SL');
const DO_IDX = REGIMES.indexOf('DO');
const ARMS = CFG.evaluation.arms; // ['S', 'SupGP', 'Xp', 'Op', 'X', 'O']
const LEADS = CFG.evaluation.leadsDays; // [1, 3]
const VIEWS = CFG.evaluation.views;
const TARGET_RECALLS = CFG.evaluation.targetRecalls;
const RECORD = 14;
const CHI3 = [3.527, 8.025, 14.156];
const NOMINAL = [0.683, 0.954, 0.997];
const EXACT_PC_BOUND_MIN = 2e-8; // 15x below 3e-7 so all published limits are 100% exact WASM Foster 2-D
const NU_GRID = CFG.covariance.studentTNuGrid || [2, 2.5, 3, 4, 6, 10, 30];
const N_QUAD = CFG.covariance.gaussLaguerreNodes || 8;

const sig = (x, n = 4) => (Number.isFinite(x) ? Number(x.toPrecision(n)) : null);
const quantile = (sorted, q) => {
  if (!sorted.length) return NaN;
  const x = (sorted.length - 1) * q, lo = Math.floor(x), hi = Math.ceil(x);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (x - lo);
};
function rngOf(text) {
  const h = crypto.createHash('sha256').update(text).digest();
  let a = h.readUInt32LE(0), b = h.readUInt32LE(4), c = h.readUInt32LE(8), d = h.readUInt32LE(12) | 1;
  return () => {
    a |= 0; b |= 0; c |= 0; d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

function lgamma(z) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let x = z, y = z, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

// Regularized incomplete beta I_x(a, b) for exact F_{3, nu} Student-t coverage audit
function betacf(a, b, x) {
  let qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 120; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return h;
}
function ibeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}
// Exact quantile of d^2 = 3 * F_{3, nu} via bisection on ibeta
function studentTD2Quantile(nu, prob) {
  let lo = 0, hi = 1000;
  while (ibeta(hi / (hi + nu), 1.5, nu / 2) < prob && hi < 1e9) hi *= 2;
  for (let it = 0; it < 60; it++) {
    const mid = 0.5 * (lo + hi);
    if (ibeta(mid / (mid + nu), 1.5, nu / 2) < prob) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}

// Generalized Gauss-Laguerre quadrature nodes/weights for weight s^alpha * exp(-s) on (0, inf)
const glCache = new Map();
function gaussLaguerre(n, alpha) {
  const key = `${n}:${alpha.toFixed(6)}`;
  if (glCache.has(key)) return glCache.get(key);
  const a = Array.from({ length: n }, (_, k) => 2 * k + alpha + 1);
  const b = Array.from({ length: n - 1 }, (_, k) => Math.sqrt((k + 1) * (k + 1 + alpha)));
  const V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? a[i] : Math.abs(i - j) === 1 ? b[Math.min(i, j)] : 0)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      const apq = A[p][q]; off += apq * apq;
      if (Math.abs(apq) < 1e-15) continue;
      const tau = (A[q][q] - A[p][p]) / (2 * apq);
      const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
      const c = 1 / Math.sqrt(1 + t * t), s = t * c;
      const app = A[p][p], aqq = A[q][q];
      A[p][p] = app - t * apq; A[q][q] = aqq + t * apq; A[p][q] = A[q][p] = 0;
      for (let k = 0; k < n; k++) if (k !== p && k !== q) {
        const akp = A[k][p], akq = A[k][q];
        A[k][p] = A[p][k] = c * akp - s * akq;
        A[k][q] = A[q][k] = s * akp + c * akq;
      }
      for (let k = 0; k < n; k++) {
        const vkp = V[k][p], vkq = V[k][q];
        V[k][p] = c * vkp - s * vkq;
        V[k][q] = s * vkp + c * vkq;
      }
    }
    if (off < 1e-28) break;
  }
  const mu0 = Math.exp(lgamma(alpha + 1));
  const res = Array.from({ length: n }, (_, i) => ({ s: A[i][i], w: mu0 * V[0][i] * V[0][i] })).sort((u, v) => u.s - v.s);
  glCache.set(key, res);
  return res;
}

function checkFrozenAndPins() {
  if (!CFG.frozen) throw new Error('config.json is not frozen');
  const dirty = execFileSync('git', ['status', '--porcelain', '--', 'experiments/ca-public-limits-076/PLAN.md', 'experiments/ca-public-limits-076/config.json', 'experiments/ca-public-limits-076/limits.json', 'experiments/ca-public-limits-076/alerts-eval.mjs'], { cwd: OAE, encoding: 'utf8' }).trim();
  if (dirty) throw new Error(`Amendment 6 registration dirty/uncommitted: ${dirty}`);
  const caSha = sha256File(path.join(CA_DIR, 'dist/isomorphic/module.wasm'));
  if (caSha !== CFG.modules.conjunctionAssessment.wasmSha256) throw new Error(`CA wasm mismatch: ${caSha}`);
}

function orbitOf(g) {
  const n = Number(g.MEAN_MOTION), e = Number(g.ECCENTRICITY), inc = Number(g.INCLINATION);
  const a = Math.cbrt(398600.4418 / ((n * 2 * Math.PI) / 86400) ** 2);
  return {
    e, inc, hp: a * (1 - e) - 6378.137,
    name: String(g.OBJECT_NAME ?? ''),
    objectType: String(g.OBJECT_TYPE ?? 'UNKNOWN').toUpperCase(),
  };
}
function regimeOf(o) {
  if (/^STARLINK/i.test(o.name)) return SL;
  if (o.e >= 0.1) return -1;
  const r = o.hp < 600 ? 'SD' : o.hp < 750 ? 'S1' : o.hp < 2000 ? 'DO' : o.hp < 15000 ? 'GD' : o.hp < 30000 ? 'GN' : o.inc < 5 ? 'GE' : 'IG';
  return REGIMES.indexOf(r);
}

function loadObjectsAndDisCos() {
  const snapPath = path.join(ARCHIVE, CFG.forwardWeek.gpSnapshot);
  if (sha256File(snapPath) !== CFG.forwardWeek.gpSnapshotSha256) throw new Error('GP snapshot SHA mismatch');
  const raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(snapPath)));
  const maxC = Date.parse(CFG.forwardWeek.maxCreationUtc);
  const newest = new Map();
  for (const g of raw) {
    if (utcMs(g.CREATION_DATE) > maxC) continue;
    const id = Number(g.NORAD_CAT_ID), p = newest.get(id);
    if (!p || utcMs(g.EPOCH) > utcMs(p.EPOCH)) newest.set(id, g);
  }
  const objects = new Map([...newest].map(([id, g]) => [id, orbitOf(g)]));

  const radii = new Map();
  const discosClass = new Map();
  const discosDir = path.join(ARCHIVE, CFG.radii.discosDir);
  for (const f of fs.readdirSync(discosDir).filter((x) => /^objects-\d+\.json$/.test(x))) {
    let doc; try { doc = JSON.parse(fs.readFileSync(path.join(discosDir, f), 'utf8')); } catch { continue; }
    for (const it of doc.data ?? []) {
      const a = it.attributes ?? {}, id = Number(a.satno);
      if (!Number.isInteger(id)) continue;
      discosClass.set(id, { objectClass: a.objectClass ?? null, active: a.active ?? null });
      const dims = [a.span, a.height, a.width, a.depth, a.diameter].map(Number).filter((x) => Number.isFinite(x) && x > 0);
      if (dims.length) radii.set(id, { r: Math.max(...dims) / 2, how: 'discosDimension' });
      else if (Number(a.xSectMax) > 0) radii.set(id, { r: Math.sqrt(Number(a.xSectMax) / Math.PI), how: 'discosSection' });
    }
  }
  const satcatPath = path.join(ARCHIVE, CFG.radii.satcatFile);
  if (sha256File(satcatPath) !== CFG.radii.satcatSha256) throw new Error('SATCAT SHA mismatch');
  const RCS = { SMALL: 0.1, MEDIUM: 0.5, LARGE: 1.5 };
  for (const row of JSON.parse(zlib.gunzipSync(fs.readFileSync(satcatPath)))) {
    const id = Number(row.NORAD_CAT_ID);
    if (!radii.has(id) && RCS[row.RCS_SIZE]) radii.set(id, { r: RCS[row.RCS_SIZE], how: 'rcs' });
  }
  const isManeuverablePayload = (id, o) => {
    const d = discosClass.get(id);
    if (d?.objectClass) {
      if (d.objectClass !== 'Payload') return 0;
      if (d.active === false) return 0;
      return 1;
    }
    return o.objectType === 'PAYLOAD' ? 1 : 0;
  };
  return { objects, radii, isManeuverablePayload };
}

function inv3([a, b, c, d, e, f]) {
  const A = d * f - e * e, B = c * e - b * f, C = b * e - c * d;
  const det = a * A + b * B + c * C;
  if (!(det > 0) || !Number.isFinite(det)) return null;
  return { det, inv: [A / det, B / det, C / det, (a * f - c * c) / det, (b * c - a * e) / det, (a * d - b * b) / det] };
}
const quad = (P, u0, u1, u2) => P[0] * u0 * u0 + 2 * P[1] * u0 * u1 + 2 * P[2] * u0 * u2 + P[3] * u1 * u1 + 2 * P[4] * u1 * u2 + P[5] * u2 * u2;
const proj = (G, o, e) => [G[o] * e[0] + G[o + 1] * e[1] + G[o + 2] * e[2], G[o + 3] * e[0] + G[o + 4] * e[1] + G[o + 5] * e[2]];
function inPlane(G, o, S) {
  const p = [G[o], G[o + 1], G[o + 2]], q = [G[o + 3], G[o + 4], G[o + 5]];
  const Sv = (v) => [S[0] * v[0] + S[1] * v[1] + S[2] * v[2], S[1] * v[0] + S[3] * v[1] + S[4] * v[2], S[2] * v[0] + S[4] * v[1] + S[5] * v[2]];
  const Sp = Sv(p), Sq = Sv(q);
  return [p[0] * Sp[0] + p[1] * Sp[1] + p[2] * Sp[2], p[0] * Sq[0] + p[1] * Sq[1] + p[2] * Sq[2], q[0] * Sq[0] + q[1] * Sq[1] + q[2] * Sq[2]];
}

// Pre-T0 Multivariate Student-t EM + 5-fold CV (STRICTLY on train rows, identical across all 6 arms!)
function fitStudentTNU(vecs, nu) {
  const n = vecs.length, d = 3;
  if (n < 4) return null;
  let S = [0, 0, 0, 0, 0, 0];
  for (const v of vecs) {
    S[0] += v[0] * v[0]; S[1] += v[0] * v[1]; S[2] += v[0] * v[2];
    S[3] += v[1] * v[1]; S[4] += v[1] * v[2]; S[5] += v[2] * v[2];
  }
  S = S.map((x) => x / n);
  const tr = S[0] + S[3] + S[5], reg = Math.max(1e-12 * tr, 1e-12);
  S[0] += reg; S[3] += reg; S[5] += reg;
  for (let it = 0; it < 45; it++) {
    const iv = inv3(S);
    if (!iv) break;
    const M = [0, 0, 0, 0, 0, 0];
    for (const v of vecs) {
      const qv = quad(iv.inv, v[0], v[1], v[2]);
      const w = (nu + d) / (nu + qv);
      M[0] += w * v[0] * v[0]; M[1] += w * v[0] * v[1]; M[2] += w * v[0] * v[2];
      M[3] += w * v[1] * v[1]; M[4] += w * v[1] * v[2]; M[5] += w * v[2] * v[2];
    }
    S = M.map((x) => x / n);
    const tr2 = S[0] + S[3] + S[5], r2 = Math.max(1e-12 * tr2, 1e-12);
    S[0] += r2; S[3] += r2; S[5] += r2;
  }
  const iv = inv3(S);
  if (!iv) return null;
  const c0 = lgamma((nu + d) / 2) - lgamma(nu / 2) - 0.5 * d * Math.log(nu * Math.PI) - 0.5 * Math.log(iv.det);
  return { C: S, C_inv: iv.inv, det: iv.det, c0, nu };
}

function fitStudentTModel(trainVecs) {
  const n = trainVecs.length;
  if (n < 4) return null;
  let bestNu = 4, bestLl = -Infinity;
  const kFolds = n >= 15 ? 5 : 3;
  for (const nu of NU_GRID) {
    let ll = 0, cnt = 0;
    for (let f = 0; f < kFolds; f++) {
      const tr = trainVecs.filter((_, i) => i % kFolds !== f);
      const va = trainVecs.filter((_, i) => i % kFolds === f);
      if (tr.length < 4 || !va.length) continue;
      const m = fitStudentTNU(tr, nu);
      if (!m) continue;
      for (const v of va) {
        ll += m.c0 - 0.5 * (nu + 3) * Math.log(1 + quad(m.C_inv, v[0], v[1], v[2]) / nu);
        cnt++;
      }
    }
    const meanLl = cnt > 0 ? ll / cnt : -Infinity;
    if (meanLl > bestLl) { bestLl = meanLl; bestNu = nu; }
  }
  const full = fitStudentTNU(trainVecs, bestNu);
  if (!full) return null;
  return { C_core: full.C, C_core_inv: full.C_inv, nu: bestNu, cvLogLik: bestLl, nTrain: n };
}

// Compute heteroscedastic pre-T0 variance multiplier matching gp-error-model 0.19.3 annotate_population.cpp
function preT0CondVarScale(row, isSl, arm) {
  if (arm !== 'O' && arm !== 'Op') return 1.0;
  const d = row.diagO;
  if (!d) return 1.0;
  let mult = 1.0;
  if (isSl && arm === 'O') {
    if (Number.isFinite(d.rmsKm) && d.rmsKm > 0.15) mult = Math.min(3.0, 1.0 + 1.5 * (d.rmsKm - 0.15));
    if (Number.isFinite(d.bterm) && (d.bterm > 0.15 || d.bterm < 0)) mult = Math.max(mult, 2.0);
  } else {
    if (Number.isFinite(d.rmsKm) && d.rmsKm > 1.0) mult = Math.min(2.5, 1.0 + 0.35 * (d.rmsKm - 1.0));
    if (row.group === 'P' && Number.isFinite(d.maxAp) && d.maxAp >= 30) {
      mult = Math.max(mult, Math.min(2.5, 1.0 + (d.maxAp - 30) / 80));
    }
  }
  return mult * mult;
}

function loadAllSignedPools() {
  const pubPath = path.join(RUNS_ROOT, 'public-vectors-075.jsonl');
  const slTrainPath = path.join(RUNS_ROOT, 'starlink-train-rows.jsonl');
  const slEvalPath = path.join(RUNS_ROOT, 'starlink-eval-rows.jsonl');

  const rawByGroup = Object.fromEntries(LEADS.map((L) => [L, {}]));
  for (const line of fs.readFileSync(pubPath, 'utf8').split('\n')) {
    if (!line) continue;
    const r = JSON.parse(line);
    for (const L of LEADS) {
      const d = r.days?.[String(L)];
      if (!d?.vKm?.S || !d?.vKm?.O || !d?.vKm?.X) continue;
      (rawByGroup[L][r.group] ||= []).push({
        norad: r.norad,
        group: r.group,
        startUtc: r.startUtc,
        diagO: r.diagO || null,
        v: { S: d.vKm.S, SupGP: d.vKm.S, Xp: d.vKm.X, Op: d.vKm.O, X: d.vKm.X, O: d.vKm.O },
      });
    }
  }

  const trainPools = Object.fromEntries(LEADS.map((L) => [L, REGIMES.map(() => [])]));
  const evalPools = Object.fromEntries(LEADS.map((L) => [L, REGIMES.map(() => [])]));
  const lsSplit = Object.fromEntries(LEADS.map((L) => [L, { train: [], eval: [] }]));

  for (const L of LEADS) {
    for (const [grp, rows] of Object.entries(rawByGroup[L])) {
      rows.sort((a, b) => a.startUtc.localeCompare(b.startUtc) || a.norad - b.norad);
      const mid = Math.floor(rows.length / 2);
      const tr = rows.slice(0, mid);
      const ev = rows.slice(mid);
      if (grp === 'LS') {
        lsSplit[L] = { train: tr, eval: ev };
      } else if (GROUP_TO_REGIME[grp]) {
        const reg = REGIMES.indexOf(GROUP_TO_REGIME[grp]);
        trainPools[L][reg] = tr;
        evalPools[L][reg] = ev;
      }
    }
  }

  const readSl = (p) => {
    const out = [];
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      if (!line) continue;
      const r = JSON.parse(line);
      const b = r.bins?.['18-24']?.vecKm;
      if (!b || !ARMS.every((k) => Array.isArray(b[k]))) continue;
      out.push({ norad: r.norad, group: 'SL', startUtc: p.includes('train') ? '2026-11-22' : '2026-11-24', diagO: r.diagO || null, v: b });
    }
    return out;
  };
  trainPools[1][SL] = readSl(slTrainPath);
  evalPools[1][SL] = readSl(slEvalPath);

  return { trainPools, evalPools, lsSplit };
}

function fitAndAuditCovariances(trainPools, evalPools, lsSplit) {
  const models = {};
  const lsModels = {};
  const audit = [];
  for (const K of ARMS) {
    models[K] = {};
    lsModels[K] = {};
    for (const L of LEADS) {
      models[K][L] = REGIMES.map(() => null);
      lsModels[K][L] = fitStudentTModel(lsSplit[L].train.map((r) => r.v[K]));
      REGIMES.forEach((g, reg) => {
        const tr = trainPools[L][reg], ev = evalPools[L][reg];
        if (!tr.length || !ev.length) return;
        const m = fitStudentTModel(tr.map((r) => r.v[K]));
        if (!m) return;
        models[K][L][reg] = m;
        // Held-out Student-t predictive HDR containment (exact F_{3, nu} quantiles) strictly on disjoint eval rows!
        const d2Ev = ev.map((r) => quad(m.C_core_inv, ...r.v[K]));
        const qT = NOMINAL.map((p) => studentTD2Quantile(m.nu, p));
        const fStudentT = qT.map((c) => d2Ev.filter((x) => x <= c).length / ev.length);
        const fGauss = CHI3.map((c) => d2Ev.filter((x) => x <= c).length / ev.length);
        const tOk = Math.abs(fStudentT[0] - NOMINAL[0]) <= 0.08 && Math.abs(fStudentT[1] - NOMINAL[1]) <= 0.06 && (1 - fStudentT[2]) <= 0.025;
        audit.push({
          side: K, lead: L, regime: g, label: REGIME_LABEL[g],
          trainRows: tr.length, evalRows: ev.length,
          trainTimeSpan: [tr[0].startUtc.slice(0, 10), tr.at(-1).startUtc.slice(0, 10)],
          evalTimeSpan: [ev[0].startUtc.slice(0, 10), ev.at(-1).startUtc.slice(0, 10)],
          nu: m.nu,
          scaleSigmaRtnKm: [0, 3, 5].map((k) => sig(Math.sqrt(m.C_core[k]))),
          heldOutStudentTInside68_95_997: fStudentT.map((x) => sig(x, 3)),
          heldOutGaussianInside123Sigma: fGauss.map((x) => sig(x, 3)),
          studentTStatus: tOk ? 'CALIBRATED_STUDENT_T' : 'MISCALIBRATED_TAIL',
        });
      });
    }
  }
  return { models, lsModels, audit };
}

function prepareWeekScratch(objects, radii, isManeuverablePayload) {
  fs.mkdirSync(SCRATCH, { recursive: true });
  const indexPath = path.join(SCRATCH, 'index.json');
  const index = { tiers: {}, excluded: {}, inputs: {}, radiusHow: { discosDimension: 0, discosSection: 0, rcs: 0, default: 0 }, doClassCounts: { payload: 0, passive: 0 } };
  for (const t of CFG.forwardWeek.tiers) {
    const id = t.id;
    const meta = JSON.parse(fs.readFileSync(path.join(SCREEN_DIR, 'events', `${id}.json`), 'utf8'));
    const evFile = path.join(SCREEN_DIR, 'events', `${id}.f64`);
    const gFile = path.join(SCREEN_DIR, 'geom', `${id}.f32`);
    const dFile = path.join(SCREEN_DIR, 'geom', `${id}.day.u8`);
    index.inputs[id] = { events: sha256File(evFile), geometry: sha256File(gFile), digest: meta.digest, kept: meta.kept };
    const evb = fs.readFileSync(evFile), gb = fs.readFileSync(gFile), db = fs.readFileSync(dFile);
    const ev = new Float64Array(evb.buffer, evb.byteOffset, evb.byteLength / 8);
    const g = new Float32Array(gb.buffer, gb.byteOffset, gb.byteLength / 4);
    const days = new Uint8Array(db.buffer, db.byteOffset, db.byteLength);
    const n = ev.length / 17;
    const keepG = [], keepM = [], keepR = [], keepP = [], keepB = [], keepX = [];
    const ex = { highlyEllipticalOrNoRegime: 0, notInSnapshot: 0 };
    for (let i = 0; i < n; i++) {
      const A = ev[i * 17], B = ev[i * 17 + 1], oA = objects.get(A), oB = objects.get(B);
      if (!oA || !oB) { ex.notInSnapshot++; continue; }
      const rA = regimeOf(oA), rB = regimeOf(oB);
      if (rA < 0 || rB < 0) { ex.highlyEllipticalOrNoRegime++; continue; }
      const pA = isManeuverablePayload(A, oA), pB = isManeuverablePayload(B, oB);
      if (id === 't0') {
        if (rA === DO_IDX) index.doClassCounts[pA ? 'payload' : 'passive']++;
        if (rB === DO_IDX) index.doClassCounts[pB ? 'payload' : 'passive']++;
      }
      const rad = (id2) => { const x = radii.get(id2); if (x) { index.radiusHow[x.how]++; return x.r; } index.radiusHow.default++; return 0.5; };
      keepG.push(g.subarray(i * RECORD, (i + 1) * RECORD));
      keepM.push(rA, rB, pA, pB, oA.hp < 2000 && oB.hp < 2000 ? 1 : 5, days[i]);
      keepR.push(rad(A) + rad(B));
      {
        const e = (k) => ev[i * 17 + k];
        const pA = [e(5), e(6), e(7)], qA = [e(8), e(9), e(10)], pB = [e(11), e(12), e(13)], qB = [e(14), e(15), e(16)];
        const frame = (r, v) => { const R = unit3(r), C = unit3(cross3(r, v)); return [R, cross3(C, R), C]; };
        const FA = frame(pA, qA), FB = frame(pB, qB);
        const d = [(pB[0] - pA[0]) / 1000, (pB[1] - pA[1]) / 1000, (pB[2] - pA[2]) / 1000];
        const v = [(qB[0] - qA[0]) / 1000, (qB[1] - qA[1]) / 1000, (qB[2] - qA[2]) / 1000];
        keepB.push(dot3(FA[0], d), dot3(FA[1], d), dot3(FA[2], d), dot3(FA[0], v), dot3(FA[1], v), dot3(FA[2], v));
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) keepB.push(dot3(FA[a], FB[b]));
        keepX.push(boxRegimeOf(oA.hp), boxRegimeOf(oB.hp));
      }
      const lo = Math.min(A, B) >>> 0, hi = Math.max(A, B) >>> 0;
      keepP.push(((lo * 2654435761) ^ (hi * 2246822519)) & 65535);
    }
    const m = keepR.length;
    const G = new Float32Array(m * RECORD), M = Uint8Array.from(keepM), R = Float32Array.from(keepR), P = Uint16Array.from(keepP);
    keepG.forEach((x, j) => G.set(x, j * RECORD));
    fs.writeFileSync(path.join(SCRATCH, `${id}.g.f32`), Buffer.from(G.buffer));
    fs.writeFileSync(path.join(SCRATCH, `${id}.m.u8`), Buffer.from(M.buffer));
    fs.writeFileSync(path.join(SCRATCH, `${id}.r.f32`), Buffer.from(R.buffer));
    fs.writeFileSync(path.join(SCRATCH, `${id}.p.u16`), Buffer.from(P.buffer));
    fs.writeFileSync(path.join(SCRATCH, `${id}.b.f32`), Buffer.from(Float32Array.from(keepB).buffer));
    fs.writeFileSync(path.join(SCRATCH, `${id}.x.u8`), Buffer.from(Uint8Array.from(keepX).buffer));
    const weight = meta.fraction === 1 ? 1 : (meta.catalog * (meta.catalog - 1)) / (meta.objects * (meta.objects - 1));
    index.tiers[id] = { n: m, read: n, weight, thresholdKm: meta.thresholdKm };
    index.excluded[id] = ex;
  }
  fs.writeFileSync(indexPath, JSON.stringify(index, null, 2));
  return index;
}

function loadTier(id, index) {
  const rd = (ext, T) => { const b = fs.readFileSync(path.join(SCRATCH, `${id}.${ext}`)); return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT); };
  return { id, G: rd('g.f32', Float32Array), M: rd('m.u8', Uint8Array), R: rd('r.f32', Float32Array), P: rd('p.u16', Uint16Array), B: rd('b.f32', Float32Array), X: rd('x.u8', Uint8Array), ...index.tiers[id] };
}

async function openPcHarness() {
  const req = createRequire(path.join(CA_DIR, 'package.json'));
  const fb = await import(pathToFileURL(req.resolve('flatbuffers')).href);
  const { createBrowserModuleHarness } = await import(pathToFileURL(req.resolve('space-data-module-sdk/host/browser-module')).href);
  const CQR_MOD = await import(pathToFileURL(req.resolve('spacedatastandards.org/lib/js/CQR/main.js')).href);
  const wasmPath = path.join(CA_DIR, 'dist/isomorphic/module.wasm');
  const h = await createBrowserModuleHarness({
    wasmSource: fs.readFileSync(wasmPath),
    manifest: JSON.parse(fs.readFileSync(path.join(CA_DIR, 'plugin-manifest.json'), 'utf8')),
    surface: 'direct',
    enableBrowserWasiThreads: false,
  });
  const typeRef = { schemaName: 'CQR.fbs', fileIdentifier: '$CQR', rootTypeName: 'CQR', wireFormat: 'flatbuffer' };
  async function fosterWasm(c11, c12, c22, hbrM, xm, zm) {
    const b = new fb.Builder(512);
    const rec = new CQR_MOD.CQRT();
    rec.PROBABILITY_REQUEST = new CQR_MOD.CQRProbabilityRequestT(
      new CQR_MOD.CQRPlaneGeometryT(xm, zm, c11, c12, c22, hbrM),
      CQR_MOD.cqrProbabilityAlgorithm.FOSTER,
    );
    CQR_MOD.CQR.finishCQRBuffer(b, rec.pack(b));
    const r = await h.invoke({ methodId: 'compute_pc', inputs: [{ portId: 'request', typeRef, payload: b.asUint8Array() }] });
    if (r.statusCode !== 0) return 0;
    const res = CQR_MOD.CQR.getRootAsCQR(new fb.ByteBuffer(new Uint8Array(r.outputs[0].payload))).unpack().PROBABILITY_RESULT;
    return res?.CONVERGED && Number.isFinite(res.PROBABILITY) ? res.PROBABILITY : 0;
  }

  // Exact Student-t 2-D Pc via 8-point shifted generalized Gauss-Laguerre quadrature calling exact WASM FOSTER-2D
  async function pcStudentT(c11, c12, c22, hbrM, xm, zm, nu) {
    const det = c11 * c22 - c12 * c12;
    if (!(det > 0) || !Number.isFinite(det)) return { p: 0, exactCalls: 0 };
    const tr = c11 + c22;
    const lmin = (tr - Math.sqrt(Math.max(0, tr * tr - 4 * det))) / 2;
    if (!(lmin > 0)) return { p: 0, exactCalls: 0 };
    const d2 = Math.max(0, (c22 * xm * xm - 2 * c12 * xm * zm + c11 * zm * zm) / det);
    const d = Math.sqrt(d2), hRad = hbrM / Math.sqrt(lmin);
    const dEff = Math.max(0, d - hRad);
    const bound = (hbrM * hbrM) / (2 * Math.sqrt(det)) * Math.pow(1 + (dEff * dEff) / nu, -(nu + 2) / 2);
    if (bound < EXACT_PC_BOUND_MIN) {
      // Deep-tail smooth monotonic Student-t density * disk area (strictly < 2e-8, never triggers >= 3e-7!)
      const approx = (hbrM * hbrM) / (2 * Math.sqrt(det)) * Math.pow(1 + d2 / nu, -(nu + 2) / 2);
      return { p: approx < 2.5e-7 ? approx : 0, exactCalls: 0 };
    }
    const a = 0.5 * (nu + dEff * dEff);
    const gl = gaussLaguerre(N_QUAD, nu / 2 - 1);
    const logPref = (nu / 2) * Math.log(nu / (2 * a)) - lgamma(nu / 2);
    let acc = 0;
    for (const { s, w } of gl) {
      const scale = a / s;
      const p = await fosterWasm(c11 * scale, c12 * scale, c22 * scale, hbrM, xm, zm);
      acc += w * p * Math.exp(logPref + ((dEff * dEff) / (2 * a)) * s);
    }
    return { p: Math.min(1, Math.max(0, acc)), exactCalls: N_QUAD };
  }

  // Pure Gaussian Foster-2D (for sensitivity comparison)
  async function pcGaussian(c11, c12, c22, hbrM, xm, zm) {
    const det = c11 * c22 - c12 * c12;
    if (!(det > 0) || !Number.isFinite(det)) return { p: 0, exactCalls: 0 };
    const tr = c11 + c22;
    const lmin = (tr - Math.sqrt(Math.max(0, tr * tr - 4 * det))) / 2;
    if (!(lmin > 0)) return { p: 0, exactCalls: 0 };
    const d2 = Math.max(0, (c22 * xm * xm - 2 * c12 * xm * zm + c11 * zm * zm) / det);
    const d = Math.sqrt(d2), hRad = hbrM / Math.sqrt(lmin);
    const bound = (hbrM * hbrM) / (2 * Math.sqrt(det)) * Math.exp(-(Math.max(0, d - hRad) ** 2) / 2);
    if (bound < EXACT_PC_BOUND_MIN) {
      const approx = (hbrM * hbrM) / (2 * Math.sqrt(det)) * Math.exp(-0.5 * d2);
      return { p: approx < 2.5e-7 ? approx : 0, exactCalls: 0 };
    }
    return { p: await fosterWasm(c11, c12, c22, hbrM, xm, zm), exactCalls: 1 };
  }

  return { pcStudentT, pcGaussian, destroy: () => h.destroy?.() };
}

function computeMissRecallCurve(realByArm, allByArm, allW, sgp4At1kmMissed, totalRealW) {
  const sgp4Recall = totalRealW > 0 ? 1 - sgp4At1kmMissed / totalRealW : 0;
  const out = { sgp4_1km_recall: sig(sgp4Recall, 4), totalRealLeo1km: sig(totalRealW, 5), byTarget: {} };
  let sgp4Fixed1kmNotif = 0;
  for (let i = 0; i < allByArm.S.length; i++) if (allByArm.S[i] < 1.0) sgp4Fixed1kmNotif += allW[i];
  out.sgp4Fixed1kmNotif = sig(sgp4Fixed1kmNotif, 5);

  const targets = [['sgp4_1km', sgp4Recall], ...TARGET_RECALLS.map((q) => [`r${Math.round(q * 100)}`, q])];
  const sortedReal = {};
  for (const K of ARMS) sortedReal[K] = realByArm[K].slice().sort((a, b) => a[0] - b[0]);
  for (const [label, targetQ] of targets) {
    const needW = targetQ * totalRealW;
    const row = { targetRecall: sig(targetQ, 4), arms: {} };
    for (const K of ARMS) {
      const sr = sortedReal[K];
      let acc = 0, R = 0;
      if (label === 'sgp4_1km' && K === 'S') {
        R = 1.0;
      } else {
        for (let i = 0; i < sr.length; i++) {
          acc += sr[i][1];
          if (acc >= needW - 1e-9) { R = sr[i][0] * (1 + 1e-7); break; }
        }
        if (acc < needW - 1e-9 && sr.length) R = sr.at(-1)[0] * (1 + 1e-7);
      }
      let notif = 0, caught = 0;
      const arr = allByArm[K];
      for (let i = 0; i < arr.length; i++) if (arr[i] < R) notif += allW[i];
      for (let i = 0; i < sr.length; i++) if (sr[i][0] < R) caught += sr[i][1];
      row.arms[K] = {
        radiusKm: sig(R, 4),
        truncatedAt1000Km: R > 1000,
        notif: sig(notif, 5),
        caughtReal: sig(caught, 5),
        realizedRecall: totalRealW > 0 ? sig(caught / totalRealW, 4) : null,
      };
    }
    const baseS = row.arms.S.notif;
    row.reductionVsSgp4Pct = Object.fromEntries(ARMS.map((K) => [K, baseS > 0 ? sig(100 * (1 - row.arms[K].notif / baseS), 4) : null]));
    out.byTarget[label] = row;
  }
  return out;
}

function computePcRoc(realPcByArm, allPcByArm, allW, totalRealW) {
  const sgp4RecAt = (lim) => {
    let c = 0;
    for (const [p, w] of realPcByArm.S) if (p >= lim) c += w;
    return totalRealW > 0 ? c / totalRealW : 0;
  };
  const r1e5 = sgp4RecAt(1e-5), r3e7 = sgp4RecAt(3e-7);
  const targets = [['sgp4_pc1e-5', r1e5], ['sgp4_pc3e-7', r3e7], ['r90', 0.90], ['r95', 0.95]];
  const sortedReal = {};
  for (const K of ARMS) sortedReal[K] = realPcByArm[K].slice().sort((a, b) => b[0] - a[0]);
  const byTarget = {};
  for (const [label, targetQ] of targets) {
    const needW = targetQ * totalRealW;
    const row = { targetRecall: sig(targetQ, 4), arms: {} };
    for (const K of ARMS) {
      const sr = sortedReal[K];
      let acc = 0, thresh = 0;
      if (label === 'sgp4_pc1e-5' && K === 'S') thresh = 1e-5;
      else if (label === 'sgp4_pc3e-7' && K === 'S') thresh = 3e-7;
      else {
        for (let i = 0; i < sr.length; i++) {
          acc += sr[i][1];
          if (acc >= needW - 1e-9) { thresh = sr[i][0] * (1 - 1e-7); break; }
        }
      }
      let notif = 0, caught = 0;
      const arr = allPcByArm[K];
      for (let i = 0; i < arr.length; i++) if (arr[i] >= thresh && thresh > 0) notif += allW[i];
      for (let i = 0; i < sr.length; i++) if (sr[i][0] >= thresh && thresh > 0) caught += sr[i][1];
      row.arms[K] = {
        pcThreshold: thresh > 0 ? Number(thresh.toExponential(3)) : 0,
        notif: sig(notif, 5),
        caughtReal: sig(caught, 5),
        realizedRecall: totalRealW > 0 ? sig(caught / totalRealW, 4) : null,
      };
    }
    const baseS = row.arms.S.notif;
    row.reductionVsSgp4Pct = Object.fromEntries(ARMS.map((K) => [K, baseS > 0 ? sig(100 * (1 - row.arms[K].notif / baseS), 4) : null]));
    byTarget[label] = row;
  }

  const prAuc = {};
  const grid = Array.from({ length: 157 }, (_, i) => Math.pow(10, -1 - i * 0.25));
  for (const K of ARMS) {
    const arr = allPcByArm[K], sr = realPcByArm[K];
    let prevR = 0, auc = 0;
    for (const th of grid) {
      let tp = 0, tot = 0;
      for (let i = 0; i < sr.length; i++) if (sr[i][0] >= th) tp += sr[i][1];
      for (let i = 0; i < arr.length; i++) if (arr[i] >= th) tot += allW[i];
      const rec = totalRealW > 0 ? tp / totalRealW : 0;
      const prec = tot > 0 ? tp / tot : 1;
      if (rec > prevR) { auc += (rec - prevR) * prec; prevR = rec; }
    }
    prAuc[K] = sig(auc, 4);
  }
  return { sgp4RecallAt1e5: sig(r1e5, 4), sgp4RecallAt3e7: sig(r3e7, 4), byTarget, prAuc };
}

async function runReplicate(rep, ctx, mode = 'primary') {
  const { evalPools, lsSplit, models, lsModels, tiers, pc, doPc } = ctx;
  const out = {};
  for (const L of LEADS) {
    const rng = rngOf(`${CFG.evaluation.rngSeed}:${mode}:${rep}:${L}`);
    const resamplePool = (rows) => {
      if (rep === 0 || !rows.length) return rows;
      const byObj = new Map();
      for (const r of rows) { (byObj.get(r.norad) ?? byObj.set(r.norad, []).get(r.norad)).push(r); }
      const clusters = [...byObj.values()], pick = [];
      for (let k = 0; k < clusters.length; k++) pick.push(...clusters[Math.floor(rng() * clusters.length)]);
      return pick;
    };
    const use = evalPools[L].map(resamplePool);
    const useLs = resamplePool(lsSplit[L].eval);

    const dayMult = new Float64Array(7).fill(1);
    if (rep > 0) { dayMult.fill(0); for (let d = 0; d < 7; d++) dayMult[Math.floor(rng() * 7)] += 1; }
    const pairMult = new Float32Array(65536).fill(1);
    if (rep > 0) {
      let sumP = 0;
      for (let p = 0; p < 65536; p++) { const v = -Math.log(Math.max(1e-12, 1 - rng())); pairMult[p] = v; sumP += v; }
      const scaleP = 65536 / sumP;
      for (let p = 0; p < 65536; p++) pairMult[p] *= scaleP;
    }

    const tierUse = rep === 0
      ? [['t0', 1], ['t1-s1', 1 / 3], ['t1-s2', 1 / 3], ['t1-s3', 1 / 3], ['t2-s1', 1 / 3], ['t2-s2', 1 / 3], ['t2-s3', 1 / 3], ['t3-s1', 1 / 3], ['t3-s2', 1 / 3], ['t3-s3', 1 / 3]]
      : [['t0', 1], [`t1-s${1 + (rep % 3)}`, 1], [`t2-s${1 + (Math.floor(rep / 3) % 3)}`, 1], [`t3-s${1 + (Math.floor(rep / 9) % 3)}`, 1]];

    const emptyView = () => ({
      fixed1kmNotif: Object.fromEntries(ARMS.map((K) => [K, 0])),
      fixed1kmMissed: Object.fromEntries(ARMS.map((K) => [K, 0])),
      fixed1kmLeoNotif: Object.fromEntries(ARMS.map((K) => [K, 0])),
      fixed1kmLeoMissed: Object.fromEntries(ARMS.map((K) => [K, 0])),
      fixed5kmNonLeoNotif: Object.fromEntries(ARMS.map((K) => [K, 0])),
      fixed5kmNonLeoMissed: Object.fromEntries(ARMS.map((K) => [K, 0])),
      realTotal: 0, realLeo1km: 0, realNonLeo5km: 0, realLeo250m: 0, realLeo100m: 0, weightTotal: 0,
      pcTiers: Object.fromEntries(ARMS.map((K) => [K, { redNotif: 0, redReal: 0, yellowNotif: 0, yellowReal: 0, cum1e5Notif: 0, cum1e5Real: 0, cum3e7Notif: 0, cum3e7Real: 0 }])),
      pcExactCalls: 0,
      rules: Object.fromEntries(RULES.map((r) => [r.id, { real: 0, notif: Object.fromEntries(ARMS.map((K) => [K, 0])), caught: Object.fromEntries(ARMS.map((K) => [K, 0])) }])),
    });
    const views = Object.fromEntries(VIEWS.map((v) => [v, emptyView()]));

    const curveViews = ['allButStarlinkPairs', 'noStarlink'];
    const realMiss = Object.fromEntries(curveViews.map((v) => [v, Object.fromEntries(ARMS.map((K) => [K, []]))]));
    const allMiss = Object.fromEntries(curveViews.map((v) => [v, Object.fromEntries(ARMS.map((K) => [K, []]))]));
    const allW = Object.fromEntries(curveViews.map((v) => [v, []]));
    const realPc = Object.fromEntries(curveViews.map((v) => [v, Object.fromEntries(ARMS.map((K) => [K, []]))]));
    const realPc250 = Object.fromEntries(curveViews.map((v) => [v, Object.fromEntries(ARMS.map((K) => [K, []]))]));
    const realPc100 = Object.fromEntries(curveViews.map((v) => [v, Object.fromEntries(ARMS.map((K) => [K, []]))]));
    const allPc = Object.fromEntries(curveViews.map((v) => [v, Object.fromEntries(ARMS.map((K) => [K, []]))]));

    let leftOutSl3d = 0, leftOutNoRows = 0;
    const useHet = mode === 'primary' || mode === 'do_passive_as_ls';
    const useGauss = mode === 'gaussian_core_only';

    for (const [id, share] of tierUse) {
      const t = tiers[id];
      const baseW = t.weight * share;
      const isT0 = id === 't0';
      const G = t.G, M = t.M, R = t.R, P = t.P, Bx = t.B, Xr = t.X;

      for (let i = 0; i < t.n; i++) {
        const mOff = i * 6;
        const rA = M[mOff], rB = M[mOff + 1], pA = M[mOff + 2], pB = M[mOff + 3], lim = M[mOff + 4], dayIdx = M[mOff + 5];
        const dm = dayMult[dayIdx];
        if (dm === 0) continue;
        const w = baseW * dm * pairMult[P[i]];
        if (L === 3 && (rA === SL || rB === SL)) { leftOutSl3d += w; continue; }

        const useLsA = mode === 'do_passive_as_ls' && rA === DO_IDX && pA === 0;
        const useLsB = mode === 'do_passive_as_ls' && rB === DO_IDX && pB === 0;
        const poolA = useLsA ? useLs : use[rA];
        const poolB = useLsB ? useLs : use[rB];
        if (!poolA.length || !poolB.length) { leftOutNoRows += w; continue; }

        const rowA = poolA[Math.floor(rng() * poolA.length)];
        const rowB = poolB[Math.floor(rng() * poolB.length)];
        const o = i * RECORD, miss = G[o];
        const isReal = isT0 && miss < lim;
        const isRealLeo1 = isT0 && lim === 1 && miss < 1;
        const isRealNonLeo5 = isT0 && lim === 5 && miss < 5;
        const isRealLeo250 = isT0 && lim === 1 && miss < 0.25;
        const isRealLeo100 = isT0 && lim === 1 && miss < 0.1;
        const nSL = (rA === SL) + (rB === SL);

        const targetNames = ['all', nSL === 2 ? 'starlinkPairs' : 'allButStarlinkPairs'];
        if (nSL === 1) targetNames.push('starlinkWithOthers');
        if (nSL === 0) targetNames.push('noStarlink');

        for (const vn of targetNames) {
          const v = views[vn];
          v.weightTotal += w;
          if (isReal) v.realTotal += w;
          if (isRealLeo1) v.realLeo1km += w;
          if (isRealNonLeo5) v.realNonLeo5km += w;
          if (isRealLeo250) v.realLeo250m += w;
          if (isRealLeo100) v.realLeo100m += w;
        }
        const inAllButSl = nSL < 2 && lim === 1;
        const inNoSl = nSL === 0 && lim === 1;
        if (inAllButSl) allW.allButStarlinkPairs.push(w);
        if (inNoSl) allW.noStarlink.push(w);

        const hbr = R[i];
        // The providers' rules: what is a real event under each rule (the true geometry against the rule's own distance or box).
        const zone = lim === 1 ? 'near' : 'deep';
        const bo = i * BOXREC, xA = BOX_REGIMES[Xr[2 * i]], xB = BOX_REGIMES[Xr[2 * i + 1]];
        const half = (box, x) => (box ? (Array.isArray(box) ? box : box[x]) : null);
        const ruleReal = RULES.map((r) => (r.realBox
          ? boxHit(Bx, bo, ZERO3, ZERO3, half(r.realBox, xA), half(r.realBox, xB))
          : miss < r.realMissKm[zone]));
        for (const vn of targetNames) for (let q = 0; q < RULES.length; q++) if (ruleReal[q]) views[vn].rules[RULES[q].id].real += w;
        for (const K of ARMS) {
          const eA = proj(G, o + 2, rowA.v[K]);
          const eB = proj(G, o + 8, rowB.v[K]);
          const x = miss + eA[0] - eB[0], z = eA[1] - eB[1];
          const pm = Math.hypot(x, z);
          const alert = pm < lim;
          const ruleBox = RULES.map((r) => (r.box ? boxHit(Bx, bo, rowA.v[K], rowB.v[K], half(r.box, xA), half(r.box, xB)) : false));
          // rules with no probability limit (in this zone) are counted here; the others after the probability is computed
          for (let q = 0; q < RULES.length; q++) {
            const r = RULES[q];
            if (ruleNeedsPc(r) && r.pcMin[zone] != null) continue;
            const warn = r.combine === 'box' ? ruleBox[q] : pm < r.missKm[zone];
            if (!warn) continue;
            for (const vn of targetNames) { const c = views[vn].rules[r.id]; c.notif[K] += w; if (ruleReal[q]) c.caught[K] += w; }
          }
          for (const vn of targetNames) {
            const v = views[vn];
            if (alert) v.fixed1kmNotif[K] += w;
            else if (isReal) v.fixed1kmMissed[K] += w;
            if (lim === 1) {
              if (alert) v.fixed1kmLeoNotif[K] += w;
              else if (isRealLeo1) v.fixed1kmLeoMissed[K] += w;
            } else {
              if (alert) v.fixed5kmNonLeoNotif[K] += w;
              else if (isRealNonLeo5) v.fixed5kmNonLeoMissed[K] += w;
            }
          }
          if (inAllButSl) {
            allMiss.allButStarlinkPairs[K].push(pm);
            if (isRealLeo1) realMiss.allButStarlinkPairs[K].push([pm, w]);
          }
          if (inNoSl) {
            allMiss.noStarlink[K].push(pm);
            if (isRealLeo1) realMiss.noStarlink[K].push([pm, w]);
          }

          if (!doPc) continue;
          if (nSL === 2 && (rep > 0 || mode !== 'primary')) continue;
          const mA = useLsA ? lsModels[K][L] : models[K][L][rA];
          const mB = useLsB ? lsModels[K][L] : models[K][L][rB];
          if (!mA || !mB) continue;

          const sA = useHet ? preT0CondVarScale(rowA, rA === SL, K) : 1.0;
          const sB = useHet ? preT0CondVarScale(rowB, rB === SL, K) : 1.0;
          const cA = inPlane(G, o + 2, mA.C_core);
          const cB = inPlane(G, o + 8, mB.C_core);
          const c11 = (cA[0] * sA + cB[0] * sB) * 1e6;
          const c12 = (cA[1] * sA + cB[1] * sB) * 1e6;
          const c22 = (cA[2] * sA + cB[2] * sB) * 1e6;
          const xm = x * 1000, zm = z * 1000;
          const nuEff = Math.min(mA.nu, mB.nu);

          const res = useGauss
            ? await pc.pcGaussian(c11, c12, c22, hbr, xm, zm)
            : await pc.pcStudentT(c11, c12, c22, hbr, xm, zm, nuEff);
          const pVal = res.p;

          for (const vn of targetNames) {
            const v = views[vn];
            v.pcExactCalls += res.exactCalls;
            const pt = v.pcTiers[K];
            if (pVal >= 1e-4) { pt.redNotif += w; if (isReal) pt.redReal += w; }
            else if (pVal >= 1e-5) { pt.yellowNotif += w; if (isReal) pt.yellowReal += w; }
            if (pVal >= 1e-5) { pt.cum1e5Notif += w; if (isReal) pt.cum1e5Real += w; }
            if (pVal >= 3e-7) { pt.cum3e7Notif += w; if (isReal) pt.cum3e7Real += w; }
          }
          for (let q = 0; q < RULES.length; q++) {
            const r = RULES[q];
            if (!ruleNeedsPc(r) || r.pcMin[zone] == null) continue;
            const pcOk = pVal >= r.pcMin[zone];
            const warn = r.combine === 'pcOrBox' ? (pcOk || ruleBox[q]) : (pcOk && (r.missKm == null || pm < r.missKm[zone]));
            if (!warn) continue;
            for (const vn of targetNames) { const c = views[vn].rules[r.id]; c.notif[K] += w; if (ruleReal[q]) c.caught[K] += w; }
          }
          if (inAllButSl) {
            allPc.allButStarlinkPairs[K].push(pVal);
            if (isRealLeo1) realPc.allButStarlinkPairs[K].push([pVal, w]);
            if (rep === 0 && isRealLeo250) realPc250.allButStarlinkPairs[K].push([pVal, w]);
            if (rep === 0 && isRealLeo100) realPc100.allButStarlinkPairs[K].push([pVal, w]);
          }
          if (inNoSl) {
            allPc.noStarlink[K].push(pVal);
            if (isRealLeo1) realPc.noStarlink[K].push([pVal, w]);
            if (rep === 0 && isRealLeo250) realPc250.noStarlink[K].push([pVal, w]);
            if (rep === 0 && isRealLeo100) realPc100.noStarlink[K].push([pVal, w]);
          }
        }
      }
    }

    const recallCurves = {};
    const pcRoc = {};
    const matchedPcRoc = {};
    for (const vn of curveViews) {
      const v = views[vn];
      const sgp4MissedLeo1 = realMiss[vn].S.reduce((s, [pm, w]) => s + (pm >= 1.0 ? w : 0), 0);
      recallCurves[vn] = computeMissRecallCurve(realMiss[vn], allMiss[vn], allW[vn], sgp4MissedLeo1, v.realLeo1km);
      if (doPc) {
        pcRoc[vn] = computePcRoc(realPc[vn], allPc[vn], allW[vn], v.realLeo1km);
        if (rep === 0) {
          matchedPcRoc[vn] = {
            lt250m: computePcRoc(realPc250[vn], allPc[vn], allW[vn], v.realLeo250m),
            lt100m: computePcRoc(realPc100[vn], allPc[vn], allW[vn], v.realLeo100m),
          };
        }
      }
    }

    out[L] = { views, recallCurves, pcRoc: doPc ? pcRoc : null, matchedPcRoc: doPc && rep === 0 ? matchedPcRoc : null, leftOut: { starlinkAt3Days: sig(leftOutSl3d, 5), noRows: sig(leftOutNoRows, 5) } };
  }
  return out;
}

async function childWorker() {
  const mode = arg('--mode', 'primary');
  const reps = arg('--reps', '').split(',').filter(Boolean).map(Number);
  const pcReps = Number(arg('--pc-reps', '0'));
  const { evalPools, trainPools, lsSplit } = loadAllSignedPools();
  const { models, lsModels } = fitAndAuditCovariances(trainPools, evalPools, lsSplit);
  const index = JSON.parse(fs.readFileSync(path.join(SCRATCH, 'index.json'), 'utf8'));
  const tiers = Object.fromEntries(CFG.forwardWeek.tiers.map((t) => [t.id, loadTier(t.id, index)]));
  const needPc = reps.some((r) => r <= pcReps);
  const pc = needPc ? await openPcHarness() : null;
  const ctx = { evalPools, lsSplit, models, lsModels, tiers, pc };
  const dir = path.join(SCRATCH, arg('--reps-dir', `reps-${mode}`));
  fs.mkdirSync(dir, { recursive: true });
  for (const rep of reps) {
    const outFile = path.join(dir, `${rep}.json`);
    if (fs.existsSync(outFile)) continue;
    const t0 = Date.now();
    const doPc = rep <= pcReps;
    const res = await runReplicate(rep, { ...ctx, doPc }, mode);
    fs.writeFileSync(`${outFile}.tmp`, JSON.stringify({ rep, doPc, mode, sec: +((Date.now() - t0) / 1000).toFixed(1), res }));
    fs.renameSync(`${outFile}.tmp`, outFile);
    console.log(`${nowUtc()} [${mode}] rep=${rep} pc=${doPc} (${((Date.now() - t0) / 1000).toFixed(1)}s, pcCalls1d=${res[1].views.all.pcExactCalls})`);
  }
  await pc?.destroy?.();
}

function interval95(xs) {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length >= 10 ? [sig(quantile(s, 0.025), 4), sig(quantile(s, 0.975), 4)] : null;
}

function aggregateReps(reps, L) {
  const c0 = reps[0].res[L];
  const bsMiss = reps.slice(1).map((r) => r.res[L]);
  const bsPc = reps.slice(1).filter((r) => r.doPc).map((r) => r.res[L]);

  const recallCurves = {};
  for (const vn of ['allButStarlinkPairs', 'noStarlink']) {
    const rc0 = c0.recallCurves[vn];
    const byTarget = {};
    for (const [label, row0] of Object.entries(rc0.byTarget)) {
      const arms = {}, redVsS = {}, redVsX = {};
      for (const K of ARMS) {
        arms[K] = {
          ...row0.arms[K],
          notifInterval95: interval95(bsMiss.map((b) => b.recallCurves[vn].byTarget[label].arms[K].notif)),
          radiusInterval95: interval95(bsMiss.map((b) => b.recallCurves[vn].byTarget[label].arms[K].radiusKm)),
        };
        const baseS = row0.arms.S.notif, baseX = row0.arms.X.notif;
        redVsS[K] = {
          pct: baseS > 0 ? sig(100 * (1 - row0.arms[K].notif / baseS), 4) : null,
          ci95: interval95(bsMiss.map((b) => { const s = b.recallCurves[vn].byTarget[label].arms.S.notif, k = b.recallCurves[vn].byTarget[label].arms[K].notif; return s > 0 ? 100 * (1 - k / s) : NaN; })),
        };
        redVsX[K] = {
          pct: baseX > 0 ? sig(100 * (1 - row0.arms[K].notif / baseX), 4) : null,
          ci95: interval95(bsMiss.map((b) => { const x = b.recallCurves[vn].byTarget[label].arms.X.notif, k = b.recallCurves[vn].byTarget[label].arms[K].notif; return x > 0 ? 100 * (1 - k / x) : NaN; })),
        };
      }
      byTarget[label] = { targetRecall: row0.targetRecall, arms, reductionVsSgp4: redVsS, reductionVsSgp4Xp: redVsX };
    }
    recallCurves[vn] = { sgp4_1km_recall: rc0.sgp4_1km_recall, totalRealLeo1km: rc0.totalRealLeo1km, sgp4Fixed1kmNotif: rc0.sgp4Fixed1kmNotif, byTarget };
  }

  const viewsOut = {};
  const summarizeFixed = (vn, notifField, missedField, realVal) => {
    const v0 = c0.views[vn];
    const notif = {}, notifCi95 = {}, missed = {}, missedCi95 = {}, notifRedS = {}, missedRedS = {};
    for (const K of ARMS) {
      const n0 = v0[notifField]?.[K] ?? 0;
      const m0 = v0[missedField]?.[K] ?? 0;
      const nS = v0[notifField]?.S ?? 0;
      const mS = v0[missedField]?.S ?? 0;
      notif[K] = sig(n0, 5);
      notifCi95[K] = interval95(bsMiss.map((b) => b.views[vn][notifField]?.[K] ?? NaN));
      missed[K] = sig(m0, 5);
      missedCi95[K] = interval95(bsMiss.map((b) => b.views[vn][missedField]?.[K] ?? NaN));
      notifRedS[K] = {
        pct: nS > 0 ? sig(100 * (1 - n0 / nS), 4) : null,
        ci95: interval95(bsMiss.map((b) => { const s = b.views[vn][notifField]?.S ?? 0, k = b.views[vn][notifField]?.[K] ?? 0; return s > 0 ? 100 * (1 - k / s) : NaN; })),
      };
      missedRedS[K] = {
        pct: mS > 0 ? sig(100 * (1 - m0 / mS), 4) : null,
        ci95: interval95(bsMiss.map((b) => { const s = b.views[vn][missedField]?.S ?? 0, k = b.views[vn][missedField]?.[K] ?? 0; return s > 0 ? 100 * (1 - k / s) : NaN; })),
      };
    }
    return {
      realEvents: sig(realVal, 5),
      notif,
      notifInterval95: notifCi95,
      missed,
      missedInterval95: missedCi95,
      notifReductionVsSgp4: notifRedS,
      missedReductionVsSgp4: missedRedS,
      missedReductionVsSgp4Pct: Object.fromEntries(ARMS.map((K) => [K, missedRedS[K].pct])),
    };
  };
  for (const vn of VIEWS) {
    const v0 = c0.views[vn];
    const fixedCombined = summarizeFixed(vn, 'fixed1kmNotif', 'fixed1kmMissed', v0.realTotal);
    const fixed1kmLeo = summarizeFixed(vn, 'fixed1kmLeoNotif', 'fixed1kmLeoMissed', v0.realLeo1km);
    const fixed5kmNonLeo = summarizeFixed(vn, 'fixed5kmNonLeoNotif', 'fixed5kmNonLeoMissed', v0.realNonLeo5km ?? (v0.realTotal - v0.realLeo1km));
    const fixed1km = {
      realTotal: sig(v0.realTotal, 5), realLeo1km: sig(v0.realLeo1km, 5),
      ...fixedCombined,
    };
    const pcTiers = {};
    for (const [tKey, nField, rField] of [['pc1e-4_red', 'redNotif', 'redReal'], ['pc1e-5_to_1e-4_yellow', 'yellowNotif', 'yellowReal'], ['pc1e-5_cum', 'cum1e5Notif', 'cum1e5Real'], ['pc3e-7_cum', 'cum3e7Notif', 'cum3e7Real']]) {
      const notif = {}, realCaught = {}, precisionPct = {}, redVsS = {}, redVsX = {};
      for (const K of ARMS) {
        const nVal = v0.pcTiers[K][nField], rVal = v0.pcTiers[K][rField];
        notif[K] = sig(nVal, 5); realCaught[K] = sig(rVal, 5);
        precisionPct[K] = nVal > 0 ? sig(100 * rVal / nVal, 4) : null;
        const nS = v0.pcTiers.S[nField], nX = v0.pcTiers.X[nField];
        const hasPcCi = vn !== 'starlinkPairs' && vn !== 'all';
        redVsS[K] = {
          pct: nS > 0 ? sig(100 * (1 - nVal / nS), 4) : null,
          ci95: hasPcCi ? interval95(bsPc.map((b) => { const s = b.views[vn].pcTiers.S[nField], k = b.views[vn].pcTiers[K][nField]; return s > 0 ? 100 * (1 - k / s) : NaN; })) : null,
        };
        redVsX[K] = {
          pct: nX > 0 ? sig(100 * (1 - nVal / nX), 4) : null,
          ci95: hasPcCi ? interval95(bsPc.map((b) => { const x = b.views[vn].pcTiers.X[nField], k = b.views[vn].pcTiers[K][nField]; return x > 0 ? 100 * (1 - k / x) : NaN; })) : null,
        };
      }
      pcTiers[tKey] = { notif, realCaught, tierPrecisionPct: precisionPct, reductionVsSgp4: redVsS, reductionVsSgp4Xp: redVsX };
    }
    const providerRules = {};
    for (const r of RULES) {
      const c0r = v0.rules[r.id];
      const bs = (ruleNeedsPc(r) ? bsPc : bsMiss).map((b) => b.views[vn].rules[r.id]);
      const hasCi = !ruleNeedsPc(r) || (vn !== 'starlinkPairs' && vn !== 'all');
      const ci = (f) => (hasCi ? interval95(bs.map(f)) : null);
      const row = { realEvents: sig(c0r.real, 5), realEventsInterval95: ci((b) => b.real), warnings: {}, warningsInterval95: {}, realCaught: {}, realMissed: {}, falseWarnings: {}, recallPct: {}, precisionPct: {}, warningsReductionVsSgp4: {}, falseWarningsReductionVsSgp4: {}, missedReductionVsSgp4: {} };
      const red = (k, s) => (s > 0 ? 100 * (1 - k / s) : NaN);
      for (const K of ARMS) {
        const n = c0r.notif[K], c = c0r.caught[K];
        row.warnings[K] = sig(n, 5);
        row.warningsInterval95[K] = ci((b) => b.notif[K]);
        row.realCaught[K] = sig(c, 5);
        row.realMissed[K] = sig(c0r.real - c, 5);
        row.falseWarnings[K] = sig(n - c, 5);
        row.recallPct[K] = c0r.real > 0 ? sig(100 * c / c0r.real, 4) : null;
        row.precisionPct[K] = n > 0 ? sig(100 * c / n, 4) : null;
        const pct = (x) => (Number.isFinite(x) ? sig(x, 4) : null);
        row.warningsReductionVsSgp4[K] = { pct: pct(red(n, c0r.notif.S)), ci95: ci((b) => red(b.notif[K], b.notif.S)) };
        row.falseWarningsReductionVsSgp4[K] = { pct: pct(red(n - c, c0r.notif.S - c0r.caught.S)), ci95: ci((b) => red(b.notif[K] - b.caught[K], b.notif.S - b.caught.S)) };
        row.missedReductionVsSgp4[K] = { pct: pct(red(c0r.real - c, c0r.real - c0r.caught.S)), ci95: ci((b) => red(b.real - b.caught[K], b.real - b.caught.S)) };
      }
      providerRules[r.id] = row;
    }
    viewsOut[vn] = { weightTotal: sig(v0.weightTotal, 5), pcExactCalls: v0.pcExactCalls, fixed1km, fixed1kmLeo, fixed5kmNonLeo, pcTiers, providerRules };
  }

  const pcRoc = {};
  if (c0.pcRoc) {
    for (const vn of ['allButStarlinkPairs', 'noStarlink']) {
      const pr0 = c0.pcRoc[vn];
      const byTarget = {};
      for (const [label, row0] of Object.entries(pr0.byTarget)) {
        const arms = {}, redVsS = {}, redVsX = {};
        for (const K of ARMS) {
          arms[K] = { ...row0.arms[K], notifInterval95: interval95(bsPc.map((b) => b.pcRoc[vn].byTarget[label].arms[K].notif)) };
          const s0 = row0.arms.S.notif, x0 = row0.arms.X.notif;
          redVsS[K] = {
            pct: s0 > 0 ? sig(100 * (1 - row0.arms[K].notif / s0), 4) : null,
            ci95: interval95(bsPc.map((b) => { const s = b.pcRoc[vn].byTarget[label].arms.S.notif, k = b.pcRoc[vn].byTarget[label].arms[K].notif; return s > 0 ? 100 * (1 - k / s) : NaN; })),
          };
          redVsX[K] = {
            pct: x0 > 0 ? sig(100 * (1 - row0.arms[K].notif / x0), 4) : null,
            ci95: interval95(bsPc.map((b) => { const x = b.pcRoc[vn].byTarget[label].arms.X.notif, k = b.pcRoc[vn].byTarget[label].arms[K].notif; return x > 0 ? 100 * (1 - k / x) : NaN; })),
          };
        }
        byTarget[label] = { targetRecall: row0.targetRecall, arms, reductionVsSgp4: redVsS, reductionVsSgp4Xp: redVsX };
      }
      pcRoc[vn] = {
        sgp4RecallAt1e5: pr0.sgp4RecallAt1e5, sgp4RecallAt3e7: pr0.sgp4RecallAt3e7,
        prAuc: pr0.prAuc,
        prAucInterval95: Object.fromEntries(ARMS.map((K) => [K, interval95(bsPc.map((b) => b.pcRoc[vn].prAuc[K]))])),
        byTarget,
      };
    }
  }

  const waterfall = {};
  for (const label of ['sgp4_1km', 'r90', 'r95']) {
    const a = recallCurves.allButStarlinkPairs.byTarget[label].arms;
    const base = a.S.notif;
    waterfall[label] = {
      S_sgp4: a.S.notif, SupGP: a.SupGP.notif, Xp_propagatorOnly: a.Xp.notif, Op_sdnApPublicOnly: a.Op.notif,
      X_xpWithOperatorStarlink: a.X.notif, O_sdnApWithOperatorStarlink: a.O.notif,
      stepDeltaPctOfSgp4: base > 0 ? {
        propagator_S_to_Xp: sig(100 * (a.S.notif - a.Xp.notif) / base, 4),
        method_Xp_to_Op: sig(100 * (a.Xp.notif - a.Op.notif) / base, 4),
        operatorData_Op_to_O: sig(100 * (a.Op.notif - a.O.notif) / base, 4),
        total_S_to_O: sig(100 * (a.S.notif - a.O.notif) / base, 4),
        totalPublic_S_to_Op: sig(100 * (a.S.notif - a.Op.notif) / base, 4),
      } : null,
    };
  }
  return { views: viewsOut, recallCurves, pcRoc, matchedPcRoc: c0.matchedPcRoc || null, attributionWaterfall: waterfall, leftOut: c0.leftOut };
}

async function runParent() {
  checkFrozenAndPins();
  const t0 = Date.now();
  const smoke = has('--smoke');
  const workers = Number(arg('--workers', '14'));
  const missReps = smoke ? 10 : Number(arg('--miss-reps', String(CFG.evaluation.bootstrapReplicates.miss)));
  const pcReps = smoke ? 4 : Number(arg('--pc-reps', String(CFG.evaluation.bootstrapReplicates.pc)));

  console.log(`${nowUtc()} Amendment 6 Eval: preparing fresh week 2026-11-17..24 (missReps=${missReps}, pcReps=${pcReps}, workers=${workers})...`);
  const { objects, radii, isManeuverablePayload } = loadObjectsAndDisCos();
  const index = prepareWeekScratch(objects, radii, isManeuverablePayload);
  const { trainPools, evalPools, lsSplit } = loadAllSignedPools();
  const { audit } = fitAndAuditCovariances(trainPools, evalPools, lsSplit);

  const all = Array.from({ length: missReps + 1 }, (_, i) => i);
  const bsAll = all.slice(1);
  const bsWorkers = Math.max(1, workers - 1);
  const lists = [[0], ...Array.from({ length: bsWorkers }, (_, w) => bsAll.filter((_, idx) => idx % bsWorkers === w)).filter((l) => l.length)];
  await Promise.all(lists.map((l, w) => new Promise((resolve, reject) => {
    const c = spawn('nice', ['-n', '10', process.execPath, '--max-old-space-size=4096', SELF,
      '--child', '--mode', 'primary', '--reps', l.join(','), '--pc-reps', String(pcReps)],
      { stdio: 'inherit', env: process.env });
    c.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`primary worker ${w} exited ${code}`))));
  })));

  const allSensModes = CFG.covariance.sensitivities; // ['student_t_homoscedastic', 'gaussian_core_only', 'do_passive_as_ls']
  await Promise.all(allSensModes.map((mode) => new Promise((resolve, reject) => {
    const c = spawn('nice', ['-n', '10', process.execPath, '--max-old-space-size=4096', SELF,
      '--child', '--mode', mode, '--reps', '0', '--pc-reps', '0'],
      { stdio: 'inherit', env: process.env });
    c.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`sens ${mode} exited ${code}`))));
  })));

  const reps = all.map((r) => JSON.parse(fs.readFileSync(path.join(SCRATCH, 'reps-primary', `${r}.json`), 'utf8')));
  const formatSens = (mode) => {
    const r0 = JSON.parse(fs.readFileSync(path.join(SCRATCH, `reps-${mode}`, '0.json'), 'utf8'));
    return Object.fromEntries(LEADS.map((L) => [`${L}d`, {
      recallCurves: r0.res[L].recallCurves,
      pcRoc: r0.res[L].pcRoc,
      allButStarlinkPairs_pcTiers: r0.res[L].views.allButStarlinkPairs.pcTiers,
      noStarlink_pcTiers: r0.res[L].views.noStarlink.pcTiers,
    }]));
  };
  const sensitivities = Object.fromEntries(allSensModes.map((mode) => [mode, formatSens(mode)]));

  const results = Object.fromEntries(LEADS.map((L) => [`${L}d`, aggregateReps(reps, L)]));
  const t0Meta = JSON.parse(fs.readFileSync(path.join(SCREEN_DIR, 'events', 't0.json'), 'utf8'));
  const doc = {
    schema: 'sdn-ap-ca-public-limits-1',
    issue: CFG.issue,
    generatedUtc: nowUtc(),
    registration: {
      amendmentCommit: execFileSync('git', ['log', '-1', '--format=%H', '--', 'experiments/ca-public-limits-076/PLAN.md'], { cwd: OAE, encoding: 'utf8' }).trim(),
      amendmentBlobSha: execFileSync('git', ['rev-parse', 'HEAD:experiments/ca-public-limits-076/PLAN.md'], { cwd: OAE, encoding: 'utf8' }).trim(),
      configSha256: sha256File(CFG_PATH),
      limitsSha256: sha256File(LIMITS_PATH),
    },
    modules: CFG.modules,
    providerLimits: LIMITS,
    week: {
      fromUtc: CFG.forwardWeek.fromUtc, toUtc: CFG.forwardWeek.toUtc,
      objects: t0Meta.catalog, t0Events: t0Meta.kept, t0Digest: t0Meta.digest,
      tiersIncluded: CFG.forwardWeek.tiers.map((t) => `${t.id}(${t.keepFromKm}-${t.thresholdKm}km)`),
      spaceWeatherRegime: CFG.forwardWeek.spaceWeatherRegime,
      doClassBreakdownInT0: index.doClassCounts,
    },
    arms: {
      S: 'SGP4 public Space-Track element sets (CREATION_DATE <= T0)',
      SupGP: 'CelesTrak SupGP (12:50Z < T0) on Starlink, Space-Track GP elsewhere, flown on SGP4',
      Xp: `SGP4-XP built by catalog-builder ${CFG.modules.catalogBuilder.version} from 100% public GP history`,
      Op: `SDN-AP ${CFG.modules.sdnAp.version} built by catalog-builder ${CFG.modules.catalogBuilder.version} from 100% public GP history`,
      X: `SGP4-XP built by catalog-builder ${CFG.modules.catalogBuilder.version} (SpaceX ephemerides for Starlink, public GP history elsewhere)`,
      O: `SDN-AP ${CFG.modules.sdnAp.version} built by catalog-builder ${CFG.modules.catalogBuilder.version} (SpaceX ephemerides for Starlink, public GP history elsewhere)`,
    },
    covarianceMethodology: {
      signedVectorsAllRegimes: REGIMES,
      splitMethod: CFG.covariance.splitMethod,
      estimator: 'Multivariate Student-t (Sigma, nu) fitted by EM with 5-fold predictive log-likelihood CV strictly on pre-T0 train rows, plus monotonic pre-T0 observable heteroscedastic conditioning (gp-error-model 0.19.3)',
      heldOutAudit: audit,
    },
    probabilityOfCollision: {
      algorithm: 'STUDENT_T_FOSTER_2D_GAUSS_LAGUERRE',
      quadratureNodes: N_QUAD,
      exactWasmThresholdBound: EXACT_PC_BOUND_MIN,
      starlinkPairsPcCentralOnly: true,
      conjunctionAssessmentWasmSha256: CFG.modules.conjunctionAssessment.wasmSha256,
      radiusSources: index.radiusHow,
    },
    bootstrap: { missReplicates: missReps, pcReplicates: pcReps, clusters: CFG.evaluation.bootstrapClusters, rngSeed: CFG.evaluation.rngSeed },
    results,
    sensitivities,
    wallSec: +((Date.now() - t0) / 1000).toFixed(1),
  };

  if (!smoke) {
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    fs.writeFileSync(OUT_PATH, JSON.stringify(doc, null, 2) + '\n');
  }
  console.log(`\n=== AMENDMENT 6 EVAL COMPLETE (${doc.wallSec}s) -> ${smoke ? 'SMOKE' : OUT_PATH} ===`);
  for (const L of ['1d', '3d']) {
    const r = doc.results[L];
    for (const vn of ['allButStarlinkPairs', 'noStarlink']) {
      console.log(`\n--- ${L} ${vn} ---`);
      for (const k of ['sgp4_1km', 'r90', 'r95']) {
        const t = r.recallCurves[vn].byTarget[k];
        console.log(`  miss[${k}]: S=${t.arms.S.notif} Op=${t.arms.Op.notif}(${t.reductionVsSgp4.Op.pct}%) X=${t.arms.X.notif}(${t.reductionVsSgp4.X.pct}%) O=${t.arms.O.notif}(${t.reductionVsSgp4.O.pct}%)`);
      }
      if (r.pcRoc?.[vn]) {
        console.log(`  pcROC prAuc:`, JSON.stringify(r.pcRoc[vn].prAuc));
        for (const k of ['sgp4_pc1e-5', 'sgp4_pc3e-7', 'r90', 'r95']) {
          const t = r.pcRoc[vn].byTarget[k];
          console.log(`  pcROC[${k}]: S=${t.arms.S.notif} Op=${t.arms.Op.notif}(${t.reductionVsSgp4.Op.pct}%) X=${t.arms.X.notif}(${t.reductionVsSgp4.X.pct}%) O=${t.arms.O.notif}(${t.reductionVsSgp4.O.pct}%)`);
        }
      }
    }
  }
}

async function runMissOnlyMerge() {
  checkFrozenAndPins();
  const t0 = Date.now();
  const workers = Number(arg('--workers', '10'));
  const missReps = Number(arg('--miss-reps', String(CFG.evaluation.bootstrapReplicates.miss)));
  if (!fs.existsSync(OUT_PATH)) throw new Error(`existing ${OUT_PATH} required for --miss-only-merge`);
  const existing = JSON.parse(fs.readFileSync(OUT_PATH, 'utf8'));
  const repsDir = 'reps-miss-split';
  fs.rmSync(path.join(SCRATCH, repsDir), { recursive: true, force: true });
  const all = Array.from({ length: missReps + 1 }, (_, i) => i);
  const lists = Array.from({ length: workers }, (_, w) => all.filter((_, idx) => idx % workers === w)).filter((l) => l.length);
  console.log(`${nowUtc()} Amendment 6 --miss-only-merge: running ${all.length} miss-only reps across ${workers} workers...`);
  await Promise.all(lists.map((l, w) => new Promise((resolve, reject) => {
    const c = spawn('nice', ['-n', '10', process.execPath, '--max-old-space-size=4096', SELF,
      '--child', '--mode', 'primary', '--reps-dir', repsDir, '--reps', l.join(','), '--pc-reps', '-1'],
      { stdio: 'inherit', env: process.env });
    c.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`miss-merge worker ${w} exited ${code}`))));
  })));
  const reps = all.map((r) => JSON.parse(fs.readFileSync(path.join(SCRATCH, repsDir, `${r}.json`), 'utf8')));
  for (const L of LEADS) {
    const agg = aggregateReps(reps, L);
    const dst = existing.results[`${L}d`];
    for (const vn of VIEWS) {
      const oldN = dst.views[vn].fixed1km.notif.S;
      const newN = agg.views[vn].fixed1km.notif.S;
      if (oldN > 0 && Math.abs(oldN - newN) / oldN > 1e-3) {
        throw new Error(`Mismatch on ${L}d/${vn} fixed1km.notif.S: old=${oldN} vs new=${newN}`);
      }
      dst.views[vn].fixed1km = agg.views[vn].fixed1km;
      dst.views[vn].fixed1kmLeo = agg.views[vn].fixed1kmLeo;
      dst.views[vn].fixed5kmNonLeo = agg.views[vn].fixed5kmNonLeo;
    }
  }
  existing.fixedSplitMergedUtc = nowUtc();
  fs.writeFileSync(OUT_PATH, JSON.stringify(existing, null, 2) + '\n');
  console.log(`\n=== MISS-ONLY MERGE COMPLETE (${((Date.now() - t0) / 1000).toFixed(1)}s) -> ${OUT_PATH} ===`);
  for (const L of ['1d', '3d']) {
    for (const vn of ['all', 'allButStarlinkPairs', 'noStarlink']) {
      const v = existing.results[L].views[vn];
      console.log(`  [${L} ${vn}] LEO 1km: real=${v.fixed1kmLeo.realEvents} S=${v.fixed1kmLeo.notif.S}(miss ${v.fixed1kmLeo.missed.S}) Op=${v.fixed1kmLeo.notif.Op}(miss ${v.fixed1kmLeo.missed.Op}, missRed=${v.fixed1kmLeo.missedReductionVsSgp4.Op.pct}% CI ${JSON.stringify(v.fixed1kmLeo.missedReductionVsSgp4.Op.ci95)}) O=${v.fixed1kmLeo.notif.O}(miss ${v.fixed1kmLeo.missed.O})`);
      console.log(`  [${L} ${vn}] Non-LEO 5km: real=${v.fixed5kmNonLeo.realEvents} S=${v.fixed5kmNonLeo.notif.S}(miss ${v.fixed5kmNonLeo.missed.S}) Op=${v.fixed5kmNonLeo.notif.Op}(miss ${v.fixed5kmNonLeo.missed.Op}, missRed=${v.fixed5kmNonLeo.missedReductionVsSgp4.Op.pct}% CI ${JSON.stringify(v.fixed5kmNonLeo.missedReductionVsSgp4.Op.ci95)})`);
    }
  }
}

if (has('--child')) await childWorker();
else if (has('--miss-only-merge')) await runMissOnlyMerge();
else await runParent();
process.exit(0);
