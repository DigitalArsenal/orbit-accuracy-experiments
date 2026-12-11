import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const CONFIG = JSON.parse(fs.readFileSync(path.join(HERE, 'config.json')));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (root, ...args) => execFileSync('git', ['-C', root, ...args], { maxBuffer: 256 << 20 });
const [command, ...argv] = process.argv.slice(2);
const args = {};
for (let i = 0; i < argv.length; i += 2) {
  if (!argv[i].startsWith('--') || !argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`Invalid option ${argv[i]}`);
  args[argv[i].slice(2)] = argv[i + 1];
}
const required = (key) => { if (!args[key]) throw new Error(`Required: --${key}`); return args[key]; };
const archive = path.resolve(args.archive ?? process.env.SDN_ARCHIVE ?? '/opt/data/sdn-archive');
const now = () => new Date().toISOString();
const freshJson = (file, doc) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const bytes = Buffer.from(`${JSON.stringify(doc, null, 2)}\n`);
  fs.writeFileSync(file, bytes, { flag: 'wx' });
  return sha(bytes);
};
const jsonl = (bytes) => bytes.toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const positive = (v) => Number.isFinite(v) && v > 0;
const median = (values) => {
  const a = [...values].sort((a, b) => a - b), n = a.length;
  return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null;
};

function committed() {
  if (!CONFIG.frozen) throw new Error('Historical regression plan is not frozen.');
  const sources = {};
  for (const name of ['PLAN.md', 'config.json', 'run.mjs']) {
    const rel = `experiments/drag-term-sigma-463/${name}`, bytes = fs.readFileSync(path.join(ROOT, rel));
    if (!git(ROOT, 'show', `HEAD:${rel}`).equals(bytes)) throw new Error(`Commit ${rel} before reading data.`);
    sources[rel] = sha(bytes);
  }
  return { commit: git(ROOT, 'rev-parse', 'HEAD').toString().trim(), sources };
}

function metrics(windows, rows) {
  const wanted = new Map(windows.map((w) => [w.key, w])), selected = new Map();
  for (const r of rows) {
    if (!wanted.has(r.key) || r.theory !== 'AP' || r.arcH !== CONFIG.arcHours) continue;
    if (selected.has(r.key)) throw new Error(`Duplicate candidate row: ${r.key}`);
    selected.set(r.key, r);
  }
  return Object.fromEntries(Object.entries(CONFIG.groups).map(([group, expected]) => {
    const zs = [], missing = [], failures = [];
    for (const w of windows.filter((w) => w.group === group)) {
      const r = selected.get(w.key), f = r?.fit;
      if (!r) missing.push(w.key);
      else if (r.error || r.apError || r.group !== group || !positive(f?.b) || !positive(f?.sigmaLnB) || f?.converged !== true) failures.push({ key: w.key, reason: r.error ?? r.apError ?? (f?.converged !== true ? 'candidate-fit-not-confirmed-converged' : 'invalid-drag-term-or-sigma') });
      else zs.push(Math.abs(Math.log(f.b / w.referenceB)) / f.sigmaLnB);
    }
    const complete = zs.length === expected && !missing.length && !failures.length;
    const med = median(zs), beyondThree = zs.filter((z) => z > 3).length;
    return [group, { expected, scored: zs.length, missing, failures, medianAbsoluteZ: med,
      beyondThree, beyondThreeShare: beyondThree / expected,
      coverage95: zs.filter((z) => z <= 1.96).length / expected,
      complete, pass: complete && med <= CONFIG.medianAbsoluteZMaximum && beyondThree / expected <= CONFIG.beyondThreeShareMaximum }];
  }));
}

