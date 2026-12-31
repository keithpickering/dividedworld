"""Record, written 2026-12-31. Cuts one note from each take in takes/ into an instrument and writes band.js: 16-bit samples at 22 kHz, each with its pitch and, for a held note, the loop it is held by.
python3 make-band.py  (needs numpy and ffmpeg)"""
import base64, json, math, os, subprocess
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); RATE = 22050
def load(name):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{HERE}/takes/{name}.mp3', '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(r, np.float32).astype(np.float64)
def pitch(x, guess):
    """The pitch near a guess, from how well the sound matches itself a few periods on."""
    n = len(x); X = np.fft.rfft((x - x.mean()) * np.hanning(n), 4 * n); a = np.fft.irfft(abs(X) ** 2)[:n]; k = max(1, int(guess / 60)); p = RATE / guess * k
    w = min(p * 0.05, RATE / guess * 0.4); lo, hi = int(p - w), int(p + w) + 2; i = lo + int(np.argmax(a[lo:hi])); d = (a[i - 1] - a[i + 1]) / (2 * (a[i - 1] - 2 * a[i] + a[i + 1])); return RATE * k / (i + d)
def hold(x, start, least, fade=0.03):
    """A stretch of a held note that meets its own beginning. Its loudness is evened first, so the loop does not pulse."""
    w = int(RATE * 0.05); env = np.sqrt(np.convolve(x ** 2, np.ones(w) / w, 'same')) + 1e-9; s = int(start * RATE); g = np.ones(len(x)); g[s:] = env[s:s + w].mean() / env[s:]; x = x * np.clip(g, 0.5, 2)
    n = int(fade * RATE); best = (-2, 0, 0); end = len(x) - int(0.1 * RATE)
    for a in range(s, s + int(RATE * 0.25), max(5, n // 40)):
        u = x[a - n:a]; near = x[a + int(least * RATE) - n:min(end, a + int((least + 0.35) * RATE))]; size = 2 ** math.ceil(math.log2(len(near) + n)); m = len(near) - n + 1
        c = np.fft.irfft(np.fft.rfft(near, size) * np.conj(np.fft.rfft(u, size)), size)[:m]; power = np.concatenate([[0], np.cumsum(near ** 2)]); c = c / np.sqrt((power[n:] - power[:-n]) * (u @ u)); i = int(np.argmax(c))
        if c[i] > best[0]: best = (float(c[i]), a, a + int(least * RATE) + i)
    c, a, b = best; t = np.linspace(0, 1, n); y = x[:b].copy(); y[b - n:b] = y[b - n:b] * np.cos(t * math.pi / 2) ** 2 + x[a - n:a] * np.sin(t * math.pi / 2) ** 2
    return y, a, b, c
def cut(name, midi=None, at=0.0, long=1.0, loop=None, out=0.05, hz=None):
    x = load(name); a = int(at * RATE); x = x[a:]; f = hz; info = ''
    if midi is not None:
        want = 440 * 2 ** ((midi - 69) / 12); f = pitch(x[int(0.12 * RATE):int(0.7 * RATE)], want); info = f'{1200 * math.log2(f / want):+.1f} cents'
    if loop:
        y, s, e, c = hold(x, *loop); y = np.append(y, y[s]); info += f', loop {s / RATE:.2f} to {e / RATE:.2f} s, match {c:.3f}'
    else:
        y = x[:int(long * RATE)].copy(); n = int(out * RATE); y[-n:] *= np.linspace(1, 0, n) ** 2; s = e = None
    y[:22] *= np.linspace(0, 1, 22); y *= 0.89 / abs(y).max()
    print(f'{name}: {len(y) / RATE:.2f} s {info}')
    return {'hz': round(f, 3) if f else None, 'loop': [s, e] if loop else None, 'pcm': base64.b64encode((y * 32767).round().astype('<i2').tobytes()).decode()}
out = {
    'doo1': cut('doosynth-1', 60, loop=(0.2, 0.12)), 'doo2': cut('doosung-3', 60, loop=(0.2, 0.12)), 'doo3': cut('doosynth-3', 48, loop=(0.25, 0.12)), 'doo4': cut('doosynth-4', 48, loop=(0.25, 0.12)),
    'trumpet': cut('trumpethi-3', 72, loop=(0.4, 0.2)), 'horn': cut('trumpet-3', 60, loop=(0.4, 0.2)), 'trombone': cut('trombone-2', 60, loop=(0.45, 0.2)), 'strings': cut('strings-2', 60, loop=(0.6, 0.6, 0.2)),
    'piano': cut('epiano-2', 60, long=1.4, out=0.5), 'bass': cut('bass-3', 36, long=1.1, out=0.2), 'bell': cut('glock-4', 96, long=1.0, out=0.4), 'timpani': cut('timpani-4', long=1.2, out=0.4, hz=110),
    'kick': cut('kickb-2', at=0.566, long=0.24), 'snare': cut('snareb-3', long=0.3, out=0.1), 'hat': cut('hatb-3', at=0.41, long=0.12), 'ride': cut('ride-3', long=0.8, out=0.4), 'open': cut('open-3', long=0.4, out=0.2),
    'crash': cut('crash-4', long=1.7, out=0.9), 'tick': cut('block-3', long=0.14), 'tock': cut('block-1', long=0.14), 'tom': cut('tom-2', long=0.5, out=0.25, hz=82),
}
with open(f'{HERE}/band.js', 'w') as f: f.write('export default ' + json.dumps({'rate': RATE, 'notes': out}) + ';\n')
print(os.path.getsize(f'{HERE}/band.js') // 1024, 'KB')
