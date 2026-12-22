/**
 * The end card (docs/plans/2026-12-21-effects-deck-plan.md, Task 15): the stage's `view=end`, held 4 s while the haze moves behind the title and
 * its fact strip. Nothing is pointed at or pressed. The sheet's entry names no look, so it is the stage's default: the house theme.
 */
export const stage = { view: 'end' };
/** The sheet names no post for this take: it films the stage's own thread (tools/deck/segments.test.mjs). */
export const posts = [];

const FRAMES = `[...document.querySelectorAll('canvas.kb-smoke-motion-canvas')].map((c) => c.getAttribute('data-kb-motion-frame'))`;

export async function take(deck) {
  const { cam } = deck;
  const F = deck.fps;
  await deck.start();
  const seen = [];
  const haze = async (label) => {
    const f = await cam.evaluate(FRAMES);
    deck.assert(`the haze's loop is ready at ${label} (frames ${f.join(', ') || 'none'})`, f.length > 0 && f.every((v) => v !== null && Number.isFinite(Number(v))));
    seen.push(Number(f[0]));
  };
  await deck.frame();
  await deck.check('the title and its fact strip are on the page', `(() => { const t = document.querySelector('.kb-deck-end')?.textContent ?? ''; return t.includes('Divided World') && t.includes('dw.gripe'); })()`);
  await haze('0 s');
  deck.still('0 s: the title over the haze');
  await deck.run(2 - 1 / F);
  await haze('2 s');
  deck.still('2 s: the haze has moved');
  await deck.run(2);
  await haze('4 s');
  deck.still('4 s: the end');
  deck.assert(`the haze is at three different frames at 0 s, 2 s and 4 s (${seen.join(', ')})`, new Set(seen).size === 3);
  deck.note.haze = { frames: seen, fps: F };
}
