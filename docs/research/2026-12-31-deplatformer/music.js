/*
 * Record, written 2026-12-31. The band: plays song.js on the one-note samples of band.js. A note is its sample sped up or slowed down, held by the sample's loop, through one shared small room.
 * It runs on any audio context, a recording one included (`record`).
 */
import data from './band.js';
import { SONG, FANFARE, arrange, when } from './song.js';
/* Level, place left to right, how much of the room, how long it rings after it is let go, and whether it wavers. */
export const DESK = {
  doo: [0.37, 0, 0.12, 0.05, 0],
  trumpet: [0.34, 0.12, 0.3, 0.07, 1], horn: [0.4, 0.35, 0.3, 0.07, 1], trombone: [0.33, -0.3, 0.3, 0.08, 1], strings: [0.24, -0.15, 0.5, 0.25, 0], piano: [0.21, -0.25, 0.2, 0.12, 0], bass: [0.47, 0, 0.03, 0.05, 0], bell: [0.2, 0.3, 0.45, 0.5, 0], timpani: [0.5, 0, 0.35, 0.8, 0],
  kick: [0.6, 0, 0.04, 1, 0], snare: [0.58, 0.05, 0.2, 1, 0], hat: [0.27, 0.3, 0.05, 1, 0], ride: [0.32, 0.35, 0.12, 1, 0], open: [0.28, 0.3, 0.1, 0.1, 0], crash: [0.45, -0.3, 0.3, 1, 0], tick: [0.4, -0.45, 0.35, 1, 0], tock: [0.4, 0.45, 0.35, 1, 0], tom: [0.45, -0.1, 0.2, 1, 0],
};
const PARTS = arrange(), INTRO = when(PARTS.intro), LOOP = when(PARTS.steps) - INTRO, AGAIN = PARTS.notes.findIndex((n) => n.step >= PARTS.intro);
const buffers = (ctx) => { const out = {}; for (const [k, n] of Object.entries(data.notes)) { const raw = Uint8Array.from(atob(n.pcm), (c) => c.charCodeAt(0)), pcm = new Int16Array(raw.buffer), b = ctx.createBuffer(1, pcm.length, data.rate), ch = b.getChannelData(0); for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768; out[k] = b; } return out; };
/** The room: a second of noise dying away, made once and the same each time. */
function room(ctx) { const n = Math.round(ctx.sampleRate * 0.9), b = ctx.createBuffer(2, n, ctx.sampleRate); for (const c of [0, 1]) { const d = b.getChannelData(c); let r = 12345 + c * 777, low = 0; for (let i = 0; i < n; i++) { r = (r * 1103515245 + 12345) % 2147483648; low += ((r / 1073741824 - 1) - low) * 0.35; d[i] = low * (1 - i / n) ** 3 * (i < 400 ? i / 400 : 1); } } return b; }

/** The tune sits under the game's noises; the star's own is out in front. */
const UNDER = 0.5, FRONT = 0.68;

