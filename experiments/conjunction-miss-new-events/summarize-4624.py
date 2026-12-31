"""Aggregates of the scoring of 2026-12-31, for the results page: no event, object or message is named.
  python3 summarize-4624.py <WORK>/runs <new results dir>
Copies the scorer's and the verdict's aggregate files, and writes summary.json: the figures of PRIMARY by lead bin, for bins the scorer leaves out as too few
as well (figures only, no interval), and those of pc-*.jsonl (pc-diagnostic.mjs) where a store has them."""
import sys, os, json, glob, shutil
import numpy as np
runs, out = map(os.path.abspath, sys.argv[1:3])
os.makedirs(out)
KEEP = ('results.json', 'results.txt', 'verdict.json')
SHARED = ('events-counts.json', 'inputs-messages.json', 'inputs-sets.json', 'sets-counts.json')
rows_of = lambda store, pattern: [r for f in sorted(glob.glob(os.path.join(store, pattern))) for r in map(json.loads, open(f)) if '_header' not in r]
q = lambda v, p: float(np.percentile(v, p)) if len(v) else None


def figures(rows):
    f, w, s = (np.array([r[k] for r in rows if r['w'] is not None], float) for k in ('f', 'w', 's'))
    ew, es, near = np.abs(w - f), np.abs(s - f), f < 1000
    return dict(events=len({r['ev'] for r in rows}), rows=len(rows), rowsBoth=len(f), refused=len(rows) - len(f), closerRows=int((ew < es).sum()), closerShare=float((ew < es).mean()) if len(f) else None,
                medianErrorM=dict(W=q(ew, 50), S=q(es, 50)), medianRatio=float(np.median(ew) / np.median(es)) if len(f) else None, error95M=dict(W=q(ew, 95), S=q(es, 95)),
                rowsFinalUnder1km=int(near.sum()), missedUnder1km=dict(W=int((near & (w >= 1000)).sum()), S=int((near & (s >= 1000)).sum())))


def probability(rows):
    ok = [r for r in rows if r.get('mixture', {}).get('pc') is not None and r.get('single', {}).get('pc') is not None]
    reasons = {}
    for r in rows:
        if r not in ok:
            why = r.get('error') or r.get('mixture', {}).get('error') or r.get('single', {}).get('error')
            reasons[why] = reasons.get(why, 0) + 1
    res = dict(rows=len(rows), withProbability=len(ok), without=reasons, rowsWithAMixture=sum(r['mixed'] > 0 for r in ok), objectsByKind={}, largestOrbitDifferenceM=max((r['missDifferenceM'] for r in ok), default=None))
    for r in ok:
        for k in r['kinds']:
            res['objectsByKind'][k] = res['objectsByKind'].get(k, 0) + 1
    both = [r for r in ok if r['pcFinal'] and r['pcFinal'] > 0]
    ref = np.array([r['pcFinal'] for r in both])
    res['rowsWithProviderFinalPc'] = len(both)
    for name, get in (('mixture', lambda r: r['mixture']['pc']), ('single', lambda r: r['single']['pc']), ('providerSameMessage', lambda r: r['pcMessage'])):
        p = np.array([get(r) or 0.0 for r in both], float)
        d = np.log10(np.maximum(p, 1e-30) / ref)
        res[name] = dict(medianPc=q(p, 50), medianLog10RatioToProviderFinal=q(d, 50), withinFactor10=float((np.abs(d) <= 1).mean()) if len(d) else None, atLeast1e4=int((p >= 1e-4).sum()), atLeast1e4WhereProviderFinalIs=int(((p >= 1e-4) & (ref >= 1e-4)).sum()))
    res['providerFinalAtLeast1e4'] = int((ref >= 1e-4).sum())
    mixed = [r for r in ok if r['mixed'] and r['single']['pc'] > 0]
    res['medianMixtureOverSingle'] = q([r['mixture']['pc'] / r['single']['pc'] for r in mixed], 50)
    return res


summary = {}
for d in sorted(glob.glob(os.path.join(runs, '*'))):
    name, store = os.path.basename(d), os.path.join(d, 'store')
    config = json.load(open(os.path.join(d, 'config.json')))
    window = config['stopping']['window']
    to = os.path.join(out, name)
    os.makedirs(to)
    for f in KEEP:
        shutil.copyfile(os.path.join(store, f), os.path.join(to, f))
    if name.endswith('0727-november'):
        for f in SHARED:
            shutil.copyfile(os.path.join(store, f), os.path.join(out, window + '-' + f))
    events = {e['idx']: e for e in json.load(open(os.path.join(store, 'events.json')))}
    W = {(r['ev'], r['id']): r for r in rows_of(store, 'rows-W*.jsonl')}
    prim = [dict(ev=r['ev'], bin=r['bin'], f=events[r['ev']]['miss_f'], s=r['miss'], w=W[r['ev'], r['id']].get('miss')) for r in rows_of(store, 'rows-sgp4*.jsonl') if 'miss' in r and events[r['ev']]['strong']]
    fits = [r['status']['name'] if not r['ok'] else 'accepted' for r in rows_of(store, 'fits-W*.jsonl')]
    summary[name] = dict(window=config['window'], version=config['production']['version'], recipe=config['arms']['W']['recipe'], eventsInWindow=len(events), primaryEventsWithRow=sum(1 for e in events.values() if e['strong'] and e['picks']),
                         verdict=json.load(open(os.path.join(store, 'verdict.json')))['verdict'], fits={k: fits.count(k) for k in sorted(set(fits))}, pooled=figures(prim), leadBins={b['label']: figures([r for r in prim if r['bin'] == b['label']]) for b in config['leadBins']})
    pc = rows_of(store, 'pc*.jsonl')
    if pc:
        summary[name]['probabilityDiagnostic'] = probability(pc)
json.dump(summary, open(os.path.join(out, 'summary.json'), 'w'), indent=1)
print(json.dumps(summary, indent=1))
