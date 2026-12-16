/*
 * The candidate pane sounds, as lines for the glass set's script (instances/divided-world/ui/sounds/glass/make.mjs): build.mjs sets them
 * into a scratch copy of that script just before its mix, so each is rendered by the set's own voices, room, compressor and one constant,
 * at the level it would have as a file of the set. `s` is a scene; `add`, `BAND_ROOM`, `S` and `D4` are the script's own.
 */
/** The menu's sub, small: a sine falling from `f0` to `f1` over 60% of `dur`, with an attack of its own (the set's `thump` is this at 3 ms). */
const drop = (s, at, f0, f1, dur, peak, attack) => s.sine(at, (t) => f0 * (f1 / f0) ** (Math.min(t, dur * 0.6) / (dur * 0.6)), peak, dur, attack, dur + 0.05);
/** The band's room at a lower send, so a pane stands in the menu's space without the menu's size. */
const SMALL_ROOM = { delays: BAND_ROOM.delays, feed: 0.55 };

/* A. Small landing: the menu's opening at about a third of its size. The sub starts higher, stops higher and is over in 0.4 s; the air is shorter and quieter. */
add('cand-a-open', (s) => { s.air(0, 300, 2400, 0.3, 0.07, 1.2, 0.5); drop(s, 0, 130, 50, 0.4, 0.2, 0.004); }, SMALL_ROOM);
add('cand-a-close', (s) => { s.air(0, 2400, 300, 0.26, 0.07, 1.2); drop(s, 0.06, 90, 45, 0.3, 0.12, 0.004); }, SMALL_ROOM);

/* B. Soft landing: as A, but the sub swells in over 60 ms and never strikes, so nothing in it lands. */
add('cand-b-open', (s) => { s.air(0, 400, 2000, 0.34, 0.08, 1.2, 0.5); drop(s, 0, 110, 48, 0.45, 0.18, 0.06); }, SMALL_ROOM);
add('cand-b-close', (s) => { s.air(0, 2000, 400, 0.3, 0.06, 1.2); drop(s, 0.04, 80, 44, 0.32, 0.1, 0.06); }, SMALL_ROOM);

/* C. The dialog's air, the menu's landing: the dialog's own pane through the air, and where it stops, a soft sub in place of the thump, the latch and the low D. */
add('cand-c-open', (s) => { s.air(0, 140, 620, 0.26, 0.2, 0.6, 0.78); s.air(0, 900, 4200, 0.26, 0.07, 2.2, 0.78); drop(s, 0.2, 110, 44, 0.45, 0.2, 0.02); }, SMALL_ROOM);
add('cand-c-close', (s) => { s.air(0.03, 620, 140, 0.24, 0.16, 0.6, 0.18); s.air(0.03, 4200, 900, 0.24, 0.056, 2.2, 0.18); }, SMALL_ROOM);

/* D. Soft landing with a glint: B, and one faint high D of the set's glass as the pane comes to rest, so it is still heard as glass. */
add('cand-d-open', (s) => { s.air(0, 400, 2000, 0.34, 0.08, 1.2, 0.5); drop(s, 0, 110, 48, 0.45, 0.18, 0.06); s.ping(0.2, S[0], 0.5, 0.03, 0.6); }, SMALL_ROOM);
add('cand-d-close', (s) => { s.air(0, 2000, 400, 0.3, 0.06, 1.2); drop(s, 0.04, 80, 44, 0.32, 0.1, 0.06); s.ping(0, D4, 0.3, 0.025, 0.6); }, SMALL_ROOM);