function prepare(provenance) {
  const inputs = [], references = new Map();
  const read = (rel) => {
    if (/udl|credential|private.key|\.secrets/i.test(rel)) throw new Error('Disallowed input path.');
    const bytes = fs.readFileSync(path.join(archive, rel));
    inputs.push({ path: rel, sha256: sha(bytes), bytes: bytes.length, readAt: now(), availableToUsAt: null, availabilityBasis: 'original acquisition time not established by these stored rows' });
    return bytes;
  };
  const baselineBytes = read(CONFIG.baselineRows);
  if (sha(baselineBytes) !== CONFIG.baselineRowsSha256) throw new Error('Historical baseline rows changed.');
  const baseline = jsonl(baselineBytes).filter((r) => r.theory === 'AP' && r.arcH === CONFIG.arcHours && CONFIG.groups[r.group]
    && (r.group !== 'P' || CONFIG.strongDragObjects.includes(r.name)));
  const wanted = new Set(baseline.map((r) => r.key));
  for (const name of fs.readdirSync(path.join(archive, CONFIG.numericalDirectory)).filter((n) => /^rows-truth-.*\.jsonl$/.test(n)).sort()) {
    const rel = path.join(CONFIG.numericalDirectory, name);
    for (const r of jsonl(read(rel))) {
      if (!wanted.has(r.key) || r.arcH !== CONFIG.arcHours) continue;
      const a = r.arms?.FFMq, b = a?.parameters?.find((p) => p.kind === 'DRAG_AREA_OVER_MASS')?.value;
      if (!a?.ok || !positive(b)) continue;
      if (a.arm !== 'L70S') throw new Error(`Reference is not original L70S: ${r.key}`);
      const old = references.get(r.key);
      if (old && old.b !== b) throw new Error(`Conflicting archived reference terms: ${r.key}`);
      const ref = { path: rel, fitOk: a.fitOk ?? null, termination: a.termination ?? null, numericalBuild: r.env?.ffm ?? null };
      if (old) old.sources.push(ref); else references.set(r.key, { b, sources: [ref] });
    }
  }
  const windows = [], excluded = [];
  for (const r of baseline) {
    const f = r.fit, ref = references.get(r.key);
    if (!positive(f?.b) || !positive(f?.sigmaLnB) || !ref) { excluded.push({ key: r.key, reason: !ref ? 'no-original-numerical-term' : 'no-original-ap-term-and-sigma' }); continue; }
    if (r.ap?.sha256 !== CONFIG.baselineWasmSha256) throw new Error(`Baseline module mismatch: ${r.key}`);
    windows.push({ key: r.key, group: r.group, name: r.name, cutoffAt: `${r.key.split('|').at(-1)}T00:00:00.000Z`,
      arcHours: CONFIG.arcHours, baselineB: f.b, baselineSigmaLogB: f.sigmaLnB, referenceB: ref.b, referenceSources: ref.sources });
  }
  windows.sort((a, b) => a.key.localeCompare(b.key));
  if (new Set(windows.map((w) => w.key)).size !== windows.length) throw new Error('Duplicate historical window.');
  const baselineMetrics = metrics(windows, baseline);
  for (const [g, expected] of Object.entries(CONFIG.historicalBaseline)) {
    const got = baselineMetrics[g];
    if (!got.complete || Number(got.medianAbsoluteZ.toFixed(2)) !== expected.medianRounded || got.beyondThree !== expected.beyondThree) throw new Error(`Published baseline did not reproduce: ${g}: ${JSON.stringify(got)}`);
  }
  const doc = { schemaVersion: 1, purpose: CONFIG.purpose, assessment: 'hindcast', independentValidation: false,
    preparedAt: now(), provenance, configSha256: sha(fs.readFileSync(path.join(HERE, 'config.json'))),
    archiveRoot: archive, inputs, windows, excludedBaselineRows: excluded, baselineMetrics,
    windowIdentitySha256: sha(windows.map((w) => w.key).join('\n')), gates: { medianAbsoluteZMaximum: 1, beyondThreeShareMaximum: 0.05 } };
  const digest = freshJson(required('out'), doc);
  console.log(JSON.stringify({ manifest: args.out, sha256: digest, windows: windows.length, baselineMetrics }));
}

