"""The stored reference states of the back-tests under 600 km as references of refer.mjs, for the one-fit records of the same cases.  python3 stored-truth.py <back-test root> <out.jsonl>"""
import sys, json, glob
root, out = sys.argv[1:3]; o = open(out, 'w'); n = 0
for study in ('low-last', 'low-fresh'):
    for f in sorted(glob.glob(f'{root}/{study}/truth-*of8.jsonl')):
        for l in open(f):
            x = json.loads(l); at = {round(r[0]): r[1:4] for r in x['rows']}
            for d in range(8):
                p = [at.get(round(x['cutoff'] + d * 86400 + m)) for m in (-2700, -1800, -900, 0, 900, 1800, 2700)]
                if all(p): o.write(json.dumps(dict(case=f"one-{study}-{x['i']}", d=d, how='later sgp4', r=p)) + '\n'); n += 1
print(n, 'references')
