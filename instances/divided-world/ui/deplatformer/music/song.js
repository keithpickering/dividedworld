/*
 * Record, written 2026-12-31. The Deplatformer's music as notes, and nothing else: no audio here. The star's tune is original; the background tune is a parody (below).
 * A bar is sixteen steps of swung sixteenths. A line is notes with their lengths in steps ("F5:2"), "-" for a rest and "|" between halves for the eye.
 */
const PC = { C: 0, Db: 1, 'C#': 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, Ab: 8, 'G#': 8, A: 9, Bb: 10, B: 11 };
export const midi = (n) => { const m = /^([A-G][b#]?)(\d)$/.exec(n); if (!(m?.[1] in PC)) throw new Error(`no such note: ${n}`); return PC[m[1]] + 12 * (+m[2] + 1); };
const KIND = { '': [0, 4, 7], 6: [0, 4, 7, 9], 7: [0, 4, 7, 10], M7: [0, 4, 7, 11], m: [0, 3, 7], m7: [0, 3, 7, 10], m6: [0, 3, 7, 9], o7: [0, 3, 6, 9], sus: [0, 5, 7, 10], add9: [0, 4, 7, 2], M9: [0, 4, 7, 11, 2], 11: [0, 5, 10, 2], m7b5: [0, 3, 6, 10], 13: [0, 4, 10, 9] };
export const chord = (name) => { const m = /^([A-G][b#]?)(.*)$/.exec(name); return { root: PC[m[1]], tones: KIND[m[2]].map((i) => (PC[m[1]] + i) % 12) }; };
/** A bar's chords and when each begins: evenly spread, or where an "@step" says. */
export const chords = (text) => { const w = text.split(' ').map((t) => t.split('@')), out = w.map(([n, at], i) => ({ ...chord(n), from: at === undefined ? (i * 16) / w.length : +at })); return out.map((c, i) => ({ ...c, long: (out[i + 1]?.from ?? 16) - c.from })); };
export const line = (text) => { let at = 0; const out = []; for (const w of text.split(/\s+/)) { if (!w || w === '|') continue; const [n, l] = w.split(':'); if (n !== '-') out.push({ at, long: +l, note: midi(n) }); at += +l; } return { notes: out, steps: at }; };

/* The lead is a short round "doo" in the middle of the keyboard: repeated notes, let go early, with holes left for the brass to answer in. */
/*
 * A parody of a well-known level theme. From it: the chords and how fast they change, moved to F; the kind of band; short figures with a rest after them; and the lead's first six notes, two of them the pickup, which open each half of a verse. After the sixth note the tune is our own.
 */
const VERSE = [
  { c: 'F F7', lead: 'A4:1 Ab4:1 A4:1 C5:1 -:1 F5:1 Eb5:2 | C5:2 -:2 A4:1 C5:1 -:2', sting: '14:2' }, { c: 'Bb Bb7', lead: 'D5:1 Eb5:1 D5:1 Bb4:1 -:1 F4:1 Ab4:2 | Bb4:2 -:6', sting: '10:1 11:1 14:2' },
  { c: 'Am7 Ab7', lead: 'C5:1 B4:1 C5:1 E5:2 -:1 C5:2 | C5:1 B4:1 C5:1 Eb5:2 -:1 C5:2' }, { c: 'Gm7 C7', lead: 'Bb4:1 A4:1 Bb4:1 D5:1 -:1 G4:1 Bb4:2 | C5:2 -:4 G4:1 Ab4:1', sting: '10:1 12:1' },
  { c: 'F Am7b5', lead: 'A4:1 Ab4:1 A4:1 C5:1 -:1 F5:1 Eb5:2 | A4:2 C5:1 Eb5:3 -:2', sting: '14:2' }, { c: 'Bb Bo7', lead: 'D5:1 Eb5:1 D5:1 Bb4:1 -:1 D5:1 F5:2 | B4:2 D5:1 F5:3 -:2', sting: '14:2' },
  { c: 'C13', lead: 'E5:1 Eb5:1 E5:1 C5:1 -:1 Bb4:1 G4:2 | A4:1 Bb4:1 -:1 G4:1 E4:2 C4:2', sting: '0:1' },
];
export const SONG = {
  bpm: 104, swing: 0.64, intro: 2,
  /* Each bar: its chords, then who plays what in it. `sting` is where the brass stabs the chord. The first two bars are heard once. */
  bars: [
    { c: 'F Am7b5@4 Bb@8 Bo7@12', lead: 'F5:2 C5:2 Eb5:2 C5:2 | D5:2 F5:2 D5:1 F5:3', sting: '0:1 4:1 8:1 12:2', part: 'a' }, { c: 'C13', lead: 'E5:2 -:2 G4:1 Bb4:1 -:1 C5:1 | -:6 G4:1 Ab4:1', sting: '0:2 8:1 10:1', part: 'a', fill: 1 },
    ...VERSE.map((v) => ({ ...v, part: 'a' })), { c: 'F C7', lead: 'F4:2 -:1 C5:2 A4:1 F4:2 | -:6 G4:1 Ab4:1', sting: '8:1 11:2', part: 'a', fill: 1 },
    ...VERSE.map((v) => ({ ...v, part: 'b' })), { c: 'F6', lead: 'F4:2 -:2 F5:2 -:2 | C5:1 -:1 A4:1 -:1 F4:2 -:2', sting: '4:2', part: 'b', fill: 2 },
    /* The brass takes the tune. */
    { c: 'Bb Am7', brass: 'F5:6 D5:2 | E5:6 C5:2', part: 'c' }, { c: 'Gm7 C7@3 F@6', brass: 'D5:3 E5:1 -:2 F5:6 -:4', part: 'c' }, { c: 'Bb Am7', brass: 'F5:6 G5:2 | A5:6 G5:2', part: 'c' }, { c: 'Gm7 C7@3 F@6', brass: 'F5:3 G5:1 -:2 A5:6 -:4', part: 'c', fill: 1 },
    { c: 'Bb Bbm Am7 Abm7', brass: 'D5:2 F5:2 Db5:2 F5:2 | C5:2 E5:2 Eb5:2 B4:2', part: 'c' }, { c: 'Gm7 C7@3 F@6', brass: 'Bb4:3 D5:1 -:2 C5:6 -:4', part: 'c' }, { c: 'Bb Bbm Am7 Abm7', brass: 'F5:2 D5:2 F5:2 Db5:2 | E5:2 C5:2 Eb5:2 B4:2', part: 'c' }, { c: 'Gm7 C7@3 F@6', brass: 'D5:3 E5:1 -:2 F5:2 -:8', part: 'c', fill: 2 },
    /* The turnaround: electric piano over the clock. */
    { c: 'F7', keys: 'F5:1 A5:2 C6:1 -:4 | Eb6:1 C6:2 A5:1 -:4', part: 'd' }, { c: 'Bb7', keys: 'F5:1 Ab5:2 Bb5:1 -:4 | D6:1 Bb5:2 Ab5:1 -:4', part: 'd' }, { c: 'F7', keys: 'A5:1 C6:2 Eb6:1 -:4 | C6:1 A5:2 F5:1 -:4', part: 'd' }, { c: 'Bb7 C7@12', keys: 'Bb5:2 Bb5:2 Ab5:2 Ab5:2 | F5:2 F5:2 G5:4', part: 'd', fill: 1 },
    { c: 'F7', keys: 'F5:1 A5:2 C6:1 -:4 | Eb6:1 C6:2 A5:1 -:4', part: 'd' }, { c: 'Bb7', keys: 'F5:1 Ab5:2 Bb5:1 -:4 | D6:1 Bb5:2 Ab5:1 -:4', part: 'd' }, { c: 'F7', keys: 'A5:1 C6:2 Eb6:1 -:4 | C6:1 A5:2 F5:1 -:4', part: 'd' }, { c: 'Bb7 C7@12', keys: 'D6:2 Bb5:2 Ab5:2 F5:2 | Ab5:2 Bb5:2 -:4', lead: '-:14 G4:1 Ab4:1', sting: '8:1 10:1 12:1', part: 'd', fill: 2 },
  ],
};

/** The song's own notes, bar by bar: { who, step, long, note, loud }. Everything the band plays is worked out here, so it is the same every time. */
export function arrange(song = SONG) {
  const out = [], put = (bar, who, step, long, note, loud = 1) => out.push({ who, step: bar * 16 + step, long, note, loud });
  const near = (pc, low) => low + ((pc - low) % 12 + 12) % 12;
  /* Notes a half step apart are opened out: the lower goes up an octave. */
  const open = (notes) => { const n = [...notes].sort((x, y) => x - y); return n.map((x) => (n.includes(x + 1) ? x + 12 : x)); };
  song.bars.forEach((b, i) => {
const cs = chords(b.c), at = (step) => cs.findLast((c) => c.from <= step), after = chords((song.bars[i + 1] ?? song.bars[song.intro]).c)[0];
    if (b.lead) for (const n of line(b.lead).notes) {
      put(i, 'doo', n.at, n.long, n.note, n.long === 1 ? 0.9 : 1);
      /* It sings in two parts, the lower on the chord's note at least a third below; nearly as loud in the second verse. */
      { let h = n.note - 3; while (!at(n.at).tones.includes(h % 12)) h--; put(i, 'doo', n.at, n.long, h, b.part === 'b' ? 0.8 : 0.6); }
    }
    /* Stings: the chord, close and in the middle, top trumpet to trombone. */
    if (b.sting) for (const w of b.sting.split(' ')) { const [step, long] = w.split(':').map(Number), c = at(step), up = open((c.tones.length > 3 ? c.tones.filter((pc) => pc !== c.root) : c.tones).map((pc) => near(pc, 62))).sort((x, y) => y - x), loud = long > 2 ? 0.9 : 0.75; put(i, 'trumpet', step, long, up[0], loud); put(i, 'trumpet', step, long, up[1], loud * 0.75); put(i, 'horn', step, long, up[2], loud * 0.85); put(i, 'trombone', step, long, near(c.root, 48), loud * 0.8); }
    /* The bridge is the brass's: trumpet on top, the chord under it, and the trombone an octave down. */
    if (b.brass) for (const n of line(b.brass).notes) { let h = n.note - 3; while (!at(n.at).tones.includes(h % 12)) h--; put(i, 'trumpet', n.at, n.long, n.note, 1.3); put(i, 'trumpet', n.at, n.long, h, 0.75); put(i, 'trombone', n.at, n.long, n.note - 12, 1); }
    if (b.keys) for (const n of line(b.keys).notes) { put(i, 'piano', n.at, n.long + 1, n.note, 1.25); put(i, 'bell', n.at, n.long, n.note + 12, 0.45); }
    /* Electric piano: the chord off the beat, without its root where there are notes to spare. */
    for (const [step, long, loud] of b.part === 'd' ? [[4, 2, 0.6], [12, 2, 0.6]] : [[3, 1, 0.6], [6, 2, 0.85], [11, 1, 0.6], [14, 2, 0.85]]) { const c = at(step), t = c.tones.length > 3 ? c.tones.slice(1) : c.tones; for (const n of open(t.map((pc) => near(pc, 56)))) put(i, 'piano', step, long, n, loud); }
    /* Bass: root, a push into the fifth, and a half step into the next bar. */
    for (const c of cs) { const o = c.from, r = near(c.root, 31), f = near((c.root + (c.tones.includes((c.root + 7) % 12) || !c.tones.includes((c.root + 6) % 12) ? 7 : 6)) % 12, Math.max(29, r - 6)); put(i, 'bass', o, Math.min(2, c.long), r); if (c.long < 6) continue; put(i, 'bass', o + 3, 1, r, 0.75); if (c.long < 8) continue; put(i, 'bass', o + 6, 2, f, 0.9); if (c.long === 16) { put(i, 'bass', 8, 2, r); put(i, 'bass', 11, 1, f, 0.75); put(i, 'bass', 12, 2, near(c.tones[1], r), 0.85); } else if (c.long > 8) put(i, 'bass', o + 8, 1, r, 0.8); }
    { const last = out.findLastIndex((n) => n.who === 'bass' && n.step === i * 16 + 14); if (last >= 0) out.splice(last, 1); const r = near(after.root, 31); put(i, 'bass', 14, 2, r - 1 < 29 ? r + 1 : r - 1, 0.9); }
    /* Strings: a held pair under the second verse and the bridge. */
    if (b.part === 'b' || b.part === 'd') for (const c of cs) for (const pc of [c.tones[1], c.tones[2]]) put(i, 'strings', c.from, c.long, near(pc, 60), b.part === 'd' ? 0.8 : 0.55);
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
    if (i === 0 || i % 8 === song.intro) put(i, 'crash', 0, 16, 0, 0.8);
  });
  return { steps: song.bars.length * 16, intro: song.intro * 16, notes: out.sort((a, b) => a.step - b.step) };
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
