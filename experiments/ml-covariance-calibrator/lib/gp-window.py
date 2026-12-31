"""Public element sets of chosen objects from the private archive, by creation time. The output stays on the scratch disk, never in git.
  python3 gp-window.py <archive>/spacetrack/gp_history/by-creation <wanted.json: {norad: [[from, to], ...]}> <out.jsonl> [workers]
A row: [norad, epoch, created, n, e, inc, raan, argp, ma, bstar, ndot, nddot], times in Unix seconds, SGP4 sets only."""
import sys, os, json, gzip, datetime as d
from multiprocessing import Pool
ROOT, WANT, OUT = sys.argv[1:4]
want = {int(k): v for k, v in json.load(open(WANT)).items()}
FIELDS = ('MEAN_MOTION', 'ECCENTRICITY', 'INCLINATION', 'RA_OF_ASC_NODE', 'ARG_OF_PERICENTER', 'MEAN_ANOMALY', 'BSTAR', 'MEAN_MOTION_DOT', 'MEAN_MOTION_DDOT')
def ts(v):
    v = v.replace('Z', '').replace(' ', 'T'); f = 0.
    if '.' in v: v, x = v.split('.'); f = float('0.' + x)
    return d.datetime.strptime(v, '%Y-%m-%dT%H:%M:%S').replace(tzinfo=d.timezone.utc).timestamp() + f
def one(p):
    out = []
    for r in json.load(gzip.open(p)):
        k = int(r['NORAD_CAT_ID'])
        if k not in want or str(r.get('EPHEMERIS_TYPE', '0')) != '0': continue
        c = ts(r['CREATION_DATE'])
        if any(a <= c <= b for a, b in want[k]): out.append([k, ts(r['EPOCH']), c] + [float(r[q]) for q in FIELDS])
    return out
def files():
    out = []; spans = sorted({tuple(x) for v in want.values() for x in v})
    for y in sorted(os.listdir(ROOT)):
        for f in sorted(os.listdir(os.path.join(ROOT, y))):
            if not f.endswith('.json.gz'): continue
            p = f[:-8].split('--'); a, b = ts(p[0][:10] + 'T00:00:00'), ts(p[-1][:10] + 'T00:00:00') + 86400
            if any(b >= u and a <= v for u, v in spans): out.append(os.path.join(ROOT, y, f))
    return out
if __name__ == '__main__':
    F = files(); seen = set()
    with Pool(int(sys.argv[4]) if len(sys.argv) > 4 else 6) as pool, open(OUT, 'w') as o:
        for rows in pool.imap_unordered(one, F, chunksize=2):
            for r in rows:
                k = tuple(r[:4])
                if k in seen: continue
                seen.add(k); o.write(json.dumps(r) + '\n')
    print(len(F), 'files', len(seen), 'sets', len({s[0] for s in seen}), 'objects')
