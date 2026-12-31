"""Test 1 of PLAN.md: the published catalogs of 2026-12-26 to 12-31 against later references. Reads the frozen export/model.json; writes summary tables only.
  python3 evaluate.py <scratch> <model.json> <out.json>"""
import sys, os, json, glob, math, collections, hashlib
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
import numpy as np
import table as T, score as S, calibrator as C
from scipy.stats import t as student, chi2
SCR, MODEL, OUT = sys.argv[1:4]; M = C.load(MODEL); G = lambda p: sorted(glob.glob(os.path.join(SCR, p))); CAP = 60.
facts = {}; [facts.update(json.load(open(f))) for f in G('test/facts-*.json')]
L, lost = T.forecasts([f for f in G('test/f-*.jsonl')], G('test/r-*.jsonl'), facts=facts, leads=6)
# a satellite whose size was refused keeps its fit's covariance; it is scored as published
new, lost37 = T.forecasts(G('v37/f-*.jsonl'), G('test/r-starlink.jsonl'), facts=facts, leads=6) if G('v37/f-*.jsonl') else ([], {})
def arr(L): return dict(P=np.array([r['P'] for r in L]), e=np.array([r['e'] for r in L]), R=np.square([T.REF[r['ref']] for r in L]), g=np.array([r['g'] for r in L]), d=np.array([r['d'] for r in L]), day=np.array([r['date'] for r in L]), a=np.array([r['a'] for r in L]),
                        change=np.array([(r['file'] or {}).get('change', 0.) for r in L]), refused=np.array([r['refused'] for r in L]), case=np.array([r['case'] for r in L]))
def learned(L, single):
    out = [C.calibrate(M, r['x']) for r in L]; P = np.array([C.apply(r['P'], o[1]) for r, o in zip(L, out)])
    return (P, np.ones((len(L), 1)), np.array([[o[4]] for o in out])) if single else (P, np.array([o[2] for o in out]), np.array([o[3] for o in out]))
one = lambda n: (np.ones((n, 1)), np.ones((n, 1)))
def cell(P, e, w, s, R, day):
    i, nll, d2 = S.score(P, e, w, s, R); eq = chi2.ppf(np.minimum(i, 1 - 1e-15), 3); c = [float((i <= q).mean()) for q in (.68, .95, .99)]; v = [np.minimum(nll[day == k], CAP).mean() for k in sorted(set(day))]
    far = d2 > 100  # beyond ten sigma: diagnostic, added after the test was read
    return dict(n=len(e), far=int(far.sum()), mean_without_far=round(float(d2[~far].mean() / 3), 3), cov=[round(x, 4) for x in c], mean_d2_3=round(float(d2.mean() / 3), 3), median_d2_3=round(float(np.median(eq) / 2.366), 3), median_d=round(float(np.sqrt(np.median(eq))), 3), nll=round(float(np.minimum(nll, CAP).mean()), 4), capped=int((nll > CAP).sum()), days=len(v)), np.minimum(nll, CAP)
strict = lambda c: .8 <= c['mean_d2_3'] <= 1.25 and .93 <= c['cov'][1] <= .97
median = lambda c: .8 <= c['median_d2_3'] <= 1.25 and .93 <= c['cov'][1] <= .97
wide = lambda c: .8 <= c['mean_d2_3'] <= 1.25 and .90 <= c['cov'][1] <= .99
def paired(x, y, day):  # the change of the log score, mean over catalog days and its 95 % interval
    v = np.array([(x[day == k] - y[day == k]).mean() for k in sorted(set(day))]); n = len(v); h = float(student.ppf(.975, n - 1) * v.std(ddof=1) / math.sqrt(n)) if n > 1 else None
    return dict(mean=round(float(v.mean()), 4), low=None if h is None else round(float(v.mean()) - h, 4), high=None if h is None else round(float(v.mean()) + h, 4), days=n)
def table(L, arms, slices):
    A = arr(L); res = {}
    for name, m0 in slices(A).items():
        for k in range(6):
            m = m0 & (A['d'] == k); n = int(m.sum())
            if n < 20: continue
            for ref in ('raw', 'aware'):
                R = A['R'][m] if ref == 'aware' else np.zeros((n, 3)); base = None
                for arm, (P, w, s) in arms.items():
                    c, nll = cell(P[m], A['e'][m], w[m], s[m], R, A['day'][m]); c.update(strict=bool(strict(c)), strict_median=bool(median(c)), wide=bool(wide(c)))
                    if base is None: base = nll
                    else: c['nll_change'] = paired(nll, base, A['day'][m])
                    res[f'{name}|{k}|{ref}|{arm}'] = c
    return res
