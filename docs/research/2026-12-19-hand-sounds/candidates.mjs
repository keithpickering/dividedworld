/*
 * The candidate sounds of a card being armed, as lines for the glass set's script (instances/divided-world/ui/sounds/glass/make.mjs): build.mjs sets
 * them into a scratch copy of that script just before its mix, so each is rendered by the set's own voices, room, compressor and one constant, at the
 * level it would have as a file of the set. `add`, `hz` (semitones above D4), `biquad`, `envelope`, `RATE` and `TAU` are the script's own.
 */
/** The play landing's struck steel (sounds/landing/make.mjs), which the glass set has no voice for: salty's and pepperoni's roots are steel there. */
const STEEL = [[1, 1], [2.76, 0.6], [5.4, 0.42], [8.93, 0.28], [13.34, 0.16], [18.64, 0.1]];
const tri = (p) => 2 * Math.abs(2 * (p - Math.floor(p + 0.5))) - 1;
const steel = (s, at, root, dur, peak, bright = 1) => {
  const x = new Float64Array(Math.ceil((dur + 0.1) * RATE));
  STEEL.forEach(([ratio, level], i) => {
    const f = root * ratio * (1 + (i % 2 ? 0.004 : -0.003));
    if (f >= RATE / 2) return;
    const d = dur / (1 + i * 0.55), p = peak * level * (i > 2 ? bright : 1);
    for (let k = 0; k < x.length && k / RATE < d; k++) x[k] += (i < 2 ? tri(f * (k / RATE)) : Math.sin(TAU * f * (k / RATE))) * envelope(k / RATE, 0, p, d, 0.004);
  });
  const thud = biquad(s.noise(0.12), 'lowpass', () => 900, 1);
  for (let k = 0; k < thud.length; k++) x[k] += thud[k] * envelope(k / RATE, 0, peak * 1.2, 0.08, 0.002);
  s.put(at, x);
};
/** A note that swells in, for C: a pure sine with its octave, no strike. */
const swell = (s, at, f, dur, peak, attack) => { s.sine(at, () => f, peak, dur, attack, dur + 0.05); s.sine(at, () => f * 2, peak * 0.3, dur * 0.7, attack, dur + 0.05); };

/* A. The chord's opening: a latch's click and the few notes that name the flavor's own chord, quick and cut short, so the play's landing is the rest of it. */
add('cand-a-sweet', (s) => { s.click(0, 3000, 5, 0.2, 0.02); [0, 7, 11].forEach((n, i) => s.ping(i * 0.05, hz(n + 12), 0.3, 0.12 * [0.8, 0.8, 1.05][i], 1.2)); });
add('cand-a-salty', (s) => { s.click(0, 1800, 5, 0.24, 0.025); steel(s, 0, hz(-12), 0.45, 0.11); steel(s, 0.06, hz(6), 0.4, 0.1, 1.1); });
add('cand-a-pepperoni', (s) => { s.click(0, 2400, 5, 0.22, 0.02); steel(s, 0, hz(0), 0.35, 0.07); s.ping(0.045, hz(17), 0.3, 0.1, 1.2); s.ping(0.1, hz(22), 0.32, 0.12, 1.2); });

/* B. Cocked: the latch's two clicks and a small thump, then the flavor's chord struck all at once and left to ring. The most like arming something. */
const cock = (s, body) => { s.click(0, 2600, 6, 0.24, 0.02); s.click(0.06, 1700, 6, 0.28, 0.025); s.thump(0.06, 150, 62, 0.14, 0.2 * body); };
add('cand-b-sweet', (s) => { cock(s, 0.6); for (const n of [12, 16, 19, 23]) s.ping(0.06, hz(n), 0.6, 0.06, 1.1); });
add('cand-b-salty', (s) => { cock(s, 1.3); steel(s, 0.06, hz(-12), 0.6, 0.07); for (const n of [4, 6, 10]) steel(s, 0.06, hz(n), 0.5, 0.04); });
add('cand-b-pepperoni', (s) => { cock(s, 0.9); steel(s, 0.06, hz(0), 0.5, 0.06); for (const n of [17, 19, 22]) s.ping(0.06, hz(n), 0.55, 0.06, 1.1); });

/* C. A charge: the flavor's throw air (the landing's own sweep, shorter), and two of its notes swelling in under it without a strike. The softest. */
add('cand-c-sweet', (s) => { s.air(0, 1400, 5200, 0.26, 0.07, 1.6, 0.7); swell(s, 0.04, hz(12), 0.5, 0.045, 0.14); swell(s, 0.1, hz(23), 0.5, 0.045, 0.14); });
add('cand-c-salty', (s) => { s.air(0, 3200, 500, 0.26, 0.08, 1.6, 0.7); swell(s, 0.04, hz(-12), 0.5, 0.09, 0.14); swell(s, 0.1, hz(6), 0.5, 0.05, 0.14); });
add('cand-c-pepperoni', (s) => { s.air(0, 700, 4200, 0.26, 0.075, 1.6, 0.7); swell(s, 0.04, hz(5), 0.5, 0.05, 0.14); swell(s, 0.1, hz(10), 0.5, 0.05, 0.14); });
