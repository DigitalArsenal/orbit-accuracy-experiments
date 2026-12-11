// Reconstruct the historical weather recipe, with explicit availability evidence.
// An observation date is not a publication or retrieval timestamp. This is not
// acceptance evidence for a causal orbit product; see the dated plan amendment.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const DAY_MS = 86400000;
const dayStr = (ms) => new Date(ms).toISOString().slice(0, 10);
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const readCache = new Map();

function readArchivedInput(file, inputs, archiveRoot) {
  if (!readCache.has(file)) {
    const bytes = fs.readFileSync(file);
    const sidecar = `${file}.provenance.json`;
    const sidecarBytes = fs.existsSync(sidecar) ? fs.readFileSync(sidecar) : null;
    const p = sidecarBytes ? JSON.parse(sidecarBytes) : null;
    const sha256 = hash(bytes);
    const verified = p?.sha256 === sha256;
    const retrieved = verified && Number.isFinite(Date.parse(p.retrieved_utc)) ? new Date(p.retrieved_utc).toISOString() : null;
    readCache.set(file, { text: bytes.toString('utf8'), evidence: {
      path: path.relative(archiveRoot, file), sha256, bytes: bytes.length,
      readAt: new Date().toISOString(),
      provenanceSha256: sidecarBytes ? hash(sidecarBytes) : null,
      provenanceHashMatches: verified,
      availableToUsAt: retrieved,
      availabilityBasis: retrieved ? 'archive retrieval receipt; earlier acquisition is not established' : 'unknown',
      providerLastModified: verified ? p.last_modified ?? null : null,
      availabilityProblem: !p ? 'missing-provenance' : !verified ? 'provenance-hash-mismatch' : !retrieved ? 'missing-retrieval-time' : null,
    } });
  }
  const value = readCache.get(file);
  inputs.set(value.evidence.path, value.evidence);
  return value.text;
}

function loadGfzBase(archiveRoot, inputs) {
  const base = new Map();
  const f = path.join(archiveRoot, 'hac/gfz-kp/20261009/Kp_ap_Ap_SN_F107_since_1932.txt');
  if (fs.existsSync(f)) {
    for (const line of readArchivedInput(f, inputs, archiveRoot).split('\n')) {
      if (!line || line.startsWith('#')) continue;
      const p = line.trim().split(/\s+/);
      if (p.length < 27) continue;
      const y = Number(p[0]);
      if (y < 2024) continue;
      const date = `${y}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')}`;
      const ap3h = p.slice(15, 23).map(Number);
      let ap = Number(p[23]);
      if (ap < 0) {
        const v = ap3h.filter((x) => x >= 0);
        if (v.length) ap = v.reduce((a, b) => a + b, 0) / v.length;
      }
      const f107 = Number(p[25]);
      if (f107 > 0 && ap >= 0) {
        base.set(date, { f107, ap: Math.round(ap), ap3h: ap3h.every((x) => x >= 0) ? ap3h : null });
      }
    }
  }
  return base;
}

function findLatestSubdir(parentDir, cutoffDate) {
  if (!fs.existsSync(parentDir)) return null;
  let best = null;
  for (const name of fs.readdirSync(parentDir)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(name) && name <= cutoffDate && (!best || name > best)) best = name;
  }
  return best ? { dt: best, dir: path.join(parentDir, best) } : null;
}

