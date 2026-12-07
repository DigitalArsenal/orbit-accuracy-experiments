import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OAE_ROOT = path.resolve(HERE, "..");
const MODULES = process.env.SDN_MODULES_ROOT || path.resolve(OAE_ROOT, "../../main-packages/space-data-network-modules");
const CA_WASM = path.join(MODULES, "analysis/conjunction-assessment/dist/isomorphic/module.wasm");
const CA_MAN = path.join(MODULES, "analysis/conjunction-assessment/plugin-manifest.json");
const AP_WASM = path.join(MODULES, "propagator/sdn-ap/dist/isomorphic/module.wasm");

const canRun = fs.existsSync(CA_WASM) && fs.existsSync(AP_WASM) &&
  JSON.parse(fs.readFileSync(CA_MAN, "utf8")).version === "0.20.2";

test("ca-orbpro-speedup E2E check passes on 0.20.2 + sdn-ap 0.7.17", { skip: canRun ? false : `Requires conjunction-assessment 0.20.2 + sdn-ap 0.7.17 at ${MODULES}` }, () => {
  const out = execFileSync(process.execPath, [path.join(OAE_ROOT, "experiments/ca-orbpro-speedup/check.mjs"), "--modules", MODULES], {
    cwd: OAE_ROOT,
    encoding: "utf8",
  });
  assert.match(out, /CHECK PASSED/);
});