export function band(ctx, out = ctx.destination) {
  const notes = buffers(ctx), all = ctx.createGain(), level = ctx.createGain(), press = ctx.createDynamicsCompressor(), wet = ctx.createConvolver(), live = new Set(); wet.buffer = room(ctx); press.threshold.value = -14; press.ratio.value = 3; press.attack.value = 0.008; press.release.value = 0.18;
  all.gain.value = 0.8; wet.connect(all); all.connect(press).connect(level).connect(out);
  const desk = Object.fromEntries(Object.entries(DESK).map(([k, [level, place, far]]) => { const g = ctx.createGain(), send = ctx.createGain(); g.gain.value = level; send.gain.value = far; if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = place; g.connect(p).connect(all); } else g.connect(all); g.connect(send).connect(wet); return [k, g]; }));
  /* The doo's own channel: some of it dry, and one light chorus line in each ear. */
  { const ears = ctx.createChannelMerger(2), dry = ctx.createGain(), send = ctx.createGain(); dry.gain.value = 0.6; send.gain.value = DESK.doo[2]; desk.doo.disconnect(); desk.doo.connect(dry).connect(all); ears.connect(all); ears.connect(send).connect(wet);
    for (const [ear, wait, rate, turn] of [[0, 0.011, 0.7, 1], [1, 0.017, 0.8, -1]]) { const d = ctx.createDelay(0.1), o = ctx.createOscillator(), a = ctx.createGain(), g = ctx.createGain(); d.delayTime.value = wait; o.frequency.value = rate; a.gain.value = 0.001 * turn; g.gain.value = 0.7; o.connect(a).connect(d.delayTime); o.start(); desk.doo.connect(d).connect(g).connect(ears, 0, ear); } }
  function hit(who, at, long, note, loud = 1) {
    if (!DESK[who][0]) return;
    const d = data.notes[who], [, , , ring, waver] = DESK[who], s = ctx.createBufferSource(), g = ctx.createGain(), rate = note && d.hz ? (440 * 2 ** ((note - 69) / 12)) / d.hz : 1; s.buffer = notes[who]; s.playbackRate.value = rate;
    let end = at + notes[who].duration / rate; g.gain.setValueAtTime(loud, at);
    if (d.loop) { s.loop = true; s.loopStart = d.loop[0] / data.rate; s.loopEnd = d.loop[1] / data.rate; }
    /* A doo: quick to speak, a little push at the front, and then it holds still. */
    if (who === 'doo') { const off = at + Math.max(0.08, long), f = ctx.createBiquadFilter(); s.loop = true; s.loopStart = d.loop[0] / data.rate; s.loopEnd = d.loop[1] / data.rate; f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.value = 2600; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + 0.005); g.gain.setTargetAtTime(loud * 0.68, at + 0.02, 0.06); g.gain.setTargetAtTime(0, off, 0.035); s.connect(f).connect(g).connect(desk.doo); s.start(at); s.stop(off + 0.22); live.add(s); s.onended = () => live.delete(s); return; }
    if (d.loop || (note && ring < 1)) { const off = at + Math.max(0.05, long); if (d.loop && long > 0.3) g.gain.linearRampToValueAtTime(loud * 0.8, off); else g.gain.setValueAtTime(loud, off); g.gain.linearRampToValueAtTime(0, off + ring); end = d.loop ? off + ring + 0.01 : Math.min(end, off + ring + 0.01); }
    if (waver && long > 0.4) { const v = ctx.createOscillator(), a = ctx.createGain(); v.frequency.value = 5.4; a.gain.setValueAtTime(0, at); a.gain.setValueAtTime(0, at + 0.22); a.gain.linearRampToValueAtTime(rate * 0.0065, at + 0.45); v.connect(a).connect(s.playbackRate); v.start(at); v.stop(end); }
    s.connect(g).connect(desk[who]); s.start(at); s.stop(end); live.add(s); s.onended = () => live.delete(s);
  }
  const stepLong = (n) => when(n.step + n.long) - when(n.step);
  let beat = null, from = 0, i = 0, turn = 0;
  const more = (till) => { for (;;) { const n = PARTS.notes[i], at = from + turn * LOOP + when(n.step); if (at > till) return; if (at >= ctx.currentTime - 0.02) hit(n.who, Math.max(at, ctx.currentTime), stepLong(n) * (n.long > 1 ? 0.88 : 0.7), n.note, n.loud); if (++i === PARTS.notes.length) { i = AGAIN; turn++; } } };
  return {
    out: all, LOOP, hit,
    /** The tune from the top, then round and round after its two-bar opening. */
    play() { this.stop(0); all.gain.cancelScheduledValues(ctx.currentTime); all.gain.setValueAtTime(0.8, ctx.currentTime); level.gain.value = UNDER; from = ctx.currentTime + 0.06; i = turn = 0; more(from + 0.4); beat = setInterval(() => more(ctx.currentTime + 0.4), 90); },
    stop(fade = 0.12) { clearInterval(beat); beat = null; const t = ctx.currentTime; if (!live.size) return; for (const s of live) { try { s.stop(t + fade); } catch { /* it had not begun */ } } live.clear(); },
    /** The star's own tune, once. */
    fanfare(at = ctx.currentTime + 0.03) { level.gain.value = FRONT; for (const n of FANFARE.notes) hit(n.who, at + n.at, n.long * 0.9, n.note, n.loud); return FANFARE.long; },
    record(till) { from = 0.05; i = turn = 0; more(till); }, get playing() { return beat !== null; },
  };
}
export { SONG };
