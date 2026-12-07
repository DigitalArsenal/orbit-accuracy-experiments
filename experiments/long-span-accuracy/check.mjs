#!/usr/bin/env node
// E2E verification gate for `experiments/long-span-accuracy` and `results/long-span-accuracy` (#813 Piece 2).
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../..");
const RESULTS_DIR = path.join(REPO_ROOT, "results/long-span-accuracy");
const sha256 = (p) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");

function git(...args) {
  const r = spawnSync("git", ["-C", REPO_ROOT, ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout.trim();
}

// 1. Repository license/credit checks
execFileSync(process.execPath, ["--test", path.join(REPO_ROOT, "test/site-licences.test.mjs")], { stdio: "inherit" });

// 2. Pre-registration order check: PLAN.md and config.json committed before results/long-span-accuracy/summary.json
const planCommit = git("log", "--diff-filter=A", "-n", "1", "--format=%H", "--", "experiments/long-span-accuracy/PLAN.md");
const cfgCommit = git("log", "--diff-filter=A", "-n", "1", "--format=%H", "--", "experiments/long-span-accuracy/config.json");
const resCommit = git("log", "--diff-filter=A", "-n", "1", "--format=%H", "--", "results/long-span-accuracy/summary.json");
assert.ok(planCommit && cfgCommit && resCommit, "PLAN.md, config.json, and results/long-span-accuracy/summary.json must be committed");
assert.notEqual(planCommit, resCommit, "PLAN.md commit must precede results commit");
const anc = spawnSync("git", ["-C", REPO_ROOT, "merge-base", "--is-ancestor", planCommit, resCommit]);
assert.equal(anc.status, 0, "PLAN.md commit must be an ancestor of results commit");

// 3. Zero raw GP/TLE/VCM rows and zero per-object NORAD rows in results/
for (const name of ["summary.json", "README.md", "manifest.json"]) {
  const full = path.join(RESULTS_DIR, name);
  assert.ok(fs.existsSync(full), `Missing ${full}`);
  const text = fs.readFileSync(full, "utf8");
  assert.ok(!/"norad"\s*:/i.test(text), `${name} must not contain per-object norad keys`);
  assert.ok(!/^[12] \d{5}[U ] \d{5}/m.test(text), `${name} must not contain raw TLE lines`);
  assert.ok(!/\b(udl|\.sdn-keys|\.secrets)\b/i.test(text), `${name} contains forbidden path/token`);
}

// 4. Manifest SHA-256 verification and aggregate invariants
const manifest = JSON.parse(fs.readFileSync(path.join(RESULTS_DIR, "manifest.json"), "utf8"));
for (const [name, expected] of Object.entries(manifest.scripts)) {
  assert.equal(sha256(path.join(HERE, name)), expected, `script hash mismatch: ${name}`);
}
for (const [name, expected] of Object.entries(manifest.outputs)) {
  assert.equal(sha256(path.join(RESULTS_DIR, name)), expected, `output hash mismatch: ${name}`);
}

const summary = JSON.parse(fs.readFileSync(path.join(RESULTS_DIR, "summary.json"), "utf8"));
assert.equal(summary.classification, "hindcast");
assert.equal(summary.propagatorVersion, "0.7.14");
assert.equal(summary.span.evalDays, 120);
assert.ok(summary.partAChained.gp_1d.overall.samples > 100_000, "Part A daily chain must evaluate >100k samples");
assert.ok(summary.partAChained.gp_3d.overall.samples > 100_000, "Part A 3d chain must evaluate >100k samples");
assert.ok(summary.partAChained.precise_3d.overall.samples > 100_000, "Part A precise-48h chain must evaluate >100k samples");
assert.ok(summary.partAChained.gp_1d.overall.handoverContinuity.handovers > 500, "Part A must record handover continuity");
assert.ok(summary.partBSingleRecord.gp_ap["90"].overall.samples > 100, "Part B must evaluate 90-day single records");

const readme = fs.readFileSync(path.join(RESULTS_DIR, "README.md"), "utf8");
assert.match(readme, /hindcast/i);
assert.match(readme, /GFZ/i);
assert.match(readme, /USSPACECOM|Space-Track/i);

// 5. Optional live sdn-ap 0.7.14 synthetic self-check when full WASM is present
const wasm = process.env.SDN_AP_FULL_WASM || "/tmp/work-813-modules/propagator/sdn-ap/.build-full/dist/isomorphic/module.wasm";
if (fs.existsSync(wasm)) {
  execFileSync(process.execPath, [path.join(HERE, "run.mjs"), "--check", "--wasm", wasm], { stdio: "inherit" });
} else {
  console.log("long-span-accuracy: SKIP live sdn-ap 0.7.14 --check (full wasm absent)");
}

console.log("PASS long-span-accuracy check.mjs");
