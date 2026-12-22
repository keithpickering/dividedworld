/* A `.tsx` file though it holds no JSX: the instance's UI imports components, which `test:engine`'s plain node cannot load, so it runs here, under jsdom. */
/**
 * Acceptance, Task 4: Divided World hands the engine each raster art's two copies, on every card, the card back and both
 * packs (docs/plans/2026-12-19-art-copies-plan.md). Written from the spec alone. The copy fields are read through casts,
 * so the file compiles against a base without them.
 */
import { describe, expect, test } from 'vitest';
import { instanceUi } from './index.ts';

interface Copy { readonly src: string; readonly width: number }
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The copies are exactly two, 324 and 648 wide, named art-324.webp and art-648.webp in `folder` (e.g. `/cards/front-row/`). */
function expectCopies(set: unknown, folder: string, what: string) {
  expect(Array.isArray(set), `${what} has no list of copies`).toBe(true);
  const copies = [...(set as readonly Copy[])].sort((a, b) => a.width - b.width);
  expect(copies.map((c) => c.width), what).toEqual([324, 648]);
  expect(copies[0]!.src, what).toMatch(new RegExp(`${esc(folder)}art-324\\.webp(?:[?#].*)?$`));
  expect(copies[1]!.src, what).toMatch(new RegExp(`${esc(folder)}art-648\\.webp(?:[?#].*)?$`));
}

const isWebp = (src: string | undefined) => typeof src === 'string' && /\/art\.webp(?:[?#].*)?$/.test(src);

describe('Divided World\'s art carries its copies', () => {
  test('every card whose canvas is an art.webp has its two copies, from its own folder', () => {
    const raster = instanceUi.cards.filter((c) => isWebp(c.art.canvas));
    expect(raster.length).toBeGreaterThan(0);
    for (const card of raster) expectCopies((card.art as unknown as { canvasSet?: unknown }).canvasSet, `/cards/${card.key}/`, card.key);
  });

  test('the card back has its two copies, from card-back/', () => {
    const back = instanceUi.cardBack as unknown as { canvas?: string; canvasSet?: unknown };
    expect(isWebp(back.canvas)).toBe(true);
    expectCopies(back.canvasSet, '/card-back/', 'the card back');
  });

  test('the booster and starter packs each have a pictureSet of their two copies, from their own folder', () => {
    for (const key of ['booster', 'starter']) {
      const art = instanceUi.packs[key]!.art as unknown as { picture?: string; pictureSet?: unknown };
      expectCopies(art.pictureSet, `/packs/${key}/`, `the ${key} pack`);
    }
  });
});
