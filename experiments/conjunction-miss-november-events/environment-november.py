"""The daily job's own environment.py at November receipt cutoffs, before its archive window opened.
  SDN_AP_ISSUE_UTC=<day>T12:00:00Z python3 -B environment-november.py <tools/sources of the pinned build> <hac root> <existing empty out dir> [--fill]
Changed: the earliest cutoff streams.py accepts and the day its receipt window opens (2026-10-10). Where GFZ's long file had not been received yet
(or with --fill, to test the method), measured solar flux and Ap come from the same provider's long file of 2026-10-09 and the daily nowcast files
received before the cutoff, the newest file winning for each day."""
import sys, os, types, json, datetime as dt
from pathlib import Path
FILL = '--fill' in sys.argv
tools, root, out = [a for a in sys.argv[1:] if a != '--fill']
sys.dont_write_bytecode = True


def load(name, changes=()):
    p = os.path.join(tools, name + '.py')
    src = open(p).read()
    for old, new in changes:
        assert src.count(old) == 1, old
        src = src.replace(old, new)
    m = types.ModuleType(name)
    m.__file__ = p
    sys.modules[name] = m
    exec(compile(src, p, 'exec'), m.__dict__)
    return m


S = load('streams', [("REGISTERED = '2026-12-08T00:00:00Z'", "REGISTERED = '2026-11-12T00:00:00Z'"),
                     ("OPENED = int(dt.datetime(2026, 11, 20, tzinfo=UTC).timestamp())", "OPENED = int(dt.datetime(2026, 10, 10, tzinfo=UTC).timestamp())")])
E = load('environment')
latest = E.latest


def filled(root, source, product):
    if product != 'Kp_ap_Ap_SN_F107_since_1932.txt':
        return latest(root, source, product)
    if not FILL:
        try:
            return latest(root, source, product)
        except ValueError as e:
            if not str(e).startswith('No gfz-kp'):
                raise
    name = 'gfz-kp/20261009/' + product
    r = json.loads(S.payload(root, name + '.provenance.json').read_bytes())
    if not S.unix(r['retrieved_utc']) < S.ISSUE:
        raise ValueError('late baseline')
    files, days = [name], {}
    texts = [S.checked(S.payload(root, name), r['sha256'])]
    for t, row in sorted(((t, row) for t, row in S.receipts(root, source) if row.get('name') == 'Kp_ap_Ap_SN_F107_nowcast.txt' and row.get('path') and row.get('status') == 200), key=lambda x: x[0]):
        texts.append(S.checked(S.payload(root, row['path']), row['sha256']))
        files.append(row['path'])
    for text in texts:
        for line in text.decode('ascii').splitlines():
            a = line.split()
            if line[:1].isdigit() and float(a[25]) > 0 and int(a[23]) >= 0:
                days[tuple(a[:3])] = line
    return [days[k] for k in sorted(days)], dict(source=source, filledFrom=files)


E.latest = filled
data = E.inputs(Path(root))
S.save(Path(out) / 'environment.json', dict(data=data))
print('measured through MJD', data['lastMeasuredMjd'], 'weather days', len(data['weather']), 'filled' if 'filledFrom' in data['sources']['history'] else 'as the job')
