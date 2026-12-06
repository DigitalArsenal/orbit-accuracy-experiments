#!/usr/bin/env node
// #1446 Step 2: Score SGP4, SGP4-XP, and SDN-AP (propagator/sdn-ap 0.7.11 full)
// against Lavezzi et al. (2024) VCM states on the preregistered LEO debris sample.
//
// Usage:
//   node xp-ap-vs-vcm.mjs --check
//   node xp-ap-vs-vcm.mjs --tasks <step2-sample-tasks.json> --out <step2-xp-ap-rows.jsonl> [--workers 8] [--wasm <module.wasm>]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const DAY_MS = 86400000;
const STEP_MS = 300000; // 300 s grid
const HIST_DAYS = 5;
const FWD_DAYS = 3;
const PRIOR_WINDOW_DAYS = 21;
const MIN_SETS = 3;
const MIN_GRID_SHARE = 0.8;
const GFZ_PATH = '/opt/data/sdn-archive/hac/gfz-kp/20261009/Kp_ap_Ap_SN_F107_since_1932.txt';
const GP_BY_CREATION = '/opt/data/sdn-archive/spacetrack/gp_history/by-creation';
const DEFAULT_WASM = process.env.SDN_AP_FULL_WASM || '/tmp/sdn-modules-0711/propagator/sdn-ap/.build-full/dist/isomorphic/module.wasm';

const arg = (flag, fallback = null) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
};

const isoNoZ = (ms) => new Date(ms).toISOString().replace(/Z$/, '');
const utcMs = (s) => Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
const dayMs = (d) => Date.parse(`${d}T00:00:00Z`);

async function openSdkDeps(wasmPath) {
  // Resolve from propagator/sdn-ap package if available so SDS version matches 0.7.11.
  const candPkg = path.resolve(path.dirname(wasmPath), '../../../package.json');
  const pkgJson = fs.existsSync(candPkg) ? candPkg : '/tmp/sdn-modules-0711/propagator/sdn-ap/package.json';
  const req = createRequire(pkgJson);
  const flatbuffers = await import(pathToFileURL(req.resolve('flatbuffers')).href);
  const sds = path.dirname(req.resolve('spacedatastandards.org/package.json'));
  const [OEM, OMM, OCM, PCF, SPW, RFM] = await Promise.all(
    ['OEM', 'OMM', 'OCM', 'PCF', 'SPW', 'RFM'].map((c) => import(pathToFileURL(path.join(sds, `lib/js/${c}/main.js`)).href)),
  );
  const { createStandaloneHarness } = await import(pathToFileURL(req.resolve('space-data-module-sdk/testing/isomorphic')).href);

  // Force scalar defaults where schema defaults overlap valid wire values (per sdn-ap test/lib/pcf.mjs).
  if (!SPW.SPW._patched1446) {
    const origF107 = SPW.SPW.addF107DataType;
    SPW.SPW.addF107DataType = (b, v) => { const w = b.force_defaults; b.forceDefaults(true); origF107(b, v); b.forceDefaults(w); };
    const origAp = SPW.SPW.addApAvg;
    SPW.SPW.addApAvg = (b, v) => { const w = b.force_defaults; b.forceDefaults(true); origAp(b, v); b.forceDefaults(w); };
    const origAtm = PCF.PCFForceModel.addAtmosphereModel;
    PCF.PCFForceModel.addAtmosphereModel = (b, v) => { const w = b.force_defaults; b.forceDefaults(true); origAtm(b, v); b.forceDefaults(w); };
    SPW.SPW._patched1446 = true;
  }
  return { flatbuffers, OEM, OMM, OCM, PCF, SPW, RFM, createStandaloneHarness };
}

const TYPE = (n) => ({ schemaName: `${n}.fbs`, fileIdentifier: `$${n}`, rootTypeName: n, wireFormat: 'flatbuffer' });

