"""Trains the three models of PLAN.md on cutoffs before 2026-12-26 and writes the export's one source, model.json, and a report of the training side.
  python3 train.py <scratch> <back-test root> <out dir> [flat]        reads sl/, mid/, one/ of the scratch folder; refuses any row or reference from the test days
  flat: the same mixture and conformal step without any tree, the comparison that shows what the trees add"""
import sys, os, json, math, glob, collections, zlib
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
import numpy as np, lightgbm as lgb
from scipy.optimize import minimize
import table as T, score as S, calibrator as C
SCR, ROOT, OUT = sys.argv[1:4]; FLAT = sys.argv[4:] == ['flat']; END = 1798243200.  # 2026-12-26T00:00Z
SEED = 4653; CLIP = (-1.4, 2.5); W2 = (0.02, 0.6); LEVEL = 0.6827; GROUPS = ('held', 'moving', 'low', 'mid'); FORMS = GROUPS + ('low one', 'mid one'); RATIO = 100.
draw = lambda k: zlib.crc32(f'{SEED}-{k}'.encode())  # the same on every run
G = lambda p: sorted(glob.glob(os.path.join(SCR, p)))

# ---- rows
rows = []; lost = {}
for q in 'abcd':
    r, l = T.forecasts(G(f'sl/f-{q}-*.jsonl'), [f'{SCR}/sl/r-{q}.jsonl'], leads=7); lost['starlink ' + q] = l
    for x in r: x['round'] = q
    rows += r
for f, name in (('mid/f-*.jsonl', 'mid'), ('one/fm-*.jsonl', 'mid one')):
    r, l = T.forecasts(G(f), G('mid/r-*.jsonl'), leads=6); lost[name] = l; [x.__setitem__('round', name) for x in r]; rows += r
r, l = T.stored_low(ROOT, T.weather_of); lost['low'] = l; [x.__setitem__('round', 'low') for x in r]; rows += r
r, l = T.forecasts(G('one/fl-*.jsonl'), G('one/r-low-*.jsonl'), leads=6); lost['low one'] = l; [x.__setitem__('round', 'low one') for x in r]; rows += r
rows = [r for r in rows if r['g'] in GROUPS and np.isfinite(r['e']).all()]
assert max(r['cutoff'] for r in rows) < END, 'a cutoff from the test days'
for f in G('sl/r-*.jsonl') + G('mid/r-*.jsonl') + G('one/r-low-*.jsonl'):
    for q in T.read([f]): assert not q.get('received') or q['received'] < END, 'a reference received in the test days'

# ---- the split of PLAN.md: whole dates, and in the round of 12-24 whole satellites
pub = sorted({r['date'] for r in rows if r['g'] in ('low', 'mid')}); cut = pub[int(0.75 * len(pub))]
def split(r):
    if r['g'] in ('low', 'mid'): return 'train' if r['date'] < cut else 'conformal'
    return {'a': 'train', 'b': 'train', 'c': 'conformal'}.get(r['round']) or ('train' if draw(r['norad']) % 2 else 'conformal')
for r in rows: r['split'] = split(r)
def arrays(L):
    return dict(X=np.array([r['x'] for r in L], float), P=np.array([r['P'] for r in L]), e=np.array([r['e'] for r in L]), R=np.square([T.REF[r['ref']] for r in L]), w=np.array([r['w'] for r in L], float),
                g=np.array([r['g'] for r in L]), form=np.array([C.form(r['g'], r['x']) for r in L]), d=np.array([r['d'] for r in L]), fold=np.array([r['date'] for r in L]), ref=np.array([r['ref'] for r in L]), case=np.array([r['case'] for r in L]), use=np.array([[T.REF[r['ref']][k] < math.sqrt(r['P'][k][k]) for k in range(3)] for r in L]))
tr, co = (arrays([r for r in rows if r['split'] == s]) for s in ('train', 'conformal'))
print('rows', len(rows), {s: dict(collections.Counter((r['g'], r['round']) for r in rows if r['split'] == s)) for s in ('train', 'conformal')}, 'public dates split at', cut); print('lost', json.dumps(lost))

