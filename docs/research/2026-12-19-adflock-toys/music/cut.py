"""Cuts the owner's two ElevenLabs cracktro tracks (2026-12-19) into AdFlock's music files: the 8-bar intro, then 24 bars
(bars 8 to 32) that loop. Both tracks are 140 BPM; bar 0's downbeat is at PHASE seconds. The file runs from 0 to the start of
bar 32 (less PRE), and its loop is from the start of bar 8 (less PRE) to its end. The seam is baked into the file's last SEAM
seconds: the end crossfades (equal power) into what comes just before the loop's start, so the wrap from the end to the loop
start is continuous, and the intro runs into the loop's start untouched. Needs ffmpeg with libmp3lame.

  python3 cut.py <mayhem source.mp3> <overdrive source.mp3> <output directory>
"""
import subprocess, sys, numpy as np
SR = 44100; BAR = 4 * 60 / 140; PRE = 0.020; SEAM = 0.020
PHASE = {'mayhem': 0.0214, 'overdrive': 0.0236}
def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 's16le', '-ac', '2', '-ar', str(SR), '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, '<i2').astype(float).reshape(-1, 2) / 32768
def cut(name, src, out):
    x = decode(src)
    a = int(round((PHASE[name] + 8 * BAR - PRE) * SR))
    e = a + int(round(24 * BAR * SR))
    f = int(SEAM * SR)
    y = x[:e].copy()
    t = np.linspace(0, np.pi / 2, f)[:, None]
    y[e - f:e] = x[e - f:e] * np.cos(t) + x[a - f:a] * np.sin(t)
    pcm = (np.clip(y, -1, 1) * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '128k', f'{out}/{name}.mp3'], input=pcm, check=True)
    print(f'{name}: {len(y)} samples ({len(y)/SR:.4f} s), loop from sample {a} ({a/SR:.6f} s)')
if __name__ == '__main__':
    cut('mayhem', sys.argv[1], sys.argv[3]); cut('overdrive', sys.argv[2], sys.argv[3])
