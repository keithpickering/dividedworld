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
def band(x, lo, hi):
    n = 2 * len(x); f = np.fft.rfftfreq(n, 1 / RATE); low = 1 / (1 + (f / hi) ** 8); return np.fft.irfft(np.fft.rfft(x, n) * low * (1 - 1 / (1 + (f / lo) ** 8) if lo else 1), n)[:len(x)]
# The doo's tone, in thirds of an octave from 100 Hz: full in the middle, scooped at 1 to 1.6 kHz, open above.
TONE = [-19, -22, -21, -12, -5, -1, 1, 3, 6, 8, 3, -4, -7, -3, 1, 5, 9, 11, 11, 12, 13]
def doo(x):
    """A sung note into a doo: its low half kept, its top made afresh from its own harmonics so there is no hiss to lift, then the tone."""
    z = x / abs(x).max(); low = band(z, 0, 1100); low /= abs(low).max(); t = np.tanh(25 * (low + 0.15)); w = band(z, 0, 1500) + 0.5 * band(t - t.mean(), 1500, 1e9)
    n = 2 * len(w); f = np.fft.rfftfreq(n, 1 / RATE); g = np.interp(np.log2(np.maximum(f, 20)), np.log2([100 * 2 ** (k / 3) for k in range(21)]), TONE); return np.fft.irfft(np.fft.rfft(w, n) * 10 ** (g / 20), n)[:len(w)]
# The dark tone: the sung note's own sound and nothing made up. A little less at the bottom, a scoop at 1 to 1.6 kHz, and gone by 6 kHz.
DARK = [-12, -9, -6, -3, -1, 0, 0, 1, 2, 2, -3, -6, -7, -6, -8, -10, -14, -20, -26, -30, -36]
def dark(x):
    n = 2 * len(x); f = np.fft.rfftfreq(n, 1 / RATE); g = np.interp(np.log2(np.maximum(f, 20)), np.log2([100 * 2 ** (k / 3) for k in range(21)]), DARK); return np.fft.irfft(np.fft.rfft(x, n) * 10 ** (g / 20), n)[:len(x)]
def still(name, midi):
    """The same note held perfectly still: how strong each of its harmonics is, averaged over the take, played as one steady wave. No breath, no waver."""
    x = dark(load(name)); f = pitch(x[int(0.12 * RATE):int(0.7 * RATE)], 440 * 2 ** ((midi - 69) / 12)); y = x[int(0.15 * RATE):int(0.6 * RATE)]; S = abs(np.fft.rfft(y * np.hanning(len(y)), 1 << 16)); fr = np.fft.rfftfreq(1 << 16, 1 / RATE)
    level = [np.sqrt((S[abs(fr - k * f) < 25] ** 2).sum()) for k in range(1, 25)]; n = 84; t = np.arange(n * 40); w = sum(a * np.sin(2 * math.pi * k * t / n - math.pi * k * (k - 1) / 24) for k, a in enumerate(level, 1)); w *= 0.89 / abs(w).max(); w[:44] *= np.linspace(0, 1, 44)
    print(f'{name} held still: harmonics', ' '.join(f'{20 * math.log10(a / max(level)):.0f}' for a in level[:14])); w = np.append(w, w[n * 10])
    return {'hz': RATE / n, 'loop': [n * 10, n * 40], 'pcm': base64.b64encode((w * 32767).round().astype('<i2').tobytes()).decode()}
def cut(name, midi=None, at=0.0, long=1.0, loop=None, out=0.05, hz=None, shape=None):
    x = load(name); a = int(at * RATE); x = x[a:]; f = hz; info = ''
    if midi is not None:
        want = 440 * 2 ** ((midi - 69) / 12); f = pitch(x[int(0.12 * RATE):int(0.7 * RATE)], want); info = f'{1200 * math.log2(f / want):+.1f} cents'
    if loop:
        y, s, e, c = hold(x, *loop); y = shape(y) if shape else y; y = np.append(y, y[s]); info += f', loop {s / RATE:.2f} to {e / RATE:.2f} s, match {c:.3f}'
    else:
        y = x[:int(long * RATE)].copy(); n = int(out * RATE); y[-n:] *= np.linspace(1, 0, n) ** 2; s = e = None
    y[:22] *= np.linspace(0, 1, 22); y *= 0.89 / abs(y).max()
    print(f'{name}: {len(y) / RATE:.2f} s {info}')
    return {'hz': round(f, 3) if f else None, 'loop': [s, e] if loop else None, 'pcm': base64.b64encode((y * 32767).round().astype('<i2').tobytes()).decode()}
out = {
    'doo1': cut('doosung-1', 60, loop=(0.2, 0.25, 0.06), shape=dark), 'doo2': still('doosung-1', 60), 'doo3': cut('doosung-1', 60, loop=(0.2, 0.25, 0.06), shape=doo),
    'trumpet': cut('trumpethi-3', 72, loop=(0.4, 0.2)), 'horn': cut('trumpet-3', 60, loop=(0.4, 0.2)), 'trombone': cut('trombone-2', 60, loop=(0.45, 0.2)), 'strings': cut('strings-2', 60, loop=(0.6, 0.6, 0.2)),
    'piano': cut('epiano-2', 60, long=1.4, out=0.5), 'bass': cut('bass-3', 36, long=1.1, out=0.2), 'bell': cut('glock-4', 96, long=1.0, out=0.4), 'timpani': cut('timpani-4', long=1.2, out=0.4, hz=110),
    'kick': cut('kickb-2', at=0.566, long=0.24), 'snare': cut('snareb-3', long=0.3, out=0.1), 'hat': cut('hatb-3', at=0.41, long=0.12), 'ride': cut('ride-3', long=0.8, out=0.4), 'open': cut('open-3', long=0.4, out=0.2),
    'crash': cut('crash-4', long=1.7, out=0.9), 'tick': cut('block-3', long=0.14), 'tock': cut('block-1', long=0.14), 'tom': cut('tom-2', long=0.5, out=0.25, hz=82),
}
with open(f'{HERE}/band.js', 'w') as f: f.write('export default ' + json.dumps({'rate': RATE, 'notes': out}) + ';\n')
print(os.path.getsize(f'{HERE}/band.js') // 1024, 'KB')
