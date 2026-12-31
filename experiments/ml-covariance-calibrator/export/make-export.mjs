// Writes the calibrator as one C99 header and one JavaScript module from model.json, both without dependencies.   node make-export.mjs [model.json]
// All trees lie in one table: feature, 32-bit threshold, left, right; a negative child -k is leaf k-1 of the tree. Leaves are doubles. The sums run in the same order everywhere.
import fs from 'node:fs';
import path from 'node:path';
const HERE = import.meta.dirname, M = JSON.parse(fs.readFileSync(process.argv[2] ?? path.join(HERE, 'model.json')));
const F = [], T = [], L = [], R = [], V = [], trees = [], forests = [];
const forest = (f) => { const from = trees.length; for (const t of f.trees) { trees.push([F.length, V.length]); F.push(...t.f); T.push(...t.t); L.push(...t.l); R.push(...t.r); V.push(...t.v); } forests.push([from, trees.length - from]); return f.base; };
const bases = [forest(M.A), ...M.B.starlink.map(forest), ...M.B.public.map(forest)];
if (bases.some((b) => b !== 0)) throw new Error('a base other than 0 is not exported');
const K = M.kinds, learned = [...K, 'low one', 'mid one'].map((k) => M.learned[k].map(Number)), mix = K.map((k) => [M.mixture[k].a, M.mixture[k].b]), con = K.map((k) => M.conformal[k].map((c) => [c.s1, c.s2, c.one, c.m]));
const num = (x) => (Number.isInteger(x) ? `${x}.0` : String(x)), f32 = (x) => { const s = String(Math.fround(x)); return `${/[.e]/.test(s) ? s : s + '.0'}`; };
const wrap = (l) => { const out = []; let s = ''; for (const x of l) { if ((s + x).length > 150) { out.push(s); s = ''; } s += x + ','; } return [...out, s].join('\n'); };
const note = `Learned covariance calibrator for SDN-AP records, version ${M.version} (spacedatanetwork-stack #4653). Made by make-export.mjs from model.json; do not edit.`;
const inputs = M.features.map((f, i) => `${i} ${f}`).join(', ');
fs.writeFileSync(path.join(HERE, 'calibrator_model.h'), `/* ${note}
 * C99, no dependency but exp() of <math.h>, no allocation, no state.
 * Inputs (doubles, -9999 where not known): ${inputs}.
 * kind: ${K.map((k, i) => `${i} ${k}`).join(', ')}. Sigmas are the record's own, m, along the velocity, normal to the orbit, outward.
 * Output: out[0] p, the probability that a Starlink leaves its path; out[1..3] factors on the three sigmas (P' = D P D);
 * out[4], out[5] WEIGHT and out[6], out[7] SCALE of CVR.MIXTURE_COMPONENTS (SCALE multiplies variances); out[8] SCALE of the single Gaussian. Returns 0, or -1 for an unknown kind. */
#ifndef SDNAP_CALIBRATOR_MODEL_H
#define SDNAP_CALIBRATOR_MODEL_H
#include <math.h>
#define SDNAP_CAL_INPUTS ${M.features.length}
#define SDNAP_CAL_OUTPUTS 9
static const unsigned char sdnap_cal_f[] = {
${wrap(F)}};
static const float sdnap_cal_t[] = {
${wrap(T.map((x) => f32(x) + 'f'))}};
static const signed char sdnap_cal_l[] = {
${wrap(L)}};
static const signed char sdnap_cal_r[] = {
${wrap(R)}};
static const double sdnap_cal_v[] = {
${wrap(V.map(num))}};
static const unsigned short sdnap_cal_tree[][2] = {
${wrap(trees.map((t) => `{${t}}`))}};
static const unsigned short sdnap_cal_forest[][2] = {${forests.map((t) => `{${t}}`)}};
static const unsigned char sdnap_cal_learned[][3] = {${learned.map((t) => `{${t}}`)}};
static const double sdnap_cal_mix[][2] = {${mix.map((t) => `{${t.map(num)}}`)}};
static const double sdnap_cal_conformal[][3][4] = {${con.map((g) => `{${g.map((t) => `{${t.map(num)}}`)}}`).join(',\n')}};
static double sdnap_cal_sum(int k, const double *x) {
  double s = 0.0;
  for (int j = sdnap_cal_forest[k][0], e = j + sdnap_cal_forest[k][1]; j < e; ++j) {
    const int n = sdnap_cal_tree[j][0], v = sdnap_cal_tree[j][1];
    int i = 0;
    while (i >= 0) i = x[sdnap_cal_f[n + i]] <= (double)sdnap_cal_t[n + i] ? sdnap_cal_l[n + i] : sdnap_cal_r[n + i];
    s += sdnap_cal_v[v - i - 1];
  }
  return s;
}
static int sdnap_calibrate(const double *x, double *out) {
  const int g = (int)x[4], star = g < 2;
  if (!(x[4] >= 0.0 && x[4] < ${K.length}.0)) return -1;
  const int q = x[0] < 0.5 ? 0 : x[0] < 2.5 ? 1 : 2;
  const int form = !star && x[5] == 0.0 ? g + 2 : g; /* a record of a single fit has sizes of its own */
  const double p = star ? 1.0 / (1.0 + exp(-sdnap_cal_sum(0, x))) : 0.0;
  out[0] = p;
  for (int k = 0; k < 3; ++k) {
    double s = 0.0;
    if (sdnap_cal_learned[form][k]) { s = sdnap_cal_sum((star ? 1 : 4) + k, x); s = s < ${num(M.clip[0])} ? ${num(M.clip[0])} : s > ${num(M.clip[1])} ? ${num(M.clip[1])} : s; }
    out[1 + k] = exp(s);
  }
  double w = sdnap_cal_conformal[g][q][3] * (sdnap_cal_mix[g][0] + sdnap_cal_mix[g][1] * p);
  w = w < ${num(M.w2[0])} ? ${num(M.w2[0])} : w > ${num(M.w2[1])} ? ${num(M.w2[1])} : w;
  out[4] = 1.0 - w; out[5] = w;
  for (int k = 0; k < 3; ++k) out[6 + k] = sdnap_cal_conformal[g][q][k];
  return 0;
}
#endif
`);
fs.writeFileSync(path.join(HERE, 'calibrator.mjs'), `// ${note}
// No dependency. Inputs (-9999 where not known): ${inputs}.
export const FEATURES = ${JSON.stringify(M.features)};
export const KINDS = ${JSON.stringify(K)};
const F = [${wrap(F)}];
const T = [${wrap(T.map((x) => String(Math.fround(x))))}];
const L = [${wrap(L)}];
const R = [${wrap(R)}];
const V = [${wrap(V)}];
const TREE = [${wrap(trees.map((t) => `[${t}]`))}];
const FOREST = ${JSON.stringify(forests)}, LEARNED = ${JSON.stringify(learned)}, MIX = ${JSON.stringify(mix)};
const CONFORMAL = ${JSON.stringify(con)};
function sum(k, x) {
  let s = 0;
  for (let j = FOREST[k][0], e = j + FOREST[k][1]; j < e; j++) { const [n, v] = TREE[j]; let i = 0; while (i >= 0) i = x[F[n + i]] <= T[n + i] ? L[n + i] : R[n + i]; s += V[v - i - 1]; }
  return s;
}
/** p: a Starlink leaves its path. stretch: factors on the sigmas along the velocity, normal and outward (P' = D P D). components: CVR.MIXTURE_COMPONENTS. single: SCALE of the one-Gaussian form. */
export function calibrate(x) {
  const g = Math.trunc(x[4]), star = g < 2;
  if (!(x[4] >= 0 && x[4] < ${K.length})) throw new Error('unknown kind of orbit');
  const q = x[0] < 0.5 ? 0 : x[0] < 2.5 ? 1 : 2, p = star ? 1 / (1 + Math.exp(-sum(0, x))) : 0, form = !star && x[5] === 0 ? g + 2 : g;
  const stretch = [0, 1, 2].map((k) => (LEARNED[form][k] ? Math.exp(Math.min(Math.max(sum((star ? 1 : 4) + k, x), ${M.clip[0]}), ${M.clip[1]})) : 1));
  const [s1, s2, single, times] = CONFORMAL[g][q], w = Math.min(Math.max(times * (MIX[g][0] + MIX[g][1] * p), ${M.w2[0]}), ${M.w2[1]});
  return { p, stretch, components: [{ WEIGHT: 1 - w, SCALE: s1 }, { WEIGHT: w, SCALE: s2 }], single };
}
`);
console.log(`${trees.length} trees, ${F.length} nodes, ${V.length} leaves; data ${F.length * 7 + V.length * 8 + trees.length * 4} bytes`);
