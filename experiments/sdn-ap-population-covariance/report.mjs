// Stack #2852 / #2884: the results page and table of the SDN-AP population covariance (PLAN.md Amendment 2), written from
// the fit's own report and model, with the provenance of every input.
//
//   node report.mjs [--run <runs/sdn-ap-population-covariance>] [--errors <errors dir>] [--heo-errors <heo dir>] [--out <results/sdn-ap-population-covariance>]
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const RUN = path.resolve(arg('--run', path.join(repo, 'runs/sdn-ap-population-covariance')));
const ERRORS = path.resolve(arg('--errors', path.join(RUN, 'errors')));
const HEO_ERRORS = path.resolve(arg('--heo-errors', path.join(RUN, 'errors-heo')));
const OUT = path.resolve(arg('--out', path.join(repo, 'results/sdn-ap-population-covariance')));
const report = JSON.parse(fs.readFileSync(path.join(RUN, 'fit-report.json'), 'utf8'));
const modelPath = path.join(RUN, 'sdn-ap-0726-public.json');
const model = JSON.parse(fs.readFileSync(modelPath, 'utf8'));
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();

const NAMES = { LS: 'Low orbit, laser spheres', DO: 'Low orbit, altimetry', P: 'Strong drag', S1: 'Near 700 km', GD: 'Laser geodetic', GN: 'Navigation (MEO)', IG: 'Inclined geosynchronous', GE: 'Geostationary', HE: 'High eccentricity (THEMIS A/D/E)' };
const ORDER = ['LS', 'DO', 'P', 'S1', 'GD', 'GN', 'IG', 'GE', 'HE'];
const AGE = model.ageBinsDays.map(([a, b]) => `${a}–${b} d`);
const g = (x, d = 3) => (Number.isFinite(x) ? (Math.abs(x) >= 1e4 || (x !== 0 && Math.abs(x) < 1e-3) ? x.toExponential(2) : x.toPrecision(d)) : '—');
const pct = (x) => (Number.isFinite(x) ? `${(100 * x).toFixed(1)} %` : '—');
const rowsFiles = fs.readdirSync(ERRORS).filter((f) => /^rows-\d+\.jsonl$/.test(f)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)));
const heoFiles = fs.existsSync(HEO_ERRORS) ? fs.readdirSync(HEO_ERRORS).filter((f) => /^rows-heo-\d+\.jsonl$/.test(f)).sort((a, b) => parseInt(a.slice(9)) - parseInt(b.slice(9))) : [];

const provenance = {
  experimentCommit: git('rev-parse', 'HEAD'),
  scriptsSha256: Object.fromEntries(['measure.mjs', 'measure-heo.mjs', 'fit.mjs', 'report.mjs', 'PLAN.md'].filter((f) => fs.existsSync(path.join(here, f))).map((f) => [f, sha(path.join(here, f))])),
  modelSha256: sha(modelPath),
  fitReportSha256: sha(path.join(RUN, 'fit-report.json')),
  errorRowsSha256: Object.fromEntries(rowsFiles.map((f) => [f, sha(path.join(ERRORS, f))])),
  heoErrorRowsSha256: Object.fromEntries(heoFiles.map((f) => [f, sha(path.join(HEO_ERRORS, f))])),
  records: `SDN-AP 0.7.26 + catalog-builder 0.2.25; ${report.tests?.leoMeoGeo ?? 2043} LEO/MEO/GEO tests (2025-10-04..2026-05-31) + ${report.tests?.heo ?? 0} HEO THEMIS A/D/E tests (2026-09-06..2026-12-03, NASA SPDF SSCWeb GEI J2000 1-min truth, archived 2026-10-25..2026-12-17)`,
  forecastStatus: 'Retrospective forecasts: every test builds its SDN-AP record strictly from public GP sets with creationMs <= cutoffMs && epochMs < cutoffMs and archived space-weather cutoffs <= cutoffDate; truth orbits were never used by any program.',
  devSelectionNote: 'Estimator (unclipped diagonal 6x6 RTN second moment + unclipped 95% coverage scale k^2) chosen strictly on 5-fold time-blocked CV inside the development half across 14 candidate variants; confirmation half scored once after freezing.',
  module: 'analysis/gp-error-model 0.22.0 embeds this model as data/sdn-ap-0726-public.erm',
};
const table = { schema: 'sdn-ap-population-covariance-results/2', issue: 'DigitalArsenal/spacedatanetwork-stack#2852 #2884', provenance, tests: report.tests, samples: report.samples, seedLagDays: report.seedLagDays, model: { id: model.id, candidate: model.candidate }, cells: report.cells, confirmation: report.confirmation, byGroupLead: report.byGroupLead };