function readManifest() {
  const bytes = fs.readFileSync(required('manifest'));
  if (sha(bytes) !== required('manifest-sha')) throw new Error('Manifest SHA-256 mismatch.');
  const doc = JSON.parse(bytes);
  if (doc.configSha256 !== sha(fs.readFileSync(path.join(HERE, 'config.json')))) throw new Error('Manifest uses another registration.');
  for (const i of doc.inputs) {
    if (/udl|credential|private.key|\.secrets/i.test(i.path) || path.isAbsolute(i.path) || i.path.split(path.sep).includes('..')) throw new Error('Disallowed manifest input path.');
    if (sha(fs.readFileSync(path.join(doc.archiveRoot, i.path))) !== i.sha256) throw new Error(`Archived input changed: ${i.path}`);
  }
  if (doc.windowIdentitySha256 !== sha(doc.windows.map((w) => w.key).join('\n'))) throw new Error('Window identity digest mismatch.');
  return doc;
}

function score(provenance) {
  const manifest = readManifest(), bytes = fs.readFileSync(required('rows')), rows = jsonl(bytes);
  const result = metrics(manifest.windows, rows), complete = Object.values(result).every((g) => g.complete);
  const selected = rows.filter((r) => r.theory === 'AP' && r.arcH === CONFIG.arcHours && manifest.windows.some((w) => w.key === r.key));
  const builds = [...new Set(selected.map((r) => r.ap?.sha256 ?? 'unknown'))];
  if (builds.length !== 1 || builds[0] === 'unknown') throw new Error('Candidate rows must name one exact module hash.');
  const pass = complete && Object.values(result).every((g) => g.pass);
  const doc = { measuredAt: now(), assessment: 'hindcast', independentValidation: false, covarianceRealismClaim: false,
    purpose: CONFIG.purpose, manifestSha256: args['manifest-sha'], candidateRowsSha256: sha(bytes), candidateWasmSha256: builds[0],
    provenance, headline: 'abs(log(B_AP / B_FFM)) / sigma_log_B on original 72-hour windows',
    status: complete ? pass ? 'pass' : 'fail' : 'incomplete', groups: result,
    referenceFitsNotConverged: manifest.windows.filter((w) => w.referenceSources.some((s) => s.fitOk === false)).map((w) => ({ key: w.key, included: true, statuses: [...new Set(w.referenceSources.map((s) => s.termination))] })) };
  freshJson(required('out'), doc);
  console.log(JSON.stringify(doc));
  if (!pass) process.exitCode = 1;
}

