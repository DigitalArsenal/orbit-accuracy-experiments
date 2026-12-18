// Stack #2852: the results page and table of the SDN-AP population covariance (PLAN.md), written from the fit's own report
// and model, with the provenance of every input.
//
//   node report.mjs [--run <runs/sdn-ap-population-covariance>] [--out <results/sdn-ap-population-covariance>]
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const RUN = path.resolve(arg('--run', path.join(repo, 'runs/sdn-ap-population-covariance')));
const OUT = path.resolve(arg('--out', path.join(repo, 'results/sdn-ap-population-covariance')));
const report = JSON.parse(fs.readFileSync(path.join(RUN, 'fit-report.json'), 'utf8'));
const modelPath = path.join(RUN, 'sdn-ap-0726-public.json');
const model = JSON.parse(fs.readFileSync(modelPath, 'utf8'));
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();

const NAMES = { LS: 'Low orbit, laser spheres', DO: 'Low orbit, altimetry', P: 'Strong drag', S1: 'Near 700 km', GD: 'Laser geodetic', GN: 'Navigation (MEO)', IG: 'Inclined geosynchronous', GE: 'Geostationary' };
const ORDER = ['LS', 'DO', 'P', 'S1', 'GD', 'GN', 'IG', 'GE'];
const AGE = model.ageBinsDays.map(([a, b]) => `${a}–${b} d`);
const g = (x, d = 3) => (Number.isFinite(x) ? (Math.abs(x) >= 1e4 || (x !== 0 && Math.abs(x) < 1e-3) ? x.toExponential(2) : x.toPrecision(d)) : '—');
const pct = (x) => (Number.isFinite(x) ? `${(100 * x).toFixed(1)} %` : '—');
const errorsDir = path.join(RUN, 'errors');
const rowsFiles = fs.readdirSync(errorsDir).filter((f) => /^rows-\d+\.jsonl$/.test(f)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)));

const provenance = {
  experimentCommit: git('rev-parse', 'HEAD'),
  scriptsSha256: Object.fromEntries(['measure.mjs', 'fit.mjs', 'report.mjs', 'PLAN.md'].map((f) => [f, sha(path.join(here, f))])),
  modelSha256: sha(modelPath),
  fitReportSha256: sha(path.join(RUN, 'fit-report.json')),
  errorRowsSha256: Object.fromEntries(rowsFiles.map((f) => [f, sha(path.join(errorsDir, f))])),
  records: 'SDN-AP 0.7.26 (propagator/sdn-ap wasm 30fda669…), catalog-builder 0.2.25, modules d6de5d905a; the realism experiment\'s 2,043 tests',
  module: 'analysis/gp-error-model 0.20.0 embeds this model as data/sdn-ap-0726-public.erm (space-data-network-modules #442, merge 56183b01)',
};
const table = { schema: 'sdn-ap-population-covariance-results/1', issue: 'DigitalArsenal/spacedatanetwork-stack#2852', provenance, samples: report.samples, seedLagDays: report.seedLagDays, model: { id: model.id, candidate: model.candidate }, cells: report.cells, confirmation: report.confirmation, byGroupLead: report.byGroupLead };

