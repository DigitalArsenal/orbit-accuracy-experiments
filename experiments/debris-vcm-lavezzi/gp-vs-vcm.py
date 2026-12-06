#!/usr/bin/env python3
"""#1446 step 2 (public element sets only): error of the newest public GP set against USSPACECOM VCM states, by class, height and age.
   python3 -I gp-vs-vcm.py <daily-states.npz> <gp_history/by-creation dir> <out.npz> 2022-11-27 2023-02-28
For each UTC day D in [FIRST, LAST] and each object with a VCM state that day (first message of the day): the GP set with the latest
EPOCH among the sets PUBLISHED (CREATION_DATE) before D 00:00 UTC is flown by SGP4 to the VCM epoch and compared with the VCM's ECI
(TEME-of-date) position. Error = GP minus VCM, in the VCM state's radial, along-track, cross-track frame (km). Age = VCM epoch minus
GP epoch (days). Class and RCS size from the GP record. Hindcast: the VCM states were not public at the time; the GP sets were.
Derived rows stay local; aggregates only leave."""
import datetime as dt, glob, gzip, json, os, sys
import numpy as np
from sgp4.api import Satrec, jday

NPZ, SRC, OUT, FIRST, LAST = sys.argv[1:6]
with np.load(NPZ) as z:
    norad_arr = z['norad']
    t_arr = z['t']
    eci_arr = z['eci']
    sig_arr = z['sig']
F, L = dt.date.fromisoformat(FIRST), dt.date.fromisoformat(LAST)
E0 = dt.datetime(1970, 1, 1)
day = (t_arr // 86400).astype(np.int64)
CLS = {'DEBRIS': 1, 'PAYLOAD': 2, 'ROCKET BODY': 3}
RCS = {'SMALL': 1, 'MEDIUM': 2, 'LARGE': 3}


def ts(s):
    s = s.rstrip('Z')
    return (dt.datetime.fromisoformat(s) - E0).total_seconds()


latest = {}   # norad -> (epoch_s, satrec, cls, rcs)
files = sorted(glob.glob(f'{SRC}/*/*.json.gz'))
fi = 0
out = []
# load every file with a creation day before FIRST
d = dt.date(2022, 11, 1)
while d <= L:
    key = d.isoformat()
    while fi < len(files) and os.path.basename(files[fi])[:10] < key:
        with gzip.open(files[fi]) as gz:
            rows = json.load(gz)
        for x in rows:
            try:
                n = int(x['NORAD_CAT_ID']); e = ts(x['EPOCH'])
            except (KeyError, TypeError, ValueError):
                continue
            if not x.get('TLE_LINE1') or not x.get('TLE_LINE2'):
                continue
            if n not in latest or e > latest[n][0]:
                latest[n] = (e, Satrec.twoline2rv(x['TLE_LINE1'], x['TLE_LINE2']),
                             CLS.get(x.get('OBJECT_TYPE'), 0), RCS.get(x.get('RCS_SIZE'), 0))
        fi += 1
    if d >= F:
        dd = (dt.datetime(d.year, d.month, d.day) - E0).days
        idx = np.flatnonzero(day == dd)
        for i in idx:
            n = int(norad_arr[i])
            g = latest.get(n)
            if g is None:
                continue
            s = g[1]
            ti = float(t_arr[i])
            t = E0 + dt.timedelta(seconds=ti)
            jd, fr = jday(t.year, t.month, t.day, t.hour, t.minute, t.second + t.microsecond / 1e6)
            err, r, v = s.sgp4(jd, fr)
            if err:
                continue
            row_eci = eci_arr[i]
            p, vv = row_eci[:3], row_eci[3:]
            R = p / np.linalg.norm(p); N = np.cross(p, vv); N /= np.linalg.norm(N); T = np.cross(N, R)
            dx = np.array(r) - p
            rr = np.linalg.norm(p); v2 = vv @ vv; a = 1 / (2 / rr - v2 / 398600.4418)
            h = np.linalg.norm(np.cross(p, vv)); e = np.sqrt(max(0.0, 1 - h * h / (398600.4418 * a)))
            out.append((n, ti, (ti - g[0]) / 86400, dx @ R, dx @ T, dx @ N, g[2], g[3], a * (1 - e) - 6378.137,
                        a * (1 + e) - 6378.137, *sig_arr[i]))
        print(f'{key}: {len(out)} rows', file=sys.stderr, flush=True)
    d += dt.timedelta(days=1)
a = np.array(out)
np.savez_compressed(OUT, norad=a[:, 0].astype(np.int64), t=a[:, 1], age=a[:, 2], rtn=a[:, 3:6], cls=a[:, 6].astype(int), rcs=a[:, 7].astype(int),
                    perigee=a[:, 8], apogee=a[:, 9], sig=a[:, 10:13])
print(f'wrote {OUT}: {len(out)} rows', file=sys.stderr)