function makeWireHelpers(deps) {
  const { flatbuffers, OEM, OMM, PCF, SPW, RFM } = deps;

  function ommBytes(gp) {
    const t = Object.assign(new OMM.OMMT(), {
      CCSDS_OMM_VERS: 3.0,
      CREATION_DATE: gp.creationIso || '',
      ORIGINATOR: 'ST',
      OBJECT_NAME: gp.name || '',
      OBJECT_ID: gp.objectId || '',
      CENTER_NAME: 'EARTH',
      TIME_SYSTEM: OMM.timingStandard.UTC,
      MEAN_ELEMENT_THEORY: OMM.meanElementSource.SGP4,
      EPOCH: gp.epoch,
      MEAN_MOTION: gp.n,
      ECCENTRICITY: gp.e,
      INCLINATION: gp.inc,
      RA_OF_ASC_NODE: gp.raan,
      ARG_OF_PERICENTER: gp.argp,
      MEAN_ANOMALY: gp.ma,
      NORAD_CAT_ID: gp.norad >>> 0,
      BSTAR: gp.bstar,
      MEAN_MOTION_DOT: gp.ndot,
      MEAN_MOTION_DDOT: gp.nddot,
    });
    const b = new flatbuffers.Builder(512);
    OMM.OMM.finishOMMBuffer(b, t.pack(b));
    return b.asUint8Array().slice();
  }

  function flightPcfBytes(epochs, covariance = false) {
    const c = new PCF.PCFT();
    c.OUTPUT = Object.assign(new PCF.PCFOutputT(), {
      FRAME: PCF.pcfOutputFrame.TEME,
      EPOCHS: epochs,
      MAXIMUM_STATES: Math.max(64, epochs.length + 16),
      COVARIANCE: covariance,
    });
    const b = new flatbuffers.Builder(Math.max(1024, epochs.length * 48));
    PCF.PCF.finishPCFBuffer(b, c.pack(b));
    return b.asUint8Array().slice();
  }

  function fitPcfBytes({ ap, eccentricity }) {
    const c = new PCF.PCFT();
    c.THEORY = ap ? PCF.pcfTheory.AP : PCF.pcfTheory.SGP4XP;
    if (ap) {
      const tesseral = eccentricity > 0.048 ? 0 : 31;
      c.FORCES = Object.assign(new PCF.PCFForceModelT(), {
        EPHEMERIS_SOURCE: '',
        ATMOSPHERE_MODEL: PCF.pcfAtmosphereFamily.NRLMSISE00,
        WEATHER_SOURCE: PCF.pcfWeatherSource.RECORDS,
        HAS_MAXIMUM_TESSERAL_DEGREE: tesseral > 0,
        MAXIMUM_TESSERAL_DEGREE: tesseral,
        HAS_MAXIMUM_DEGREE: true,
        MAXIMUM_DEGREE: 20,
      });
    } else {
      c.FORCES = Object.assign(new PCF.PCFForceModelT(), {
        EPHEMERIS_SOURCE: '',
        ATMOSPHERE_MODEL: PCF.pcfAtmosphereFamily.JACCHIA70,
      });
    }
    c.FIT = Object.assign(new PCF.PCFFitPolicyT(), { WEATHER_HORIZON_DAYS: 30 });
    const b = new flatbuffers.Builder(512);
    PCF.PCF.finishPCFBuffer(b, c.pack(b));
    return b.asUint8Array().slice();
  }

  function oemTemeBytes(norad, states) {
    const rfm = Object.assign(
      new RFM.RFMT(RFM.RFMUnion.CelestialFrameWrapper, new RFM.CelestialFrameWrapperT(RFM.CelestialFrame.TEMEOFDATE)),
      { NAME: 'TEME' },
    );
    const lines = states.map((s) =>
      Object.assign(new OEM.ephemerisDataLineT(), {
        EPOCH: isoNoZ(s.ms),
        X: s.r[0],
        Y: s.r[1],
        Z: s.r[2],
        X_DOT: s.v[0],
        Y_DOT: s.v[1],
        Z_DOT: s.v[2],
      }),
    );
    const blk = Object.assign(new OEM.ephemerisDataBlockT(), {
      OBJECT: Object.assign(new OEM.CATT(), { OBJECT_NAME: `SAT-${norad}`, OBJECT_ID: `${norad}`, NORAD_CAT_ID: norad >>> 0 }),
      CENTER_NAME: 'EARTH',
      REFERENCE_FRAME: rfm,
      TIME_SYSTEM: OEM.timingStandard.UTC,
      START_TIME: lines[0].EPOCH,
      STOP_TIME: lines.at(-1).EPOCH,
      USEABLE_START_TIME: lines[0].EPOCH,
      USEABLE_STOP_TIME: lines.at(-1).EPOCH,
      EPHEMERIS_DATA_LINES: lines,
    });
    const oem = Object.assign(new OEM.OEMT(), {
      CCSDS_OEM_VERS: 2.0,
      CREATION_DATE: lines.at(-1).EPOCH,
      ORIGINATOR: 'SDN-AP',
      EPHEMERIS_DATA_BLOCK: [blk],
    });
    const b = new flatbuffers.Builder(Math.max(4096, lines.length * 104));
    OEM.OEM.finishOEMBuffer(b, oem.pack(b));
    return b.asUint8Array().slice();
  }

  function spwStreamBytes(rows) {
    const parts = rows.map((r) => {
      const spwProps = {
        DATE: r.date,
        F107_OBS: r.f107,
        F107_OBS_CENTER81: r.c81,
        AP_AVG: r.ap,
        F107_DATA_TYPE: r.prd ? SPW.F107DataType.PRD : SPW.F107DataType.OBS,
      };
      if (r.ap3h) {
        [spwProps.AP1, spwProps.AP2, spwProps.AP3, spwProps.AP4, spwProps.AP5, spwProps.AP6, spwProps.AP7, spwProps.AP8] = r.ap3h;
      }
      const b = new flatbuffers.Builder(256);
      SPW.SPW.finishSizePrefixedSPWBuffer(b, Object.assign(new SPW.SPWT(), spwProps).pack(b));
      return b.asUint8Array().slice();
    });
    return Buffer.concat(parts);
  }

  function decodeOemBlock(bytes) {
    const u = new Uint8Array(bytes);
    const prefixed = String.fromCharCode(...u.slice(8, 12)) === '$OEM';
    const root = prefixed ? OEM.OEM.getSizePrefixedRootAsOEM(new flatbuffers.ByteBuffer(u)) : OEM.OEM.getRootAsOEM(new flatbuffers.ByteBuffer(u));
    return root.unpack().EPHEMERIS_DATA_BLOCK[0];
  }

  return { ommBytes, flightPcfBytes, fitPcfBytes, oemTemeBytes, spwStreamBytes, decodeOemBlock };
}

