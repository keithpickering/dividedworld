/**
 * The pure parts of tools/cut-clip.mjs: the ffmpeg argument lists, the time parser and the manifest upsert. Erasable
 * TypeScript, so node runs it itself (--experimental-strip-types) and tools/clips/cut.test.ts drives it.
 */
export type Kind = 'webm' | 'mp4';
export type ClipRow = { key: string; [field: string]: unknown };

/** The ffmpeg runs that cut one clip into one file, in order: 360p mono, loudness-normalized to `lufs`, in 4:2:0
 * (`yuv420p`), since H.264 Main takes nothing else and a 4:2:2 or 10-bit source would otherwise fail the mp4. The webm
 * takes two passes, because one-pass VP9 given only a target bitrate overshoots it more than twofold on footage it
 * cannot predict (painted backgrounds, snow): pass 1 reads the cut's video and writes only its statistics, at
 * `passlog` (no audio, no file), and pass 2 encodes from them. The mp4 keeps one run: two passes did not bring x264
 * nearer its target on the same footage. docs/plans/2026-11-30-cut-clip-two-pass-plan.md. */
export function cutArgs(o: { source: string; start: string; end: string; out: string; kind: Kind; lufs: number; passlog: string }): string[][] {
  const head = ['-y', '-hide_banner', '-nostats', '-ss', o.start, '-to', o.end, '-i', o.source, '-vf', 'scale=-2:360'];
  const audio = ['-ac', '1', '-af', `loudnorm=I=${o.lufs}:TP=-1:LRA=11`];
  const video =
    o.kind === 'webm'
      ? ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '180k']
      : ['-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-b:v', '260k'];
  const tail =
    o.kind === 'webm'
      ? ['-c:a', 'libopus', '-b:a', '40k', '-cues_to_front', '1']
      : ['-c:a', 'aac', '-b:a', '48k', '-movflags', '+faststart'];
  if (o.kind === 'mp4') return [[...head, ...audio, ...video, ...tail, o.out]];
  const log = ['-passlogfile', o.passlog];
  return [
    [...head, ...video, '-pass', '1', ...log, '-an', '-f', 'null', '-'],
    [...head, ...audio, ...video, '-pass', '2', ...log, ...tail, o.out],
  ];
}

/** Seconds from `SS`, `MM:SS` or `HH:MM:SS`, each with an optional `.mmm` on the last field. Throws on anything else. */
export function parseTime(s: string): number {
  const m = /^(?:(?:(\d+):)?([0-5]?\d):)?(\d+(?:\.\d+)?)$/.exec(s);
  if (!m) throw new Error(`not a time: "${s}" (use SS, MM:SS or HH:MM:SS.mmm)`);
  const [, h, min, sec] = m;
  const bare = h === undefined && min === undefined;
  if (!bare && Number(sec) >= 60) throw new Error(`not a time: "${s}" (seconds must be under 60 after a colon)`);
  return Number(h ?? 0) * 3600 + Number(min ?? 0) * 60 + Number(sec);
}

/** A new manifest with the row replacing the one with its key in place, or appended; the others keep their order. */
export function upsertRow(manifest: ClipRow[], row: ClipRow): ClipRow[] {
  return manifest.some((r) => r.key === row.key)
    ? manifest.map((r) => (r.key === row.key ? row : r))
    : [...manifest, row];
}