def folds(a, m):  # whole dates for public sets; Starlink has three training dates, so the satellites of a date go to one of five parts as well
    key = np.array([f if g in ('low', 'mid') else f + str(draw(c) % 2) for f, g, c in zip(a['fold'], a['g'], a['case'])])[m]; u = sorted(set(key)); at = {k: i % 5 for i, k in enumerate(np.random.default_rng(SEED).permutation(u))}; return np.array([at[k] for k in key])
BASE = dict(verbosity=-1, seed=SEED, deterministic=True, force_row_wise=True, num_threads=4, max_bin=63, num_leaves=6, learning_rate=0.08, lambda_l2=5.0, feature_fraction=0.7, bagging_fraction=0.8, bagging_freq=1)
def fit(X, y, w, fold, params, most, small):
    """Trees by cross-validation over the folds, then all rows; returns the booster and the out-of-fold predictions."""
    p = {**BASE, 'min_data_in_leaf': small, **params}; oof = np.zeros((most, len(y)))
    for f in range(5):
        v = fold == f; b = lgb.train(p, lgb.Dataset(X[~v], y[~v], weight=w[~v]), most)
        for k in range(most): oof[k, v] = b.predict(X[v], start_iteration=k, num_iteration=1, raw_score=True)
    oof = np.cumsum(oof, 0)
    if params['objective'] == 'binary': loss = [np.average(np.logaddexp(0, -np.where(y > 0, 1, -1) * o), weights=w) for o in oof]
    else: loss = [np.average(np.maximum(LEVEL * (y - o), (LEVEL - 1) * (y - o)), weights=w) for o in oof]
    n = int(np.argmin(loss)) + 1; return lgb.train(p, lgb.Dataset(X, y, weight=w), n), oof[n - 1], n, float(loss[n - 1]), float(loss[0])
def dump(b):
    """LightGBM's trees as arrays; thresholds as 32-bit floats rounded so that no training value changes side, leaves as doubles of 7 digits."""
    out = []
    for t in b.dump_model()['tree_info']:
        f, th, l, r, v = [], [], [], [], []
        def walk(n):
            if 'leaf_value' in n and 'split_feature' not in n: v.append(float(f"{n['leaf_value']:.7g}")); return -len(v)
            i = len(f); f.append(n['split_feature']); th.append(float(np.float32(n['threshold']))); l.append(0); r.append(0); assert n['decision_type'] == '<='; l[i] = walk(n['left_child']); r[i] = walk(n['right_child']); return i
        root = walk(t['tree_structure'])
        if root < 0: f, th, l, r = [0], [0.], [-1], [-1]
        out.append(dict(f=f, t=th, l=l, r=r, v=v))
    return out
rng = lambda a: np.arange(len(a))
report = dict(rows={}, trees={}, groups={}); M = dict(version='1', features=T.FEATURES, kinds=list(GROUPS), clip=CLIP, w2=W2, learned={}, B=dict(starlink=[None] * 3, public=[None] * 3), mixture={}, conformal={})

