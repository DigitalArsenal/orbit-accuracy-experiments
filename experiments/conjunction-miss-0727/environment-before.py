"""The daily job's own environment.py at an earlier receipt cutoff. Its only guard changed here is the earliest cutoff streams.py accepts."""
import sys, os, types, runpy
tools, root, out = sys.argv[1:4]
src = open(os.path.join(tools, 'streams.py')).read()
old = "REGISTERED = '2026-12-08T00:00:00Z'"
assert src.count(old) == 1
m = types.ModuleType('streams'); m.__file__ = os.path.join(tools, 'streams.py')
sys.modules['streams'] = m
sys.dont_write_bytecode = True
exec(compile(src.replace(old, "REGISTERED = '2026-11-28T00:00:00Z'"), m.__file__, 'exec'), m.__dict__)
sys.argv = ['environment.py', root, out]
runpy.run_path(os.path.join(tools, 'environment.py'), run_name='__main__')
