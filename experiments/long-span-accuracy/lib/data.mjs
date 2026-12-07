// Data loaders and FlatBuffer wire helpers for the long-span-accuracy experiment (#813 Piece 2).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;
export const isoNoZ = (ms) => new Date(ms).toISOString().replace(/Z$/, "");
export const utcMs = (s) => Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
export const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

export const TYPE = (n) => ({
  schemaName: `${n}.fbs`,
  fileIdentifier: `$${n}`,
  rootTypeName: n,
  wireFormat: "flatbuffer",
});

export function sizePrefix(records) {
  const out = new Uint8Array(records.reduce((n, r) => n + 4 + r.length, 0));
  const dv = new DataView(out.buffer);
  let at = 0;
  for (const r of records) {
    dv.setUint32(at, r.length, true);
    out.set(r, at + 4);
    at += 4 + r.length;
  }
  return out;
}

export async function loadSdnApDeps(wasmPath) {
  const candPkg = path.resolve(path.dirname(wasmPath), "../../../package.json");
  const pkgJson = fs.existsSync(candPkg)
    ? candPkg
    : path.resolve(path.dirname(wasmPath), "../../../../package.json");
  const req = createRequire(fs.existsSync(pkgJson) ? pkgJson : import.meta.url);
  const flatbuffers = await import(pathToFileURL(req.resolve("flatbuffers")).href);
  const sds = path.dirname(req.resolve("spacedatastandards.org/package.json"));
  const [OEM, OMM, OCM, PCF, SPW, RFM] = await Promise.all(
    ["OEM", "OMM", "OCM", "PCF", "SPW", "RFM"].map((c) =>
      import(pathToFileURL(path.join(sds, `lib/js/${c}/main.js`)).href),
    ),
  );
  const { createStandaloneHarness } = await import(
    pathToFileURL(req.resolve("space-data-module-sdk/testing/isomorphic")).href
  );

  // Force defaults where 0 is a valid wire enum/scalar (OBS=0, AP_AVG=0, NRLMSISE00=0).
  if (!SPW.SPW._patched813) {
    const origF107 = SPW.SPW.addF107DataType;
    SPW.SPW.addF107DataType = (b, v) => { const w = b.force_defaults; b.forceDefaults(true); origF107(b, v); b.forceDefaults(w); };
    const origAp = SPW.SPW.addApAvg;
    SPW.SPW.addApAvg = (b, v) => { const w = b.force_defaults; b.forceDefaults(true); origAp(b, v); b.forceDefaults(w); };
    const origAtm = PCF.PCFForceModel.addAtmosphereModel;
    PCF.PCFForceModel.addAtmosphereModel = (b, v) => { const w = b.force_defaults; b.forceDefaults(true); origAtm(b, v); b.forceDefaults(w); };
    SPW.SPW._patched813 = true;
  }
  return { flatbuffers, OEM, OMM, OCM, PCF, SPW, RFM, createStandaloneHarness };
}