function rtnError(rModel, pVcm, vVcm) {
  const rp = Math.hypot(pVcm[0], pVcm[1], pVcm[2]);
  const R = [pVcm[0] / rp, pVcm[1] / rp, pVcm[2] / rp];
  const nx = pVcm[1] * vVcm[2] - pVcm[2] * vVcm[1];
  const ny = pVcm[2] * vVcm[0] - pVcm[0] * vVcm[2];
  const nz = pVcm[0] * vVcm[1] - pVcm[1] * vVcm[0];
  const nn = Math.hypot(nx, ny, nz);
  const N = [nx / nn, ny / nn, nz / nn];
  const T = [N[1] * R[2] - N[2] * R[1], N[2] * R[0] - N[0] * R[2], N[0] * R[1] - N[1] * R[0]];
  const dx = [rModel[0] - pVcm[0], rModel[1] - pVcm[1], rModel[2] - pVcm[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return [dot(dx, R), dot(dx, T), dot(dx, N)];
}

function d2FromCovLine(cm, e) {
  if (!cm) return null;
  const a = cm.CX_X, b = cm.CY_X, c = cm.CY_Y, d = cm.CZ_X, f = cm.CZ_Y, g = cm.CZ_Z;
  if (![a, b, c, d, f, g].every(Number.isFinite)) return null;
  const det = a * (c * g - f * f) - b * (b * g - f * d) + d * (b * f - c * d);
  if (!(det > 0)) return null;
  const i00 = (c * g - f * f) / det, i01 = (d * f - b * g) / det, i02 = (b * f - c * d) / det;
  const i11 = (a * g - d * d) / det, i12 = (b * d - a * f) / det, i22 = (a * c - b * b) / det;
  const d2 = e[0] * (i00 * e[0] + i01 * e[1] + i02 * e[2]) + e[1] * (i01 * e[0] + i11 * e[1] + i12 * e[2]) + e[2] * (i02 * e[0] + i12 * e[1] + i22 * e[2]);
  const trace = a + c + g;
  return Number.isFinite(d2) && trace > 0 ? { d2, sig3d: Math.sqrt(trace) } : null;
}

async function createEvaluator(deps, wasmPath) {
  const wire = makeWireHelpers(deps);
  let h = await deps.createStandaloneHarness('browser', wasmPath, { surface: 'direct' });
  let ops = 0;

  async function reset() {
    await h.destroy();
    h = await deps.createStandaloneHarness('browser', wasmPath, { surface: 'direct' });
    ops = 0;
  }

  async function flySgp4(gp, msList) {
    if (!msList.length) return [];
    const rIng = await h.invoke({ methodId: 'ingest_omm', inputs: [{ portId: 'omm', typeRef: TYPE('OMM'), payload: wire.ommBytes(gp) }] });
    if (rIng.statusCode !== 0) return null;
    const ocm = new Uint8Array(rIng.outputs.find((o) => o.portId === 'ocm').payload);
    const rProp = await h.invoke({
      methodId: 'propagate',
      inputs: [
        { portId: 'ocm', typeRef: TYPE('OCM'), payload: ocm },
        { portId: 'configuration', typeRef: TYPE('PCF'), payload: wire.flightPcfBytes(msList.map(isoNoZ), false) },
      ],
    });
    if (rProp.statusCode !== 0) return null;
    const blk = wire.decodeOemBlock(rProp.outputs.find((o) => o.portId === 'ephemeris').payload);
    if (blk.EPHEMERIS_DATA_LINES.length !== msList.length) return null;
    return blk.EPHEMERIS_DATA_LINES.map((l, i) => ({ ms: msList[i], r: [l.X, l.Y, l.Z], v: [l.X_DOT, l.Y_DOT, l.Z_DOT] }));
  }

  async function buildPseudoEphemeris(sets) {
    const cur = sets.at(-1);
    const t0 = cur.epochMs;
    const fwdMs = [];
    for (let dt = 0; dt <= FWD_DAYS * DAY_MS; dt += STEP_MS) fwdMs.push(t0 + dt);
    const fwd = await flySgp4(cur, fwdMs);
    if (!fwd) return { error: 'sgp4-fwd-failed' };

    let hist = null;
    if (sets.length >= MIN_SETS) {
      const bySet = new Map();
      for (let ms = t0 - HIST_DAYS * DAY_MS; ms < t0; ms += STEP_MS) {
        let pick = null;
        for (const s of sets) {
          if (s.epochMs <= ms) pick = s;
          else break;
        }
        if (pick) {
          if (!bySet.has(pick)) bySet.set(pick, []);
          bySet.get(pick).push(ms);
        }
      }
      const states = [];
      let ok = true;
      for (const [s, msList] of bySet) {
        const tr = await flySgp4(s, msList);
        if (!tr) { ok = false; break; }
        states.push(...tr);
      }
      states.sort((a, b) => a.ms - b.ms);
      if (ok && states.length >= MIN_GRID_SHARE * ((HIST_DAYS * DAY_MS) / STEP_MS)) hist = states;
    }
    const armUsed = hist ? 'D5' : 'B3';
    const states = hist ? hist.concat(fwd) : fwd;
    return { armUsed, states, oem: wire.oemTemeBytes(cur.norad, states) };
  }

  async function fitAndFly({ oem, eccentricity, tTargetMs, ap, spwBytes }) {
    const rFit = await h.invoke({
      methodId: 'fit',
      inputs: [
        { portId: 'ephemeris', typeRef: TYPE('OEM'), payload: oem },
        { portId: 'configuration', typeRef: TYPE('PCF'), payload: wire.fitPcfBytes({ ap, eccentricity }) },
        ...(ap ? [{ portId: 'space_weather', typeRef: TYPE('SPW'), payload: spwBytes }] : []),
      ],
    });
    if (rFit.statusCode !== 0) {
      await reset();
      return { ok: false, error: `${rFit.errorCode ?? 'fit-err'}: ${String(rFit.errorMessage ?? '').slice(0, 120)}` };
    }
    const ocm = new Uint8Array(rFit.outputs.find((o) => o.portId === 'elements').payload);
    const rProp = await h.invoke({
      methodId: 'propagate',
      inputs: [
        { portId: 'ocm', typeRef: TYPE('OCM'), payload: ocm },
        { portId: 'configuration', typeRef: TYPE('PCF'), payload: wire.flightPcfBytes([isoNoZ(tTargetMs)], ap) },
      ],
    });
    if (rProp.statusCode !== 0) {
      return { ok: false, error: `${rProp.errorCode ?? 'prop-err'}: ${String(rProp.errorMessage ?? '').slice(0, 120)}` };
    }
    const blk = wire.decodeOemBlock(rProp.outputs.find((o) => o.portId === 'ephemeris').payload);
    const l = blk.EPHEMERIS_DATA_LINES[0];
    const cm = ap ? blk.COVARIANCE_MATRIX_LINES?.[0] ?? null : null;
    return { ok: true, r: [l.X, l.Y, l.Z], cm };
  }

  async function evaluateTask(task, sets, spwBytes) {
    ops += 1;
    if (ops >= 400) await reset();
    const cur = sets.at(-1);
    const tTargetMs = task.tUnix * 1000;
    const pVcm = task.eci.slice(0, 3);
    const vVcm = task.eci.slice(3, 6);

    const sgp4One = await flySgp4(cur, [tTargetMs]);
    if (!sgp4One) return { norad: task.norad, day: task.day, sgp4Ok: false, xpOk: false, apOk: false, error: 'sgp4-target-err' };
    const sgp4Rtn = rtnError(sgp4One[0].r, pVcm, vVcm);
    const sgp4Err3d = Math.hypot(...sgp4Rtn);
    const sgp4ParityKm = Math.hypot(
      sgp4Rtn[0] - task.refSgp4RtnKm[0],
      sgp4Rtn[1] - task.refSgp4RtnKm[1],
      sgp4Rtn[2] - task.refSgp4RtnKm[2],
    );

    const pseudo = await buildPseudoEphemeris(sets);
    if (pseudo.error) return { norad: task.norad, day: task.day, sgp4Ok: true, xpOk: false, apOk: false, error: pseudo.error };

    const xp = await fitAndFly({ oem: pseudo.oem, eccentricity: cur.e, tTargetMs, ap: false });
    const ap = await fitAndFly({ oem: pseudo.oem, eccentricity: cur.e, tTargetMs, ap: true, spwBytes });

    const xpRtn = xp.ok ? rtnError(xp.r, pVcm, vVcm) : null;
    const apRtn = ap.ok ? rtnError(ap.r, pVcm, vVcm) : null;
    const cov = ap.ok ? d2FromCovLine(ap.cm, [ap.r[0] - pVcm[0], ap.r[1] - pVcm[1], ap.r[2] - pVcm[2]]) : null;

    return {
      norad: task.norad,
      day: task.day,
      objBand: task.objBand,
      rowPerigee: task.rowPerigee,
      rowApogee: task.rowApogee,
      rcs: task.rcs,
      ageDays: (tTargetMs - cur.epochMs) / DAY_MS,
      refAgeDays: task.refSgp4AgeDays,
      vcmSig3dKm: Math.hypot(...task.vcmSig),
      nSets: sets.length,
      armUsed: pseudo.armUsed,
      sgp4Ok: true,
      sgp4Err3dKm: sgp4Err3d,
      sgp4RtnKm: sgp4Rtn,
      sgp4ParityKm,
      xpOk: xp.ok,
      xpErr3dKm: xpRtn ? Math.hypot(...xpRtn) : null,
      xpRtnKm: xpRtn,
      xpErr: xp.ok ? null : xp.error,
      apOk: ap.ok,
      apErr3dKm: apRtn ? Math.hypot(...apRtn) : null,
      apRtnKm: apRtn,
      apErr: ap.ok ? null : ap.error,
      apD2: cov ? cov.d2 : null,
      apSig3dKm: cov ? cov.sig3d : null,
    };
  }

  return { flySgp4, buildPseudoEphemeris, fitAndFly, evaluateTask, wire, destroy: () => h.destroy() };
}

function loadGfzObserved() {
  // Read ONLY date, 3h Ap (cols 15..22), daily Ap (col 23), and F10.7_obs (col 25).
  // Never read col 24 (sunspot number, CC BY-NC 4.0).
  const byDate = new Map();
  for (const line of fs.readFileSync(GFZ_PATH, 'latin1').split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const p = line.trim().split(/\s+/);
    if (p.length < 26) continue;
    const date = `${p[0]}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')}`;
    if (date < '2022-09-01' || date > '2023-05-01') continue;
    const ap3h = p.slice(15, 23).map(Number);
    const ap = Number(p[23]);
    const f107 = Number(p[25]);
    if (f107 > 0 && ap >= 0) byDate.set(date, { date, f107, ap, ap3h: ap3h.every((v) => v >= 0) ? ap3h : null });
  }
  return byDate;
}

function buildCausalSpwBytes(gfzByDate, scoredDay, spwStreamBytes) {
  const cutoffMs = dayMs(scoredDay);
  const prevDate = new Date(cutoffMs - DAY_MS).toISOString().slice(0, 10);
  const persist = gfzByDate.get(prevDate);
  if (!persist) throw new Error(`missing GFZ weather before ${scoredDay}`);

  // Build daily series over [scoredDay - 100d, scoredDay + 85d] so centered 81-day mean needs zero future data.
  const series = new Map();
  for (let ms = cutoffMs - 100 * DAY_MS; ms <= cutoffMs + 85 * DAY_MS; ms += DAY_MS) {
    const d = new Date(ms).toISOString().slice(0, 10);
    if (ms < cutoffMs && gfzByDate.has(d)) {
      series.set(d, { ...gfzByDate.get(d), prd: false });
    } else {
      series.set(d, { date: d, f107: persist.f107, ap: persist.ap, ap3h: null, prd: true });
    }
  }
  const rows = [];
  for (let ms = cutoffMs - 55 * DAY_MS; ms <= cutoffMs + 40 * DAY_MS; ms += DAY_MS) {
    const d = new Date(ms).toISOString().slice(0, 10);
    let sum = 0, cnt = 0;
    for (let k = -40; k <= 40; k += 1) {
      const kd = new Date(ms + k * DAY_MS).toISOString().slice(0, 10);
      const r = series.get(kd);
      if (r) { sum += r.f107; cnt += 1; }
    }
    const cur = series.get(d);
    rows.push({ date: d, f107: cur.f107, c81: sum / cnt, ap: cur.ap, ap3h: cur.ap3h, prd: cur.prd });
  }
  return spwStreamBytes(rows);
}

async function runCheck(wasmPath) {
  const deps = await openSdkDeps(wasmPath);
  const ev = await createEvaluator(deps, wasmPath);
  const t0 = Date.parse('2022-11-25T12:00:00Z');
  const gp = {
    norad: 99446,
    epoch: '2022-11-25T12:00:00.000',
    epochMs: t0,
    creationIso: '2022-11-25T12:05:00',
    n: 14.4,
    e: 0.002,
    inc: 98.5,
    raan: 120,
    argp: 45,
    ma: 10,
    bstar: 0.0001,
    ndot: 0,
    nddot: 0,
  };
  const spwRows = [];
  for (let ms = t0 - 50 * DAY_MS; ms <= t0 + 40 * DAY_MS; ms += DAY_MS) {
    spwRows.push({ date: new Date(ms).toISOString().slice(0, 10), f107: 120, c81: 120, ap: 10, ap3h: null, prd: ms >= t0 });
  }
  const spwBytes = ev.wire.spwStreamBytes(spwRows);
  const setsB3 = [gp];
  const targetMs = t0 + DAY_MS;
  const truth = (await ev.flySgp4(gp, [targetMs]))[0];
  const res = await ev.evaluateTask(
    { norad: gp.norad, day: '2022-11-26', tUnix: targetMs / 1000, eci: [...truth.r, ...truth.v], vcmSig: [0.02, 0.05, 0.02], objBand: '600-800', rowPerigee: 720, rowApogee: 750, rcs: 'MEDIUM', refSgp4AgeDays: 1, refSgp4RtnKm: [0, 0, 0] },
    setsB3,
    spwBytes,
  );
  const pseudoD5 = await ev.buildPseudoEphemeris([
    { ...gp, epoch: isoNoZ(t0 - 5 * DAY_MS), epochMs: t0 - 5 * DAY_MS },
    { ...gp, epoch: isoNoZ(t0 - 2 * DAY_MS), epochMs: t0 - 2 * DAY_MS },
    gp,
  ]);
  await ev.destroy();
  assert.equal(res.sgp4Ok, true);
  assert.equal(res.xpOk, true, `XP check failed: ${res.xpErr}`);
  assert.equal(res.apOk, true, `AP check failed: ${res.apErr}`);
  assert.equal(res.armUsed, 'B3');
  assert.equal(pseudoD5.armUsed, 'D5');
  assert.equal(pseudoD5.states.length, 2305);
  assert.ok(res.sgp4Err3dKm < 1e-6, `SGP4 self-check ${res.sgp4Err3dKm}`);
  assert.ok(res.xpErr3dKm < 0.5, `XP self-consistency ${res.xpErr3dKm}`);
  assert.ok(res.apErr3dKm < 0.5, `AP self-consistency ${res.apErr3dKm}`);
  assert.ok(Number.isFinite(res.apD2) && res.apD2 >= 0 && res.apSig3dKm > 0, `AP covariance invalid: d2=${res.apD2}, sig=${res.apSig3dKm}`);
  console.log(`CHECK PASSED: arm=${res.armUsed} (D5 states=${pseudoD5.states.length}), sgp4=${res.sgp4Err3dKm.toExponential(2)} km, xp=${res.xpErr3dKm.toFixed(4)} km, ap=${res.apErr3dKm.toFixed(4)} km, d2=${res.apD2.toFixed(4)}, sig3d=${res.apSig3dKm.toFixed(3)} km`);
}

if (isMainThread) {
  const wasmPath = arg('--wasm', DEFAULT_WASM);
  if (process.argv.includes('--check')) {
    await runCheck(wasmPath);
    process.exit(0);
  }
  const tasksPath = arg('--tasks');
  const outPath = arg('--out');
  const workersN = Number(arg('--workers', '8'));
  if (!tasksPath || !outPath) {
    console.error('Usage: node xp-ap-vs-vcm.mjs --tasks <json> --out <jsonl> [--workers 8] [--wasm <module.wasm>] | --check');
    process.exit(2);
  }

  const payload = JSON.parse(fs.readFileSync(tasksPath, 'utf8'));
  const tasks = payload.tasks;
  const wantedNorads = new Set(tasks.map((t) => t.norad));
  const tasksByDay = new Map();
  for (const t of tasks) {
    if (!tasksByDay.has(t.day)) tasksByDay.set(t.day, []);
    tasksByDay.get(t.day).push(t);
  }

  const deps = await openSdkDeps(wasmPath);
  const wire = makeWireHelpers(deps);
  const gfzByDate = loadGfzObserved();

  // Discover gp_history files
  const gpFiles = [];
  for (const y of ['2022', '2023']) {
    const dir = path.join(GP_BY_CREATION, y);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json.gz')).sort()) {
      gpFiles.push({ day: f.slice(0, 10), file: path.join(dir, f) });
    }
  }
  gpFiles.sort((a, b) => a.day.localeCompare(b.day));

  const outStream = fs.createWriteStream(outPath, { flags: 'w' });
  const workers = Array.from({ length: workersN }, () => new Worker(new URL(import.meta.url), { workerData: { wasmPath } }));
  const runWorkerBatch = (items, spwBytes) => {
    const chunks = Array.from({ length: workersN }, () => []);
    items.forEach((it, idx) => chunks[idx % workersN].push(it));
    return Promise.all(
      chunks.map((chunk, wi) =>
        chunk.length === 0
          ? Promise.resolve([])
          : new Promise((resolve, reject) => {
              const w = workers[wi];
              const onMsg = (msg) => { cleanup(); resolve(msg); };
              const onErr = (err) => { cleanup(); reject(err); };
              const cleanup = () => { w.off('message', onMsg); w.off('error', onErr); };
              w.on('message', onMsg);
              w.on('error', onErr);
              w.postMessage({ items: chunk, spwBytes });
            }),
      ),
    );
  };

  // Incrementally load GP history strictly before each scored UTC day D.
  const rawGpByNorad = new Map();
  let fi = 0;
  let totalDone = 0;
  const tStart = performance.now();

  for (const scoredDay of payload.days) {
    const cutoffMs = dayMs(scoredDay);
    while (fi < gpFiles.length && gpFiles[fi].day < scoredDay) {
      const rows = JSON.parse(zlib.gunzipSync(fs.readFileSync(gpFiles[fi].file)).toString('utf8'));
      for (const r of rows) {
        const norad = Number(r.NORAD_CAT_ID);
        if (!wantedNorads.has(norad)) continue;
        const createdMs = r.CREATION_DATE ? utcMs(r.CREATION_DATE) : NaN;
        if (!(createdMs < cutoffMs)) continue;
        if (!r.EPOCH) continue;
        const epochMs = utcMs(r.EPOCH);
        if (!Number.isFinite(epochMs)) continue;
        const n = Number(r.MEAN_MOTION), e = Number(r.ECCENTRICITY);
        if (!(n > 0.05) || !(e >= 0 && e < 0.995)) continue;
        if (!rawGpByNorad.has(norad)) rawGpByNorad.set(norad, []);
        rawGpByNorad.get(norad).push({
          norad,
          epoch: r.EPOCH,
          epochMs,
          creationIso: r.CREATION_DATE || '',
          createdMs,
          gpId: Number(r.GP_ID) || 0,
          name: r.OBJECT_NAME || '',
          objectId: r.OBJECT_ID || '',
          n,
          e,
          inc: Number(r.INCLINATION),
          raan: Number(r.RA_OF_ASC_NODE),
          argp: Number(r.ARG_OF_PERICENTER),
          ma: Number(r.MEAN_ANOMALY),
          bstar: Number(r.BSTAR) || 0,
          ndot: Number(r.MEAN_MOTION_DOT) || 0,
          nddot: Number(r.MEAN_MOTION_DDOT) || 0,
        });
      }
      fi += 1;
    }

    const dayTasks = tasksByDay.get(scoredDay) || [];
    if (!dayTasks.length) continue;

    // Build deduplicated <= 21d history per task
    const batch = [];
    for (const task of dayTasks) {
      const raw = (rawGpByNorad.get(task.norad) || []).slice();
      raw.sort((a, b) => a.epochMs - b.epochMs || a.createdMs - b.createdMs || a.gpId - b.gpId);
      const dedup = [];
      for (const x of raw) {
        if (dedup.length && Math.abs(x.epochMs - dedup.at(-1).epochMs) < 60000) {
          const prev = dedup.at(-1);
          if (x.createdMs < prev.createdMs || (x.createdMs === prev.createdMs && x.gpId < prev.gpId)) dedup[dedup.length - 1] = x;
        } else {
          dedup.push(x);
        }
      }
      if (!dedup.length) continue;
      const t0 = dedup.at(-1).epochMs;
      const sets = dedup.filter((x) => x.epochMs >= t0 - PRIOR_WINDOW_DAYS * DAY_MS);
      batch.push({ task, sets });
    }

    const spwBytes = buildCausalSpwBytes(gfzByDate, scoredDay, wire.spwStreamBytes);
    const resArrays = await runWorkerBatch(batch, spwBytes);
    for (const arr of resArrays) {
      for (const row of arr) {
        outStream.write(`${JSON.stringify(row)}\n`);
        totalDone += 1;
      }
    }
    const elapsedS = (performance.now() - tStart) / 1000;
    console.error(`${scoredDay}: ${dayTasks.length} tasks (cum ${totalDone}/${tasks.length}, ${elapsedS.toFixed(1)}s, ${(totalDone / elapsedS).toFixed(2)} pairs/s)`);
  }

  await new Promise((res) => outStream.end(res));
  await Promise.all(workers.map((w) => w.terminate()));
  console.error(`DONE ${totalDone} tasks in ${((performance.now() - tStart) / 1000).toFixed(1)}s`);
} else {
  const deps = await openSdkDeps(workerData.wasmPath);
  const evaluator = await createEvaluator(deps, workerData.wasmPath);
  parentPort.on('message', async ({ items, spwBytes }) => {
    const out = [];
    for (const { task, sets } of items) {
      out.push(await evaluator.evaluateTask(task, sets, spwBytes));
    }
    parentPort.postMessage(out);
  });
}
