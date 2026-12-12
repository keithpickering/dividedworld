/**
 * What the Trading Post calls things, and how it draws them: every name is the instance's own (a card's, a gear's, a pack kind's), said as the log says them (`tradeWords`), and every picture is a face the
 * hand, the wardrobe and the machine already draw, at a thumbnail's size. A picture is decoration (hidden from a screen reader): the words beside it are what is read.
 */
import { useMemo, type CSSProperties } from 'react';
import { withheld, playOf } from '../../rules/cards.ts';
import { isFixed } from '../../rules/packs.ts';
import type { Catalog, Named } from '../../rules/trades.ts';
import { cardNameOf } from '../../rules/card-names.ts';
import { Postcard } from '../cards/Postcard.tsx';
import { faceOf, unknownFace } from '../cards/faces.ts';
import { useKayfa } from '../context.tsx';
import { PackArt } from '../vending/PackArt.tsx';
import { monthWords, tradeWords } from '../log/lines.ts';
import type { SealedPack } from '../data/api.ts';
import { shortDate } from '../postbit/dates.ts';

export interface TradeNames {
  readonly card: (key: string) => string;
  readonly gear: (key: string) => string;
  readonly pack: (kind: string) => string;
  /** Says what an offer gives, or what a taker gave: "12 Whoops! and Starter Pack (Nov 2026)". */
  readonly shown: ReturnType<typeof tradeWords>['items'];
  /** Says what an offer asks: "2 Whoops! and any 3 Sweet cards". */
  readonly wanted: ReturnType<typeof tradeWords>['wanted'];
  /** What a group want asks for without its count ("Sweet cards"), or null for an exact line. */
  readonly group: ReturnType<typeof tradeWords>['group'];
  /** What the rules' checks are given: the instance's keys, and the names they say a refusal with. Cards that cannot be asked for (one the instance withholds, a kept one) are not in it. */
  readonly catalog: Required<Pick<Catalog, 'cards' | 'gear' | 'packKinds' | 'name'>>;
}

export function useTradeNames(): TradeNames {
  const { instance, ui } = useKayfa();
  return useMemo<TradeNames>(() => {
    const card = (key: string): string => cardNameOf(instance, key) ?? 'A card';
    const gear = (key: string): string => instance.gear.find((g) => g.key === key)?.name ?? 'A piece of gear';
    const pack = (kind: string): string => ui.packs[kind]?.name ?? 'Sealed pack';
    const { items, wanted, group } = tradeWords({ instance, ui });
    const name = (item: Named): string => (item.item === 'card' ? card(item.card) : item.item === 'gear' ? gear(item.gear) : 'pack' in item ? 'Sealed pack' : pack(item.kind));
    return {
      card, gear, pack, shown: items, wanted, group,
      catalog: {
        cards: instance.cards.filter((c) => !withheld(c, instance.settings) && playOf(c) !== 'keep').map((c) => c.key),
        gear: instance.gear.map((g) => g.key),
        packKinds: instance.packs.map((p) => p.key),
        name,
      },
    };
  }, [instance, ui]);
}

/** What a line's picture is: an item, or a group (which has none of its own, and is drawn as a dashed card with ANY on it, in the group's alignment where it names one). */
export type Art =
  | { readonly kind: 'card' | 'gear' | 'pack'; readonly key: string }
  | { readonly kind: 'group'; readonly alignment?: string };

/** The widths a picture is drawn at, in px (a card's slot is 86): a dialog's line, a rail's row, a list row's face, and a dialog's tile or offer face. */
export const ART_WIDTH = { line: 28, rail: 34, row: 52, tile: 64 } as const;

/** An item's picture at `width` px, a card's own face and a gear's or a pack's own art; decoration, so it is hidden from a screen reader and the words beside it are the line. */
export function ItemArt({ of, width = ART_WIDTH.line }: { readonly of: Art; readonly width?: number }) {
  const { instance, ui } = useKayfa();
  const key = of.kind === 'group' ? '' : of.key;
  const face = useMemo(() => {
    if (of.kind !== 'card') return null;
    const rules = instance.cards.find((c) => c.key === key);
    return rules === undefined ? unknownFace(key, ui.cardBack) : faceOf(rules, ui.cards.find((u) => u.key === key), instance.settings, ui.copy.cardKinds);
  }, [of.kind, key, instance, ui]);
  const size = { '--kb-trade-art-w': `${width}px` } as CSSProperties;
  if (of.kind === 'card' && face !== null) return <Postcard face={face} size="slot" className="kb-trade-art" style={{ '--kb-pc-w': `${width}px` } as CSSProperties} />;
  if (of.kind === 'gear') {
    const art = ui.gear[key];
    const src = art?.views[art.default]?.art;
    return <span className="kb-trade-art kb-trade-art-gear" aria-hidden="true" data-kb-art style={size}>{src ? <img src={src} alt="" loading="lazy" decoding="async" draggable={false} /> : null}</span>;
  }
  if (of.kind === 'pack') {
    const rules = instance.packs.find((p) => p.key === key);
    const count = rules === undefined ? 0 : isFixed(rules) ? rules.contents.length : rules.pulls.length;
    return <PackArt name={ui.packs[key]?.name ?? 'Sealed pack'} count={count} art={ui.packs[key]?.art} width={width} className="kb-trade-art kb-trade-art-pack" />;
  }
  return <span className="kb-trade-art kb-trade-art-group" aria-hidden="true" data-kb-art data-kb-align={of.kind === 'group' ? of.alignment : undefined} style={size}>ANY</span>;
}

/**
 * What each of the player's own sealed packs is called where they pick among them: the kind and the day it was bought ("Starter Pack, bought Nov 5"), and "(2 of 3)" where several of one kind came on one day. The ids are the key.
 * A pack the player bought is theirs, so its day is no one else's fact. A pack they received by trade is named by the month it was bought and as from a trade ("Starter Pack (Mar 2026), from a trade"): its day and
 * its buyer are the buyer's (0486), and it was never bought by this player.
 */
export function packLabels(packs: readonly SealedPack[], kindName: (kind: string) => string): ReadonlyMap<string, string> {
  const base = packs.map((p) => (p.traded ? `${kindName(p.kind)} (${monthWords(monthOf(p.at))}), from a trade` : `${kindName(p.kind)}, bought ${shortDate(p.at)}`));
  const out = new Map<string, string>();
  packs.forEach((p, i) => {
    const same = base.flatMap((b, j) => (b === base[i] ? [j] : []));
    out.set(p.pack, same.length > 1 ? `${base[i]} (${same.indexOf(i) + 1} of ${same.length})` : base[i]!);
  });
  return out;
}

/** `YYYY-MM` in UTC from an instant, as the offers' months are; the text as it came where it is not one. */
const monthOf = (at: string): string => { const t = Date.parse(at); return Number.isNaN(t) ? at : new Date(t).toISOString().slice(0, 7); };

/** The mark between what an offer gives and what it asks (a list row, a rail row, the Take dialog): two arrows, decoration. Its size is the place's (trading.css). */
export function SwapMark() {
  return (
    <svg className="kb-trade-swap" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8h15M15 4l4 4-4 4" />
      <path d="M20 16H5M9 12l-4 4 4 4" />
    </svg>
  );
}
