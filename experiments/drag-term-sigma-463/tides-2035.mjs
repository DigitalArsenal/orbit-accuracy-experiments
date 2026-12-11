import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';

const HERE=path.dirname(fileURLToPath(import.meta.url)),ROOT=path.resolve(HERE,'../..');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const now=()=>new Date().toISOString();
const config=JSON.parse(fs.readFileSync(path.join(HERE,'tides-2035.json')));
const [mode,...argv]=process.argv.slice(2),args={};
for(let i=0;i<argv.length;i+=2){assert.ok(argv[i].startsWith('--')&&argv[i+1]);args[argv[i].slice(2)]=argv[i+1];}
assert.ok(['check','run'].includes(mode),'Use check or run');
for(const key of ['baseline','manifest','support-modules','out'])assert.ok(args[key],`Required --${key}`);
assert.equal(config.frozen,true);
const git=(...a)=>execFileSync('git',['-C',ROOT,...a],{maxBuffer:8<<20});
const sourceNames=['experiments/headline-loop/lib/arms.mjs','experiments/drag-term-sigma-463/PLAN.md','experiments/drag-term-sigma-463/tides-2035.json','experiments/drag-term-sigma-463/tides-2035.mjs'];
const sourceHashes={};
for(const name of sourceNames){const b=fs.readFileSync(path.join(ROOT,name));assert.ok(git('show',`HEAD:${name}`).equals(b),`Commit ${name} before reading data`);sourceHashes[name]=sha(b);}
const provenance={commit:git('rev-parse','HEAD').toString().trim(),sourceHashes};
const baseline=path.resolve(args.baseline),out=path.resolve(args.out);
const baselineRead=(file,digest)=>{const b=fs.readFileSync(path.join(baseline,file));assert.equal(sha(b),digest,file);return b;};
const rows=baselineRead('rows.jsonl',config.baselineRowsSha256).toString().trim().split('\n').map(JSON.parse);
const started=JSON.parse(baselineRead('started.json',config.baselineStartedSha256));
const completed=JSON.parse(baselineRead('completed.json',config.baselineCompletedSha256));
const wasm=baselineRead('module.wasm',config.candidateWasmSha256);
const manifestBytes=fs.readFileSync(args.manifest);assert.equal(sha(manifestBytes),config.manifestSha256);
const manifest=JSON.parse(manifestBytes);
assert.equal(rows.length,config.requiredWindows);assert.equal(new Set(rows.map(r=>r.key)).size,config.requiredWindows);
assert.deepEqual(rows.map(r=>r.key).sort(),manifest.windows.map(w=>w.key).sort());
assert.equal(started.ap.commit,config.candidateSourceCommit);
assert.equal(completed.rowsSha256,config.baselineRowsSha256);
fs.mkdirSync(out,{recursive:false});
const saveJson=(name,doc)=>fs.writeFileSync(path.join(out,name),JSON.stringify(doc,null,2)+'\n',{flag:'wx'});
const saveBytes=(bytes,kind)=>{const digest=sha(bytes),file=path.join(out,`${digest}.${kind}.bin`);if(!fs.existsSync(file))fs.writeFileSync(file,bytes,{flag:'wx'});return digest;};
fs.writeFileSync(path.join(out,'module.wasm'),wasm,{flag:'wx'});
process.env.SDN_MODULES_ROOT=path.resolve(args['support-modules']);
// Only the saved, hash-bound historical weather bytes enter the module; current collector freshness is irrelevant.
process.env.HL_WEATHER_ALLOW_STALE='1';
const E=await import('../headline-loop/lib/env.mjs');E.usePackages();
const A=await import('../headline-loop/lib/arms.mjs');
const APL=await import('../operator-theory/lib/ap.mjs');
const {PCF,flatbuffers}=A.S;
const decodePcf=b=>PCF.PCF.getRootAsPCF(new flatbuffers.ByteBuffer(new Uint8Array(b))).unpack();
// Validate every shared recipe, then freeze the actual new bytes for every window before any invocation.
for(const [name,bytes] of Object.entries(A.PCF))if(name.endsWith('_TIDES'))assert.equal(decodePcf(bytes).FORCES.SOLID_TIDES,PCF.pcfSolidTideModel.IERS_2010,name);
const requests=rows.map(r=>{
 assert.equal(r.ap.sha256,config.candidateWasmSha256);assert.equal(r.fit.converged,true);
 const oldPcf=baselineRead(`${r.inputs.pcf}.pcf.bin`,r.inputs.pcf),old=decodePcf(oldPcf);
 assert.equal(old.FORCES.SOLID_TIDES,PCF.pcfSolidTideModel.NONE,r.key);
 const p=A.apPcfFor(r.group,r.ap.version,false,r.arcH),next=decodePcf(p.pcf);
 old.FORCES.SOLID_TIDES=PCF.pcfSolidTideModel.IERS_2010;
 assert.deepEqual(next,old,`${r.key}: only the tide enum may change`);
 assert.equal(p.pcf.length,oldPcf.length);
 assert.equal(Array.from(p.pcf).filter((b,k)=>b!==oldPcf[k]).length,1,'only one PCF enum byte changes');
 const oem=baselineRead(`${r.inputs.oem}.oem.bin`,r.inputs.oem),spw=baselineRead(`${r.inputs.spw}.spw.bin`,r.inputs.spw);
 saveBytes(oem,'oem');saveBytes(spw,'spw');const pcfSha256=saveBytes(p.pcf,'pcf');
 return {row:r,oem,spw,pcf:p.pcf,pcfLabel:p.label,pcfSha256};
});
const frozenAt=now();
saveJson('started.json',{startedAt:frozenAt,mode,classification:'consumed historical regression / hindcast',independentValidation:false,provenance,config,sourceEvidence:started.sourceEvidence,baselineStartedAt:started.startedAt,baselineCompletedAt:completed.completedAt,runtime:E.envRecord(),requests:requests.map(q=>({key:q.row.key,oem:q.row.inputs.oem,spw:q.row.inputs.spw,oldPcf:q.row.inputs.pcf,pcf:q.pcfSha256,availableAt:frozenAt})),command:process.argv});
const req=createRequire(path.join(ROOT,'package.json'));
const {createStandaloneHarness}=await import(pathToFileURL(req.resolve('space-data-module-sdk/testing/isomorphic')));
const host=await createStandaloneHarness('browser',path.join(out,'module.wasm'),{surface:'direct',enableBrowserWasiThreads:false});
const selected=mode==='check'?requests.filter(q=>q.row.key===config.diagnosticWindow):requests;
let failures=0;
try{
 for(const q of selected){
  const row={...q.row,startedAt:now(),inputs:{...q.row.inputs,pcf:q.pcfSha256,availableAt:frozenAt},pcf:q.pcfLabel,forceAmendment:{issue:config.issue,field:config.changedField,before:config.before,after:config.after,baselineRecord:q.row.recordSha256}};
  delete row.fit;delete row.recordSha256;delete row.completedAt;
  try{
   const r=await host.invoke({methodId:'fit',inputs:[{portId:'ephemeris',typeRef:A.S.TYPE('OEM'),payload:q.oem},{portId:'configuration',typeRef:A.S.TYPE('PCF'),payload:q.pcf},{portId:'space_weather',typeRef:A.S.TYPE('SPW'),payload:q.spw}]});
   assert.equal(r.statusCode,0,r.errorMessage);
   const bytes=new Uint8Array(r.outputs.find(v=>v.portId==='elements').payload),info=APL.readOcm(bytes);
   row.recordSha256=saveBytes(bytes,'ocm');
   row.declaredSolidTides=info.o.PERTURBATIONS?.SOLID_TIDES_MODEL??null;
   assert.equal(row.declaredSolidTides,'IERS 2010','raw OCM must carry actual tide model');
   assert.ok(!info.o.ORBIT_DETERMINATION.COMMENT.some(s=>s.includes('FORCES.SOLID_TIDES NONE')));
   row.fit={b:info.bterm,sigmaLnB:info.sigmaLnB,rmsKm:info.fitRmsKm,converged:info.o.ORBIT_DETERMINATION?.FIT_STATISTICS?.CONVERGED??null};
  }catch(e){row.error=String(e.message??e);failures++;}
  row.completedAt=now();fs.appendFileSync(path.join(out,'rows.jsonl'),JSON.stringify(row)+'\n');console.log(JSON.stringify({key:row.key,completedAt:row.completedAt,error:row.error??null,declaredSolidTides:row.declaredSolidTides??null}));
 }
}finally{await host.destroy();}
saveJson('completed.json',{completedAt:now(),provenance,windows:selected.length,failures,rowsSha256:sha(fs.readFileSync(path.join(out,'rows.jsonl'))),candidateWasmSha256:sha(wasm),classification:'consumed historical regression / hindcast',independentValidation:false});
process.exitCode=failures?1:0;