const conf = report.confirmation.filter((c) => c.decision !== 'INSUFFICIENT');
const realistic = conf.filter((c) => c.decision === 'REALISTIC').length;
const near = conf.filter((c) => c.coverage95 >= 0.9 && c.coverage95 <= 0.99).length;
const lines = [];
lines.push(`Report. Measure: SDN-AP's own population covariance, fitted on its errors against precise orbits so that an object SDN-AP flies carries a covariance and every approach gets a Pc (owner 2026-12-18). On the held-out half, ${realistic} of ${conf.length} judged regime-and-age cells are REALISTIC (mean d²/3 in [0.8, 1.25] and 95 % coverage in [93 %, 97 %]); ${near} of ${conf.length} put between 90 % and 99 % of errors inside the stated 95 % ellipsoid. Low orbit below 800 km is near its stated coverage (86 % to 98 % inside). Low orbit above 800 km falls short (75 % to 87 %) because of maneuvering altimetry satellites, and MEO and GEO are overconfident (69 % to 88 %). The model ships with these figures beside every row; no result withholds it.`);
lines.push('', '# SDN-AP population covariance (PLAN.md)', '');
lines.push(`Errors: \`measure.mjs\` on the realism experiment's ${'2,043'} tests and records: ${provenance.records}. Leads 1 h to 192 h; position and velocity error in RTN against operator and laser-ranging reference orbits. ${report.samples.total.toLocaleString('en-US')} samples: ${report.samples.development.toLocaleString('en-US')} development (each group's tests before its median start) and ${report.samples.confirmation.toLocaleString('en-US')} confirmation.`);
lines.push('', `Model age: the time past the middle of the record's fitted span, clamped at 0 (PLAN.md, Amendment). Middle minus seed, per sample: p05 ${report.seedLagDays.p05.toFixed(2)} d, median ${report.seedLagDays.median.toFixed(2)} d, p95 ${report.seedLagDays.p95.toFixed(2)} d.`);
lines.push('', `Model: \`${model.id}\` (${model.candidate}), ${model.strata.length} strata. ${provenance.module}.`);
lines.push('', '## 1. The fit (development half)', '', 'A cell needs 30 samples from 3 satellites. σ is the fitted 1-σ RTN position.', '');
lines.push('| Regime | Age | Samples | Satellites | Clipped | k² | σ R / T / N (km) |', '|---|---|---:|---:|---:|---:|---|');
for (const c of report.cells) lines.push(`| ${c.regime} | ${AGE[c.ageIndex]} | ${c.n} | ${c.objects} | ${c.fitted ? pct(c.clipped) : '—'} | ${c.fitted ? g(c.k2) : 'not fitted'} | ${c.fitted ? c.sigmaRtnKm.map((x) => g(x)).join(' / ') : '—'} |`);
lines.push('', '## 2. Realism on the confirmation half (scored once)', '', 'Mean d²/3 should be 1, and 95 % of errors should fall inside the 95 % ellipsoid (median d² 2.37).', '');
lines.push('| Regime | Age | Samples | Satellites | Mean d²/3 | Inside 95 % | Median d² | Decision |', '|---|---|---:|---:|---:|---:|---:|---|');
for (const c of report.confirmation) lines.push(`| ${c.regime} | ${AGE[c.ageIndex]} | ${c.samples} | ${c.objects} | ${g(c.meanD2Over3)} | ${pct(c.coverage95)} | ${g(c.medianD2)} | ${c.decision} |`);
lines.push('', 'HEO strata and cells are carried from `sdn-ap-073-public-v1` and named; no test is in an eccentric orbit.');
lines.push('', '## 3. By satellite group and lead (confirmation half)', '');
lines.push('| Group | Lead | n | Satellites | Mean d²/3 | Inside 95 % | Median d² |', '|---|---:|---:|---:|---:|---:|---:|');
for (const k of ORDER) for (const c of report.byGroupLead.filter((x) => x.group === k)) lines.push(`| ${NAMES[k]} | ${c.leadHours} h | ${c.n} | ${c.sats} | ${g(c.meanD2Over3)} | ${pct(c.coverage95)} | ${g(c.medianD2)} |`);
lines.push('', '## Reading it', '');
lines.push('- The mean d²/3 in low orbit above 800 km and in MEO is set by a few maneuvering or mismodelled satellites: their medians sit near 2.37 while their means run to 10⁶. A maneuver is outside any population covariance, as in CARA\'s practice. The clipped share of each cell is stated above.');
lines.push('- Where coverage is below 95 % (MEO, GEO, low orbit above 800 km) the covariance is too small. A Pc from it can be too low when the miss is several σ away, and too high in the dilution region. The row\'s realism figures say which cells these are.');
lines.push('- A record states neither its seed nor its recipe, so the age counts from the middle of its fitted span. A record that states its seed would make the age exact.');
lines.push('', '## Provenance', '', '```json', JSON.stringify(provenance, null, 2), '```', '');
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'README.md'), lines.join('\n'));
fs.writeFileSync(path.join(OUT, 'table.json'), JSON.stringify(table, null, 1) + '\n');
console.log(`wrote ${path.join(OUT, 'README.md')} and table.json`);
