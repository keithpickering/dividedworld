/**
 * The short ad's text cards (docs/plans/2026-12-26-short-ad-script.md, Part 2): when each is up in the song's seconds, when each of its lines comes, and the
 * glass surface whose haze it stands on. A `|` in a line is where it breaks in the portrait film, which has room for two rows; elsewhere it is a space. One list: the stage draws a card from it (stage.tsx, `view=card:<n>`), `close.mjs` films it as `card<n>`, and
 * `cut.mjs` lays it on the song.
 */
export const CARDS = [
  { at: 0, to: 1.5, surface: 'rankings', lines: [[0, 'Remember|forums?']] },
  { at: 6, to: 9, surface: 'characters', lines: [[6, 'Play a|character...'], [7.5, '...or six']] },
  { at: 12, to: 13.5, surface: 'hud', lines: [[12, 'Perform|for Aura']] },
  { at: 19.5, to: 22.5, surface: 'react', lines: [[19.5, 'Earn from|Cheers...'], [21, '...or Boos']] },
  { at: 27, to: 28.5, surface: 'vending', lines: [[27, 'Get booster|packs']] },
  { at: 34.5, to: 36, surface: 'hand', lines: [[34.5, 'Boost|posts...']] },
  { at: 40.5, to: 42, surface: 'turn', lines: [[40.5, '...or bury|them']] },
  { at: 52.5, to: 54, surface: 'rankings', lines: [[52.5, 'The mods,'], [53.25, 'Inhuman']] },
  { at: 61.5, to: 63, surface: 'turn', lines: [[61.5, 'The drama,'], [62.25, 'Consequential']] },
  { at: 67.5, to: 69, surface: 'settlement', lines: [[67.5, 'Be the|Champion?'], [68.25, 'Or get|Banned?']] },
  { at: 73.5, to: 75, surface: 'characters', lines: [[73.5, 'The choice|is yours']] },
  { at: 76.5, to: 78, surface: 'hud', lines: [[76.5, 'Divided|we stand']] },
  /* The 40-second cut's own (cuts.mjs, which says when they come): two lines on one bar, where the long cut gives each a bar. */
  { id: 'cardSix', short: true, at: 0, to: 1.5, surface: 'characters', lines: [[0, 'Play a|character...'], [0.75, '...or six']] },
  { id: 'cardBoth', short: true, at: 0, to: 1.5, surface: 'hand', lines: [[0, 'Boost|posts...'], [0.75, '...or bury|them']] },
];
