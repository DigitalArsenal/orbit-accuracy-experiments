// The five-day study's library imports in a stack checkout with SDN_MODULES_ROOT unset (stack #305), and refuses
// by name when the modules checkout it is given does not exist. Real modules, real imports; nothing is mocked.
//
//   node --test test/ap-five-day-imports.test.mjs
//
// Needs this repository at repos/ancillary-packages/orbit-accuracy-experiments in a spacedatanetwork-stack checkout;
// elsewhere both tests are skipped with that reason (the study's own imports reach the stack's spacedatastandards.org).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../harness/provenance.mjs';

const lib = path.join(repoRoot, 'experiments/ap-five-day-accuracy/lib');
const stack = path.resolve(repoRoot, '../../..');
const stackModules = path.join(stack, 'repos/main-packages/space-data-network-modules');
const inStack = path.basename(path.dirname(repoRoot)) === 'ancillary-packages' && fs.existsSync(stackModules);
const skip = inStack ? false : `not in a stack checkout: ${stackModules} is absent`;
// Worker entry points start their work on load; the libraries the scripts import do not.
const libraries = fs.readdirSync(lib).filter((name) => name.endsWith('.mjs') && !name.endsWith('-worker.mjs')).sort();

const study = path.dirname(lib);
const node = (argv, env) => {
  const { SDN_MODULES_ROOT, ...rest } = process.env;
  return spawnSync(process.execPath, [...process.execArgv.filter((a) => a.startsWith('--preserve-symlinks')), ...argv], {
    cwd: repoRoot, env: { ...rest, ...env }, encoding: 'utf8',
  });
};

function importAll(env) {
  const source = libraries.map((name) => `await import(${JSON.stringify(pathToFileURL(path.join(lib, name)).href)});`).join('\n')
    + `\nconst { MODULES_ROOT } = await import(${JSON.stringify(pathToFileURL(path.join(lib, 'wasm-hosts.mjs')).href)});`
    + '\nconsole.log(JSON.stringify({ MODULES_ROOT }));';
  return node(['--input-type=module', '-e', source], env);
}

test('every library of the study imports with SDN_MODULES_ROOT unset and finds the stack modules checkout',
  { skip }, () => {
    // Three libraries load the study's own build (gitignored); build it as the study does, also with SDN_MODULES_ROOT unset.
    if (!fs.existsSync(path.join(study, 'wasm/tle-astrodynamics-upgrades.wasm'))) {
      const build = node([path.join(study, 'build-tle-upgrades-wasm.mjs')], {});
      assert.equal(build.status, 0, build.stderr);
    }
    const r = importAll({});
    assert.equal(r.status, 0, r.stderr);
    assert.equal(path.resolve(JSON.parse(r.stdout.trim().split('\n').at(-1)).MODULES_ROOT), stackModules);
    assert.ok(libraries.length >= 10, `imported ${libraries.length} libraries: ${libraries.join(', ')}`);
  });

test('a modules checkout that does not exist is refused by name', { skip }, () => {
  const missing = path.join(repoRoot, 'no-such-modules-checkout');
  const r = importAll({ SDN_MODULES_ROOT: missing });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, new RegExp(`space-data-network-modules checkout ${missing.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} does not exist`));
});
