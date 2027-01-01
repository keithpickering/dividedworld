"""Record, written 2026-12-31. Trims each ElevenLabs take in a folder to its sound, brings it to one loudness and writes them all into sounds.js, for the sound board. python3 make-sounds.py <folder of takes>  (needs numpy and ffmpeg)"""
import base64, glob, json, math, os, subprocess, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); SR = 44100; OUT = {}
WANT = 'slip jump land step fall flop get send away chair bell hose gears star rise squash shove'.split(); LOOPS = {'hose', 'gears'}
def one(p):
    name = os.path.basename(p)[:-4]; kind = name.rsplit('-', 1)[0]
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-af', 'highpass=f=45', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout; x = np.frombuffer(raw, np.float32).astype(np.float64)
    h = SR // 200; e = np.array([np.sqrt((x[i:i + h] ** 2).mean()) for i in range(0, len(x) - h, h)])
    if kind not in LOOPS:
        on = np.nonzero(e > e.max() * 0.05)[0]; a = max(0, on[0] * h - 88); b = min(len(x), (np.nonzero(e > e.max() * 0.012)[0][-1] + 4) * h); x = x[a:b].copy(); f = min(len(x) // 3, int(0.05 * SR)); x[:44] *= np.linspace(0, 1, 44); x[-f:] *= np.linspace(1, 0, f)
    # Even by the loudest tenth of a second, never past a peak of -1 dB.
    w = min(len(x), SR // 10); loud = math.sqrt(max((x[i:i + w] ** 2).mean() for i in range(0, max(1, len(x) - w), h))); x = x * min(0.16 / loud, 0.89 / abs(x).max())
    mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', '-f', 'mp3', '-'], input=x.astype(np.float32).tobytes(), capture_output=True, check=True).stdout; OUT.setdefault(kind, []).append(base64.b64encode(mp3).decode()); return name, len(x) / SR
for kind in WANT: print(kind, ' '.join(f'{n[-1]}:{d:.2f}s' for n, d in map(one, sorted(glob.glob(f'{sys.argv[1]}/{kind}-?.mp3'))[:2 if kind in LOOPS else 4])))
with open(f'{HERE}/sounds.js', 'w') as f: f.write('export default ' + json.dumps(OUT) + ';\n')
