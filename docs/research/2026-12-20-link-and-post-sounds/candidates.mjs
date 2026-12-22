/*
 * The candidate glass link taps, as lines for the glass set's script (instances/divided-world/ui/sounds/glass/make.mjs): build.mjs sets them
 * into a scratch copy of that script just before its mix, so each is rendered by the set's own voices, room, compressor and one constant,
 * at the level it would have as a file of the set. `s` is a scene; `add` and `S` are the script's own. The quiet button (`quiet.wav`, a
 * click at 1900 Hz, Q 5, 0.16, 25 ms) is the committed file and is not rendered here.
 */

/* B. Tap: a fingertip on the pane. Higher, narrower and shorter than the quiet button's click, and quieter, so a link sits under a button. */
add('cand-link-b', (s) => s.click(0, 4200, 9, 0.11, 0.012));

/* C. Tap and glint: B a little lower, with the faintest high B (B6) of the set's pentatonic over it, so the link is heard as glass and not as a key. */
add('cand-link-c', (s) => { s.click(0, 3600, 8, 0.1, 0.014); s.ping(0, S[9], 0.05, 0.015); });

/* D. Tap-tap: two fingertip taps 30 ms apart, the second lower and softer, the glass's answer to the board's knock-knock. */
add('cand-link-d', (s) => { s.click(0, 3800, 8, 0.11, 0.012); s.click(0.03, 3000, 8, 0.06, 0.012); });

/* E. Chit: lower and a touch longer than B, nearer a modern trackpad's click than a fingertip. */
add('cand-link-e', (s) => s.click(0, 2800, 7, 0.12, 0.016));
