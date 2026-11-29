#!/usr/bin/env node
// ca-live-messages-076 (stack #1296): one day of the study (Amendment 1, point 3: one screening epoch a day at
// 00:00Z). Builds that day's catalog and screens it; never scores. Safe to re-run: a finished build or screen is
// kept, an interrupted one resumes. Logs to runs/ca-live-messages-076/day-<date>.log. Not scheduled by itself.
//
//   SDN_MODULES_ROOT=... node run-day.mjs --date 2026-12-02 [--workers 8] [--keep-prep] [--min-free-gb 40]
//     [--root runs/ca-live-messages-076] [--objects <list.json>]   (a small test set)
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CADENCE_NOTE } from './match-lib.mjs';

const SELF = fileURLToPath(import.meta.url);
const HERE = path.dirname(SELF);
const OAE = path.resolve(HERE, '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };

const date = arg('--date');
if (!/^\d{4}-\d\d-\d\d$/.test(date ?? '')) throw new Error('--date YYYY-MM-DD is required');
const t0Ms = Date.parse(`${date}T00:00:00Z`);
const t0Iso = new Date(t0Ms).toISOString();
const tag = `${date.replace(/-/g, '')}T0000Z`;
const workers = Number(arg('--workers', '8'));
const root = path.resolve(arg('--root') ?? path.join(OAE, 'runs/ca-live-messages-076'));
const buildDir = path.join(root, `live-${tag}`), screenDir = path.join(root, `screen-${tag}`);
const logPath = path.join(root, `day-${date}.log`), lockPath = path.join(root, `day-${date}.lock`);
fs.mkdirSync(root, { recursive: true });
const log = (m) => { const line = `${new Date().toISOString().replace(/\.\d+Z$/, 'Z')} ${m}`; fs.appendFileSync(logPath, line + '\n'); console.log(line); };

function step(name, script, args) {
  return new Promise((resolve, reject) => {
    const out = fs.openSync(logPath, 'a');
    const child = spawn(process.execPath, [path.join(HERE, script), ...args], { stdio: ['ignore', out, out], env: process.env });
    child.on('exit', (code) => { fs.closeSync(out); code === 0 ? resolve() : reject(new Error(`${name} exited ${code}`)); });
  });
}

async function main() {
  // One runner per day at a time.
  if (fs.existsSync(lockPath)) {
    const pid = Number(fs.readFileSync(lockPath, 'utf8'));
    try { process.kill(pid, 0); console.log(`day ${date} is already running (pid ${pid})`); process.exit(0); } catch { /* stale lock */ }
  }
  fs.writeFileSync(lockPath, String(process.pid));
  const tStart = Date.now();
  try {
    log(`day ${date}: epoch ${t0Iso}; ${CADENCE_NOTE}`);
    if (Date.now() < t0Ms + 3600000) throw new Error('the epoch is less than an hour old; the archive may not hold it yet');
    const freeGb = Number(execFileSync('df', ['-k', root]).toString().trim().split('\n').at(-1).split(/\s+/)[3]) / 1048576;
    const minFree = Number(arg('--min-free-gb', '40'));
    if (freeGb < minFree) throw new Error(`only ${freeGb.toFixed(1)} GiB free on the run disk (minimum ${minFree})`);
    const objects = arg('--objects') ? ['--objects', path.resolve(arg('--objects'))] : [];

    if (fs.existsSync(path.join(buildDir, 'build-summary.json'))) log('build: already done');
    else {
      const t = Date.now();
      log(`build: start (${workers} workers) -> ${buildDir}`);
      await step('build', 'build-live-catalog.mjs', ['--t0', t0Iso, '--out', buildDir, '--workers', String(workers), ...objects]);
      log(`build: done in ${((Date.now() - t) / 3600000).toFixed(2)} h`);
    }
    const metaPath = path.join(screenDir, 'meta.json');
    const done = fs.existsSync(metaPath) && !JSON.parse(fs.readFileSync(metaPath, 'utf8')).aborted;
    if (done) log('screen: already done');
    else {
      const t = Date.now();
      log(`screen: start (${workers} workers) -> ${screenDir}`);
      await step('screen', 'screen-match.mjs', ['--t0', t0Iso, '--catalog', buildDir, '--out', screenDir, '--workers', String(workers)]);
      log(`screen: done in ${((Date.now() - t) / 3600000).toFixed(2)} h`);
    }
    // The build's large inputs are no longer needed once the screen has audited them.
    if (!process.argv.includes('--keep-prep')) {
      let freed = 0;
      for (const f of fs.existsSync(path.join(buildDir, 'prep')) ? fs.readdirSync(path.join(buildDir, 'prep')).filter((x) => /^shard-\d+\.json$/.test(x)) : []) { freed += fs.statSync(path.join(buildDir, 'prep', f)).size; fs.rmSync(path.join(buildDir, 'prep', f)); }
      for (const f of fs.readdirSync(buildDir).filter((x) => /^shard-\d+-.*\.bin$/.test(x))) { freed += fs.statSync(path.join(buildDir, f)).size; fs.rmSync(path.join(buildDir, f)); }
      if (freed) log(`removed build intermediates (${(freed / 1e9).toFixed(2)} GB); the screen's meta.json keeps their audit`);
    }
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    log(`day ${date}: done in ${((Date.now() - tStart) / 3600000).toFixed(2)} h; arms ${Object.entries(meta.arms).map(([k, a]) => `${k}=${a.status === 'screened' ? a.events : a.status}`).join(' ')}; causality ${JSON.stringify(meta.causality.violations)}`);
  } catch (e) {
    log(`day ${date}: stopped: ${e.message} (re-run the same command to resume)`);
    process.exitCode = 1;
  } finally {
    fs.rmSync(lockPath, { force: true });
  }
}

await main();
