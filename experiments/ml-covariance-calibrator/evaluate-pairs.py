"""Test 2 of PLAN.md: the collision probability of the primary close-approach rows, why few reach the provider's, and false alerts on wide misses. Reads pairs.mjs rows; writes summaries only.
  python3 evaluate-pairs.py <out.json> dev=<rows,...> unseen=<rows,...>"""
import sys, json, math
import numpy as np
OUT = sys.argv[1]; PARTS = {a.split('=')[0]: a.split('=')[1].split(',') for a in sys.argv[2:]}; ARMS = ['v37 single', 'v37 candidate', 'v27 single', 'ML single', 'ML mixture', 'ML mixture, development factor']; r5 = lambda x: None if x is None or not math.isfinite(x) else float(f'{x:.4g}')
med = lambda v: r5(float(np.median(v))) if len(v) else None
TH = np.linspace(0, 2 * np.pi, 48, endpoint=False); CT, ST = np.cos(TH), np.sin(TH)
def components(o, arm):
    """[(weight, combined covariance in the encounter plane)]: every pair of the two objects' components."""
    A, B = [np.array([[c[0], c[1]], [c[1], c[2]]]) for c in o['plane'][arm]['own']]; mix = [c['components'] if arm.startswith('ML mixture') and c else [dict(WEIGHT=1., SCALE=1.)] for c in (o.get('calibrated') or [None, None])]
    return [(x['WEIGHT'] * y['WEIGHT'], x['SCALE'] * A + y['SCALE'] * B) for x in mix[0] for y in mix[1]]
def density(at, given, C):
    """Density per meter of a miss of length `at` when the other one is `given`, the direction between them unknown: Gaussian errors with covariance C, all angles alike."""
    I = np.linalg.inv(C); x, y = at * CT[:, None] - given * CT, at * ST[:, None] - given * ST; return float(np.exp(-.5 * (I[0, 0] * x * x + 2 * I[0, 1] * x * y + I[1, 1] * y * y)).mean() * at / math.sqrt(np.linalg.det(C)))
def share(at, given, C, z): L = np.linalg.cholesky(C); k = np.arange(z.shape[1]) % len(TH); return float((np.hypot(given * CT[k] + L[0] @ z, given * ST[k] + L[1] @ z) <= at).mean())
GRID = np.geomspace(.01, 20, 77)
BASE = {}
def own_law(S, arm):
    """How well the covariance explains OUR miss when the provider's last one is taken as true. The rows were chosen by the provider's numbers, not by our error, so this is free of that choice."""
    z = np.random.default_rng(4653).normal(size=(2, 4800)); u, ll = [], []
    for o in S:
        K = components(o, arm); u.append(sum(w * share(o['miss'], o['missLast'], C, z) for w, C in K)); ll.append([math.log(max(sum(w * density(o['miss'], o['missLast'], k * C) for w, C in K), 1e-30)) for k in (1., *GRID)])
    u, ll = np.array(u), np.array(ll); ev = np.array([o['ev'] for o in S]); names = sorted(set(ev)); weight = np.array([1 / (ev == e).sum() for e in ev]); r = np.random.default_rng(1); per = np.array([(ll * weight[:, None])[ev == e].sum(0) for e in names]); best = [GRID[np.argmax(per[r.integers(0, len(names), len(names))].sum(0)[1:])] for _ in range(1000)]
    if arm == ARMS[0]: BASE['per'] = per[:, 0]
    gain = [float((per[:, 0] - BASE['per'])[r.integers(0, len(names), len(names))].mean()) for _ in range(2000)]
    return dict(gain=round(float((per[:, 0] - BASE['per']).mean()), 4), gain_95=[round(float(x), 4) for x in np.quantile(gain, [.025, .975])], loglik=round(float(np.average(ll[:, 0], weights=weight)), 4), median_share=round(float(np.median(u)), 3), under_68=round(float((u <= .68).mean()), 3), under_95=round(float((u <= .95).mean()), 3), best_factor=r5(float(GRID[np.argmax(per.sum(0)[1:])])), best_factor_95=[r5(float(x)) for x in np.quantile(best, [.025, .975])], events=len(names))
