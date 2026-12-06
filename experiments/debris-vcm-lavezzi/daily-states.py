#!/usr/bin/env python3
"""#1446: one VCM state per object per UTC day (the first message of the day), from FIRST to LAST, streamed from the zip.
   python3 -I daily-states.py <vcm_data.zip> <out.npz> 2022-11-21 2023-02-28
Output arrays: norad, t (Unix seconds, UTC), eci (TEME-of-date position km, velocity km/s; 6), sig (U, V, W km), msgt (message time).
Derived from Lavezzi et al. 2024 (doi:10.5281/zenodo.13892132, CC BY 4.0); stays local."""
import sys, zipfile, datetime as dt
from concurrent.futures import ProcessPoolExecutor
import numpy as np

ZIP, OUT, FIRST, LAST = sys.argv[1:5]
F, L = dt.date.fromisoformat(FIRST), dt.date.fromisoformat(LAST)
E0 = dt.datetime(1970, 1, 1)


def ep(s):
    y, doy = int(s[0:4]), int(s[5:8])
    hh, mm, ss = s.split(')')[1].strip().split(':')
    return dt.datetime(y, 1, 1) + dt.timedelta(days=doy - 1, hours=int(hh), minutes=int(mm), seconds=float(ss))


def one(name):
    txt = zipfile.ZipFile(ZIP).read(name).decode('ascii', 'replace')
    seen, out = set(), []
    for m in txt.split('ZZZZ'):
        r = {}
        for line in m.splitlines():
            b = line.strip()[2:].strip() if line.strip().startswith('<>') else None
            if b is None:
                continue
            if b.startswith('SATELLITE NUMBER:'):
                r['n'] = int(b.split(':')[1].split()[0])
            elif b.startswith('EPOCH TIME (UTC):'):
                r['t'] = ep(b.split('):', 1)[1].split('EPOCH REV')[0].strip())
            elif b.startswith('MESSAGE TIME (UTC):'):
                r['mt'] = ep(b.split('):', 1)[1].split('CENTER')[0].strip())
            elif b.startswith('ECI POS (KM):'):
                r['p'] = [float(x) for x in b.split(':', 1)[1].split()]
            elif b.startswith('ECI VEL (KM/S):'):
                r['v'] = [float(x) for x in b.split(':', 1)[1].split()]
            elif b.startswith('VECTOR U,V,W SIGMAS (KM):'):
                r['s'] = [float(x) for x in b.split(':', 1)[1].split()]
        if not all(k in r for k in ('n', 't', 'p', 'v', 's')):
            continue
        d = r['t'].date()
        if d < F or d > L or d in seen:
            continue
        seen.add(d)
        mt = r.get('mt', r['t'])
        out.append((r['n'], (r['t'] - E0).total_seconds(), *r['p'], *r['v'], *r['s'], (mt - E0).total_seconds()))
    return out


if __name__ == '__main__':
    names = [n for n in zipfile.ZipFile(ZIP).namelist() if n.endswith('.vcm') and '.ipynb_checkpoints' not in n]
    rows = []
    with ProcessPoolExecutor(8) as ex:
        for i, r in enumerate(ex.map(one, names, chunksize=16)):
            rows.extend(r)
            if i % 4000 == 0:
                print(f'{i}/{len(names)} {len(rows)} states', file=sys.stderr)
    a = np.array(rows, dtype=float)
    np.savez_compressed(OUT, norad=a[:, 0].astype(np.int64), t=a[:, 1], eci=a[:, 2:8], sig=a[:, 8:11], msgt=a[:, 11])
    print(f'{len(rows)} states, {len(set(a[:, 0].astype(int)))} objects -> {OUT}', file=sys.stderr)