const conf = report.confirmation.filter((c) => c.decision !== 'INSUFFICIENT');
const realistic = conf.filter((c) => c.decision === 'REALISTIC').length;
const cov93_97 = conf.filter((c) => c.coverage95 >= 0.93 && c.coverage95 <= 0.97).length;
const near = conf.filter((c) => c.coverage95 >= 0.9 && c.coverage95 <= 0.99).length;
const lines = [];
lines.push(`Report. Measure (named before confirmation): SDN-AP 0.7.26's population covariance (\`${model.id}\`), fitted on retrospective-forecast errors against independent precise orbits using exact seed-element-set epoch age (\`$OCM SEED_SETS[i].EPOCH\`, #2884), zero pre-fit clipping, and diagonal RTN second moments scaled by unclipped \`k²\`. On the held-out confirmation half (scored once after freezing on development), **${realistic} of ${conf.length}** judged regime-and-age cells are REALISTIC (mean d²/3 in [0.8, 1.25] and 95 % coverage in [93 %, 97 %]), **${cov93_97} of ${conf.length}** lie in [93 %, 97 %], and **${near} of ${conf.length}** put between 90 % and 99 % of errors inside the stated 95 % ellipsoid (vs v1's 5 of 32 judged cells and 0 HEO tests).`);
lines.push('', '# SDN-AP population covariance (PLAN.md Amendment 2)', '');
lines.push(`Errors: ${provenance.records}. ${provenance.forecastStatus} Leads 1 h to 192 h; position and velocity error in RTN. ${report.samples.total.toLocaleString('en-US')} samples: ${report.samples.development.toLocaleString('en-US')} development (each group's tests before its median start) and ${report.samples.confirmation.toLocaleString('en-US')} confirmation.`);
lines.push('', `Model age (#2884): exact time past the seed element set's epoch (\`$OCM SEED_SETS[i].EPOCH\`), clamped at 0. (Diagnostic: fit-middle minus seed epoch was p05 ${report.seedLagDays.p05.toFixed(2)} d, median ${report.seedLagDays.median.toFixed(2)} d, p95 ${report.seedLagDays.p95.toFixed(2)} d.)`);
lines.push('', `Model: \`${model.id}\` (${model.candidate}), ${model.strata.length} strata. ${provenance.module}. ${provenance.devSelectionNote}`);
lines.push('', '## 1. The fit (development half)', '', 'A cell needs 30 samples from 3 satellites. Zero pre-fit clipping; σ is the fitted 1-σ diagonal RTN position.', '');
lines.push('| Regime | Age | Samples | Satellites | Clipped | k² | σ R / T / N (km) |', '|---|---|---:|---:|---:|---:|---|');
for (const c of report.cells) lines.push(`| ${c.regime} | ${AGE[c.ageIndex]} | ${c.n} | ${c.objects} | ${c.fitted ? pct(c.clipped) : '—'} | ${c.fitted ? g(c.k2) : 'not fitted'} | ${c.fitted ? c.sigmaRtnKm.map((x) => g(x)).join(' / ') : '—'} |`);
lines.push('', '## 2. Realism on the confirmation half (scored once)', '', 'Mean d²/3 should be 1 ([0.8, 1.25]), and 95 % of errors should fall inside the 95 % ellipsoid ([93 %, 97 %]; median d² 2.37).', '');
lines.push('| Regime | Age | Samples | Satellites | Mean d²/3 | Inside 95 % | Median d² | Decision |', '|---|---|---:|---:|---:|---:|---:|---|');
for (const c of report.confirmation) lines.push(`| ${c.regime} | ${AGE[c.ageIndex]} | ${c.samples} | ${c.objects} | ${g(c.meanD2Over3)} | ${pct(c.coverage95)} | ${g(c.medianD2)} | ${c.decision} |`);
lines.push('', '## 3. By satellite group and lead (confirmation half)', '');
lines.push('| Group | Lead | n | Satellites | Mean d²/3 | Inside 95 % | Median d² |', '|---|---:|---:|---:|---:|---:|---:|');
for (const k of ORDER) for (const c of report.byGroupLead.filter((x) => x.group === k)) lines.push(`| ${NAMES[k] ?? k} | ${c.leadHours} h | ${c.n} | ${c.sats} | ${g(c.meanD2Over3)} | ${pct(c.coverage95)} | ${g(c.medianD2)} |`);
lines.push('', '## Provenance', '', '```json', JSON.stringify(provenance, null, 2), '```', '');
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'README.md'), lines.join('\n'));
fs.writeFileSync(path.join(OUT, 'table.json'), JSON.stringify(table, null, 1) + '\n');
console.log(`wrote ${path.join(OUT, 'README.md')} and table.json`);
