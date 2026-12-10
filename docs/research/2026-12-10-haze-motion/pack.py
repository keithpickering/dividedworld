"""Pack the four layer masks into one grayscale frame of stacked bands and encode it.

Each layer's light is zero past its reach (haze.ts: light = (1 - smoothstep(0, reach, away))^2), so only a band of rows holds
anything: layer 0 the top 0.55, layer 1 the top 0.45, layer 2 the bottom 0.7, layer 3 the bottom 0.5. Stacked, the
four are 2.2 viewport heights of one luma plane, and the colors stay out of the video.

  python3 pack.py <masks.mkv> <out-prefix> <scale> [codecs...]
writes <out-prefix>.<codec>.<ext> and prints the band layout as JSON.
"""
import json, math, subprocess, sys
import numpy as np
sys.path.insert(0, __import__('os').path.dirname(__file__))
from comp import probe, frames, smoke

layers = smoke['field']['layers']


def bands(h):
    out, y = [], 0
    for i, l in enumerate(layers):
        rows = math.ceil(l['reach'] * h / 2) * 2
        src0 = 0 if l['lit'] == 'top' else h - rows
        out.append({'layer': i, 'src': [src0, rows], 'dst': y})
        y += rows
    return out, y


def main():
    src, prefix, scale = sys.argv[1], sys.argv[2], float(sys.argv[3])
    codecs = sys.argv[4:] or ['vp9', 'h264', 'av1']
    w, h, fps = probe(src)
    W, H = int(round(w * scale / 2)) * 2, int(round(h * scale / 2)) * 2
    layout, total = bands(H)
    raw = f'{prefix}.gray.raw'
    from PIL import Image
    with open(raw, 'wb') as f:
        n = 0
        for m in frames(src, w, h):
            img = np.zeros((total, W), np.uint8)
            for b in layout:
                ch = m[..., b['layer']]
                if (W, H) != (w, h):
                    ch = np.asarray(Image.fromarray(ch).resize((W, H), Image.LANCZOS))
                s0, rows = b['src']
                img[b['dst']:b['dst'] + rows] = np.clip(ch[s0:s0 + rows] * 255 + .5, 0, 255).astype(np.uint8)
            f.write(img.tobytes())
            n += 1
    meta = {'width': W, 'height': total, 'view': [W, H], 'fps': fps, 'frames': n, 'bands': layout, 'files': {}}
    inp = ['-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{W}x{total}', '-r', str(fps), '-i', raw]
    for c in codecs:
        if c == 'vp9':
            out = f'{prefix}.vp9.webm'
            args = ['-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-g', str(n), '-an']
        elif c == 'h264':
            out = f'{prefix}.h264.mp4'
            args = ['-c:v', 'libx264', '-crf', '22', '-preset', 'veryslow', '-tune', 'grain', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-g', str(n)]
        elif c == 'av1':
            out = f'{prefix}.av1.webm'
            args = ['-c:v', 'libaom-av1', '-crf', '34', '-b:v', '0', '-cpu-used', '6', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-g', str(n)]
        else:
            continue
        r = subprocess.run(['ffmpeg', '-y', '-v', 'error', *inp, *args, out])
        if r.returncode == 0:
            import os
            meta['files'][c] = {'file': out.split('/')[-1], 'bytes': os.path.getsize(out)}
    print(json.dumps(meta))
    json.dump(meta, open(f'{prefix}.json', 'w'), indent=1)


if __name__ == '__main__':
    main()
