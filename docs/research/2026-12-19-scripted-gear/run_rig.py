"""Run the rig through bpy-as-module. PREVIEW=<px> renders smaller, for iterating only (patched in memory, rig.py untouched)."""
import os, sys
here = os.path.dirname(os.path.abspath(__file__))
path = os.path.join(here, 'gear', 'rig.py')
src = open(path).read()
if os.environ.get('PREVIEW'):
    src = src.replace('RENDER_PX = 2048', 'RENDER_PX = ' + os.environ['PREVIEW'])
sys.argv = [path, '--'] + sys.argv[1:]
code = compile(src, path, 'exec')
exec(code, {'__name__': '__main__', '__file__': path})