A = arr(L); n = len(L); arms = {'0.7.27': (A['P'], *one(n)), 'ML single': learned(L, True), 'ML mixture': learned(L, False)}
def slices(A): return {**{g: A['g'] == g for g in ('held', 'moving', 'low', 'mid')}, 'moving over 1 km': (A['g'] == 'moving') & (A['change'] > 1), 'climbing 2.3 to 13 km': (A['g'] == 'moving') & (A['change'] >= 2.3) & (A['change'] <= 13)}
res = dict(part='test', rows=n, lost=lost, model=hashlib.sha256(open(MODEL, 'rb').read()).hexdigest(), table=table(L, arms, slices))
# along the curve of the orbit: diagnostic
E = A['e'].copy(); E[:, 2] += E[:, 0] ** 2 / 2 / A['a']; res['curve'] = {}
for g in ('held', 'moving', 'low', 'mid'):
    for k in range(6):
        m = (A['g'] == g) & (A['d'] == k)
        if m.sum() >= 20: res['curve'][f'{g}|{k}'] = {a: [round(float((S.score(P[m], E[m], w[m], s[m], A['R'][m])[0] <= q).mean()), 3) for q in (.68, .95, .99)] for a, (P, w, s) in arms.items()}
res['error'] = {f'{g}|{k}': [round(float(x)) for x in np.median(np.abs(A['e'][(A['g'] == g) & (A['d'] == k)]), 0)] for g in ('held', 'moving', 'low', 'mid') for k in range(6) if ((A['g'] == g) & (A['d'] == k)).sum() >= 20}
def count(res, ref, arm, key): return sum(v[key] for k, v in res.items() if k.split('|')[0] in ('held', 'moving', 'low', 'mid') and k.split('|')[2:] == [ref, arm])
res['cells'] = {ref: {arm: {k: count(res['table'], ref, arm, k) for k in ('strict', 'strict_median', 'wide')} for arm in arms} for ref in ('raw', 'aware')}; res['cells']['of'] = sum(1 for k in res['table'] if k.endswith('|raw|0.7.27') and k.split('|')[0] in ('held', 'moving', 'low', 'mid'))
if new:  # the same satellites and days by three arms; 0.7.37 has its own orbit, so its error is its own
    B = {(r['case'], r['d']): r for r in L}; pair = [(B[(r['case'], r['d'])], r) for r in new if (r['case'], r['d']) in B]; Lo, Ln = [p[0] for p in pair], [p[1] for p in pair]; a0, a1 = arr(Lo), arr(Ln); sets = {}
    held = a0['g'] == 'held'; change = a0['change']; pick = {'held': held, 'not held': ~held, 'not held, over 1 km': ~held & (change > 1), 'not held, 2.3 to 13 km': ~held & (change >= 2.3) & (change <= 13), 'not held, size refused by 0.7.37': ~held & a1['refused']}
    ml = learned(Lo, False)
    for name, m0 in pick.items():
        for k in range(6):
            m = m0 & (a0['d'] == k); q = int(m.sum())
            if q < 8: continue
            z = np.zeros((q, 3)); sets[f'{name}|{k}'] = {'0.7.27': cell(a0['P'][m], a0['e'][m], *one(q), z, a0['day'][m])[0], '0.7.37': cell(a1['P'][m], a1['e'][m], *one(q), z, a1['day'][m])[0], 'ML mixture': cell(ml[0][m], a0['e'][m], ml[1][m], ml[2][m], z, a0['day'][m])[0]}
    d0 = a0['d'] == 0; res['v37'] = dict(table=sets, satellites=int(d0.sum()), not_held=int((d0 & ~held).sum()), refused=int((d0 & ~held & a1['refused']).sum()), refused_change_km=[round(float(x), 2) for x in np.quantile(change[d0 & ~held & a1['refused']], [0, .5, 1])] if (d0 & ~held & a1['refused']).any() else None, called_held_only_by_037=int((d0 & ~held & (a1['g'] == 'held')).sum()), lost=lost37)
# diagnostic, added after the test was read: how old the operator's file was at the cutoff, here and in the model's own dates
F = T.FEATURES.index('input_age_days'); age = lambda L: {g: dict(rows=len(v), hours=[round(float(x) * 24, 1) for x in np.quantile(v, [.1, .5, .9])]) for g in ('held', 'moving') for v in [[r['x'][F] for r in L if r['g'] == g and r['d'] == 0]] if v}
dev, _ = T.forecasts(G('sl/f*.jsonl'), G('sl/r-*.jsonl'), leads=1); res['input_age'] = dict(development=age(dev), test=age(L))
json.dump(res, open(OUT, 'w'), indent=1)
print(res['rows'], res['lost'], json.dumps(res['cells']))
for g in ('held', 'moving', 'low', 'mid', 'climbing 2.3 to 13 km'):
    for k in range(6):
        for ref in ('raw', 'aware'):
            v = {a: res['table'].get(f'{g}|{k}|{ref}|{a}') for a in arms}
            if v['0.7.27'] and (ref == 'raw' or g in ('low', 'mid')): print(f"{g:22s} d{k} {ref:5s} n{v['0.7.27']['n']:5d} " + ' | '.join(f"{a} {'/'.join(f'{100*x:.0f}' for x in c['cov'])} d2/3 {c['mean_d2_3']:.2f} nll {c['nll']:.2f}{' *' if c['strict'] else ''}" for a, c in v.items()))
