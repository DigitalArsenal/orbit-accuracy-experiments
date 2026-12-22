"""The verdict of conjunction-miss-0727, from the scorer's results.json and the rows of the store. Aggregates only.
  python3 verdict.py --config config.json        (after score.py; writes verdict.json to the store)
Every rule is in PLAN.md, section "Pass rules". Exits 1, with no verdict, when the run is incomplete or mixed."""
import sys, os, json, glob, re, hashlib
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
CFG = os.path.join(HERE, 'config.json')
C = json.load(open(CFG))
STORE = os.environ['CONJ_STORE']
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
P = C['pass']


def invalid(why):
    sys.exit('INVALID: %s. No verdict is stated.' % why)


def read(pattern):
    rows, shards, files = {}, set(), sorted(glob.glob(os.path.join(STORE, pattern)))
    if not files:
        invalid('no file ' + pattern)
    for f in files:
        lines = [json.loads(l) for l in open(f) if l.strip()]
        h = lines[0].get('_header')
        if not h or h['configSha256'] != sha(CFG) or h['eventsSha256'] != sha(os.path.join(STORE, 'events.json')) or h['setsIndexSha256'] != sha(os.path.join(STORE, 'sets_index.json')):
            invalid('a header names another configuration, event table or set index')
        shards.add(tuple(map(int, h['shard'].split('/'))))
        for r in lines[1:]:
            k = (r['ev'], str(r['id']))
            if k in rows:
                invalid('a row appears twice')
            rows[k] = r
    n = {b for _, b in shards}
    if len(n) != 1 or {a for a, _ in shards} != set(range(n.pop())):
        invalid('an incomplete set of shards')
    return rows


S, W = read('rows-sgp4*.jsonl'), read('rows-W*.jsonl')
if set(W) != {k for k, r in S.items() if 'gpA' in r}:
    invalid('the rows of arm W are not the chosen rows with sets, once each')
events = {e['idx']: e for e in json.load(open(os.path.join(STORE, 'events.json')))}
res = json.load(open(os.path.join(STORE, 'results.json')))
if res['configSha256'] != sha(CFG):
    invalid('results.json names another configuration')
prim = {k: r for k, r in S.items() if 'miss' in r and events[k[0]]['strong']}
both = [(events[k[0]]['miss_f'], W[k]['miss'], r['miss'], k[0]) for k, r in prim.items() if 'miss' in W[k]]
refused = len(prim) - len(both)
mf, mw, ms, _ = map(np.array, zip(*both))
eW, eS = np.abs(mw - mf), np.abs(ms - mf)
cells = res['W-vs-S']['PRIMARY']['cells']
leads = {b['label']: cells.get('lead ' + b['label']) for b in C['leadBins']}
lim = P['missedLimitMeters']
missW, missS = int(((mf < lim) & (mw >= lim)).sum()), int(((mf < lim) & (ms >= lim)).sum())
q95W, q95S = float(np.percentile(eW, 95)), float(np.percentile(eS, 95))
share = refused / len(prim)
closerAll = float((eW < eS).sum() / len(prim))  # a row SDN-AP could not answer counts as not closer
rules = {
    'A scorer verdict CONFIRMED (share, median error ratio, guard; at least 100 primary events)': res['W-vs-S']['verdict'] == 'CONFIRMED',
    'B closer in more than half the rows and a median error ratio below 1 in every lead bin': all(c and c['share'] > 0.5 and c['ratio'] < 1 for c in leads.values()),
    'C no more approaches under 1 km missed than SGP4': missW <= missS,
    'D 95th percentile error no larger than SGP4': q95W <= q95S,
    'E at most 5 % of rows without an answer, and still closer in more than half when those count against SDN-AP': share <= P['maximumRefusedShare'] and closerAll > 0.5,
}
out = dict(experiment=C['experiment'], configSha256=sha(CFG), primaryRowsWithSgp4=len(prim), rowsBoth=len(both), refusedRows=refused, refusedShare=share, closerCountingRefusals=closerAll,
           rowsFinalUnderLimit=int((mf < lim).sum()), missedUnder1km=dict(W=missW, S=missS), error95=dict(W=q95W, S=q95S), scorerVerdict=res['W-vs-S']['verdict'],
           leadBins={k: c and dict(events=c['events'], share=c['share'], ratio=c['ratio']) for k, c in leads.items()}, rules=rules, verdict='PASS' if all(rules.values()) else 'FAIL')
json.dump(out, open(os.path.join(STORE, 'verdict.json'), 'w'), indent=1)
print(json.dumps(out, indent=1))