res = {}
for part, files in PARTS.items():
    L = [json.loads(l) for f in files for l in open(f) if l.endswith('\n')]; ok = [o for o in L if o.get('pc') and all(o['pc'][a] is not None for a in ARMS)]; S = [o for o in ok if o['pcLast']]; r = dict(rows=len(L), with_probability=len(ok), with_provider=len(S), refused=sum(1 for o in L if o.get('error')), events=len({o['ev'] for o in S}))
    last = np.array([o['pcLast'] for o in S]); now = np.array([o['pcMessage'] or np.nan for o in S]); r['provider'] = dict(median_last=med(last), median_message=med(now[np.isfinite(now)]), last_at_1e4=int((last >= 1e-4).sum()), lowest=r5(float(last.min())), miss_message=med([o['missMessage'] for o in S]), miss_ours=med([o['miss'] for o in S]), miss_last=med([o['missLast'] for o in S]))
    r['arms'] = {}
    for a in ARMS:
        p = np.array([o['pc'][a] for o in S]); q = p / last; c = [x for o in ok for x in o.get('controls', [])]; cp = np.array([x['pc'][a] or 0. for x in c]); cm = np.array([x['miss'] for x in c]); wide = cm > 5000
        r['arms'][a] = dict(median=med(p), at_1e4=int((p >= 1e-4).sum()), events_at_1e4=len({o['ev'] for o, y in zip(S, p) if y >= 1e-4}), at_1e5=int((p >= 1e-5).sum()), median_ratio=med(q), within_10=round(float((np.abs(np.log10(np.maximum(q, 1e-30))) <= 1).mean()), 3), rms_log10=round(float(np.sqrt(np.mean(np.maximum(np.log10(np.maximum(q, 1e-30)), -10) ** 2))), 3),
            own_miss=None if a == 'v37 candidate' else own_law(S, a),  # its components are not kept in the rows
            controls=len(cp), controls_flagged_1e4=int((cp >= 1e-4).sum()), controls_flagged_1e5=int((cp >= 1e-5).sum()), wide=int(wide.sum()), wide_flagged_1e4=int((cp[wide] >= 1e-4).sum()), wide_flagged_1e6=int((cp[wide] >= 1e-6).sum()))
    # ---- why: one input at a time, on the 0.7.37 single Gaussian
    P0 = np.array([o['pc']['v37 single'] for o in S]); Mah = []; major = []; minor = []; turn = []; best = []; area = []
    for o in S:
        b = o['plane']['v37 single']; C = np.array([[b['xx'], b['xy']], [b['xy'], b['yy']]]); m = np.array([b['miss'], 0.]); w, V = np.linalg.eigh(C); d2 = float(m @ np.linalg.solve(C, m)); Mah.append(d2); minor.append(math.sqrt(w[0])); major.append(math.sqrt(w[1])); turn.append(math.degrees(math.acos(min(1., abs(V[0, 1]))))); R = sum(o['radii'])
        best.append(R ** 2 / (math.e * max(d2, 1e-9) * math.sqrt(np.linalg.det(C)))); area.append(R ** 2 / (2 * math.sqrt(np.linalg.det(C))))
    Mah, best, area = map(np.array, (Mah, best, area)); x = lambda f: np.array([f(o) or 0. for o in S]); grid = [k for k in S[0]['x']['scale']]
    top = np.maximum(P0, np.max([x(lambda o: o['x']['scale'][k]) for k in grid], 0)); mine = np.maximum(x(lambda o: o['x']['theirMiss']), np.max([x(lambda o: o['x']['theirMissScale'][k]) for k in grid], 0)); s = lambda p: dict(median=med(p), at_1e4=int((p >= 1e-4).sum()))
    free = [(o['pcMessage'], sum(o['radii']), o['missMessage']) for o in S if o['pcMessage']]; above = np.array([p / (R ** 2 / (math.e * m ** 2)) for p, R, m in free])
    r['provider']['over_round_covariance_limit'] = dict(rows=len(above), above=int((above > 1).sum()), median_ratio=med(above))  # the most a round covariance can give at the provider's miss and these radii
    r['why'] = dict(base=s(P0), diluted=int((Mah < 2).sum()), too_narrow=int((Mah >= 2).sum()), median_mahalanobis2=med(Mah), sigma_major=med(major), sigma_minor=med(minor), aspect=med(np.array(major) / np.array(minor)), miss_to_major_axis_deg=med(turn), direct_hit=s(area),
        best_scale=s(top), their_miss=s(x(lambda o: o['x']['theirMiss'])), their_miss_best_scale=s(mine), radius_3=s(x(lambda o: o['x']['radius3'])), radius_5=s(x(lambda o: o['x']['radius5'])), scales={k: s(x(lambda o: o['x']['scale'][k])) for k in grid}, scales_their_miss={k: s(x(lambda o: o['x']['theirMissScale'][k])) for k in grid},
        radius_needed=med(np.sqrt(last / np.maximum(P0, 1e-30))), combined_radius={str(k): int(v) for k, v in zip(*np.unique([sum(o['radii']) for o in S], return_counts=True))}, by_lead={b: dict(n=len(i), at_1e4=int((P0[i] >= 1e-4).sum()), median=med(P0[i]), median_provider=med(last[i]), diluted=int((Mah[i] < 2).sum())) for b in ('0-0.5 d', '0.5-1 d', '1-2 d', '2-3 d') for i in [[k for k, o in enumerate(S) if o['bin'] == b]] if i})
    res[part] = r
json.dump(res, open(OUT, 'w'), indent=1); print(json.dumps(res, indent=1)[:9000])
