/**
 * What the player holds free to trade, read where the Trading Post's screens need it (the page's marks, the composer's tray, the Take dialog's picks): the rules' `Holdings` (a card a play keeps is never held to
 * trade; a gear is held less the copies a character wears; a sealed pack is one by one) and, for the tray, how many copies of each gear are worn. The cards are the player's own hand (`usePlayer`), which every post, take
 * and withdrawal reads again, so the gear and the packs are read again with it, and `loaded` is true once both have answered for the hand as it is now. A read that fails leaves `failed` set and the holdings empty: nothing is invented, and a screen says it could not look.
 */
import { useEffect, useMemo, useState } from 'react';
import { playOf } from '../../rules/cards.ts';
import type { Holdings } from '../../rules/trades.ts';
import { useKayfa } from '../context.tsx';
import type { SealedPack, WardrobeItem } from '../data/api.ts';
import { usePlayer } from '../player.tsx';

export interface Hand {
  readonly holdings: Holdings;
  /** Copies of each gear a character wears (the copies the holdings leave out), by key; absent for a gear with none worn. */
  readonly worn: Readonly<Record<string, number>>;
  /** The sealed packs, newest first, with the day each was bought. */
  readonly packs: readonly SealedPack[];
  /** Whether the gear and the packs have been read. */
  readonly loaded: boolean;
  readonly failed: boolean;
}

const EMPTY: Holdings = { cards: [], gear: [], packs: [] };

export function useHand(): Hand {
  const { api, instance } = useKayfa();
  const player = usePlayer();
  const signedIn = player.session.signedIn;
  const [gear, setGear] = useState<{ readonly of: unknown; readonly items: readonly WardrobeItem[] | null; readonly packs: readonly SealedPack[] } | null>(null);
  useEffect(() => {
    if (!signedIn) return undefined;
    let live = true;
    void Promise.resolve().then(() => Promise.all([api.wardrobe(), api.sealedPacks()])).then(
      ([a, packs]) => { if (live) setGear({ of: player.cards, items: a.ok ? a.value : null, packs }); },
      () => { if (live) setGear({ of: player.cards, items: null, packs: [] }); },
    );
    return () => { live = false; };
  }, [api, signedIn, player.cards]);

  return useMemo<Hand>(() => {
    if (!signedIn) return { holdings: EMPTY, worn: {}, packs: [], loaded: false, failed: false };
    const read = gear !== null && gear.of === player.cards;
    const sealed = gear?.packs ?? [];
    const worn: Record<string, number> = {};
    for (const g of gear?.items ?? []) if (g.wornBy.length > 0) worn[g.gear] = g.wornBy.length;
    return {
      holdings: {
        cards: player.cards.flatMap((h) => {
          const rules = instance.cards.find((c) => c.key === h.card);
          const play = rules === undefined ? 'keep' : playOf(rules);
          return rules !== undefined && play !== 'keep' && h.held > 0 ? [{ card: h.card, alignment: rules.alignment, play, rarity: rules.rarity, count: h.held }] : [];
        }),
        gear: (gear?.items ?? []).flatMap((g) => {
          const rules = instance.gear.find((x) => x.key === g.gear);
          const free = g.held - g.wornBy.length;
          return rules !== undefined && free > 0 ? [{ gear: g.gear, rarity: rules.rarity, count: free }] : [];
        }),
        packs: sealed.map((p) => ({ id: p.pack, kind: p.kind, boughtAt: p.at })),
      },
      worn,
      packs: sealed,
      loaded: read,
      failed: read && gear?.items === null,
    };
  }, [signedIn, gear, player.cards, instance]);
}
