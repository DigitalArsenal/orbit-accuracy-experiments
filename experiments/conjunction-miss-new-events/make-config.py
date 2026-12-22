"""Fixes the end of the window from a count of events alone, and writes config.json.
  SDN_ARCHIVE_ROOT=<view of the archive, see view.py> python3 make-config.py <scratch dir>
The end is the first midnight UTC from stopping.earliestEnd at which the window holds stopping.primaryEventsWithRow primary events with a chosen row,
or stopping.latestEnd. For each candidate the message file of the day after the end must exist and be a past day. Prints counts, never a miss."""
import sys, os, json, datetime as dt, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
scratch = os.path.abspath(sys.argv[1])
base = json.load(open(os.path.join(HERE, 'config-base.json')))
S = base['stopping']
day, last = dt.date.fromisoformat(S['earliestEnd']), dt.date.fromisoformat(S['latestEnd'])
while True:
    after = day + dt.timedelta(days=1)
    if after >= dt.datetime.now(dt.timezone.utc).date():
        sys.exit('no end yet: %s is not reached' % after)
    c = json.loads(json.dumps(base))
    c['runDateUtc'] = c['messages']['through'] = after.isoformat()
    c['messages']['createdBefore'] = c['sets']['createdBefore'] = after.isoformat() + 'T00:00:00Z'
    c['window']['finalTo'] = day.isoformat() + 'T00:00:00Z'
    if not os.path.isfile(os.path.join(os.environ['SDN_ARCHIVE_ROOT'], 'spacetrack/cdm_public', str(c['messages']['year']), after.isoformat() + '.json.gz')):
        sys.exit('the message file of %s does not exist' % after)
    store = os.path.join(scratch, day.isoformat())
    os.makedirs(store)
    f = os.path.join(store, 'config.json')
    json.dump(c, open(f, 'w'), indent=1)
    subprocess.run([sys.executable, os.path.join(HERE, '../conjunction-miss-from-public-sets/build-events.py'), '--config', f], check=True, stdout=subprocess.DEVNULL, env=dict(os.environ, CONJ_STORE=store))
    n = sum(1 for e in json.load(open(os.path.join(store, 'events.json'))) if e['strong'] and e['picks'])
    print(day, n, 'primary events with a row')
    if n >= S['primaryEventsWithRow'] or day >= last:
        break
    day = after
out = os.path.join(HERE, 'config.json')
if os.path.exists(out):
    sys.exit('config.json exists: the end is fixed once')
json.dump(c, open(out, 'w'), indent=1)
print('the window ends at', c['window']['finalTo'])
