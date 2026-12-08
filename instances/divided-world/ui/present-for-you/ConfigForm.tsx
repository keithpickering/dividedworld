/**
 * Present For You's settings in the play form (docs/plans/2026-11-28-gear-in-the-giftbox-design.md, sections 1, 4 and 5; the wrap form's grid, 2026-11-29): what a present can hold, as two tabs,
 * "Your hand (n)" and "Your wardrobe (n)", one list at a time. Each list is a grid of tiles, a small card face or a gear's default view over its name, and every tile is one native radio of one set (the
 * hand's and the wardrobe's together, since a box holds one thing). The hand lists the cards the engine's `giftChoices` say a present can hold (so no one picks a card only to be refused, #1263); the wardrobe,
 * each piece of gear with a copy free. One detail row under the grid speaks for the chosen item: a card that can go both ways asks which (play it on the post when the box is opened, or give it to the
 * author), a card that can only be given says so, and a gear says how many copies are free. A tab of more than `FILTER_AT` items has a filter by name over its grid, and its grid scrolls in a box of its own.
 *
 * The keyboard: the tabs are the WAI-ARIA tabs pattern (the arrow keys, Home and End move between them and open the one reached; only the open tab is a Tab stop). In the grid, the arrow keys move the choice
 * from tile to tile (left and right along the order, up and down by a row of the grid as it is drawn), Home and End to the first and last, and only the chosen tile (or the first, before any is chosen) is a
 * Tab stop, so Tab goes on to the detail row. A choice stays when the tab changes: the box holds what was chosen, its row stays under the grid, and its tile is checked on the way back.
 *
 * The choice goes to the play form through `wrap.onGift`, apart from the box's own configuration; a card that goes both ways is sent once its way is chosen. A card to spring then shows its own form for this post.
 * Said before anything is paid (#1274): a sprung Move is paid for now, with the box, and that Aura is not given back for a box left unopened, ended, or whose Move cannot land; a card that writes is
 * paid for its words now too. A card or a piece of gear that is given costs nothing but the box, and goes back to the giver if an admin ends the box first. The play form's cost row carries the prices.
 * While the wardrobe is being read, or when the read failed, the form says so, its tab has no count and does not open (a read that did not answer says nothing of what is free); the way out of a failed
 * read is to open the form again.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { giftChoices, type Gift } from '../../../../engine/rules/cards.ts';
import { faceOf, withCardEconomy } from '../../../../engine/ui/cards/faces.ts';
import { Postcard } from '../../../../engine/ui/cards/Postcard.tsx';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { ConfigFormProps } from '../../../../engine/ui/cards/types.ts';
import { presentForYou } from '../../cards/present-for-you.ts';
import { DEFAULT_WRAP, PAPERS, RIBBONS, type Wrap } from '../../cards/present-wrapping.ts';
import { Box } from './Box.tsx';
import './present.css';

export const LEAD = "Choose what to wrap: a Move to play on the post when it's opened, a card to give, or a piece of gear. Only the post's author can open it. Until then no other player sees what's inside; once it's opened, everyone can.";
export const NONE = "You hold nothing a present can hold.";
export const WORN = "Gear your masks wear can't be wrapped: take it off on the dress-up page first.";
export const READING = 'Reading your wardrobe…';
export const FAILED = "Your wardrobe couldn't be read. Close this and open it again to try again.";
export const WHAT = 'What to wrap';
export const WRAPPING = 'Wrapping';
export const PAPER = 'Paper';
export const RIBBON = 'Ribbon';
export const handTab = (n: number): string => `Your hand (${n})`;
/** The wardrobe's tab: its count once the wardrobe is read, none while it is read or after the read failed. */
export const wardrobeTab = (n: number | null): string => (n === null ? 'Your wardrobe' : `Your wardrobe (${n})`);
export const FIND = 'Find by name';
export const noMatch = (q: string): string => `Nothing here matches “${q}”.`;
/** A tab holding more than this many items has a filter by name. */
export const FILTER_AT = 20;
export const PLAY_IT = 'Play it on the post';
export const giveIt = (author: string): string => `Give it to ${author}`;
export const givenTo = (author: string): string => `Given to ${author}`;
export const freeWords = (n: number): string => `${n} free`;
export const paidWords = (name: string): string => `${name} is paid for now, with the box. That Aura is not refunded if the box is never opened or an admin ends it. If it is opened and the card can't land, the card comes back and its price is refunded; the box's price is not.`;
export const writesWords = (name: string): string => `${name} writes words when it lands, and you pay for those words now too.`;
export const givenWords = (name: string, author: string): string => `${name} leaves your hand now and goes to ${author} when they open the box. If an admin ends the box first, it comes back to you.`;
export const gearWords = (name: string, author: string): string => `${name} leaves your wardrobe now and goes to ${author} when they open the box. If an admin ends the box first, it comes back to you.`;