export function makeWire(deps) {
  const { flatbuffers, OEM, OMM, OCM, PCF, SPW, RFM } = deps;

  function ommBytes(gp) {
    const t = Object.assign(new OMM.OMMT(), {
      CCSDS_OMM_VERS: 3.0,
      CREATION_DATE: gp.creationIso || "",
      ORIGINATOR: "ST",
      OBJECT_NAME: gp.name || "",
      OBJECT_ID: gp.objectId || "",
      CENTER_NAME: "EARTH",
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

  function oemBytes(norad, states, frameName = "TEME") {
    const frameEnum = frameName === "GCRF" ? RFM.CelestialFrame.GCRF : RFM.CelestialFrame.TEMEOFDATE;
    const rfm = Object.assign(
      new RFM.RFMT(RFM.RFMUnion.CelestialFrameWrapper, new RFM.CelestialFrameWrapperT(frameEnum)),
      { NAME: frameName },
    );
    const lines = states.map((s) =>
      Object.assign(new OEM.ephemerisDataLineT(), {
        EPOCH: isoNoZ(s.ms),
        X: s.r[0], Y: s.r[1], Z: s.r[2],
        X_DOT: s.v[0], Y_DOT: s.v[1], Z_DOT: s.v[2],
      }),
    );
    const blk = Object.assign(new OEM.ephemerisDataBlockT(), {
      OBJECT: Object.assign(new OEM.CATT(), {
        OBJECT_NAME: `SAT-${norad}`,
        OBJECT_ID: `${norad}`,
        NORAD_CAT_ID: norad >>> 0,
      }),
      CENTER_NAME: "EARTH",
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
      ORIGINATOR: "SDN-AP",
      EPHEMERIS_DATA_BLOCK: [blk],
    });
    const b = new flatbuffers.Builder(Math.max(4096, lines.length * 104));
    OEM.OEM.finishOEMBuffer(b, oem.pack(b));
    return b.asUint8Array().slice();
  }

  function fitPcfBytes({ ap, eccentricity, weatherHorizonDays = 30 }) {
    const c = new PCF.PCFT();
    c.THEORY = ap ? PCF.pcfTheory.AP : PCF.pcfTheory.SGP4XP;
    if (ap) {
      const tesseral = eccentricity > 0.048 ? 0 : 31;
      c.FORCES = Object.assign(new PCF.PCFForceModelT(), {
        EPHEMERIS_SOURCE: "",
        ATMOSPHERE_MODEL: PCF.pcfAtmosphereFamily.NRLMSISE00,
        WEATHER_SOURCE: PCF.pcfWeatherSource.RECORDS,
        HAS_MAXIMUM_TESSERAL_DEGREE: tesseral > 0,
        MAXIMUM_TESSERAL_DEGREE: tesseral,
        HAS_MAXIMUM_DEGREE: true,
        MAXIMUM_DEGREE: 20,
      });
    } else {
      c.FORCES = Object.assign(new PCF.PCFForceModelT(), {
        EPHEMERIS_SOURCE: "",
        ATMOSPHERE_MODEL: PCF.pcfAtmosphereFamily.JACCHIA70,
      });
    }
    c.FIT = Object.assign(new PCF.PCFFitPolicyT(), { WEATHER_HORIZON_DAYS: weatherHorizonDays });
    const b = new flatbuffers.Builder(512);
    PCF.PCF.finishPCFBuffer(b, c.pack(b));
    return b.asUint8Array().slice();
  }

  function propPcfBytes({ startMs, stopMs, stepSeconds = 600, frame = "GCRF", covariance = false, maxStates = 30000 }) {
    const c = new PCF.PCFT();
    c.OUTPUT = Object.assign(new PCF.PCFOutputT(), {
      FRAME: PCF.pcfOutputFrame[frame],
      START_TIME: isoNoZ(startMs),
      STOP_TIME: isoNoZ(stopMs),
      STEP_SECONDS: stepSeconds,
      MAXIMUM_STATES: maxStates,
      COVARIANCE: covariance,
    });
    const b = new flatbuffers.Builder(512);
    PCF.PCF.finishPCFBuffer(b, c.pack(b));
    return b.asUint8Array().slice();
  }

  function epochsPcfBytes({
    blendWindowSeconds = 3600,
    blendShape = "HERMITE",
    selection = "LATEST_BEFORE",
    startMs = null,
    stopMs = null,
    stepSeconds = 600,
    frame = "GCRF",
    covariance = true,
    maxStates = 30000,
  }) {
    const c = new PCF.PCFT();
    c.EPOCH_STORE = Object.assign(new PCF.PCFEpochStoreT(), {
      CACHE_DAYS: 0,
      MAX_SETS_PER_OBJECT: 0,
      SELECTION: PCF.pcfEpochSelection[selection],
      BLEND_WINDOW_SECONDS: blendWindowSeconds,
      BLEND_SHAPE: PCF.pcfBlendShape[blendShape],
    });
    if (startMs !== null && stopMs !== null) {
      c.OUTPUT = Object.assign(new PCF.PCFOutputT(), {
        FRAME: PCF.pcfOutputFrame[frame],
        START_TIME: isoNoZ(startMs),
        STOP_TIME: isoNoZ(stopMs),
        STEP_SECONDS: stepSeconds,
        MAXIMUM_STATES: maxStates,
        COVARIANCE: covariance,
      });
    }
    const b = new flatbuffers.Builder(512);
    PCF.PCF.finishPCFBuffer(b, c.pack(b));
    return b.asUint8Array().slice();
  }

  function buildGfzSpwStream(gfzPath, minDate = "2026-03-01", maxDate = "2026-09-15") {
    const lines = fs.readFileSync(gfzPath, "utf8").split("\n");
    const rawRows = [];
    for (const line of lines) {
      if (!line || line.startsWith("#")) continue;
      const p = line.trim().split(/\s+/);
      if (p.length < 27) continue;
      const date = `${p[0]}-${p[1].padStart(2, "0")}-${p[2].padStart(2, "0")}`;
      if (date < "2026-01-01" || date > "2026-10-31") continue;
      // Only Kp/ap/Ap and F10.7 (CC BY 4.0); never sunspot number (CC BY-NC 4.0).
      const ap3h = p.slice(15, 23).map(Number);
      const ap = Number(p[23]);
      const f107 = Number(p[25]);
      rawRows.push({ date, f107, ap: ap >= 0 ? Math.round(ap) : null, ap3h });
    }
    for (let i = 0; i < rawRows.length; i++) {
      if (rawRows[i].f107 <= 0) rawRows[i].f107 = rawRows[i - 1]?.f107 ?? 120;
      if (rawRows[i].ap === null) rawRows[i].ap = rawRows[i - 1]?.ap ?? 10;
    }
    const parts = [];
    for (let i = 0; i < rawRows.length; i++) {
      const r = rawRows[i];
      if (r.date < minDate || r.date > maxDate) continue;
      let sum = 0, cnt = 0;
      for (let j = Math.max(0, i - 40); j <= Math.min(rawRows.length - 1, i + 40); j++) {
        sum += rawRows[j].f107;
        cnt++;
      }
      const props = {
        DATE: r.date,
        F107_OBS: r.f107,
        F107_OBS_CENTER81: sum / cnt,
        AP_AVG: r.ap,
        F107_DATA_TYPE: SPW.F107DataType.OBS,
      };
      if (r.ap3h.every((v) => v >= 0)) {
        [props.AP1, props.AP2, props.AP3, props.AP4, props.AP5, props.AP6, props.AP7, props.AP8] = r.ap3h;
      }
      const b = new flatbuffers.Builder(256);
      SPW.SPW.finishSizePrefixedSPWBuffer(b, Object.assign(new SPW.SPWT(), props).pack(b));
      parts.push(b.asUint8Array().slice());
    }
    return { spwBytes: Buffer.concat(parts), sha256: sha256(fs.readFileSync(gfzPath)) };
  }

  function decodeOemBlocks(bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const out = [];
    if (u.byteLength >= 8 && String.fromCharCode(u[4], u[5], u[6], u[7]) === "$OEM") {
      out.push(OEM.OEM.getRootAsOEM(new flatbuffers.ByteBuffer(u)).unpack());
      return out;
    }
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    for (let off = 0; off + 8 <= u.byteLength;) {
      const len = dv.getUint32(off, true);
      if (len === 0 || off + 4 + len > u.byteLength) break;
      out.push(OEM.OEM.getRootAsOEM(new flatbuffers.ByteBuffer(u.subarray(off + 4, off + 4 + len))).unpack());
      off += 4 + len;
    }
    return out;
  }

  function readOcmMeta(ocmBytes) {
    const ocm = OCM.OCM.getRootAsOCM(new flatbuffers.ByteBuffer(ocmBytes)).unpack();
    return {
      epoch: ocm.MEAN_ELEMENTS?.EPOCH ?? ocm.METADATA?.EPOCH_TZERO ?? "",
      epochMs: utcMs(ocm.MEAN_ELEMENTS?.EPOCH ?? ocm.METADATA?.EPOCH_TZERO ?? ""),
      eccentricity: ocm.MEAN_ELEMENTS?.ECCENTRICITY ?? 0,
      hasCov: (ocm.COVARIANCE_DATA?.length ?? 0) > 0,
    };
  }

  return {
    ommBytes,
    oemBytes,
    fitPcfBytes,
    propPcfBytes,
    epochsPcfBytes,
    buildGfzSpwStream,
    decodeOemBlocks,
    readOcmMeta,
  };
}

export function loadGpHistoryForObjects(gpRoot, noradSet, startDay = "2026-03-20", stopDay = "2026-08-14") {
  const byObject = new Map([...noradSet].map((n) => [n, []]));
  const yearDir = path.join(gpRoot, "2026");
  const files = fs.readdirSync(yearDir)
    .filter((n) => n.endsWith(".json.gz") && n.slice(0, 10) >= startDay && n.slice(0, 10) <= stopDay)
    .sort();
  const seenId = new Set();
  for (const name of files) {
    const raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(yearDir, name))));
    for (const g of raw) {
      const norad = Number(g.NORAD_CAT_ID);
      if (!byObject.has(norad)) continue;
      if (g.MEAN_ELEMENT_THEORY !== "SGP4" || String(g.EPHEMERIS_TYPE) !== "0") continue;
      const gpId = String(g.GP_ID);
      if (seenId.has(gpId)) continue;
      seenId.add(gpId);
      const epochMs = utcMs(g.EPOCH);
      const creationMs = g.CREATION_DATE ? utcMs(g.CREATION_DATE) : epochMs;
      byObject.get(norad).push({
        norad,
        gpId,
        name: g.OBJECT_NAME || "",
        objectId: g.OBJECT_ID || "",
        epoch: g.EPOCH,
        epochMs,
        creationIso: g.CREATION_DATE || "",
        creationMs,
        n: Number(g.MEAN_MOTION),
        e: Number(g.ECCENTRICITY),
        inc: Number(g.INCLINATION),
        raan: Number(g.RA_OF_ASC_NODE),
        argp: Number(g.ARG_OF_PERICENTER),
        ma: Number(g.MEAN_ANOMALY),
        bstar: Number(g.BSTAR),
        ndot: Number(g.MEAN_MOTION_DOT),
        nddot: Number(g.MEAN_MOTION_DDOT),
      });
    }
  }
  for (const [norad, list] of byObject) {
    list.sort((a, b) => a.epochMs - b.epochMs || a.creationMs - b.creationMs);
    const dedup = [];
    for (const s of list) {
      const prev = dedup.at(-1);
      if (prev && Math.abs(s.epochMs - prev.epochMs) <= 60_000) {
        if (s.creationMs >= prev.creationMs) dedup[dedup.length - 1] = s;
      } else {
        dedup.push(s);
      }
    }
    byObject.set(norad, dedup);
  }
  return { byObject, fileCount: files.length };
}

