/**
 * The Cards page's price line for one card (docs/plans/2026-12-17-card-browser-design.md, section 3.5): what the machine says of it now
 * and, where it is not to be had there, the packs that can draw it. The caller reads the machine (`useMachine`) and the packs
 * (`packsHolding`, then `packNames`), so this is a plain function of them.
 */
import { orbs, priceWords, saleOf, type CardFace } from './faces.ts';
import type { Slot } from '../data/api.ts';

export interface PriceLook { readonly slots: readonly Slot[] | null; readonly status: 'loading' | 'ready' | 'failed' }

/** The names of packs by their keys: the pack's own name, else the key. */
export const packNames = (keys: readonly string[], packs: Readonly<Record<string, { readonly name: string }>>): readonly string[] => keys.map((k) => packs[k]?.name ?? k);

/** "the Booster", "the Starter Pack or the Booster", "the A, the B or the C". */
const theseOf = (names: readonly string[]): string => {
  const the = names.map((n) => `the ${n}`);
  return the.length < 2 ? the.join('') : `${the.slice(0, -1).join(', ')} or ${the[the.length - 1]!}`;
};

export function CardPrice({ face, look, inPrint, packs }: { readonly face: CardFace; readonly look: PriceLook; readonly inPrint: boolean; readonly packs: readonly string[] }) {
  if (!inPrint) return <>Out of print</>;
  const sale = saleOf(look.slots, face.key);
  if (sale) {
    return (
      <>
        {orbs(sale.price)} to buy
        {face.extra > 0 && <span className="kb-vending-about-extra"> · more to play on a long post</span>}
      </>
    );
  }
  const words = priceWords(look, face.key, face.extra);
  if (look.status !== 'ready' || packs.length === 0) return <>{words}</>;
  return <>{words} · in {theseOf(packs)}</>;
}