# ---- A: leaves its path
star = np.isin(tr['g'], ('held', 'moving')); hold = lambda d: np.sqrt(290. ** 2 + (1700. * d) ** 2 + (150. * d * d) ** 2)
def label(a, m): return (np.abs(a['e'][m, 0]) > 3 * hold(a['d'][m])).astype(int)
m = star & (tr['d'] >= 1); y = label(tr, m); b, oof, n, loss, first = fit(tr['X'][m], y, tr['w'][m], folds(tr, m), dict(objective='binary'), 60, 40)
M['A'] = dict(base=0., trees=dump(b)); logit = np.zeros(len(tr['d'])); logit[m] = oof; logit[star & (tr['d'] < 1)] = b.predict(tr['X'][star & (tr['d'] < 1)], raw_score=True); p_tr = np.where(star, 1 / (1 + np.exp(-logit)), 0)
def auc(y, s): r = np.argsort(np.argsort(s)) + 1; n1 = y.sum(); return float((r[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * (len(y) - n1))) if 0 < n1 < len(y) else None
mc = np.isin(co['g'], ('held', 'moving')) & (co['d'] >= 1); report['A'] = dict(trees=n, rows=int(m.sum()), share=float(np.average(y, weights=tr['w'][m])), auc_out_of_fold=auc(y, oof), auc_conformal=auc(label(co, mc), b.predict(co['X'][mc], raw_score=True)))

# ---- B: sizes
D_tr = np.ones((len(tr['d']), 3))
for side, gs in (('starlink', ('held', 'moving')), ('public', ('low', 'mid', 'low one', 'mid one'))):
    for k in range(3):
        sig = np.sqrt(tr['P'][:, k, k]); better = np.array([T.REF[r][k] for r in tr['ref']]) < sig
        ok = np.isin(tr['form'], gs) & better; per = {g: int((ok & (tr['form'] == g)).sum()) for g in gs}
        for g in gs: M['learned'].setdefault(g, [False] * 3)[k] = bool(per[g] >= 150 and (side == 'starlink' or per[g] >= 0.4 * (tr['form'] == g).sum()))
        use = ok & np.isin(tr['form'], [g for g in gs if M['learned'][g][k]]); report['rows'][f'{side} {T.FEATURES[1 + k]}'] = per
        if not use.any(): M['B'][side][k] = dict(base=0., trees=[]); continue
        # the reference's own variance is taken off the square of the error where one is known, never below a tenth of it
        e2 = tr['e'][use, k] ** 2; y = 0.5 * np.log(np.maximum(e2 - tr['R'][use, k], 0.1 * e2) + 1e-6) - np.log(sig[use]); w = tr['w'][use].copy()
        for g in gs: q = tr['form'][use] == g; w[q] /= max(w[q].sum(), 1e-9)
        w *= len(w); b, oof, n, loss, first = fit(tr['X'][use], y, w, folds(tr, use), dict(objective='quantile', alpha=LEVEL), 60, 40)
        M['B'][side][k] = dict(base=0., trees=dump(b)); report['trees'][f'{side} {k}'] = dict(trees=n, pinball_first=first, pinball=loss, constant=float(np.average(np.maximum(LEVEL * (y - (c := np.quantile(y, LEVEL))), (LEVEL - 1) * (y - c)), weights=w)))
        on = np.isin(tr['form'], [g for g in gs if M['learned'][g][k]]); full = b.predict(tr['X'][on]); idx = rng(tr['d'])[on]; D_tr[idx, k] = full; D_tr[rng(tr['d'])[use], k] = oof
        D_tr[idx, k] = np.exp(np.clip(D_tr[idx, k], *CLIP))
if FLAT: M['A'] = dict(base=-40., trees=[]); p_tr = np.zeros(len(p_tr)); M['learned'] = {g: [False] * 3 for g in M['learned']}; D_tr = np.ones_like(D_tr); M['B'] = {k: [dict(base=0., trees=[])] * 3 for k in M['B']}
stretch = lambda P, D: P * D[:, :, None] * D[:, None, :]
P_tr = stretch(tr['P'], D_tr)

# ---- the mixture, by likelihood on the out-of-fold sizes
for g in GROUPS:
    m = (tr['g'] == g) & tr['use'].any(1)
    if not m.any(): continue
    w = tr['w'][m] / tr['w'][m].sum(); P, e, R, p, U = P_tr[m], tr['e'][m], tr['R'][m], p_tr[m], tr['use'][m]
    def loss(z):
        a, b, s1, s2 = 1 / (1 + math.exp(-z[0])), math.exp(z[1]) if g in ('held', 'moving') else 0., math.exp(z[2]), math.exp(z[2]) * min(1 + math.exp(z[3]), RATIO); w2 = np.clip(a + b * p, *W2)[:, None]
        return float((w * np.minimum(S.seen(P, e, np.hstack([1 - w2, w2]), np.tile([s1, s2], (len(p), 1)), R, U)[1], 60)).sum())
    best = min((minimize(loss, z, method='Nelder-Mead', options=dict(maxiter=500, xatol=1e-3, fatol=1e-6)) for z in ([-2., -1., 0., 1.5], [-1., -3., -.5, 2.5])), key=lambda o: o.fun); z = best.x
    M['mixture'][g] = dict(a=round(1 / (1 + math.exp(-z[0])), 6), b=round(math.exp(z[1]), 6) if g in ('held', 'moving') else 0., s1=math.exp(z[2]), ratio=min(1 + math.exp(z[3]), RATIO))
    o = np.ones((m.sum(), 1)); report['groups'][g] = dict(train=int(m.sum()), nll_base=float((w * np.minimum(S.seen(tr['P'][m], e, o, o, R, U)[1], 60)).sum()), nll_mixture_out_of_fold=float(best.fun))

# ---- C: conformal, on its own split
M['conformal'] = {g: [dict(s1=1., s2=1., one=1., m=1.)] * 3 for g in GROUPS}
def quantile(v, w, q):  # weighted, at the finite-sample rank: a new error of the largest weight is counted above all others
    i = np.argsort(v); c = np.cumsum(w[i]) / (w.sum() + w.max()); k = np.searchsorted(c, q - 1e-12); return float(v[i][k]) if k < len(v) else float('inf')
def factor(P, e, R, U, W2_, ratio, level):
    """For each error the smallest common factor f with containment(f*[1, ratio]) <= level (bisection on ln f)."""
    lo, hi = np.full(len(e), -9.), np.full(len(e), 9.); w = np.hstack([1 - W2_, W2_])
    for _ in range(40):
        f = (lo + hi) / 2; inside = S.seen(P, e, w, np.exp(f)[:, None] * np.array([[1, ratio]]), R, U)[0] <= level; hi = np.where(inside, f, hi); lo = np.where(inside, lo, f)
    return np.exp(hi)
X = co['X']; model = [C.calibrate(M, x) for x in X]; D = np.array([m[1] for m in model]); raw2 = np.array([M['mixture'][M['kinds'][int(x[4])]]['a'] + M['mixture'][M['kinds'][int(x[4])]]['b'] * m[0] for x, m in zip(X, model)])[:, None]; Pc = stretch(co['P'], D); q = np.array([C.lead_group(d) for d in co['d']]); table = []
for g in GROUPS:
    out = []
    for k in range(3):
        m = (co['g'] == g) & (q == k) & co['use'].any(1); n = int(m.sum()); r0 = M['mixture'].get(g, dict(ratio=1.))['ratio']
        if n < 40: out.append(None); table.append((g, k, n)); continue
        best = None; one = quantile(factor(Pc[m], co['e'][m], co['R'][m], co['use'][m], np.full((n, 1), .5), 1., .95), co['w'][m], .95)
        for times, ratio in ((a, b) for a in (1., 1.5, 2., 3., 4.) for b in np.unique(np.concatenate([[r0], np.geomspace(1.0001, RATIO, 24)]))):  # the ratio at which one common factor serves 68 % and 95 % alike
            W = np.clip(times * raw2[m], *W2); f95 = quantile(factor(Pc[m], co['e'][m], co['R'][m], co['use'][m], W, ratio, .95), co['w'][m], .95); s = np.tile([f95, f95 * ratio], (n, 1)); c = S.seen(Pc[m], co['e'][m], np.hstack([1 - W, W]), s, co['R'][m], co['use'][m]); c68 = float(np.average(c[0] <= .68, weights=co['w'][m])); off = abs(c68 - .68)
            near = max(off, .01); nll = float(np.average(np.minimum(c[1], 60), weights=co['w'][m]))  # within a hundredth of 68 % the likelihood decides
            if math.isfinite(f95) and (best is None or (near, nll) < (best[0], best[4])): best = (near, f95, ratio, c68, nll, times)
        out.append(dict(s1=float(f'{best[1]:.8g}'), s2=float(f'{best[1] * best[2]:.8g}'), one=float(f'{one:.8g}'), m=best[5])); table.append((g, k, n, round(best[3], 3), round(best[2], 2), best[5]))
    M['conformal'][g] = [o or next((out[j] for j in sorted(range(3), key=lambda j: abs(j - i)) if out[j]), dict(s1=1., s2=1., one=1., m=1.)) for i, o in enumerate(out)]
report['conformal'] = table; report['split_public'] = cut; report['lost'] = lost; report['counts'] = {s: {f'{g}': int(sum(1 for r in rows if r['split'] == s and r['g'] == g)) for g in GROUPS} for s in ('train', 'conformal')}; report['dates'] = {g: len({r['date'] for r in rows if r['g'] == g}) for g in GROUPS}
os.makedirs(OUT, exist_ok=True); json.dump(M, open(os.path.join(OUT, 'model.json'), 'w'), separators=(',', ':')); json.dump(report, open(os.path.join(OUT, 'training.json'), 'w'), indent=1); print(json.dumps({k: v for k, v in report.items() if k != 'lost'}, indent=1)[:6000]); print(json.dumps(M['mixture'])); print(json.dumps(M['conformal'])); print(M['learned'])
