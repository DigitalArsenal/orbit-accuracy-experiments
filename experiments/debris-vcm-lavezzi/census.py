#!/usr/bin/env python3
"""#1446 census of the Lavezzi et al. (2024) VCM dataset (Zenodo 10.5281/zenodo.13892132, CC BY 4.0), streamed from the zip.
   python3 -I census.py <vcm_data.zip> <out-dir>
Writes <out-dir>/census-objects.jsonl (one line per object: counts, span, median heights and sigmas; derived, stays local) and
prints aggregate JSON. Reads every message's epoch, J2K position/velocity, U/V/W sigmas, ballistic coefficient and whether a
covariance-matrix line is present."""
import json, math, os, sys, zipfile
from concurrent.futures import ProcessPoolExecutor
import datetime as dt

MU = 398600.4418
RE = 6378.137
ZIP = sys.argv[1]
OUT = sys.argv[2]


def ep(s):
    # '2022 244 (01 SEP) 08:07: 8.957'
    y, doy = int(s[0:4]), int(s[5:8])
    hh, mm, ss = s.split(')')[1].strip().split(':')
    return dt.datetime(y, 1, 1) + dt.timedelta(days=doy - 1, hours=int(hh), minutes=int(mm), seconds=float(ss))


def nums(s):
    return [float(x) for x in s.split()]


def one(name):
    z = zipfile.ZipFile(ZIP)
    txt = z.read(name).decode('ascii', 'replace')
    msgs = [m for m in txt.split('ZZZZ') if 'SATELLITE NUMBER' in m]
    rows = []
    norad, intdes, cov = None, None, 0
    for m in msgs:
        r = {}
        for line in m.splitlines():
            line = line.strip()
            if not line.startswith('<>'):
                continue
            b = line[2:].strip()
            if b.startswith('SATELLITE NUMBER:'):
                norad = int(b.split(':')[1].split()[0]); intdes = b.split('INT. DES.:')[1].strip() if 'INT. DES.:' in b else None
            elif b.startswith('EPOCH TIME (UTC):'):
                r['t'] = ep(b.split('):', 1)[1].split('EPOCH REV')[0].strip())
            elif b.startswith('MESSAGE TIME (UTC):'):
                r['mt'] = ep(b.split('):', 1)[1].split('CENTER')[0].strip())
            elif b.startswith('J2K POS (KM):'):
                r['p'] = nums(b.split(':', 1)[1])
            elif b.startswith('J2K VEL (KM/S):'):
                r['v'] = nums(b.split(':', 1)[1])
            elif b.startswith('VECTOR U,V,W SIGMAS (KM):'):
                r['sp'] = nums(b.split(':', 1)[1])
            elif b.startswith('VECTOR UD,VD,WD SIGMAS (KM/S):'):
                r['sv'] = nums(b.split(':', 1)[1])
            elif b.startswith('BALLISTIC COEF (M2/KG):'):
                r['bc'] = float(b.split(':', 1)[1].split()[0])
            elif b.startswith('COVARIANCE MATRIX'):
                cov += 1
        if 't' in r and 'p' in r and 'v' in r:
            rows.append(r)
    if not rows:
        return {'file': name, 'norad': norad, 'n': 0}
    per, apo, sp, sv0, lat = [], [], [], 0, []
    for r in rows:
        rr = math.sqrt(sum(x * x for x in r['p'])); vv = sum(x * x for x in r['v'])
        a = 1 / (2 / rr - vv / MU)
        h = [r['p'][1] * r['v'][2] - r['p'][2] * r['v'][1], r['p'][2] * r['v'][0] - r['p'][0] * r['v'][2], r['p'][0] * r['v'][1] - r['p'][1] * r['v'][0]]
        e = math.sqrt(max(0.0, 1 - sum(x * x for x in h) / (MU * a))) if a > 0 else float('nan')
        per.append(a * (1 - e) - RE); apo.append(a * (1 + e) - RE)
        if 'sp' in r:
            sp.append(r['sp'])
        if 'sv' in r and all(x == 0 for x in r['sv']):
            sv0 += 1
        if 'mt' in r:
            lat.append((r['mt'] - r['t']).total_seconds() / 3600)
    med = lambda v: sorted(v)[len(v) // 2] if v else None
    ts = sorted(r['t'] for r in rows)
    return {'file': name, 'norad': norad, 'intdes': intdes, 'n': len(rows), 'first': ts[0].isoformat(), 'last': ts[-1].isoformat(),
            'perigee': med(per), 'apogee': med(apo), 'sigU': med([s[0] for s in sp]), 'sigV': med([s[1] for s in sp]),
            'sigW': med([s[2] for s in sp]), 'nsig': len(sp), 'velSigmaAllZero': sv0, 'covLines': cov, 'latencyH': med(lat),
            'bc': med([r['bc'] for r in rows if 'bc' in r])}


if __name__ == '__main__':
    names = [n for n in zipfile.ZipFile(ZIP).namelist() if n.endswith('.vcm') and '.ipynb_checkpoints' not in n]
    skipped = [n for n in zipfile.ZipFile(ZIP).namelist() if not n.endswith('/') and n not in names]
    os.makedirs(OUT, exist_ok=True)
    res = []
    with ProcessPoolExecutor(8) as ex:
        for i, r in enumerate(ex.map(one, names, chunksize=16)):
            res.append(r)
            if i % 2000 == 0:
                print(f'{i}/{len(names)}', file=sys.stderr)
    with open(os.path.join(OUT, 'census-objects.jsonl'), 'w') as f:
        for r in res:
            f.write(json.dumps(r) + '\n')
    print(json.dumps({'files': len(names), 'otherFiles': skipped, 'messages': sum(r['n'] for r in res),
                      'covLines': sum(r.get('covLines', 0) for r in res),
                      'velSigmaAllZero': sum(r.get('velSigmaAllZero', 0) for r in res),
                      'first': min(r['first'] for r in res if r['n']), 'last': max(r['last'] for r in res if r['n'])}))
