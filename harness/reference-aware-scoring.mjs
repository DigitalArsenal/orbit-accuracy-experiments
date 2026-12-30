// Scores a stated covariance against an error measured from an imperfect
// reference (spacedatanetwork-stack #2851, #4143). Statistics only: the errors,
// the covariances and the inertial-to-orbital rotation are the modules'.
//
//   one Gaussian   S   = P + Q^T R_ref Q
//   a mixture      S_i = SCALE_i P + Q^T R_ref Q
//
// P is the covariance as published and is never changed. Q (rows R, A, C: radial,
// along-track, cross-track) turns an inertial error into the orbital frame R_ref
// was measured in; harness/frames.mjs `rtnAxes` gives it. SCALE multiplies
// variances (k^2, not k), as SDS 1.399.0 CVR.MIXTURE_COMPONENTS defines it. The
// reference's error is not the forecast's, so SCALE never multiplies R_ref.
//
// The sum holds only if the forecast's and the reference's errors are independent.
// Where both come from the same public sets that is an assumption, not a result.
//
// analysis/gp-error-model 0.24.0 `evaluate_mixture` defines the same regions and
// likelihood; test/reference-aware-scoring.e2e.mjs holds this file to it.
import { chi2cdf3 } from '../experiments/e2-catalog-covariance/score.mjs';
import { add, cholesky, solveLower } from '../experiments/covariance-every-object/lib/linalg.mjs';
import { clusteredMean, mean } from './stats.mjs';

export const COVERAGE_LEVELS = Object.freeze([0.68, 0.95, 0.99]);
// An object without a mixture is one component of WEIGHT 1 and SCALE 1 (CVR.fbs).
export const SINGLE_GAUSSIAN = Object.freeze([Object.freeze({ WEIGHT: 1, SCALE: 1 })]);
// The reference's epochs: 'exact' (a precise-orbit product's own grid) or
// 'fractional-second' (element sets). Whole-second element sets are refused.
export const TIME_PRECISIONS = Object.freeze(['exact', 'fractional-second']);