export function indexReferenceEntries(refRoots, noradSet, minIso = "2026-04-01", maxIso = "2026-08-20") {
  const byObject = new Map([...noradSet].map((n) => [n, []]));
  for (const root of refRoots) {
    if (!fs.existsSync(root)) continue;
    for (const d of fs.readdirSync(root).sort()) {
      if (/^(ESA0OPSFIN|GFZ0MGXRAP|IGS0OPSFIN)_202[45]/.test(d)) continue;
      if (/^GFZOP_RSO_L6[45]_G_2025/.test(d)) continue;
      if (/^SW_OPER_SP3[ABC]COM_2__202[45]/.test(d)) continue;
      if (/^S1[ACD]_OPER_AUX_POEORB_OPOD_2025/.test(d)) continue;
      if (/\.(25\d{4})\./.test(d)) continue;
      const idxPath = path.join(root, d, "index.json");
      if (!fs.existsSync(idxPath)) continue;
      const idx = JSON.parse(fs.readFileSync(idxPath, "utf8"));
      for (const o of idx.objects ?? []) {
        if (!byObject.has(o.norad)) continue;
        const st = o.start?.slice(0, 10) || "";
        const sp = o.stop?.slice(0, 10) || "";
        if (sp < minIso || st > maxIso) continue;
        byObject.get(o.norad).push({
          product: d,
          startMs: utcMs(o.start),
          stopMs: utcMs(o.stop),
          file: path.join(root, d, o.file),
        });
      }
    }
  }
  for (const list of byObject.values()) {
    list.sort((a, b) => a.startMs - b.startMs || a.product.localeCompare(b.product));
  }
  return byObject;
}

