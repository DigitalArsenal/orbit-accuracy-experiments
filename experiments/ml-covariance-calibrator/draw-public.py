"""Draws the past cases of public objects at 600 to 2,000 km: at each past date that already has a stored weather input, some
objects at random. Catalog facts only, no error is read. Every cutoff is before 2026-12-11.
  python3 draw-public.py <by-creation root> <env folder>,<env folder>... <per date> <out cases.jsonl> <out wanted.json>"""
import sys, os, json, gzip, random, datetime as d
from multiprocessing import Pool
ROOT, ENVS, PER, CASES, WANT = sys.argv[1:6]
DAY = 86400; SEED = 4653
def catalog(day):
    p = os.path.join(ROOT, day[:4], day + '.json.gz')
    if not os.path.exists(p): return day, []
    out = {}
    for r in json.load(gzip.open(p)):
        n, e = float(r['MEAN_MOTION'] or 0), float(r['ECCENTRICITY'] or 0)
        if n <= 0: continue
        a = (398600.4418 / (n * 2 * 3.141592653589793 / DAY) ** 2) ** (1 / 3); h = a - 6378.137
        if 600 <= h < 2000 and e < 0.05: out[int(r['NORAD_CAT_ID'])] = r.get('OBJECT_TYPE') or ''
    return day, sorted(out.items())
if __name__ == '__main__':
    env = {}
    for root in ENVS.split(','):
        for x in sorted(os.listdir(root)):
            if os.path.exists(os.path.join(root, x, 'environment.json')) and x < '2026-12-11': env[x] = os.path.join(root, x, 'environment.json')
    before = {x: (d.date.fromisoformat(x) - d.timedelta(1)).isoformat() for x in env}
    with Pool(6) as pool: C = dict(pool.map(catalog, sorted(set(before.values())), chunksize=2))
    R = random.Random(SEED); used = set(); out = []; want = {}
    for x in sorted(env):
        c = d.datetime.fromisoformat(x + 'T12:00:00+00:00').timestamp(); pool = [k for k in C[before[x]] if k[0] not in used]
        for norad, kind in R.sample(pool, min(int(PER), len(pool))):
            used.add(norad); out.append(dict(case=f'mid-{x}-{norad}', kind='gp', norad=norad, type=kind, cutoff=c, env=env[x])); want.setdefault(norad, []).append([c - 14 * DAY, c + 7.5 * DAY])
    open(CASES, 'w').write(''.join(json.dumps(r) + '\n' for r in out)); json.dump(want, open(WANT, 'w'))
    print(len(env), 'dates', len(out), 'cases')