const need = (ok, message) => { if (!ok) throw new Error(`reference-aware scoring: ${message}`); };
const finite = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
const full = (l) => [[l[0], l[1], l[3]], [l[1], l[2], l[4]], [l[3], l[4], l[5]]];
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T00:00:00Z`).toJSON()?.startsWith(d) === true;
const isUtc = (t) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(t) && Number.isFinite(Date.parse(t));

// What every score must say about its reference and its inputs. An axis of
// referenceSigmaRacMeters that was not measured is null: it adds nothing to S and
// stays null in the record, so it cannot be read as an error-free axis.
function checkedProvenance(p) {
  need(p && typeof p === 'object', 'provenance is required');
  for (const k of ['referenceProduct', 'fittingMethod']) need(typeof p[k] === 'string' && p[k].trim(), `provenance.${k} is required`);
  need(TIME_PRECISIONS.includes(p.timePrecision), `provenance.timePrecision must be ${TIME_PRECISIONS.join(' or ')}, not ${p.timePrecision}`);
  need(Number.isInteger(p.supportCount) && p.supportCount >= 0, 'provenance.supportCount: how many comparisons the reference sigmas were measured on');
  const sigma = p.referenceSigmaRacMeters;
  need(Array.isArray(sigma) && sigma.length === 3 && sigma.every((s) => s === null || (Number.isFinite(s) && s >= 0)), 'provenance.referenceSigmaRacMeters: [R, A, C], each at least 0 or null where not measured');
  need(p.supportCount > 0 || !sigma.some((s) => s > 0), 'a measured reference sigma needs a supportCount above 0');
  need(isUtc(p.inputAvailabilityUtc), 'provenance.inputAvailabilityUtc: ISO 8601 UTC with Z, when the forecast\'s last input reached us');
  need(['forecast', 'nowcast'].includes(p.forecastOrNowcast), 'provenance.forecastOrNowcast must be forecast or nowcast');
  return Object.freeze({ ...p, referenceSigmaRacMeters: Object.freeze([...sigma]) });
}

// The schema's reader rule: every WEIGHT and SCALE finite and above 0, weights
// summing to 1 within 1e-9.
function checkedComponents(components) {
  need(Array.isArray(components) && components.length > 0, 'a mixture needs at least one component');
  for (const c of components) need(Number.isFinite(c.WEIGHT) && c.WEIGHT > 0 && Number.isFinite(c.SCALE) && c.SCALE > 0, 'every WEIGHT and SCALE must be finite and above 0');
  need(Math.abs(components.reduce((s, c) => s + c.WEIGHT, 0) - 1) <= 1e-9, 'the weights must sum to 1 within 1e-9');
  return components;
}

// Q^T R_ref Q in inertial axes, m^2, from the reference's sigmas [R, A, C] in
// metres. inertialToRac: row-major 3x3, a rotation.
export function referenceCovarianceInertial(sigmaRac, inertialToRac) {
  need(finite(inertialToRac, 9), 'inertialToRac: a row-major 3x3 rotation');
  const q = [0, 1, 2].map((i) => inertialToRac.slice(3 * i, 3 * i + 3));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let i = 0; i < 3; ++i) for (let j = 0; j <= i; ++j) need(Math.abs(dot(q[i], q[j]) - (i === j ? 1 : 0)) <= 1e-9, 'inertialToRac is not orthonormal');
  const cross = [q[0][1] * q[1][2] - q[0][2] * q[1][1], q[0][2] * q[1][0] - q[0][0] * q[1][2], q[0][0] * q[1][1] - q[0][1] * q[1][0]];
  need(dot(cross, q[2]) > 0, 'inertialToRac is a reflection: C must be R x A');
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => q.reduce((s, row, k) => s + (sigmaRac[k] ?? 0) ** 2 * row[i] * row[j], 0)));
}

const logSumExp = (xs) => { const top = Math.max(...xs); return top + Math.log(xs.reduce((s, x) => s + Math.exp(x - top), 0)); };

// The mixture's probability nearer than the error along the error's own direction,
// 0 to 1: the error is inside the q region when this is at most q. Along a direction
// the components weigh WEIGHT_i |S_i|^(-1/2) d2_i^(-3/2), and each adds its
// chi-square(3) probability. With one component it is that component's alone.
function containment(scored) {
  if (scored.some((c) => c.d2 === 0)) return 0;
  const logs = scored.map((c) => Math.log(c.WEIGHT) - 0.5 * c.logDet - 1.5 * Math.log(c.d2));
  const total = logSumExp(logs);
  return scored.reduce((s, c, i) => s + Math.exp(logs[i] - total) * chi2cdf3(c.d2), 0);
}

/**
 * One error's score. errorM: forecast minus reference, inertial, m. covarianceM2: the
 * published P in the same axes, m^2, as its lower triangle [xx, yx, yy, zx, zy, zz]
 * (the first six entries of a module's 6x6 lower triangle). components: the record's
 * CVR.MIXTURE_COMPONENTS, or none for one Gaussian. catalogDay: the UTC day the
 * scored catalog was issued, the cluster of summarizeScores.
 *
 * Returns { catalogDay, containment, logScore, components: [{ WEIGHT, SCALE, d2,
 * logDet }], provenance }. logScore is the negative log likelihood with errors in
 * metres: lower is better.
 */
export function scoreReferenceAware({ errorM, covarianceM2, inertialToRac, components = SINGLE_GAUSSIAN, catalogDay, provenance }) {
  need(finite(errorM, 3), 'errorM: three finite values, m');
  need(finite(covarianceM2, 6), 'covarianceM2: a lower triangle of six finite values, m^2');
  need(isDay(catalogDay), 'catalogDay: YYYY-MM-DD');
  const stated = checkedProvenance(provenance);
  const P = full(covarianceM2);
  // P is tested alone: R_ref must not turn an invalid published covariance into a score.
  need(cholesky(P), 'the published covariance is not positive definite');
  const Rref = referenceCovarianceInertial(stated.referenceSigmaRacMeters, inertialToRac);
  const scored = checkedComponents(components).map(({ WEIGHT, SCALE }) => {
    const L = cholesky(add(P.map((row) => row.map((v) => SCALE * v)), Rref));
    const y = solveLower(L, errorM.map((v) => [v]));
    return { WEIGHT, SCALE, d2: y.reduce((s, [v]) => s + v * v, 0), logDet: 2 * L.reduce((s, row, i) => s + Math.log(row[i]), 0) };
  });
  const logScore = 1.5 * Math.log(2 * Math.PI) - logSumExp(scored.map((c) => Math.log(c.WEIGHT) - 0.5 * (c.logDet + c.d2)));
  return { catalogDay, containment: containment(scored), logScore, components: scored, provenance: stated };
}

/**
 * Coverage at 68, 95 and 99 % and the mean log score of many scores. Errors of one
 * catalog day share their weather and their catalog, so they are not independent
 * draws: `pooled` is the plain share, without an interval, and `byDay` the mean over
 * catalog days (each day of equal weight) with the standard error between days and
 * its Student-t 95 % interval, which coverage cuts to 0..1. Give one lead and one
 * orbit class at a time: leads of the same catalog are correlated too.
 */
export function summarizeScores(scores) {
  need(scores.length > 0, 'no scores');
  need(new Set(scores.map((s) => s.provenance.forecastOrNowcast)).size === 1, 'forecasts and nowcasts are not summarized together');
  const days = Map.groupBy(scores, (s) => s.catalogDay);
  const byDay = (value) => {
    const { clusters, ...rest } = clusteredMean([...days.values()].map((list) => mean(list.map(value))));
    return { days: clusters, ...rest };
  };
  const references = Map.groupBy(scores, (s) => JSON.stringify(s.provenance));
  return {
    samples: scores.length,
    coverage: COVERAGE_LEVELS.map((level) => {
      const inside = (s) => (s.containment <= level ? 1 : 0);
      const count = scores.reduce((n, s) => n + inside(s), 0), clustered = byDay(inside);
      if (clustered.lower !== null) Object.assign(clustered, { lower: Math.max(0, clustered.lower), upper: Math.min(1, clustered.upper) });
      return { level, inside: count, pooled: count / scores.length, byDay: clustered };
    }),
    logScore: { pooled: mean(scores.map((s) => s.logScore)), byDay: byDay((s) => s.logScore) },
    provenance: [...references.values()].map((list) => ({ scores: list.length, ...list[0].provenance })),
  };
}

// True when an element set's epoch states a nonzero fraction of a second. The
// CelesTrak GP archive before 2026-12-18T20Z lost it ("20:06:03.652" was stored as
// "20:06:03"), which moves a low orbit by up to 7.6 km along its track.
export function hasFractionalEpoch(epoch) {
  const m = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d+))?Z?$/.exec(epoch);
  need(m, `not an ISO 8601 epoch: ${epoch}`);
  return /[1-9]/.test(m[1] ?? '');
}

/**
 * The element sets ({ norad, epoch, ... }) a precision reference may be measured
 * from. Every whole-second epoch is rejected: a real one (about one set in a million
 * at microsecond resolution) cannot be told from a truncated one. The rejected sets
 * are returned and counted, with the objects left without any set, so that a
 * reference never loses them silently.
 */
export function filterPrecisionGpEpochs(sets) {
  const { kept = [], dropped = [] } = Object.groupBy(sets, (s) => (hasFractionalEpoch(s.epoch) ? 'kept' : 'dropped'));
  const covered = new Set(kept.map((s) => s.norad));
  return { kept, dropped, droppedCount: dropped.length, objectsWithoutSets: [...new Set(dropped.map((s) => s.norad))].filter((n) => !covered.has(n)) };
}
