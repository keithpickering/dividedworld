# The haze's loop in VP9 too: design

Record, written 2026-12-11. Designed with the owner in a design session, from issue #1574. It amends §2.3 of
`docs/plans/2026-12-10-haze-motion-design.md`, which weighed a VP9 fallback and set it aside. Its plan is
`docs/plans/2026-12-11-haze-vp9-plan.md`.

## 1. What was found

The loop plays only where MediaCapabilities says its AV1 file decodes `supported && smooth && powerEfficient`
(`canPlay`, `engine/ui/glass/haze-motion.ts`). Chromium says `powerEfficient: false` wherever it decodes AV1 in
software, so every desktop whose GPU has no AV1 decoder shows the still haze. That covers NVIDIA before the RTX 30
series, AMD before the RX 6000 series and Intel before gen 12. The owner's own machine (a GTX 1650 Ti with Intel UHD gen 9, in Vivaldi
and Brave) is one; its `about:gpu` lists hardware decode for H.264, VP9 and HEVC, and none for AV1. A phone on the same
account shows the loop. The 2026-12-10 design named only Safari before the iPhone 15 Pro and M3 Macs as the cost.

§2.3 weighed VP9 at "1.9 MB", from the prototype's settings. Measured here (2026-12-11) by encoding the wide loop's
decoded AV1 frames with libvpx-vp9, against frame 0 of those frames:

| CRF | bytes (wide) | frame 0: max / 99.9th percentile / mean, in 1/255 |
| --- | --- | --- |
| 32 | 1,536,523 | 10 / 3 / 0.17 |
| 40 | 935,197 | 15 / 5 / 0.25 |
| 48 | 581,614 | 32 / 7 / 0.42 |

The source had already been through AV1, so these flatter VP9 a little. The wide AV1 file is 912,345 bytes. At CRF 40,
VP9 is about AV1's size and inside §3's frame-0 bounds, so the size §2.3 turned it down for mostly goes away.

## 2. What was decided

**2.1 A list of sources, in the instance's order.** (The owner's choice, question 1.) `FieldMotion.src` becomes
`sources`, a non-empty list of `{ src, codec, bitrate }`: the file's URL, its exact codec string as the bake wrote it,
and its average bitrate (its bytes × 8 ÷ its seconds). The engine asks MediaCapabilities about each in turn and plays
the first that is `supported && smooth && powerEfficient`; with none, the haze is still, as now. The engine names no
codec: the AV1 codec string moves out of the engine into the bake. A third codec later is a bake change and a record
change, not an engine one. MediaCapabilities is asked about the real file's bitrate, not today's estimate (width ×
height × fps × 0.1).
Weighed: two named fields, `av1` and `vp9` (simpler types, but the engine hard-codes both codecs and their order); `src`
kept with an optional `fallback` (the smallest diff, with the same fault and a vaguer name).

**2.2 One budget per loop, whatever its codec.** (Question 2.) Every source of the wide loop is held to 1,000,000 bytes
and every source of the narrow to 600,000, and every source to §3's frame-0 bounds and the caps. VP9 is encoded at fixed
settings like AV1's (`vp9Args`, CRF 40), never searched to fit; a file over its budget or bounds stops the bake's task
and comes back to the owner. A player on older hardware downloads no more than anyone else.
Weighed: a looser budget for VP9, about 1.5 MB wide (crisper edges, a bigger download, a number per codec); a bake that
searches the CRF to fit (always fits, and gives up fixed settings).

**2.3 Both loops.** (Question 3.) The narrow loop gets a VP9 source too: phones from the last few years decode VP9 in
hardware and not AV1, and those are the phones that are still today. Every loop has the same list: AV1, then VP9.
Weighed: the wide loop only (one file fewer; older phones stay still; the guard needs a rule that the lists differ).

**2.4 A failure stays a failure.** (Question 4.) A video error, or no first frame in `FIRST_FRAME_MS`, is `failed` until
the next load of the page, as now. The list is read only when a source is chosen. A source that says it decodes well
and then cannot decode is a browser's fault and rare, and a stall is most often a slow connection, which a second
download would make worse.
Weighed: on an error, trying the next source that passed (rescues a broken decoder, costs a second download and a
state the tests must cover).

**2.5 AV1 first.** It is the smaller file and the newer decoder. The order is the bake's, written in the record; the
engine follows it.

## 3. The bake, the record and the guard

`tools/make-haze-motion.mjs` draws each frame once and writes it to one encoder for each codec. Each file is decoded
on its own for its frame 0 and its decoded peak. The files are `<kind>.av1.webm` and `<kind>.vp9.webm`.

The record keeps, for each loop, what is the same in every file: its size, view, frames, the hashes it was rendered
from, and each layer's band, cap and `drawnPeak` (measured before any encoder). Each loop gains `sources`, in order,
and each source records its codec's name and string, its file, bytes and `sha256`, and each layer's decoded `peak` and
frame-0 differences.

`tools/check-haze-motion.mjs` holds every source to what it holds the one file to now: present, the recorded bytes and
hash, within budget, frame 0 within §3's bounds. It adds: a loop whose sources are not the bake's codecs in the bake's
order; a source whose codec string is not the one the bake writes for that codec at that size and rate; a `.webm` in the
folder that no source names (a file left behind ships to no one and is never checked).

## 4. The layers

The choice among sources and the type are the engine's (`engine/ui/glass/haze-motion.ts`, `engine/ui/types.ts`). The
files, the record and the loader that turns the record into `sources` are the instance's
(`instances/divided-world/ui/haze-motion/`, `instances/divided-world/ui/haze-motion.ts`). The bake and the guard are
tools and name no instance.

## 5. Masks, ways out, copy

The haze is the same for every player: nothing here reads or reveals a private fact, and which file a device plays is
decided on that device alone. No state a player, a character or a post can be put in is added. No copy changes: the
Smoke setting's words do not name a codec.

## 6. Open

- **VP9 as baked.** The measurement above re-encoded AV1's output. The bake's own VP9 files are measured from the
  shader's frames; if either is over its budget or §3's bounds, the bake's task stops and the owner chooses.
- **Safari.** Safari's answer for VP9 in WebM varies by version and device. Whatever it says, the list holds: a Safari
  that says no to both shows the still haze, as now.
