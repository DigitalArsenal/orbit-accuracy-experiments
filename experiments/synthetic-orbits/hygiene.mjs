// Authoritative provenance, cache-key, clean-tree, fit-settings and row-currency rules for experiments/synthetic-orbits (stack #538).
// One home for every key and guard shared across run.mjs, report.mjs, claim.mjs, factorial.mjs and dense.mjs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { packageState } from '../headline-loop/lib/env.mjs';

export const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** Every repository path imported by the synthetic-orbit runner, truth flight, score and weather paths (stack #538 item 3). */
export const CLEAN_TREE_PATHS = [
  'package.json',
  'package-lock.json',
  'experiments/synthetic-orbits',
  'experiments/headline-loop',
  'experiments/operator-theory/lib',
  'experiments/e2-catalog-covariance',
  'experiments/e4-operator-ephemeris-parity',
  'experiments/sdn-gp-starlink-ffm-match',
  'experiments/supgp-omm',
  'experiments/xp-atmosphere-merit',
  'harness',
];

/** Refuse a dirty working tree across CLEAN_TREE_PATHS unless --scratch is given; returns { harness, dirty, scratch }. */
export function assertCleanTree(repo, scratch = false) {
  const dirty = execFileSync('git', ['-C', repo, 'status', '--porcelain', '--', ...CLEAN_TREE_PATHS], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
  if (dirty && !scratch) {
    throw new Error(`refused: this repository's working tree differs from its commit in imported synthetic-orbit paths (pass --scratch to write isolated scratch rows):\n${dirty}`);
  }
  const head = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  return { harness: head + (dirty ? '+scratch' : ''), dirty: Boolean(dirty), scratch: Boolean(scratch) };
}

/**
 * Truth cache schema version (stack #538 items 4 & 5):
 * - v2 includes truthCodeHash (the files turning settings & case into the FFM request and starting state, plus binding versions),
 * - v2 never caches failed flights or truths cut short under the full-span key.
 */
export const TRUTH_CACHE_V = 2;

/** Source files that turn a case and settings object into the starting state and FFM request (stack #538 item 4). */
export const TRUTH_CODE_FILES = [
  'experiments/headline-loop/lib/ffm.mjs',
  'experiments/headline-loop/lib/settings.mjs',
  'experiments/operator-theory/lib/frame.mjs',
  'harness/prw.mjs',
  'experiments/synthetic-orbits/seed.mjs',
];

/** 16-hex SHA-256 of the truth request encoder, settings, seed builder and installed binding versions. */
export function truthCodeHash(repo, installedPackages = null) {
  const pkgs = installedPackages ?? packageState(repo).installed;
  const h = crypto.createHash('sha256');
  for (const rel of TRUTH_CODE_FILES) {
    const buf = fs.readFileSync(path.join(repo, rel));
    h.update(`${rel}\0${buf.length}\0`);
    h.update(buf);
  }
  const sortedPkgs = Object.fromEntries(Object.keys(pkgs).sort().map((k) => [k, pkgs[k]]));
  h.update(`packages\0${JSON.stringify(sortedPkgs)}`);
  return h.digest('hex').slice(0, 16);
}

/** 32-hex SHA-256 keying one numerical truth flight (exact span count included, so short flights never alias full spans). */
export function truthHashOf({ codeHash, start, ffmBuild, setting, forces, integrator, fixed, parameters, weather, span }) {
  return sha256(JSON.stringify({
    v: TRUTH_CACHE_V,
    codeHash,
    start,
    ffmBuild,
    setting,
    forces,
    integrator,
    fixed: fixed ?? {},
    parameters,
    weather: weather ?? null,
    span,
  })).slice(0, 32);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Shared truth cache under `truthDir` (stack #538 items 5 & 6):
 * - Never writes a failed flight or a flight with fewer than `expectedCount` states into the cache.
 * - Never reads a cache entry whose schema version, state count, binary byte length or error disagrees with `expectedCount`.
 * - Refreshes its lock file mtime periodically while flying so flights longer than an hour are not flown twice.
 */
export function truthCache({ truthDir, lockRefreshMs = 60e3, lockStaleMs = 3600e3, pollMs = 2000 } = {}) {
  fs.mkdirSync(truthDir, { recursive: true });
  return async function truthOf(hash, expectedCount, flyIt, metaExtra = {}) {
    const meta = path.join(truthDir, `${hash}.json`);
    const bin = path.join(truthDir, `${hash}.bin`);
    const lock = path.join(truthDir, `${hash}.lock`);
    const loadValid = () => {
      if (!fs.existsSync(meta) || !fs.existsSync(bin)) return null;
      let j;
      try { j = JSON.parse(fs.readFileSync(meta, 'utf8')); } catch { return null; }
      if (j.v !== TRUTH_CACHE_V || j.error || j.flownToDay != null || j.count !== expectedCount) return null;
      const b = fs.readFileSync(bin);
      if (b.length !== expectedCount * 48) return null;
      const f = new Float64Array(b.buffer, b.byteOffset, b.length / 8);
      return {
        ...j,
        states: Array.from({ length: expectedCount }, (_, k) => ({
          r: [f[6 * k], f[6 * k + 1], f[6 * k + 2]],
          v: [f[6 * k + 3], f[6 * k + 4], f[6 * k + 5]],
        })),
      };
    };
    const existing = loadValid();
    if (existing) return { ...existing, cache: 'read' };
    let waited = false;
    for (;;) {
      let fd = null;
      try {
        fd = fs.openSync(lock, 'wx');
        fs.writeSync(fd, String(process.pid));
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
      }
      if (fd != null) {
        let timer = null;
        if (lockRefreshMs > 0) {
          timer = setInterval(() => {
            try { const now = new Date(); fs.futimesSync(fd, now, now); } catch {}
          }, lockRefreshMs);
          timer.unref?.();
        }
        try {
          const hit = loadValid();
          if (hit) return { ...hit, cache: 'read' };
          const t = await flyIt();
          const complete = Array.isArray(t?.states) && t.states.length === expectedCount && !t.error;
          if (complete) {
            const tmpBin = `${bin}.${process.pid}`;
            fs.writeFileSync(tmpBin, Buffer.from(new Float64Array(t.states.flatMap((s) => [...s.r, ...s.v])).buffer));
            fs.renameSync(tmpBin, bin);
            const tmpMeta = `${meta}.${process.pid}`;
            fs.writeFileSync(tmpMeta, JSON.stringify({
              v: TRUTH_CACHE_V,
              count: expectedCount,
              flightS: t.flightS ?? null,
              ...metaExtra,
            }));
            fs.renameSync(tmpMeta, meta);
            return { ...t, count: expectedCount, cache: 'flown' };
          }
          // Failed or incomplete truth: never persist to cache (stack #538 item 5)
          return {
            states: null,
            error: t?.error ?? (Array.isArray(t?.states) ? `truth returned ${t.states.length} of ${expectedCount} states` : 'truth flight failed'),
            flightS: t?.flightS ?? null,
            cache: 'failed',
          };
        } finally {
          if (timer) clearInterval(timer);
          try { fs.closeSync(fd); } catch {}
          fs.rmSync(lock, { force: true });
        }
      }
      // Another process is flying this exact span: wait while its PID is alive and its lock mtime is fresh.
      waited = true;
      const holderGone = () => {
        try {
          const pid = Number(fs.readFileSync(lock, 'utf8'));
          if (!pid) return Date.now() - fs.statSync(lock).mtimeMs > Math.min(60e3, lockStaleMs);
          process.kill(pid, 0);
          return false;
        } catch (e) {
          return e.code === 'ESRCH' || e.code === 'ENOENT';
        }
      };
      const maxPolls = Math.max(1, Math.ceil(lockStaleMs / Math.max(1, pollMs)));
      for (let k = 0; k < maxPolls; k += 1) {
        const hit = loadValid();
        if (hit) return { ...hit, cache: waited ? 'waited' : 'read' };
        await sleep(pollMs);
        try {
          if (holderGone() || Date.now() - fs.statSync(lock).mtimeMs > lockStaleMs) {
            fs.rmSync(lock, { force: true });
            break;
          }
        } catch {
          break;
        }
      }
      const hit = loadValid();
      if (hit) return { ...hit, cache: waited ? 'waited' : 'read' };
    }
  };
}

/** Held-at-zero priors for forces absent from the truth (stack #538 item 13). */
export const NO_DRAG_PRIOR = Object.freeze({ mean: 0, sigma: 1e-12, form: 'GAUSSIAN_SIGNED' });
export const NO_SRP_PRIOR = Object.freeze({ mean: 0, sigma: 1e-12, form: 'GAUSSIAN_SIGNED' });

/** Decode the $PCF and weather flag actually sent to AP/XP into a canonical settings object. */
export function settingsOf(S, pcf, spw) {
  const P = S.PCF, x = P.PCF.getRootAsPCF(new S.flatbuffers.ByteBuffer(pcf)).unpack(), f = x.FORCES ?? {}, fp = x.FIT ?? null;
  const name = (en, v) => (v == null ? null : en?.[v] ?? v);
  const prior = (p, form) => (p ? { mean: p.MEAN, sigma: p.SIGMA, form: name(P.pcfPriorForm, form) } : 'default');
  return {
    theory: name(P.pcfTheory, x.THEORY),
    tesseral: f.HAS_MAXIMUM_TESSERAL_DEGREE ? f.MAXIMUM_TESSERAL_DEGREE : null,
    zonal: f.HAS_MAXIMUM_DEGREE ? f.MAXIMUM_DEGREE : null,
    solidTides: !!f.SOLID_TIDES,
    atmosphere: name(P.pcfAtmosphereFamily, f.ATMOSPHERE_MODEL),
    weatherSource: name(P.pcfWeatherSource, f.WEATHER_SOURCE),
    dragPrior: prior(fp?.DRAG_PRIOR, fp?.DRAG_PRIOR_FORM),
    srpPrior: prior(fp?.SRP_PRIOR, fp?.SRP_PRIOR_FORM),
    spaceWeather: Boolean(spw),
  };
}

export function fitSettingsHash(settings) {
  return sha256(JSON.stringify(settings)).slice(0, 16);
}

/** Human-readable label built from decoded settings. */
export const labelOfSettings = (s) => [
  `THEORY ${s.theory}`,
  `tesseral ${s.tesseral ?? 'not stated'}`,
  `zonal ${s.zonal ?? 'not stated'}`,
  s.solidTides ? 'solid tide' : 'no solid tide',
  `${s.atmosphere ?? 'no atmosphere named'}${s.spaceWeather ? ' on the issued weather' : ''}`,
  s.dragPrior === 'default' ? 'drag term under the default prior' : `drag prior ${s.dragPrior.mean} (sigma ${s.dragPrior.sigma})`,
  s.srpPrior === 'default' ? 'radiation term under the default prior' : `radiation prior ${s.srpPrior.mean} (sigma ${s.srpPrior.sigma})`,
].join(', ');

/**
 * Authoritative $PCF for the slot (headline or --rung): holds drag at 0 wherever `!drag` (stack #538 item 13)
 * and holds radiation at 0 wherever `!radiation`.
 */
export function slotPcfFor({ A, APL, WAYS, c, version, drag, radiation, rung = null, forceZonal70 = false }) {
  if (!rung) {
    const targetCase = forceZonal70 ? { e: 0, hpKm: 0 } : c;
    return WAYS.headlinePcf({ A, APL, c: targetCase, version, drag, radiation });
  }
  if (rung === 'xp') return A.PCF.XP;
  const [d, z] = WAYS.RUNGS[rung].degrees;
  const forces = { ...APL.apForces({ tesseral: d, zonal: z, atmosphere: drag }), ...(d > 0 || z > 0 ? { SOLID_TIDES: 1 } : {}) };
  const fit = {
    ...(drag ? {} : { dragPrior: NO_DRAG_PRIOR }),
    ...(radiation ? {} : { srpPrior: NO_SRP_PRIOR }),
  };
  return APL.fitPcf({ forces, fit: Object.keys(fit).length ? fit : null });
}

/** Expected AP fit settings (and 16-hex hash) for one case under the current run configuration (stack #538 items 1 & 13). */
export function expectedApSettings({ S, A, APL, WAYS, c, version, mode, rung = null, fit = 'arc72', terms, dragBelowKm = 2500, forceZonal70 = false }) {
  const drag = mode === 'full' && c.hpKm < dragBelowKm;
  const radiation = mode !== 'no-drag-no-radiation';
  let pcf = slotPcfFor({ A, APL, WAYS, c, version, drag, radiation, rung, forceZonal70 });
  if (fit === 'held-terms') {
    pcf = WAYS.heldPcf({ S, fitPcf: pcf, drag, radiation, terms });
  }
  const hasWeather = rung === 'xp' ? false : drag;
  const settings = settingsOf(S, pcf, hasWeather);
  return { settings, settingsHash: fitSettingsHash(settings) };
}

/** Whether a stored row was produced from a dirty/scratch working tree (stack #538 item 2). */
export const isScratchRow = (row) => Boolean(row?.scratch) || String(row?.harness ?? '').endsWith('+scratch');

/** Isolate --scratch rows and their .fsdata streams into `<dir>/scratch/` so clean runs and converters never see them. */
export const rowsDirOf = (dir, scratch = false) => (scratch ? path.join(dir, 'scratch') : dir);

/** Physical reentry refusal from FFM. */
export const REENTRY = /descends below 100 km/;

/**
 * Single authoritative currency predicate used by run.mjs (resume) and report.mjs (filtering) (stack #538 items 1, 2, 4, 5, 7, 13).
 * Returns `{ ok: true }` or `{ ok: false, reason }`.
 */
export function checkRowCurrent({
  row,
  wasmSha,
  expectedTruth,
  expectedApSettingsHash,
  scratch = false,
  perigeeScan = false,
  scanDigest = null,
  requireCost = false,
  expectsXp = false,
  forReport = false,
}) {
  if (!row || row.wasmSha256 !== wasmSha) return { ok: false, reason: 'other-build' };
  if (!scratch && isScratchRow(row)) return { ok: false, reason: 'scratch-row' };
  if (row.error || row.streamWriteFailure) return { ok: false, reason: 'row-error' };
  if (!expectedTruth?.fullHash) return { ok: false, reason: 'no-expected-truth' };
  const t = row.truth;
  if (!t) return { ok: false, reason: 'missing-truth' };
  if (t.error && t.flownToDay == null) {
    const reqHash = t.requestedHash ?? t.hash;
    if (reqHash !== expectedTruth.fullHash) return { ok: false, reason: 'stale-truth' };
    if (!forReport && !REENTRY.test(t.error)) return { ok: false, reason: 'transient-truth-error' };
  } else if (t.flownToDay != null) {
    const wantShort = expectedTruth.shortHashOf(t.flownToDay);
    if (t.requestedHash !== expectedTruth.fullHash || t.hash !== wantShort) return { ok: false, reason: 'stale-truth' };
  } else {
    if (t.hash !== expectedTruth.fullHash) return { ok: false, reason: 'stale-truth' };
  }
  if (row.ap) {
    const gotHash = row.ap.settings ? fitSettingsHash(row.ap.settings) : null;
    if (!gotHash || gotHash !== expectedApSettingsHash) return { ok: false, reason: 'stale-fit-settings' };
  }
  if (perigeeScan && row.scanDigest !== scanDigest) return { ok: false, reason: 'other-scan-definition' };
  if (requireCost && !forReport) {
    const needsAp = Boolean(row.ap?.record);
    const needsXp = Boolean(expectsXp && row.xp?.record);
    if ((needsAp && row.costUsPerState?.ap == null) || (needsXp && row.costUsPerState?.xp == null)) {
      return { ok: false, reason: 'missing-cost' };
    }
  }
  return { ok: true, reason: null };
}

/** Reject short or non-finite ephemeris responses from propagate (stack #538 item 11). */
export function validateEphemerisStates(states, expectedCount, label = 'propagate') {
  if (!Array.isArray(states) || states.length !== expectedCount) {
    throw new Error(`${label} returned ${Array.isArray(states) ? states.length : 0} of ${expectedCount} states`);
  }
  for (let k = 0; k < states.length; k += 1) {
    const s = states[k];
    if (!s?.r || !s?.v || s.r.length !== 3 || s.v.length !== 3 || !s.r.every(Number.isFinite) || !s.v.every(Number.isFinite)) {
      throw new Error(`${label} returned a non-finite state at index ${k}`);
    }
  }
  return states;
}

/** Pin hashes for the current FFM 2.2.0, DE440s kernel and Earth-orientation files on disk (without instantiating WASM). */
export async function currentFfmBuild(repo) {
  const OT = path.join(repo, 'experiments/operator-theory');
  const XM3 = await import(path.join(OT, 'lib/xm3.mjs'));
  const { FFM_220 } = await import(path.join(OT, 'lib/build.mjs'));
  const { pinnedFile } = await import(path.join(OT, 'lib/ap.mjs'));
  const E = XM3.config.environment;
  return {
    ffm: sha256(fs.readFileSync(pinnedFile('propagator/ffm', FFM_220))),
    kernel: sha256(fs.readFileSync(E.kernel.path)),
    eop: sha256(fs.readFileSync(E.earthOrientation.file)),
  };
}