export function loadTruthDropSet(repoRoot) {
  const drop = new Set();
  const flagsPath = path.join(repoRoot, "experiments/truth-gate/flags.json");
  if (fs.existsSync(flagsPath)) {
    const j = JSON.parse(fs.readFileSync(flagsPath, "utf8"));
    for (const f of j.flags ?? []) {
      if (f.action === "drop") {
        drop.add(`${f.product}|${f.norad}|${Date.parse(f.epoch)}`);
      }
    }
  }
  return drop;
}

export function loadObjectReferenceSeries(entries, wire, minMs, maxMs, { norad = 0, dropSet = null } = {}) {
  const byMs = new Map();
  for (const e of entries) {
    if (e.stopMs < minMs - 900_000 || e.startMs > maxMs + 900_000) continue;
    const raw = fs.readFileSync(e.file);
    for (const oem of wire.decodeOemBlocks(raw)) {
      for (const blk of oem.EPHEMERIS_DATA_BLOCK ?? []) {
        const lines = blk.EPHEMERIS_DATA_LINES ?? [];
        const covs = blk.COVARIANCE_MATRIX_LINES ?? [];
        const dtMs = lines.length > 1 ? Math.abs(utcMs(lines[1].EPOCH) - utcMs(lines[0].EPOCH)) : 300_000;
        const dense = dtMs > 0 && dtMs <= 35_000;
        const covByEpoch = new Map();
        for (const c of covs) covByEpoch.set(c.EPOCH, c);
        for (const l of lines) {
          const ms = utcMs(l.EPOCH);
          if (ms < minMs - 900_000 || ms > maxMs + 900_000) continue;
          if (dropSet && dropSet.has(`${e.product}|${norad}|${ms}`)) continue;
          if (dense) {
            const mod = ((ms % 300_000) + 300_000) % 300_000;
            if (mod > 35_000 && mod < 265_000) continue;
          }
          const r = [l.X, l.Y, l.Z];
          const v = [l.X_DOT, l.Y_DOT, l.Z_DOT];
          if (r.some((x) => x === 0 || !Number.isFinite(x)) || Math.hypot(...r) < 6357) continue;
          if (!byMs.has(ms)) {
            const cm = covByEpoch.get(l.EPOCH) ?? null;
            byMs.set(ms, {
              ms,
              r,
              v,
              p3: cm ? [cm.CX_X, cm.CY_X, cm.CY_Y, cm.CZ_X, cm.CZ_Y, cm.CZ_Z] : null,
            });
          }
        }
      }
    }
  }
  const series = [...byMs.values()].sort((a, b) => a.ms - b.ms);
  // Screen out radius jumps > 10 km and trapezoid consistency jumps > 10 km (truth-gate standard).
  return series.filter((s, k) => {
    const r = Math.hypot(...s.r);
    const prev = series[k - 1];
    const next = series[k + 1];
    if (prev && next && next.ms - prev.ms <= 1_800_000) {
      const exp = (Math.hypot(...prev.r) + Math.hypot(...next.r)) / 2;
      if (Math.abs(r - exp) > 10) return false;
      const dt1 = (s.ms - prev.ms) * 1e-3;
      const dt2 = (next.ms - s.ms) * 1e-3;
      if (dt1 > 0 && dt2 > 0) {
        const j1 = Math.hypot(
          s.r[0] - prev.r[0] - 0.5 * (prev.v[0] + s.v[0]) * dt1,
          s.r[1] - prev.r[1] - 0.5 * (prev.v[1] + s.v[1]) * dt1,
          s.r[2] - prev.r[2] - 0.5 * (prev.v[2] + s.v[2]) * dt1,
        );
        const j2 = Math.hypot(
          next.r[0] - s.r[0] - 0.5 * (s.v[0] + next.v[0]) * dt2,
          next.r[1] - s.r[1] - 0.5 * (s.v[1] + next.v[1]) * dt2,
          next.r[2] - s.r[2] - 0.5 * (s.v[2] + next.v[2]) * dt2,
        );
        if (j1 > 10 && j2 > 10) return false;
      }
    }
    return true;
  });
}

