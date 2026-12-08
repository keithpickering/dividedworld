"""Spectral noise gate for a loop: learn the noise from a quiet span, reduce bins near it. Circular, so the seam stays seamless.
usage: python gate.py in.f32 out.f32 sr quiet_start quiet_end reduce_db"""
import sys
import numpy as np

src, dst, sr, qs, qe, red = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6])
x = np.fromfile(src, dtype=np.float32).reshape(-1, 2).T.astype(np.float64)
n = x.shape[1]
N, H = 2048, 512
win = np.hanning(N)
floor = 10 ** (-red / 20)
out = np.zeros_like(x)
for ch in range(2):
    s = np.concatenate([x[ch, -N:], x[ch], x[ch, :N]])  # wrap for the seam
    starts = range(0, len(s) - N, H)
    spec = np.array([np.fft.rfft(s[i:i + N] * win) for i in starts])
    mag = np.abs(spec)
    t = (np.array(list(starts)) + N / 2 - N) / sr
    q = (t >= qs) & (t <= qe)
    noise = mag[q].mean(axis=0) * 1.6 + 1e-12  # a margin over the mean bed
    g = np.clip((mag - noise) / np.maximum(mag, 1e-12), 0, 1)
    g = np.maximum(g, floor)
    # smooth the mask in time (attack/release-ish) and across neighbor bins, to avoid musical noise
    for i in range(1, len(g)):
        g[i] = np.maximum(g[i], g[i - 1] * 0.75)
    k = np.array([0.25, 0.5, 0.25])
    g = np.apply_along_axis(lambda r: np.convolve(r, k, mode='same'), 1, g)
    y = np.zeros(len(s))
    norm = np.zeros(len(s))
    for j, i in enumerate(starts):
        y[i:i + N] += np.fft.irfft(spec[j] * g[j], N) * win
        norm[i:i + N] += win ** 2
    y /= np.maximum(norm, 1e-9)
    out[ch] = y[N:N + n]
out.T.astype(np.float32).tofile(dst)