async function run(provenance) {
  const manifest = readManifest(), out = path.resolve(required('out'));
  const root = path.resolve(required('modules-root')), commit = git(root, 'rev-parse', `${required('modules-commit')}^{commit}`).toString().trim();
  if (git(root, 'rev-parse', 'HEAD').toString().trim() !== commit) throw new Error('Candidate source checkout HEAD differs from --modules-commit.');
  const sourcePaths = ['propagator/sdn-ap/src', 'propagator/sdn-ap/build.mjs', 'propagator/sdn-ap/package.json',
    'propagator/sdn-ap/package-lock.json', 'propagator/sdn-ap/plugin-manifest.json', 'propagator/sdn-ap/tools',
    'foundation/sgp4-str3/src', 'common/sds_cid.hpp', 'third_party/nrlmsise00', 'higherpop/third_party/erfa',
    'propagator/ffm/lib/egm2008_data.h', 'analysis/gp-error-model/data/e14-s3-kc.json'];
  git(root, 'diff', '--exit-code', '--quiet', commit, '--', ...sourcePaths);
  const untracked = git(root, 'ls-files', '--others', '--exclude-standard', '--', ...sourcePaths).toString().trim();
  if (untracked) throw new Error('Uncommitted candidate source inputs exist.');
  const sourceFiles = Object.fromEntries(git(root, 'ls-files', '--', ...sourcePaths).toString().trim().split('\n').filter(Boolean).sort()
    .map((f) => [f, sha(fs.readFileSync(path.join(root, f)))]));
  const candidatePath = path.resolve(required('candidate-wasm')), wasm = fs.readFileSync(candidatePath);
  if (!/^[0-9a-f]{64}$/.test(required('candidate-sha256')) || sha(wasm) !== args['candidate-sha256']) throw new Error('Full candidate artifact SHA-256 mismatch.');
  const pkg = JSON.parse(git(root, 'show', `${commit}:propagator/sdn-ap/package.json`));
  const fullDist = path.dirname(path.dirname(candidatePath));
  const buildProvenanceBytes = fs.readFileSync(path.join(fullDist, 'build-provenance.txt'));
  const buildProvenance = buildProvenanceBytes.toString('utf8');
  if (!buildProvenance.split('\n').includes('variant full') || !buildProvenance.split('\n').includes(`sha256 ${sha(wasm)}`)
    || !buildProvenance.split('\n').includes(`version ${pkg.version}`)) throw new Error('Full-build provenance does not match candidate artifact/version.');
  const fullManifestBytes = fs.readFileSync(path.join(fullDist, 'plugin-manifest.json'));
  const sourceEvidence = { sourceGitTree: git(root, 'rev-parse', `${commit}^{tree}`).toString().trim(),
    sourceFiles, sourceTreeSha256: sha(JSON.stringify(sourceFiles)), fullBuildProvenance: buildProvenance,
    fullBuildProvenanceSha256: sha(buildProvenanceBytes), fullManifestSha256: sha(fullManifestBytes),
    compiledTranslationUnitSha256: sha(fs.readFileSync(path.join(root, 'propagator/sdn-ap/.build-full/module.cpp'))) };
  fs.mkdirSync(out, { recursive: false });
  const wasmFile = path.join(out, 'module.wasm');
  fs.writeFileSync(wasmFile, wasm, { flag: 'wx' });
  const startedAt = now(), ap = { version: pkg.version, sha256: sha(wasm), commit, variant: 'full', sourceTreeSha256: sourceEvidence.sourceTreeSha256 };
  fs.writeFileSync(path.join(out, 'build-provenance.txt'), buildProvenanceBytes, { flag: 'wx' });
  fs.writeFileSync(path.join(out, 'plugin-manifest.json'), fullManifestBytes, { flag: 'wx' });
  freshJson(path.join(out, 'started.json'), { startedAt, ap, sourceEvidence, provenance, manifestSha256: args['manifest-sha'], command: process.argv, node: process.version, diagnosticWindow: args['diagnostic-window'] ?? null, assessment: 'hindcast', independentValidation: false });
  process.env.SDN_MODULES_ROOT = path.resolve(required('support-modules'));
  process.env.HL_WEATHER_ALLOW_STALE = '1'; // historical regression only; never a live forecast
  const E = await import('../headline-loop/lib/env.mjs');
  E.usePackages();
  const read = fs.readFileSync, archiveInputs = new Map();
  fs.readFileSync = function (file, ...rest) {
    const name = String(file);
    if (name.startsWith(manifest.archiveRoot + path.sep) && /udl|credential|private.key|\.secrets/i.test(name)) throw new Error('Disallowed archive input.');
    const value = read.call(fs, file, ...rest);
    if (name.startsWith(manifest.archiveRoot + path.sep)) {
      const digest = sha(value), old = archiveInputs.get(name);
      if (old && old.sha256 !== digest) throw new Error(`Archive input changed during run: ${name}`);
      if (!old) archiveInputs.set(name, { path: name, sha256: digest, readAt: now(), availableToUsAt: null, availabilityBasis: 'not established; historical reconstruction' });
    }
    return value;
  };
  let host;
  try {
    const W = await import('../headline-loop/lib/windows.mjs');
    const A = await import('../headline-loop/lib/arms.mjs');
    const APL = await import('../operator-theory/lib/ap.mjs');
    const req = createRequire(path.join(ROOT, 'package.json'));
    const { createStandaloneHarness } = await import(pathToFileURL(req.resolve('space-data-module-sdk/testing/isomorphic')).href);
    host = await createStandaloneHarness('browser', wasmFile, { surface: 'direct', enableBrowserWasiThreads: false });
    const all = W.windowsOf(Object.keys(CONFIG.groups));
    const byKey = new Map([...all.windows, ...all.second].map((w) => [w.key, w]));
    const rowsFile = path.join(out, 'rows.jsonl');
    fs.writeFileSync(rowsFile, '', { flag: 'wx' });
    const storeBytes = (bytes, kind) => {
      const digest = sha(bytes), file = path.join(out, `${digest}.${kind}.bin`);
      if (!fs.existsSync(file)) fs.writeFileSync(file, bytes, { flag: 'wx' });
      return digest;
    };
    const chosen = args['diagnostic-window'] ? manifest.windows.filter((w) => w.key === args['diagnostic-window']) : manifest.windows;
    if (!chosen.length) throw new Error('Diagnostic window is not in the frozen manifest.');
    for (const spec of chosen) {
      const row = { key: spec.key, group: spec.group, name: spec.name, arcH: CONFIG.arcHours, theory: 'AP', ap, startedAt: now(), assessment: 'hindcast' };
      try {
        const w = byKey.get(spec.key);
        if (!w) throw new Error('Original window is absent from the current truth inventory.');
        const D0 = Date.parse(spec.cutoffAt), from = D0 - CONFIG.arcHours * W.HOUR;
        const truth = await W.truthOf(w, from, D0, null); // these four groups are already canonical GCRF
        const thin = W.arcOf(truth.lines, CONFIG.arcHours);
        if (!thin) throw new Error('Original 72-hour arc lacks required truth coverage.');
        const p = A.apPcfFor(w.group, pkg.version, false, CONFIG.arcHours), weather = W.weatherAt(D0);
        const oem = A.S.oemBytes({ frame: 'GCRF', object: { name: w.name, id: truth.objectId ?? '', norad: truth.norad ?? w.norad ?? 0 }, lines: thin, useableStart: thin[0].epoch, useableStop: W.iso(D0) });
        row.pcf = p.label;
        row.inputs = { oem: storeBytes(oem, 'oem'), pcf: storeBytes(p.pcf, 'pcf'), spw: storeBytes(weather.spw, 'spw'), availableAt: now(), observationStart: thin[0].epoch, observationStop: thin.at(-1).epoch, states: thin.length };
        const r = await host.invoke({ methodId: 'fit', inputs: [
          { portId: 'ephemeris', typeRef: A.S.TYPE('OEM'), payload: oem },
          { portId: 'configuration', typeRef: A.S.TYPE('PCF'), payload: p.pcf },
          { portId: 'space_weather', typeRef: A.S.TYPE('SPW'), payload: weather.spw },
        ] });
        if (r.statusCode !== 0) throw new Error(`${r.errorCode}: ${r.errorMessage}`);
        const bytes = new Uint8Array(r.outputs.find((o) => o.portId === 'elements').payload), info = APL.readOcm(bytes);
        row.recordSha256 = storeBytes(bytes, 'ocm');
        row.fit = { b: info.bterm, sigmaLnB: info.sigmaLnB, rmsKm: info.fitRmsKm, converged: info.o.ORBIT_DETERMINATION?.FIT_STATISTICS?.CONVERGED ?? null };
      } catch (e) { row.error = String(e?.message ?? e); }
      row.completedAt = now();
      fs.appendFileSync(rowsFile, `${JSON.stringify(row)}\n`);
      console.log(JSON.stringify({ key: row.key, completedAt: row.completedAt, error: row.error ?? null }));
    }
    freshJson(path.join(out, 'completed.json'), { startedAt, completedAt: now(), ap, provenance, runtime: E.envRecord(),
      archiveInputs: [...archiveInputs.values()], rowsSha256: sha(fs.readFileSync(rowsFile)), manifestSha256: args['manifest-sha'], assessment: 'hindcast', independentValidation: false });
  } catch (error) {
    freshJson(path.join(out, 'failed.json'), { failedAt: now(), error: String(error?.message ?? error), archiveInputs: [...archiveInputs.values()], ap, provenance, manifestSha256: args['manifest-sha'] });
    throw error;
  } finally {
    fs.readFileSync = read;
    if (host) await host.destroy();
  }
}

const provenance = committed();
if (command === 'prepare') prepare(provenance);
else if (command === 'score') score(provenance);
else if (command === 'run') await run(provenance);
else throw new Error('Use prepare, run or score.');
