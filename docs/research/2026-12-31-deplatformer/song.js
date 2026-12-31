/*
 * Record, written 2026-12-31. The Deplatformer's music as notes, and nothing else: no audio here. Original tunes, written for this bench.
 * A bar is sixteen steps of swung sixteenths. A line is notes with their lengths in steps ("F5:2"), "-" for a rest and "|" between halves for the eye.
 * The tune's figure is a staircase: it climbs a step every other bar, and gets to the top F only at the end of the second verse.
 */
const PC = { C: 0, Db: 1, 'C#': 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, Ab: 8, 'G#': 8, A: 9, Bb: 10, B: 11 };
export const midi = (n) => { const m = /^([A-G][b#]?)(\d)$/.exec(n); return PC[m[1]] + 12 * (+m[2] + 1); };
const KIND = { '': [0, 4, 7], 6: [0, 4, 7, 9], 7: [0, 4, 7, 10], M7: [0, 4, 7, 11], m: [0, 3, 7], m7: [0, 3, 7, 10], m6: [0, 3, 7, 9], o7: [0, 3, 6, 9], sus: [0, 5, 7, 10], add9: [0, 4, 7, 2], M9: [0, 4, 7, 11, 2], 11: [0, 5, 10, 2], m7b5: [0, 3, 6, 10] };
export const chord = (name) => { const m = /^([A-G][b#]?)(.*)$/.exec(name); return { root: PC[m[1]], tones: KIND[m[2]].map((i) => (PC[m[1]] + i) % 12) }; };
export const line = (text) => { let at = 0; const out = []; for (const w of text.split(/\s+/)) { if (!w || w === '|') continue; const [n, l] = w.split(':'); if (n !== '-') out.push({ at, long: +l, note: midi(n) }); at += +l; } return { notes: out, steps: at }; };

/* The lead is a short round "doo" in the middle of the keyboard: repeated notes, let go early, with holes left for the brass to answer in. */
/* The chords are the owner's, moved to F: a verse that slides down in half steps and climbs back through the raised fourth, a chorus that walks down from the fourth, and a turnaround on two sevenths. The tune over them is our own. */
const VERSE = [
  ['Fadd9', 'C4:1 C4:1 F4:1 A4:2 A4:1 G4:2 | F4:1 G4:1 A4:2 C5:2 -:2'], ['BbM9', 'D5:1 D5:1 A4:1 F4:3 -:2 | -:8', '8:1 11:1 12:3'],
  ['Am7 AbM7', 'G4:1 G4:1 C5:1 E5:2 C5:1 G4:2 | Ab4:1 Ab4:1 C5:1 Eb5:2 C5:1 G4:2'], ['Gm7 C11', 'F4:1 F4:1 Bb4:1 D5:2 Bb4:1 F4:2 | G4:2 C5:2 -:4', '12:1 14:2'],
  ['Fadd9 Am7b5', 'C4:1 C4:1 F4:1 A4:2 A4:1 G4:2 | A4:1 C5:1 Eb5:2 C5:2 -:2'], ['BbM7 Bm7b5', 'D5:1 D5:1 Bb4:1 F4:2 A4:1 Bb4:2 | B4:1 B4:1 D5:1 F5:2 D5:1 B4:2'],
  ['C11 C7', 'C5:2 D5:1 C5:3 Bb4:2 | G4:1 G4:1 Bb4:1 E5:2 D5:1 C5:2'],
];
export const SONG = {
  bpm: 104, swing: 0.64,
  /* Each bar: its chords, then who plays what in it. `sting` is where the brass stabs the chord. */
  bars: [
    ...VERSE.map(([c, lead, sting]) => ({ c, lead, sting, part: 'a' })), { c: 'Fadd9', lead: 'A4:1 A4:1 C5:1 F4:3 -:2 | -:8', sting: '8:1 11:1 12:3', part: 'a', fill: 1 },
    ...VERSE.map(([c, lead, sting], i) => ({ c, lead: i === 1 ? 'D5:1 D5:1 F5:1 D5:2 C5:1 A4:2 | -:8' : lead, sting: sting ?? (i === 0 || i === 4 ? '14:2' : i === 6 ? '0:3 6:2' : undefined), part: 'b' })), { c: 'F6', lead: 'F5:2 -:2 F5:2 -:2 | C5:1 -:1 A4:1 -:1 F4:2 -:2', sting: '0:3 6:1', part: 'b', fill: 2 },
    /* The brass takes the tune. */
    { c: 'BbM7', brass: 'D5:3 F5:3 D5:2 | Bb4:2 C5:1 D5:5', part: 'c' }, { c: 'Am7', brass: 'C5:3 E5:3 C5:2 | A4:2 C5:1 E5:5', part: 'c' },
    { c: 'Gm7', brass: 'Bb4:3 D5:3 Bb4:2 | G4:2 A4:1 Bb4:5', part: 'c' }, { c: 'FM7', brass: 'A4:2 C5:1 E5:3 D5:2 | C5:2 D5:1 E5:5', part: 'c', fill: 1 },
    { c: 'BbM7', brass: 'F5:3 A5:3 F5:2 | D5:2 F5:1 A5:5', part: 'c' }, { c: 'Am7', brass: 'E5:3 G5:3 E5:2 | C5:2 E5:1 G5:5', part: 'c' },
    { c: 'Gm7', brass: 'D5:3 F5:3 D5:2 | Bb4:2 D5:1 F5:2 G5:1 A5:2', part: 'c' }, { c: 'F', brass: 'A5:3 -:1 F5:2 -:2 | -:8', part: 'c', fill: 2 },
    /* The turnaround: electric piano over the clock. */
    { c: 'F7', keys: 'A5:1 -:1 F5:1 C5:1 Eb5:2 F5:2 | A5:3 C6:5', part: 'd' }, { c: 'Bb7', keys: 'Ab5:1 -:1 F5:1 D5:1 F5:2 Ab5:2 | Bb5:3 Ab5:5', part: 'd' },
    { c: 'F7 Bb7', keys: 'A5:2 C6:1 A5:3 F5:2 | Ab5:2 F5:1 D5:5', part: 'd' }, { c: 'C7', keys: 'E5:2 G5:1 Bb5:3 G5:2 | C6:4 -:4', part: 'd', fill: 1 },
    { c: 'F7', keys: 'A5:1 -:1 F5:1 C5:1 Eb5:2 F5:2 | C6:3 A5:5', part: 'd' }, { c: 'Bb7', keys: 'D6:1 -:1 Bb5:1 F5:1 Ab5:2 Bb5:2 | D6:3 Bb5:5', part: 'd' },
    { c: 'F7 Bb7', keys: 'C6:2 A5:1 F5:3 Eb5:2 | D5:2 F5:1 Ab5:5', part: 'd' }, { c: 'C11 C7', lead: 'C4:1 D4:1 E4:1 F4:1 G4:1 G4:1 A4:1 A4:1 | Bb4:1 Bb4:1 C5:1 C5:1 D5:1 D5:1 E5:2', part: 'd', fill: 2 },
  ],
};

/** The song's own notes, bar by bar: { who, step, long, note, loud }. Everything the band plays is worked out here, so it is the same every time. */
export function arrange(song = SONG) {
  const out = [], put = (bar, who, step, long, note, loud = 1) => out.push({ who, step: bar * 16 + step, long, note, loud });
  const near = (pc, low) => low + ((pc - low) % 12 + 12) % 12;
  song.bars.forEach((b, i) => {
    const names = b.c.split(' '), cs = names.map(chord), at = (step) => cs[names.length === 1 ? 0 : step < 8 ? 0 : 1], after = chord(song.bars[(i + 1) % song.bars.length].c.split(' ')[0]);
    if (b.lead) for (const n of line(b.lead).notes) {
      put(i, 'doo', n.at, n.long, n.note, n.long === 1 ? 0.9 : 1);
      /* It sings in two parts, the lower on the chord's note at least a third below; nearly as loud in the second verse. */
      { let h = n.note - 3; while (!at(n.at).tones.includes(h % 12)) h--; put(i, 'doo', n.at, n.long, h, b.part === 'b' ? 0.8 : 0.6); }
    }
    /* Stings: the chord, close and in the middle, top trumpet to trombone. */
    if (b.sting) for (const w of b.sting.split(' ')) { const [step, long] = w.split(':').map(Number), c = at(step), up = (c.tones.length > 3 ? c.tones.filter((pc) => pc !== c.root) : c.tones).map((pc) => near(pc, 62)).sort((x, y) => y - x), loud = long > 2 ? 0.9 : 0.75; put(i, 'trumpet', step, long, up[0], loud); put(i, 'trumpet', step, long, up[1], loud * 0.75); put(i, 'horn', step, long, up[2], loud * 0.85); put(i, 'trombone', step, long, near(c.root, 48), loud * 0.8); }
    /* The bridge is the brass's: trumpet on top, the chord under it, and the trombone an octave down. */
    if (b.brass) for (const n of line(b.brass).notes) { let h = n.note - 3; while (!at(n.at).tones.includes(h % 12)) h--; put(i, 'trumpet', n.at, n.long, n.note, 1); put(i, 'trumpet', n.at, n.long, h, 0.55); put(i, 'trombone', n.at, n.long, n.note - 12, 0.8); }
    if (b.keys) for (const n of line(b.keys).notes) { put(i, 'piano', n.at, n.long + 1, n.note, 1.25); put(i, 'bell', n.at, n.long, n.note + 12, 0.45); }
    /* Electric piano: the chord off the beat, without its root where there are notes to spare. */
    for (const [step, long, loud] of b.part === 'd' ? [[4, 2, 0.6], [12, 2, 0.6]] : [[3, 1, 0.6], [6, 2, 0.85], [11, 1, 0.6], [14, 2, 0.85]]) { const c = at(step), t = c.tones.length > 3 ? c.tones.slice(1) : c.tones; for (const pc of t) put(i, 'piano', step, long, near(pc, 56), loud); }
    /* Bass: root, a push into the fifth, and a half step into the next bar. */
    cs.forEach((c, k) => { const o = k * 8, r = near(c.root, 31), f = near((c.root + (c.tones.includes((c.root + 7) % 12) || !c.tones.includes((c.root + 6) % 12) ? 7 : 6)) % 12, Math.max(29, r - 6)), full = cs.length === 1; put(i, 'bass', o, 2, r); put(i, 'bass', o + 3, 1, r, 0.75); put(i, 'bass', o + 6, 2, f, 0.9); if (full) { put(i, 'bass', 8, 2, r); put(i, 'bass', 11, 1, f, 0.75); put(i, 'bass', 12, 2, near(c.tones[1], r), 0.85); } });
    { const last = out.findLastIndex((n) => n.who === 'bass' && n.step === i * 16 + 14); if (last >= 0) out.splice(last, 1); const r = near(after.root, 31); put(i, 'bass', 14, 2, r - 1 < 29 ? r + 1 : r - 1, 0.9); }
    /* Strings: a held pair under the second verse and the bridge. */
    if (b.part === 'b' || b.part === 'd') cs.forEach((c, k) => { const o = cs.length === 1 ? 0 : k * 8, l = cs.length === 1 ? 16 : 8; for (const pc of [c.tones[1], c.tones[2]]) put(i, 'strings', o, l, near(pc, 60), b.part === 'd' ? 0.8 : 0.55); });
    /* The doos keep time under the brass. */
    if (b.part === 'c' && b.fill !== 2) for (const step of [2, 3, 10, 11]) put(i, 'doo', step, 1, near(at(step).tones[step % 8 === 2 ? 2 : 1], 60), 0.4);
    /* Drums, with the tower's own clock in the bridge. */
    const bridge = b.part === 'd', top = b.part === 'c' ? 'ride' : 'hat';
    for (const s of [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15]) if (!(bridge && s % 4 === 3)) put(i, s === 14 && i % 2 ? 'open' : top, s, 1, 0, s % 4 === 0 ? 1 : s % 4 === 2 ? 0.7 : 0.45);
    for (const s of bridge ? [0, 8] : [0, 3, 8, 11]) put(i, 'kick', s, 1, 0, s % 8 ? 0.7 : 1);
    const cutOff = b.fill === 2 ? 8 : b.fill === 1 ? 12 : 16; for (const [s, l] of [[4, 1], [12, 1], [7, 0.25], [9, 0.22]]) if (s < cutOff && !(bridge && l < 1)) put(i, 'snare', s, 1, 0, l);
    if (bridge) for (const s of [0, 4, 8, 12]) put(i, s % 8 ? 'tock' : 'tick', s, 1, 0, 0.9);
    if (b.fill === 1) for (const [s, w, n, l] of [[12, 'snare', 0, 0.9], [13, 'snare', 0, 0.5], [14, 'tom', 45, 0.9], [15, 'tom', 40, 0.9]]) put(i, w, s, 1, n, l);
    if (b.fill === 2) for (const [s, w, n, l] of [[8, 'snare', 0, 0.8], [9, 'snare', 0, 0.5], [10, 'snare', 0, 0.9], [11, 'tom', 47, 0.8], [12, 'tom', 47, 1], [13, 'tom', 43, 0.8], [14, 'tom', 40, 1], [15, 'snare', 0, 0.9]]) put(i, w, s, 1, n, l);
    if (i % 8 === 0) put(i, 'crash', 0, 16, 0, 0.8);
  });
  return { steps: song.bars.length * 16, notes: out.sort((a, b) => a.step - b.step) };
}
/** Where a step falls, in seconds: every second one is late, which is the swing. */
export const when = (step, song = SONG) => { const s = 60 / song.bpm / 4, odd = Math.round(step) % 2; return (step + (odd ? 2 * song.swing - 1 : 0)) * s; };

/** The star. Three trumpets, trombone, strings, bells, timpani, snare and cymbals, in triplets: up from F, off through D flat and E flat, and home as the screen goes white. */
export const FANFARE = (() => {
  const beat = 60 / 138, notes = [], put = (who, at, long, note, loud = 1) => notes.push({ who, at: at * beat / 3, long: long * beat / 3, note: typeof note === 'string' ? midi(note) : note, loud });
  const top = line('C5:1 C5:1 C5:1 F5:2 C5:1 A5:3 Ab5:2 F5:1 Bb5:2 G5:1 Bb5:1 C6:1 D6:1 F6:8').notes, two = line('A4:1 A4:1 A4:1 C5:2 A4:1 F5:3 F5:2 Db5:1 G5:2 Eb5:1 G5:1 G5:1 Bb5:1 A5:8').notes, three = line('F4:1 F4:1 F4:1 A4:2 F4:1 C5:3 Db5:2 Ab4:1 Eb5:2 Bb4:1 Eb5:1 Eb5:1 F5:1 C5:8').notes;
  for (const [n, who, loud] of [...top.map((n) => [n, 'trumpet', 1]), ...two.map((n) => [n, 'trumpet', 0.7]), ...three.map((n) => [n, 'horn', 0.8])]) put(who, n.at, n.long, n.note, loud);
  for (const [at, long, low, mid, pair] of [[3, 6, 'F3', 'C4', ['A4', 'C5']], [9, 3, 'Db4', 'F3', ['Ab4', 'Db5']], [12, 6, 'Eb4', 'G3', ['Bb4', 'Eb5']], [18, 8, 'F3', 'C4', ['A4', 'F5']]]) { put('trombone', at, long, low, 0.9); put('trombone', at, long, mid, 0.7); for (const n of pair) put('strings', at, long, n, 0.8); }
  for (const [at, long, n] of [[3, 3, 'F2'], [6, 3, 'C2'], [9, 3, 'Db2'], [12, 3, 'Eb2'], [15, 3, 'C2'], [18, 8, 'F2']]) put('bass', at, long, n);
  for (const [at, n, l] of [[3, 'F2', 1], [6, 'C3', 0.8], [9, 'Db3', 0.9], [12, 'Eb3', 0.9], [15, 'C3', 0.7], [16, 'C3', 0.8], [17, 'C3', 0.9], [18, 'F2', 1.1]]) put('timpani', at, 6, n, l);
  for (let i = 0; i < 3; i++) put('snare', i, 1, 0, 0.4 + i * 0.15); for (const at of [3, 5, 6, 9, 11, 12, 14]) put('snare', at, 1, 0, at % 3 ? 0.4 : 0.8); for (let i = 0; i < 6; i++) put('snare', 15 + i / 2, 1, 0, 0.35 + i * 0.1);
  for (const at of [3, 9, 12, 18]) put('kick', at, 1, 0); put('crash', 3, 9, 0, 0.7); put('crash', 18, 9, 0, 1);
  ['F5', 'A5', 'C6', 'F6', 'A6', 'C7'].forEach((n, i) => put('bell', 18 + i * 0.75, 3, n, 0.8));
  return { notes: notes.sort((a, b) => a.at - b.at), long: 26 * beat / 3 };
})();
