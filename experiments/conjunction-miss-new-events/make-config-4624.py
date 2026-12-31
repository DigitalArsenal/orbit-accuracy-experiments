"""Writes the configurations of the scoring of 2026-12-31 (PLAN.md, "Amendment, 2026-12-31"), one folder per window and arm.
  python3 make-config-4624.py <new dir> <build root of sdn-ap 0.7.37>
Everything not named here is config-base.json, unchanged: the rules, the bins, the statistics and the 100 events that rule A needs.
verdict.py reads the config.json beside itself, so a copy of it goes into each folder. No miss distance is read."""
import sys, os, json, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
out, root0737 = map(os.path.abspath, sys.argv[1:3])
WINDOWS = {  # first final approach, first message file; both end at the last midnight whose next day's message file was complete
    'registered': ('2026-12-23', '2026-12-19'),
    'unseen': ('2026-12-21', '2026-12-17'),
}
END, AFTER = '2026-12-29', '2026-12-30'
BUILD_0737 = dict(version='0.7.37', root=root0737, fitWasmSha256='b06416c62ec08ebb3992646a2d1795e9b978ddf539b2b748910532a77321e8f0',
                  flyWasmSha256='b00f089304320596b111c6944392123e15e44991a59290ce85fffd9dc65c38d6')
ARMS = {'0727-november': ({}, 'november'), '0737-november': (BUILD_0737, 'november'), '0737-job': (BUILD_0737, 'job')}
os.makedirs(out)
for w, (first, messages) in WINDOWS.items():
    for a, (build, recipe) in ARMS.items():
        c = json.load(open(os.path.join(HERE, 'config-base.json')))
        c['runDateUtc'] = c['messages']['through'] = AFTER
        c['messages']['from'] = messages
        c['messages']['createdBefore'] = c['sets']['createdBefore'] = AFTER + 'T00:00:00Z'
        c['window'] = dict(finalFrom=first + 'T00:00:00Z', finalTo=END + 'T00:00:00Z')
        c['production'].update(build)
        c['arms']['W']['recipe'] = recipe
        c['stopping'] = dict(replacedBy='PLAN.md, Amendment, 2026-12-31', window=w, arm=a)
        d = os.path.join(out, '%s-%s' % (w, a))
        os.makedirs(os.path.join(d, 'store'))
        json.dump(c, open(os.path.join(d, 'config.json'), 'w'), indent=1)
        shutil.copyfile(os.path.join(HERE, 'verdict.py'), os.path.join(d, 'verdict.py'))
