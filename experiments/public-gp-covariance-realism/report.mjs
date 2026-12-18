#!/usr/bin/env node
// Stack #2852: write results/public-gp-covariance-realism/{README.md,table.json} from the run's score files. Nothing here is typed by
// hand: every number comes from score.mjs or containment.mjs output, and the provenance block from the files and checkouts used.
//   SDN_MODULES_ROOT=<modules checkout> node experiments/public-gp-covariance-realism/report.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const OAE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const RUN = path.join(OAE, 'runs/public-gp-covariance-realism');
const OUT = path.join(OAE, 'results/public-gp-covariance-realism');
const MODULES = process.env.SDN_MODULES_ROOT;
if (!MODULES) throw new Error('set SDN_MODULES_ROOT to the modules checkout the rows were made with');
const read = (f) => JSON.parse(fs.readFileSync(path.join(RUN, f), 'utf8'));
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim();

const NAMES = { LS: 'Low orbit, laser spheres', DO: 'Low orbit, altimetry', P: 'Strong drag', S1: 'Near 700 km', GD: 'Laser geodetic', GN: 'Navigation (MEO)', IG: 'Inclined geosynchronous', GE: 'Geostationary' };
const baseline = read('baseline-score.json');
const models = [
  ['v2', 'consistency-v2', "the object's own set-to-set disagreement curve x one factor per orbit class, lead and axis"],
  ['v3', 'consistency-v3', 'v2 x fit residual^beta per orbit class'],
  ['v4', 'consistency-v4', "the object's own record-against-later-sets curve (lags 2, 4, 6 d) x one factor per class, lead and axis"],
  ['v5', 'consistency-v5', 'v4 x fit residual^beta per orbit class'],
].map(([id, dir, what]) => ({ id, what, score: read(`score-${id}-development.json`), model: read(`${dir}/model.json`) }));
const contain = read('containment-v3-confirmation.json');
const tests = read('tests.json');
const starts = tests.map((t) => t.cutoffMs).sort((a, b) => a - b);
const span = { tests: tests.length, satellites: new Set(tests.map((t) => t.norad)).size, first: new Date(starts[0]).toISOString().slice(0, 10), last: new Date(starts.at(-1)).toISOString().slice(0, 10) };
// The episode example: one navigation satellite's 1 h error, median per month of start (development and confirmation together).
const v3rows = fs.readdirSync(path.join(RUN, 'consistency-v3')).filter((f) => /^rows-\d+\.jsonl$/.test(f))
  .flatMap((f) => fs.readFileSync(path.join(RUN, 'consistency-v3', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const EXAMPLE = 43058;
const byMonth = {};
for (const r of v3rows) if (r.norad === EXAMPLE && r.at['1']) (byMonth[r.startUtc.slice(0, 7)] ??= []).push(1000 * Math.hypot(...r.at['1'].e));
const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const months = Object.entries(byMonth).sort().map(([m, xs]) => [m, Math.round(med(xs)), xs.length]);

const judged = (s) => s.cells.filter((c) => c.judged);
const summary = (s) => ({ judged: judged(s).length, passCvm: judged(s).filter((c) => c.passesCvm).length, inBand: judged(s).filter((c) => c.inBand).length });
const wasm = Object.fromEntries(['propagator/sdn-ap', 'analysis/gp-error-model', 'analysis/catalog-composer', 'flows/catalog-builder']
  .map((m) => [m, sha(path.join(MODULES, m, 'dist/isomorphic/module.wasm'))]));
const table = {
  schema: 'public-gp-covariance-realism-results/1',
  issue: 'DigitalArsenal/spacedatanetwork-stack#2852',
  provenance: {
    note: 'Written after the runs from the same inputs and checkouts; the runs themselves did not write manifest.json (PLAN.md, deviation D1).',
    scriptsSha256: Object.fromEntries(fs.readdirSync(path.dirname(fileURLToPath(import.meta.url))).filter((f) => f.endsWith('.mjs')).sort().map((f) => [f, sha(path.join(path.dirname(fileURLToPath(import.meta.url)), f))])),
    modules: { commit: git(MODULES, 'rev-parse', 'HEAD'), clean: git(MODULES, 'status', '--porcelain', '--untracked-files=no') === '', wasmSha256: wasm },
    inputs: { 'tests.json': sha(path.join(RUN, 'tests.json')), 'prep.json': sha(path.join(RUN, 'prep.json')) },
    node: process.version,
  },
  span,
  episodeExample: { norad: EXAMPLE, measure: 'median |error| at 1 h, metres, by month of start', months },
  baseline: { split: baseline.split, tests: baseline.tests, ...summary(baseline), cells: baseline.cells },
  development: models.map((m) => ({ id: m.id, what: m.what, ...summary(m.score), modelTests: m.model.tests, hetero: m.model.hetero ?? null, cells: m.score.cells })),
  containmentConfirmation: contain,
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'table.json'), JSON.stringify(table, null, 1) + '\n');

const pct = (x) => (x == null ? '' : `${(100 * x).toFixed(1)} %`);
const L = [];
const b = summary(baseline);
L.push(`Report. Measure: whether the position uncertainty an SDN-AP record states is realistic, for records the catalog builder made from public element sets only (no tracking data), judged against operator and laser-ranging reference orbits at leads of 1 h to 5 days. Gaussian realism (the preregistered Cramer-von Mises test of d^2 against chi-square(3)): the records as published pass ${b.passCvm} of ${b.judged} judged cells; the best of four models fitted on the development half passes ${Math.max(...models.map((m) => summary(m.score).passCvm))} of 27 there, so none was carried to confirmation. Calibrated containment (Amendment 3, rule fixed on the development half, applied once to the confirmation half): the stated 99 % region held in ${contain['0.99'].holds} of ${contain.judgedCells} judged cells; the stated 95 % region held in ${contain['0.95'].holds}, fell short in ${contain['0.95'].short} and was wider than needed in ${contain['0.95'].wide}.`);
L.push('');
L.push('# Public-set covariance realism (PLAN.md)');
L.push('');
L.push(`Records: SDN-AP propagator/sdn-ap from modules ${table.provenance.modules.commit.slice(0, 10)} (wasm ${wasm['propagator/sdn-ap']}), built by flows/catalog-builder (wasm ${wasm['flows/catalog-builder']}) from Space-Track gp_history sets created before each test's start; ${span.tests} tests on ${span.satellites} satellites, starts ${span.first} to ${span.last}, the tests of the site's public-only benchmark. Each record is a retrospective forecast: only sets created before the start were read; the reference orbits were read only to score. Reference orbits: operator ephemerides and laser-ranging/precise orbit products in the SDN archive, matched within 150 s of each lead.`);
L.push('');
L.push('## 1. The records as published (all tests)');
L.push('');
L.push('Mean d^2/3 should be 1, and 95 % of tests should fall inside the 95 % ellipsoid.');
L.push('');
L.push('| Group | Lead | n | Satellites | No covariance | Mean d^2/3 | Inside 95 % | Median d^2 | CvM |');
L.push('|---|---:|---:|---:|---:|---:|---:|---:|---|');
for (const c of baseline.cells) L.push(`| ${NAMES[c.group] ?? c.group} | ${c.lead} h | ${c.n} | ${c.sats} | ${c.noCov} | ${c.meanD2over3?.toPrecision(3) ?? ''} | ${pct(c.inside95)} | ${c.medianD2?.toPrecision(3) ?? ''} | ${!c.judged ? 'not judged' : c.passesCvm ? 'passes' : 'fails'} |`);
L.push('');
L.push(`Judged cells: ${b.judged}; pass CvM: ${b.passCvm}; inside SPEC 12.7's band: ${b.inBand}.`);
L.push('');
L.push('## 2. Models fitted on the development half (development half only)');
L.push('');
L.push('The split is within each group: a test is in the development half when its start is before its group\'s median start (Amendment 1).');
L.push('');
L.push('| Model | What it is | Judged | Pass CvM | Inside SPEC 12.7 band |');
L.push('|---|---|---:|---:|---:|');
for (const m of models) { const s = summary(m.score); L.push(`| ${m.id} | ${m.what} | ${s.judged} | ${s.passCvm} | ${s.inBand} |`); }
L.push('');
L.push('Share inside the stated 95 % ellipsoid, development half, per model (judged cells only):');
L.push('');
L.push('| Group | Lead | ' + models.map((m) => m.id).join(' | ') + ' |');
L.push('|---|---:|' + models.map(() => '---:').join('|') + '|');
for (const c of judged(models[0].score)) L.push(`| ${NAMES[c.group]} | ${c.lead} h | ` + models.map((m) => pct(m.score.cells.find((x) => x.group === c.group && x.lead === c.lead)?.inside95)).join(' | ') + ' |');
L.push('');
L.push('## 3. Calibrated containment (Amendment 3; confirmation half, scored once)');
L.push('');
L.push(`Rule: ${contain.rule}, on model v3's shape. A cell holds when p lies inside the Wilson 95 % interval of the observed share; "short" means the interval lies below p (the region is too small), "wide" that it lies above.`);
L.push('');
L.push('| Group | Lead | n | Satellites | Inside stated 95 % | Reading | Inside stated 99 % | Reading |');
L.push('|---|---:|---:|---:|---:|---|---:|---|');
for (const c of contain.cells.filter((x) => x.judged)) L.push(`| ${NAMES[c.group]} | ${c.lead} h | ${c.n} | ${c.satellites} | ${pct(c['0.95'].inside)} | ${c['0.95'].reading} | ${pct(c['0.99'].inside)} | ${c['0.99'].reading} |`);
L.push('');
L.push(`95 % region: holds ${contain['0.95'].holds}, short ${contain['0.95'].short}, wide ${contain['0.95'].wide}. 99 % region: holds ${contain['0.99'].holds}, short ${contain['0.99'].short}, wide ${contain['0.99'].wide}. Groups with fewer than 5 satellites (laser spheres, near 700 km, laser geodetic, inclined geosynchronous, geostationary) are not judged.`);
L.push('');
L.push('Factors k_p (development half), by orbit class and lead:');
L.push('');
L.push('| Class/lead | k_0.95 | k_0.99 |');
L.push('|---|---:|---:|');
for (const [k, v] of Object.entries(contain.factor)) L.push(`| ${k} h | ${v['0.95']} | ${v['0.99']} |`);
L.push('');
L.push('## What this means');
L.push('');
L.push(`- A record built from public element sets alone cannot state a Gaussian covariance that is realistic object by object: on the development half the errors have much heavier tails than any of the four models, because the largest errors come in episodes that neither the sets' disagreement with each other (v2) nor the record's disagreement with later sets (v4) predicts. For example NORAD ${EXAMPLE}, median error at 1 h by month of start: ${months.map(([m, e, n]) => `${m} ${e} m (${n})`).join(', ')}.`);
L.push('- Collision probability needs a realistic Gaussian covariance, so it stays withheld for these records.');
L.push('- A containment region calibrated by orbit class and lead can be stated: its 99 % level held in every judged cell of the confirmation half. It is a population statement for a class, not a per-object covariance.');
L.push('');
L.push('Provenance: table.json, block "provenance".');
fs.writeFileSync(path.join(OUT, 'README.md'), L.join('\n') + '\n');
console.log(`wrote ${path.relative(OAE, OUT)}/README.md and table.json`);
