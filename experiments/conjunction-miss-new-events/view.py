"""A read-only view of the archive in which the 2026 folders of messages and sets also hold the files of 2027, because the frozen scripts read one year.
  python3 view.py <archive root> <new empty dir>"""
import sys, os
src, out = map(os.path.abspath, sys.argv[1:3])
for part in ('spacetrack/cdm_public', 'spacetrack/gp_history/by-creation'):
    to = os.path.join(out, part, '2026')
    os.makedirs(to)
    for year in ('2026', '2027'):
        d = os.path.join(src, part, year)
        for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
            if f.endswith('.json.gz'):
                os.symlink(os.path.join(d, f), os.path.join(to, f))