type Tab = 'hand' | 'wardrobe';
/** One tile: a card (with the ways it can go) or a gear (with its free copies). `key` is unique across both tabs. */
type Item =
  | { readonly key: string; readonly tab: 'hand'; readonly name: string; readonly card: CardRulesOf; readonly spring: boolean; readonly give: boolean }
  | { readonly key: string; readonly tab: 'wardrobe'; readonly name: string; readonly gear: string; readonly free: number; readonly art: string | undefined };
type CardRulesOf = ReturnType<typeof giftChoices>[number]['card'];

const keyOf = (gift: Gift | null): string | null => (gift === null ? null : gift.kind === 'card' ? `card:${gift.card}` : `gear:${gift.gear}`);

const pick = (list: readonly Wrap[], key: unknown): Wrap | undefined => list.find((w) => w.key === key);

/**
 * The wrapping row (design 2026-12-05-present-renders, section 2): the box's paper and ribbon, kept in the box's `config`. The giver's form opens with a random pair already chosen (`random` is
 * the draw, the context's chance unless a test gives one), sent once on mount so the box is never played unwrapped; a config that already holds both is left as it is. Each group is a fieldset of native
 * radios (the arrow keys move within it), over tiles filled with the color.
 */
export function ConfigForm({ post, id, wrap, castable, gimmicks, config, onChange, random }: ConfigFormProps & { readonly random?: () => number }) {
  const { api, instance, settings, ui, chance } = useKayfa();
  const [author, setAuthor] = useState('the author');
  const [tab, setTab] = useState<Tab>(wrap?.gift?.kind === 'gear' ? 'wardrobe' : 'hand');
  /* A card that goes both ways, chosen before its way: nothing is sent until the way is. */
  const [pending, setPending] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const grid = useRef<HTMLDivElement>(null);
  const character = post.character;
  const wrapped = wrap !== undefined;
  const paper = pick(PAPERS, config?.paper);
  const ribbon = pick(RIBBONS, config?.ribbon);
  const latest = useRef({ config, onChange, random: random ?? chance.random });
  latest.current = { config, onChange, random: random ?? chance.random };
  /* Sent once per mount, so a second run of the effect (React's development double run) never draws a second wrapping before the first reaches the parent. */
  const sent = useRef(false);
  useEffect(() => {
    if (!wrapped || sent.current) return;
    const { config: now, onChange: send, random: draw } = latest.current;
    const have = pick(PAPERS, now?.paper);
    const tied = pick(RIBBONS, now?.ribbon);
    if (have && tied) return;
    sent.current = true;
    const from = (list: readonly Wrap[]) => list[Math.min(list.length - 1, Math.floor(draw() * list.length))]!;
    send({ ...now, paper: (have ?? from(PAPERS)).key, ribbon: (tied ?? from(RIBBONS)).key });
  }, [wrapped]);
  useEffect(() => {
    if (!character) return;
    let live = true;
    void api.characters([character]).then((found) => { if (live && found[0]) setAuthor(found[0].name); }, () => {});
    return () => { live = false; };
  }, [api, character]);
  if (!wrap) return null;
  const wardrobe = wrap.wardrobe;
  const read = typeof wardrobe !== 'string';
  const cards: readonly Item[] = giftChoices(presentForYou, wrap.hand, instance.settings).map((c) => ({ key: `card:${c.card.key}`, tab: 'hand', name: c.card.name, card: c.card, spring: c.spring, give: c.give }));
  const gear: readonly Item[] = read
    ? wardrobe.flatMap((w) => {
      const rules = instance.gear.find((g) => g.key === w.gear);
      if (!rules) return [];
      const shipped = ui.gear[rules.key];
      return [{ key: `gear:${rules.key}`, tab: 'wardrobe' as const, name: rules.name, gear: rules.key, free: w.free, art: shipped?.views[shipped.default]?.art }];
    })
    : [];
  const nothing = cards.length === 0 && gear.length === 0 && read;
  const gift = wrap.gift;
  const selected = keyOf(gift) ?? (pending === null ? null : `card:${pending}`);
  const chosenItem = selected === null ? undefined : [...cards, ...gear].find((i) => i.key === selected);
  /* The tab drawn: the one chosen, unless it holds nothing and the other does. */
  const open: Tab = tab === 'hand' && cards.length === 0 && gear.length > 0 ? 'wardrobe' : tab === 'wardrobe' && gear.length === 0 && cards.length > 0 ? 'hand' : tab;
  const listed = open === 'hand' ? cards : gear;
  const many = listed.length > FILTER_AT;
  const needle = many ? query.trim().toLocaleLowerCase() : '';
  const shown = needle === '' ? listed : listed.filter((i) => i.name.toLocaleLowerCase().includes(needle));

  const choose = (item: Item) => {
    if (item.tab === 'wardrobe') { setPending(null); wrap.onGift({ kind: 'gear', gear: item.gear }); return; }
    const card = item.card.key;
    if (item.spring && item.give) {
      setPending(card);
      if (gift !== null && !(gift.kind === 'card' && gift.card === card)) wrap.onGift(null);
      return;
    }
    setPending(null);
    wrap.onGift({ kind: 'card', card, config: {}, how: item.give ? 'give' : 'spring' });
  };
  const way = (card: string, how: 'spring' | 'give') => wrap.onGift({ kind: 'card', card, config: {}, how });

  const tabs: readonly { readonly key: Tab; readonly label: string; readonly count: number; readonly off: boolean }[] = [
    { key: 'hand', label: handTab(cards.length), count: cards.length, off: cards.length === 0 },
    { key: 'wardrobe', label: wardrobeTab(read ? gear.length : null), count: gear.length, off: gear.length === 0 },
  ];
  const tabId = (t: Tab) => `${id}-tab-${t}`;
  const openTab = (t: Tab) => { setTab(t); setQuery(''); };
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const live = tabs.filter((t) => !t.off);
    const at = live.findIndex((t) => t.key === open);
    const next = e.key === 'ArrowRight' ? live[(at + 1) % live.length] : e.key === 'ArrowLeft' ? live[(at - 1 + live.length) % live.length] : e.key === 'Home' ? live[0] : e.key === 'End' ? live.at(-1) : undefined;
    if (next === undefined) return;
    e.preventDefault();
    openTab(next.key);
    document.getElementById(tabId(next.key))?.focus();
  };

  /* The grid's own arrow keys: along the order for left and right, by a drawn row for up and down (one row, or a page with no layout, moves along the order), Home and End to the ends. */
  const onTileKey = (e: KeyboardEvent<HTMLInputElement>, at: number) => {
    const inputs = [...(grid.current?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? [])];
    const tops = inputs.map((i) => (i.closest('label') as HTMLElement | null)?.offsetTop ?? 0);
    const across = Math.max(1, tops.filter((t) => t === tops[0]).length);
    const rows = across < inputs.length;
    const last = shown.length - 1;
    const to = e.key === 'ArrowRight' || (e.key === 'ArrowDown' && !rows) ? (at === last ? 0 : at + 1)
      : e.key === 'ArrowLeft' || (e.key === 'ArrowUp' && !rows) ? (at === 0 ? last : at - 1)
      : e.key === 'ArrowDown' ? Math.min(last, at + across)
      : e.key === 'ArrowUp' ? Math.max(0, at - across)
      : e.key === 'Home' ? 0 : e.key === 'End' ? last : null;
    if (to === null) return;
    e.preventDefault();
    const item = shown[to];
    if (item === undefined) return;
    if (item.key !== selected) choose(item);
    inputs[to]?.focus();
  };
  const stop = shown.some((i) => i.key === selected) ? selected : shown[0]?.key;

  const tile = (item: Item, at: number) => {
    const name = `${id}-tile-${item.key}-name`;
    const free = `${id}-tile-${item.key}-free`;
    return (
      <label key={item.key} className="dw-present-tile" data-kb-chosen={item.key === selected ? '' : undefined}>
        <input
          type="radio"
          className="kb-visually-hidden"
          name={`${id}-gift`}
          checked={item.key === selected}
          tabIndex={item.key === stop ? 0 : -1}
          onChange={() => choose(item)}
          onKeyDown={(e) => onTileKey(e, at)}
          aria-labelledby={name}
          {...(item.tab === 'wardrobe' ? { 'aria-describedby': free } : {})}
        />
        <span className="dw-present-tile-art" aria-hidden="true">
          {item.tab === 'hand'
            ? <Postcard face={faceOf(item.card, ui.cards.find((u) => u.key === item.card.key), withCardEconomy(instance.settings, settings.cardEconomy), ui.copy.cardKinds)} size="slot" />
            : item.art !== undefined && <img src={item.art} alt="" draggable={false} />}
        </span>
        <span id={name} className="dw-present-tile-name">{item.name}</span>
        {item.tab === 'wardrobe' && <span id={free} className="dw-present-tile-free">{freeWords(item.free)}</span>}
      </label>
    );
  };

  const option = (checked: boolean, label: string, onChange: () => void) => (
    <label className="kb-choice-option dw-present-way">
      <input type="radio" name={`${id}-how`} checked={checked} onChange={onChange} />
      <span>{label}</span>
    </label>
  );
  const detail = (item: Item) => (
    <div className="dw-present-detail">
      {item.tab === 'hand' && item.spring && item.give
        ? (
          <div role="group" aria-label={item.name} className="dw-present-ways">
            <span className="dw-present-detail-name" aria-hidden="true">{item.name}</span>
            {option(gift?.kind === 'card' && gift.card === item.card.key && gift.how === 'spring', PLAY_IT, () => way(item.card.key, 'spring'))}
            {option(gift?.kind === 'card' && gift.card === item.card.key && gift.how === 'give', giveIt(author), () => way(item.card.key, 'give'))}
          </div>
        )
        : (
          <p className="dw-present-detail-line">
            <span className="dw-present-detail-name">{item.name}</span>
            <span className="dw-present-detail-says">{item.tab === 'wardrobe' ? freeWords(item.free) : item.give ? givenTo(author) : PLAY_IT}</span>
          </p>
        )}
    </div>
  );

  const swatches = (label: string, list: readonly Wrap[], current: Wrap | undefined, field: 'paper' | 'ribbon') => {
    const heading = `${id}-${field}-label`;
    return (
      <fieldset className="dw-present-swatches" aria-labelledby={heading}>
        <legend className="dw-present-swatches-legend">
          <span id={heading} className="kb-play-label">{label}</span>
          {current && <span className="dw-present-swatches-name">{current.name}</span>}
        </legend>
        <div className="dw-present-swatches-grid">
          {list.map((w) => (
            <label key={w.key} className="dw-present-swatch" style={{ background: w.hex }} data-kb-chosen={w.key === current?.key ? '' : undefined}>
              <input type="radio" className="kb-visually-hidden" name={`${id}-${field}`} aria-label={w.name} checked={w.key === current?.key} onChange={() => onChange({ ...config, paper: (paper ?? pick(PAPERS, DEFAULT_WRAP.paper))!.key, ribbon: (ribbon ?? pick(RIBBONS, DEFAULT_WRAP.ribbon))!.key, [field]: w.key })} />
            </label>
          ))}
        </div>
      </fieldset>
    );
  };

  const cardOf = (key: string) => cards.flatMap((i) => (i.tab === 'hand' && i.card.key === key ? [i.card] : []))[0];
  const chosen = gift?.kind === 'card' && gift.how === 'spring' ? cardOf(gift.card) : undefined;
  const Own = chosen === undefined ? undefined : ui.cards.find((c) => c.key === chosen.key)?.ConfigForm;
  const given = gift?.kind === 'card' && gift.how === 'give' ? cardOf(gift.card) : undefined;
  const gearGiven = gift?.kind === 'gear' ? instance.gear.find((g) => g.key === gift.gear) : undefined;
  return (
    <div className="dw-present-form">
      <p className="kb-play-fine">{LEAD}</p>
      {!read && <p className="kb-play-fine" role="status">{wardrobe === 'reading' ? READING : FAILED}</p>}
      {nothing && <p className="kb-play-fine" role="status">{NONE}</p>}
      {read && gear.length === 0 && wrap.heldGear === true && <p className="kb-play-fine">{WORN}</p>}
      {(cards.length > 0 || gear.length > 0) && (
        <div className="dw-present-pick">
          <div role="tablist" aria-label={WHAT} className="dw-present-tabs">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                className="dw-present-tab"
                role="tab"
                id={tabId(t.key)}
                aria-selected={t.key === open}
                aria-controls={`${id}-panel`}
                tabIndex={t.key === open ? 0 : -1}
                disabled={t.off}
                onClick={() => openTab(t.key)}
                onKeyDown={onTabKey}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`${id}-panel`} aria-labelledby={tabId(open)} className="dw-present-panel">
            {many && (
              <label className="dw-present-find">
                <span className="kb-play-label">{FIND}</span>
                <input type="search" className="kb-play-input" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" spellCheck={false} />
              </label>
            )}
            {shown.length > 0
              ? <div className="dw-present-scroll" data-kb-many={many ? '' : undefined}><div ref={grid} className="dw-present-grid" data-kb-tab={open}>{shown.map(tile)}</div></div>
              : <p className="kb-play-fine" role="status">{noMatch(query.trim())}</p>}
          </div>
          {chosenItem !== undefined && detail(chosenItem)}
        </div>
      )}
      <div className="dw-present-wrap">
        <h3 className="kb-play-label dw-present-wrap-heading">{WRAPPING}</h3>
        <div className="dw-present-wrap-preview"><Box wrapping={{ paper: (paper ?? pick(PAPERS, DEFAULT_WRAP.paper))!.key, ribbon: (ribbon ?? pick(RIBBONS, DEFAULT_WRAP.ribbon))!.key }} state="rest" /></div>
        <div className="dw-present-wrap-groups">{swatches(PAPER, PAPERS, paper, 'paper')}{swatches(RIBBON, RIBBONS, ribbon, 'ribbon')}</div>
      </div>
      {chosen !== undefined && gift?.kind === 'card' && (
        <>
          {Own && <div key={chosen.key}><Own config={gift.config} onChange={(config) => wrap.onGift({ kind: 'card', card: chosen.key, config, how: 'spring' })} post={post} id={`${id}-${chosen.key}`} faceDown="no" {...(castable ? { castable } : {})} {...(gimmicks ? { gimmicks } : {})} /></div>}
          <p className="kb-play-fine">{paidWords(chosen.name)}</p>
          {chosen.writes !== undefined && <p className="kb-play-fine">{writesWords(chosen.name)}</p>}
        </>
      )}
      {given !== undefined && <p className="kb-play-fine">{givenWords(given.name, author)}</p>}
      {gearGiven !== undefined && <p className="kb-play-fine">{gearWords(gearGiven.name, author)}</p>}
    </div>
  );
}
