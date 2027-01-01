Record, written 2027-01-01.

# Moving avatars: what was measured

`bench.js` ran in the installed Chromium on a 4-core Linux container, with `@jsquash/webp` 1.5.0 (no SIMD build) served
beside it. The pictures were real GIFs from the demos of public GIF libraries and one from Wikimedia Commons; they are not
kept here. APNG and animated WebP copies of three of them came from Pillow, which writes partial frames. WebKit and a
phone were not available, so nothing here was measured on Safari.

**The split is exact.** 13 GIFs, 3 APNGs and 3 animated WebPs were split into one-frame files of their own kind, each
opened with `createImageBitmap` and composited by its disposal and blend. Every frame matched `ImageDecoder`'s (no channel
off by more than 3), and every delay matched but those of one GIF whose delays are 0, which are read as 100 ms here and as
0 by `ImageDecoder`.

**Time and bytes.** Whole run: split, composite, cut, encode, put together, and read back. Quality 60.

| Picture | Source | Frames | 320 wide | 192 square |
|---|---|---|---|---|
| horses, 402 by 280 | 3.1 MB | 57 | 379 KB, 1.3 s | 186 KB, 0.6 s |
| pots, 400 by 400 | 1.4 MB | 58 | 331 KB, 1.2 s | 187 KB, 0.6 s |
| toroid, 400 by 400 | 321 KB | 15 | 244 KB, 0.4 s | 134 KB, 0.2 s |
| florian, 400 by 400 | 899 KB | 120 | 161 KB, 0.9 s | 99 KB, 0.4 s |
| rub, 467 by 365 | 1.5 MB | 27 | 153 KB, 0.4 s | 64 KB, 0.2 s |
| rnaples, 480 by 693 | 810 KB | 31 | 139 KB, 0.4 s | 62 KB, 0.2 s |
| nburling, 238 by 372 | 1.4 MB | 24 | 126 KB, 0.8 s | 65 KB, 0.3 s |
| earth, 400 by 400 | 1.0 MB | 44 | 120 KB, 0.5 s | 62 KB, 0.2 s |
| jblack, 337 by 193 | 585 KB | 27 | 108 KB, 0.6 s | 59 KB, 0.2 s |
| nyan, 400 by 400 | 30 KB | 12 | 39 KB, 0.2 s | 25 KB, 0.1 s |
| anim-ref, 600 by 392 | 479 KB | 4 | 35 KB, 0.1 s | 13 KB, 0.05 s |
| dog, 500 by 362 | 78 KB | 4 | 19 KB, 0.05 s | 5 KB, 0.02 s |
| run, 450 by 321 | 21 KB | 4 | 18 KB, 0.1 s | 15 KB, 0.05 s |

With the processor slowed four times, the slowest took 5.6 s at 320 and 2.2 s at 192. Lossless at 256 wide was 3 to 16
times the size for a photograph, and only won on flat art. The script's own heap stayed at or under 60 MB, because one
frame is held at a time; canvas memory is outside that figure.

**Playing.** Five of these at 320 wide, drawn 120 pixels wide: 5 visible took 10% of one core over the whole browser, 20
visible (each file four times) 12%, and 20 scrolled out of view 0%.

**Flashing.** The rule in the design (section 5) was tried on the same 13 GIFs, a 10-a-second black and white strobe and a
slow black and white blink (300 ms each way). Only the strobe was held. A first form, which counted each cell's flashes on
its own, also held a running figure and a spinning torus, and was dropped.