export function stateAtHermite(series, tMs, maxBracketSec = 900) {
  if (!series.length) return null;
  let lo = 0, hi = series.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].ms < tMs) lo = mid + 1;
    else hi = mid;
  }
  if (lo < series.length && Math.abs(series[lo].ms - tMs) <= 50) return series[lo];
  if (lo > 0 && Math.abs(series[lo - 1].ms - tMs) <= 50) return series[lo - 1];
  if (lo === 0 || lo >= series.length) return null;
  const s0 = series[lo - 1];
  const s1 = series[lo];
  const dt = (s1.ms - s0.ms) * 1e-3;
  if (!(dt > 0 && dt <= maxBracketSec)) return null;
  const u = ((tMs - s0.ms) * 1e-3) / dt;
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  const dh00 = (6 * u2 - 6 * u) / dt;
  const dh10 = 3 * u2 - 4 * u + 1;
  const dh01 = (-6 * u2 + 6 * u) / dt;
  const dh11 = 3 * u2 - 2 * u;
  const r = [0, 0, 0], v = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    r[k] = h00 * s0.r[k] + h10 * dt * s0.v[k] + h01 * s1.r[k] + h11 * dt * s1.v[k];
    v[k] = dh00 * s0.r[k] + dh10 * s0.v[k] + dh01 * s1.r[k] + dh11 * s1.v[k];
  }
  return { ms: tMs, r, v, p3: u <= 0.5 ? s0.p3 : s1.p3 };
}
