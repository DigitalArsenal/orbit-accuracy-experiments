#!/usr/bin/env python3
"""#1446: aggregates of gp-vs-vcm.npz as named in MEASURE-NAMED-FIRST.txt.  python3 -I aggregate.py <gp-vs-vcm.npz> <satcat.json.gz> <out.json>"""
import gzip, json, sys
import numpy as np

z = np.load(sys.argv[1])
sc = {}
for x in json.load(gzip.open(sys.argv[2])):
    try:
        sc[int(x['NORAD_CAT_ID'])] = (x.get('OBJECT_TYPE'), x.get('RCS_SIZE'))
    except (KeyError, TypeError, ValueError):
        pass
typ = np.array([sc.get(int(n), (None, None))[0] or 'NONE' for n in z['norad']])
rcs = np.array([sc.get(int(n), (None, None))[1] or 'NONE' for n in z['norad']])
e3 = np.linalg.norm(z['rtn'], axis=1)
rng = np.random.default_rng(1446)


def stats(m):
    if m.sum() < 30:
        return {'n': int(m.sum())}
    v, nor = e3[m], z['norad'][m]
    objs, inv = np.unique(nor, return_inverse=True)
    groups = [np.flatnonzero(inv == i) for i in range(len(objs))]
    meds = []
    for _ in range(1000):
        pick = rng.integers(0, len(objs), len(objs))
        meds.append(np.median(v[np.concatenate([groups[i] for i in pick])]))
    lo, hi = np.percentile(meds, [2.5, 97.5])
    return {'n': int(m.sum()), 'objects': int(len(objs)), 'median3dKm': round(float(np.median(v)), 3), 'median95': [round(float(lo), 3), round(float(hi), 3)],
            'p95_3dKm': round(float(np.percentile(v, 95)), 2), 'medAbsAlongKm': round(float(np.median(np.abs(z['rtn'][m, 1]))), 3),
            'medAbsRadialKm': round(float(np.median(np.abs(z['rtn'][m, 0]))), 3), 'medAbsCrossKm': round(float(np.median(np.abs(z['rtn'][m, 2]))), 3),
            'medianAgeDays': round(float(np.median(z['age'][m])), 2), 'medianVcmSigma3dKm': round(float(np.median(np.linalg.norm(z['sig'][m], axis=1))), 3)}


leo = z['apogee'] < 2000
deb = (typ == 'DEBRIS') & leo
P = z['perigee']; A = z['age']
bands = {'<400': (0, 400), '400-500': (400, 500), '500-600': (500, 600), '600-800': (600, 800), '800-1000': (800, 1000), '1000-2000': (1000, 2000)}
ages = {'0-1': (-1, 1), '1-2': (1, 2), '2-3': (2, 3), '3-7': (3, 7), '>7': (7, 1e9)}
out = {'rows': int(len(e3)), 'objects': int(len(np.unique(z['norad']))),
       'leoDebris': stats(deb),
       'byPerigee': {b: stats(deb & (P >= lo) & (P < hi)) for b, (lo, hi) in bands.items()},
       'byAge': {a: stats(deb & (A >= lo) & (A < hi)) for a, (lo, hi) in ages.items()},
       'byRcs': {r: stats(deb & (rcs == r)) for r in ('SMALL', 'MEDIUM', 'LARGE')},
       'leoPayload': stats((typ == 'PAYLOAD') & leo), 'leoRocketBody': stats((typ == 'ROCKET BODY') & leo),
       'negativeAge': int((A < 0).sum())}
json.dump(out, open(sys.argv[3], 'w'), indent=1)
print(json.dumps(out, indent=1))