export function buildArchivedSpwRecords({ archiveRoot = '/opt/data/sdn-archive', firstDate, lastDate, cutoffDate, evidencePath, sds }) {
  if (!evidencePath) throw new Error('Archived weather requires an evidencePath; retain it with the run.');
  for (const date of [firstDate, lastDate, cutoffDate]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || dayStr(Date.parse(`${date}T00:00:00Z`)) !== date) throw new Error(`Invalid weather date: ${date}`);
  }
  if (firstDate > lastDate) throw new Error('Weather firstDate exceeds lastDate.');
  const generatedAt = new Date().toISOString();
  const inputs = new Map();
  const methods = [];
  const { SPW_MOD, F107DataType, pack } = sds;
  const raw = new Map();
  for (const [d, v] of loadGfzBase(archiveRoot, inputs)) {
    if (d <= cutoffDate) raw.set(d, { ...v });
  }
  const gfzDir = findLatestSubdir(path.join(archiveRoot, 'hac/gfz-kp/2026'), cutoffDate);
  if (gfzDir) {
    const nf = path.join(gfzDir.dir, 'Kp_ap_Ap_SN_F107_nowcast.txt');
    if (fs.existsSync(nf)) {
      for (const line of readArchivedInput(nf, inputs, archiveRoot).split('\n')) {
        if (!line || line.startsWith('#')) continue;
        const p = line.trim().split(/\s+/);
        if (p.length < 27) continue;
        const y = Number(p[0]);
        if (y < 2024) continue;
        const date = `${y}-${p[1].padStart(2, '0')}-${p[2].padStart(2, '0')}`;
        if (date > cutoffDate) continue;
        const ap3h = p.slice(15, 23).map(Number);
        let ap = Number(p[23]);
        if (ap < 0) {
          const v = ap3h.filter((x) => x >= 0);
          if (v.length) ap = v.reduce((a, b) => a + b, 0) / v.length;
        }
        const f107 = Number(p[25]);
        const prev = raw.get(date);
        if (f107 > 0 && ap >= 0) {
          raw.set(date, { f107, ap: Math.round(ap), ap3h: ap3h.every((x) => x >= 0) ? ap3h : (prev?.ap3h ?? null) });
        } else if (ap >= 0 && prev) {
          raw.set(date, { ...prev, ap: Math.round(ap) });
        }
      }
    }
  }
  // Date-filtered NOAA overlay. Retrieval receipts below determine availability, not folder dates.
  const sgarf = new Map();
  const swpcDir = findLatestSubdir(path.join(archiveRoot, 'hac/noaa-swpc/2026'), cutoffDate);
  if (swpcDir) {
    const solarTxt = path.join(swpcDir.dir, 'daily-solar-indices.txt');
    if (fs.existsSync(solarTxt)) {
      for (const line of readArchivedInput(solarTxt, inputs, archiveRoot).split('\n')) {
        const m = /^(\d{4})\s+(\d{2})\s+(\d{2})\s+(\d+(?:\.\d+)?)/.exec(line.trim());
        if (!m) continue;
        const date = `${m[1]}-${m[2]}-${m[3]}`;
        const f107 = Number(m[4]);
        if (f107 > 0 && date <= cutoffDate) {
          const prev = raw.get(date) ?? { f107, ap: 10, ap3h: null };
          raw.set(date, { ...prev, f107 });
        }
      }
    }
    const geoTxt = path.join(swpcDir.dir, 'daily-geomagnetic-indices.txt');
    if (fs.existsSync(geoTxt)) {
      for (const line of readArchivedInput(geoTxt, inputs, archiveRoot).split('\n')) {
        if (!/^\d{4}\s+\d{2}\s+\d{2}/.test(line.trim())) continue;
        const date = `${line.slice(0, 4).trim()}-${line.slice(5, 7).trim().padStart(2, '0')}-${line.slice(8, 10).trim().padStart(2, '0')}`;
        if (date > cutoffDate) continue;
        const ap = Number(line.slice(58).trim().split(/\s+/)[0]);
        if (Number.isFinite(ap) && ap >= 0) {
          const prev = raw.get(date) ?? { f107: 120, ap: Math.round(ap), ap3h: null };
          raw.set(date, { ...prev, ap: Math.round(ap) });
        }
      }
    }
    const lagDays = Math.round((Date.parse(`${cutoffDate}T00:00:00Z`) - Date.parse(`${swpcDir.dt}T00:00:00Z`)) / DAY_MS);
    const sgarfPath = path.join(swpcDir.dir, 'sgarf.txt');
    if (lagDays <= 2 && fs.existsSync(sgarfPath)) {
      const txt = readArchivedInput(sgarfPath, inputs, archiveRoot);
      const fm = /Predicted\s+(\d{2})\s+([A-Za-z]{3})-\d{2}\s+[A-Za-z]{3}\s+(\d+)\/(\d+)\/(\d+)/.exec(txt);
      const am = /Predicted Afr\/Ap\s+\d{2}\s+[A-Za-z]{3}-\d{2}\s+[A-Za-z]{3}\s+\d+\/(\d+)-\d+\/(\d+)-\d+\/(\d+)/.exec(txt);
      if (fm && am) {
        const mm = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' }[fm[2]] ?? swpcDir.dt.slice(5, 7);
        const day0Ms = Date.parse(`${swpcDir.dt.slice(0, 4)}-${mm}-${fm[1]}T00:00:00Z`);
        for (let i = 0; i < 3; i++) {
          const dStr = dayStr(day0Ms + i * DAY_MS);
          if (dStr >= cutoffDate) sgarf.set(dStr, { f107: Number(fm[3 + i]), ap: Number(am[1 + i]) });
        }
      }
    }
  }

  // Build daily grid covering [firstDate - 45d, lastDate + 45d] for exact 81-day centered F10.7 average
  const firstMs = Date.parse(`${firstDate}T00:00:00Z`);
  const lastMs = Date.parse(`${lastDate}T00:00:00Z`);
  const cutMs = Date.parse(`${cutoffDate}T00:00:00Z`);
  const padStartMs = firstMs - 45 * DAY_MS;
  const padStopMs = lastMs + 45 * DAY_MS;
  const totalDays = Math.round((padStopMs - padStartMs) / DAY_MS) + 1;

  // The registered 27-day and 81-day averages include the cutoff day; disclose that observation below.
  const recent27F = [], recent81F = [], recent27A = [];
  for (let d = 0; d < 81; d++) {
    const e = raw.get(dayStr(cutMs - d * DAY_MS));
    if (e) {
      recent81F.push(e.f107);
      if (d < 27) { recent27F.push(e.f107); recent27A.push(e.ap); }
    }
  }
  const meanF27 = recent27F.length ? recent27F.reduce((a, b) => a + b, 0) / recent27F.length : 120;
  const meanF81 = recent81F.length ? recent81F.reduce((a, b) => a + b, 0) / recent81F.length : meanF27;
  const meanA27 = recent27A.length ? recent27A.reduce((a, b) => a + b, 0) / recent27A.length : 10;

  const series = new Array(totalDays);
  for (let i = 0; i < totalDays; i++) {
    const ms = padStartMs + i * DAY_MS;
    const d = dayStr(ms);
    if (ms <= cutMs && raw.has(d)) {
      const e = raw.get(d);
      series[i] = { date: d, f107: e.f107, ap: e.ap, ap3h: e.ap3h, isPrd: ms === cutMs, method: 'archived-observation' };
    } else if (ms <= cutMs) {
      // Fill any missing historical gap from previous day
      const prev = i > 0 ? series[i - 1] : { f107: meanF81, ap: Math.round(meanA27) };
      series[i] = { date: d, f107: prev.f107, ap: prev.ap, ap3h: null, isPrd: false, method: i > 0 ? 'historical-gap-carry-forward' : 'historical-gap-mean-or-default' };
    } else if (sgarf.has(d)) {
      const s = sgarf.get(d);
      series[i] = { date: d, f107: s.f107, ap: s.ap, ap3h: null, isPrd: true, method: 'archived-sgarf-forecast' };
    } else {
      // Registered 27-day recurrence and relaxation; input availability is assessed separately.
      const lead = Math.round((ms - cutMs) / DAY_MS);
      const b27 = i >= 27 ? series[i - 27] : null;
      const wRot = 0.65 * Math.exp(-lead / 27);
      const f107 = b27 ? wRot * b27.f107 + (1 - wRot) * meanF81 : meanF81;
      const ap = b27 ? Math.max(0, Math.round(0.35 * Math.exp(-lead / 14) * b27.ap + (1 - 0.35 * Math.exp(-lead / 14)) * meanA27)) : Math.round(meanA27);
      series[i] = { date: d, f107, ap, ap3h: null, isPrd: true, method: b27 ? '27-day-recurrence' : 'mean-or-default' };
    }
  }

  const outRecords = [];
  for (let i = 0; i < totalDays; i++) {
    const row = series[i];
    if (row.date < firstDate || row.date > lastDate) continue;
    let sum81 = 0, cnt81 = 0;
    for (let j = Math.max(0, i - 40); j <= Math.min(totalDays - 1, i + 40); j++) {
      sum81 += series[j].f107;
      cnt81++;
    }
    const props = {
      DATE: row.date,
      F107_OBS: Math.fround(row.f107),
      F107_OBS_CENTER81: Math.fround(sum81 / cnt81),
      AP_AVG: Math.max(0, Math.round(row.ap)),
      F107_DATA_TYPE: row.isPrd ? F107DataType.PRD : F107DataType.OBS,
    };
    if (row.ap3h) {
      [props.AP1, props.AP2, props.AP3, props.AP4, props.AP5, props.AP6, props.AP7, props.AP8] = row.ap3h;
    }
    outRecords.push(pack(Object.assign(new SPW_MOD.SPWT(), props), 'SPW', true));
    methods.push({ date: row.date, method: row.method, computedAt: generatedAt,
      observedDayEndsAt: row.method === 'archived-observation' ? new Date(Date.parse(`${row.date}T00:00:00Z`) + DAY_MS).toISOString() : null,
      sdsForecastFlag: row.isPrd, forecastStep: row.date > cutoffDate,
      threeHourAp: row.ap3h ? 'archive' : 'absent',
      centered81DayMethods: [...new Set(series.slice(Math.max(0, i - 40), i + 41).map((r) => r.method))] });
  }
  const inputEvidence = [...inputs.values()];
  const problems = inputEvidence.flatMap((i) => i.availabilityProblem ? [{ path: i.path, reason: i.availabilityProblem }]
    : Date.parse(i.availableToUsAt) > cutMs ? [{ path: i.path, reason: 'retrieved-after-cutoff', availableToUsAt: i.availableToUsAt }] : []);
  if (raw.has(cutoffDate)) problems.push({ date: cutoffDate, reason: 'cutoff-day-observation-not-complete-at-midnight' });
  if (!recent81F.length) problems.push({ reason: 'missing-history-uses-default-solar-flux-120' });
  if (!recent27A.length) problems.push({ reason: 'missing-history-uses-default-ap-10' });
  const evidence = {
    schemaVersion: 1, kind: 'archived-space-weather-reconstruction',
    assessment: problems.length ? 'hindcast' : 'availability-checked-replay',
    acceptanceEvidence: false,
    limitations: 'Weather-input audit only; does not establish orbit-input causality, independent truth, selector accuracy, or covariance realism. Archived daily values and the historical fill recipe are retained; no input is silently removed to claim causality.',
    cutoffAt: new Date(cutMs).toISOString(), generatedAt, firstDate, lastDate,
    allInputsAvailableToUsAt: inputEvidence.length && inputEvidence.every((i) => i.availableToUsAt)
      ? new Date(Math.max(...inputEvidence.map((i) => Date.parse(i.availableToUsAt)))).toISOString() : null,
    inputs: inputEvidence, availabilityProblems: problems,
    recipe: { centeredSolarMean: '81 days, mixing archived and generated rows; evaluated at generatedAt',
      baselineObservedDates: [...raw.keys()].filter((d) => d >= dayStr(cutMs - 80 * DAY_MS)).sort(),
      meanF27, meanF81, meanA27, observedRows: raw.size,
      paddedGridMethodCounts: Object.fromEntries([...new Set(series.map((r) => r.method))].map((m) => [m, series.filter((r) => r.method === m).length])) },
    rows: methods, recordsSha256: hash(Buffer.concat(outRecords)),
  };
  fs.mkdirSync(path.dirname(evidencePath), { recursive: true });
  fs.writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`);
  return outRecords;
}

