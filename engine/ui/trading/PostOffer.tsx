/**
 * The composer (the Trading Post plan, Task 7; its design, section 7; the look design, section 5): a dialog with two halves, one over the other on a phone. YOU GIVE is a tray of tiles of what the reader holds free to trade, and only
 * that: cards a play keeps are never held to trade, a gear a character wears is not free (its tile says how many copies are, and how many are worn, with a way to the dress-up page), and a sealed pack is a tile with a checkbox, offered one
 * at a time by its kind and the month it was bought. Each kind stands under a small heading. A tile with a count above zero is lit. YOU WANT is a list of lines, each an exact item with a count or any N of a group, the count a stepper,
 * the pickers the selects the form has always had. In the foot, in plain words, what happens to what is given and the date the offer expires; then Cancel and Post offer.
 *
 * Post offer is off, with its reason beside it, while the rules (`offerProblem`) find the offer wrong or the reader already holds the most offers open, and a press on it then asks the database nothing. It is `aria-disabled`, never
 * `disabled`, so focus stays on it and the reason is read with it. A refusal from the database is said under the halves and keeps what was typed.
 *
 * A post with no answer is kept (useOnce.ts, the one press plan's Task 6): the dialog says trying again is safe, and the next press asks what came of it first. While it is unanswered the hand stands as it was at the press,
 * so what was chosen stays on the screen and Post offer stays on, though the cards have left the hand or the book is full. A choice that has changed since a press that landed sends nothing until it is pressed again. What the page
 * finds by asking on its own is handed to the dialog (`heard`), which finishes as a success does, or says it under the halves.
 */
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MutableRefObject } from 'react';
import { RARITIES } from '../../rules/cards.ts';
import { offerProblem, type GiveLine, type Group, type WantLine } from '../../rules/trades.ts';
import { ALIGNMENTS } from '../../rules/types.ts';
import { alignmentTag, playWord, rarityName } from '../cards/faces.ts';
import { useKayfa } from '../context.tsx';
import type { Answer, OfferPosted } from '../data/api.ts';
import { didNotGo, SAFE_AGAIN, SECOND_OFFER, standing } from '../once-words.ts';
import { endOf, useOnce, useWaiting, type Earlier } from '../useOnce.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { FormFoot } from '../glass/FormFoot.tsx';
import { Stepper, notWholeSentence, typedCount } from '../glass/Stepper.tsx';
import { GlassLink } from '../glass/Link.tsx';
import { GLASS_NAV } from '../glass/nav.ts';
import { Overlay } from '../glass/Overlay.tsx';
import { Reading } from '../glass/Reading.tsx';
import { RefusalLine, sentence, useRefusalNames } from '../glass/RefusalLine.tsx';
import { shortDate, shortTime } from '../postbit/dates.ts';
import { usePlayer } from '../player.tsx';
import { useHand, type Hand } from './hand.ts';
import { ART_WIDTH, ItemArt, packLabels, useTradeNames, type Art } from './names.tsx';

export interface PostOfferProps {
  /** How many offers the reader holds open now, and the most one account may (null where the instance has no setting). */
  readonly open: number;
  readonly openMost: number | null;
  readonly onClose: () => void;
  /** The offer is posted. `open` is false where this dialog was closed before the answer came: the page then closes nothing. */
  readonly onPosted: (posted: OfferPosted, open: boolean) => void;
  /** An earlier press was found to have landed while nothing was posted: the lists are read again. */
  readonly onMoved?: () => void;
  /** Where the page hands what it found of a post by asking on its own; the answer is whether the dialog said it. */
  readonly heard?: MutableRefObject<((came: Earlier) => boolean) | null>;
  readonly returnFocusTo?: () => HTMLElement | null;
}

/** One want line as it is being made: strings stay strings until Post, so a count can be cleared and typed again. */
interface Draft {
  readonly id: number;
  readonly mode: 'exact' | 'group';
  readonly item: 'card' | 'gear' | 'pack';
  /** An exact item's key, or a pack's kind; empty until chosen. */
  readonly key: string;
  readonly n: string;
  readonly alignment: string;
  readonly play: string;
  readonly rarity: string;
  readonly kind: string;
  /** Whether the line shows its pickers; a made line shows its name instead, and a line with nothing chosen keeps them. */
  readonly open: boolean;
}

const blank = (id: number, mode: Draft['mode'] = 'exact'): Draft => ({ id, mode, item: 'card', key: '', n: '1', alignment: '', play: '', rarity: '', kind: '', open: true });
/** A typed count's number; one that is not a whole number from 0 counts as 0 (the dialog says so, and Post stays off). */
const whole = (typed: string): number => typedCount(typed) ?? 0;

/** A want line from its draft; null for an exact line with no item chosen (it is not a line yet). */
function wantOf(d: Draft): WantLine | null {
  const n = whole(d.n);
  if (d.mode === 'exact') {
    if (d.key === '') return null;
    return { exact: d.item === 'card' ? { item: 'card', card: d.key } : d.item === 'gear' ? { item: 'gear', gear: d.key } : { item: 'pack', kind: d.key }, n };
  }
  const group: Group = d.item === 'card'
    ? { item: 'card', ...(d.alignment === '' ? {} : { alignment: d.alignment as never }), ...(d.play === '' ? {} : { play: d.play as never }), ...(d.rarity === '' ? {} : { rarity: d.rarity as never }) }
    : d.item === 'gear' ? { item: 'gear', ...(d.rarity === '' ? {} : { rarity: d.rarity as never }) }
      : { item: 'pack', ...(d.kind === '' ? {} : { kind: d.kind }) };
  return { group, n };
}

/** When the offer ends, as the sentence says it: the day, or the time where that is today. */
function expiry(endsAt: number, now: number): string {
  const iso = new Date(endsAt).toISOString();
  return new Date(endsAt).toDateString() === new Date(now).toDateString() ? `at ${shortTime(iso, now)}` : `on ${shortDate(iso)}`;
}

export function PostOffer({ open, openMost, onClose, onPosted, onMoved, heard, returnFocusTo }: PostOfferProps) {
  const { api, instance, ui } = useKayfa();
  const names = useTradeNames();
  const live = useHand();
  const refusalNames = useRefusalNames();
  const player = usePlayer();
  const id = useId();
  const trading = instance.settings.trading;
  /* What is to be given, as typed: a count for each card or gear by key, and the packs ticked. */
  const [give, setGive] = useState<Readonly<Record<string, string>>>({});
  const [packs, setPacks] = useState<ReadonlySet<string>>(new Set());
  const [wants, setWants] = useState<readonly Draft[]>([blank(0)]);
  const next = useRef(1);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const once = useRef(false);
  const press = useOnce();
  const waiting = useWaiting('offer', 'post');
  /* The hand as it was at the press, which stands while the press is unanswered. */
  const [atPress, setAtPress] = useState<Hand | null>(null);
  /*
   * What was chosen and is not held anymore, as after an older post that landed: it stays in the tray with none in hand while the dialog is open, so an offer never goes out with
   * less than what was chosen, and it can be taken off.
   */
  const withChosen = (h: Hand): Hand => {
    if (atPress === null || !h.loaded || h.failed) return h;
    const had = atPress.holdings;
    const cards = had.cards.filter((c) => give[`card:${c.card}`] !== undefined && !h.holdings.cards.some((x) => x.card === c.card));
    const gear = had.gear.filter((g) => give[`gear:${g.gear}`] !== undefined && !h.holdings.gear.some((x) => x.gear === g.gear));
    const sealed = had.packs.filter((p) => !h.holdings.packs.some((x) => x.id === p.id));
    if (cards.length + gear.length + sealed.length === 0) return h;
    return {
      ...h,
      holdings: { cards: [...h.holdings.cards, ...cards.map((c) => ({ ...c, count: 0 }))], gear: [...h.holdings.gear, ...gear.map((g) => ({ ...g, count: 0 }))], packs: [...h.holdings.packs, ...sealed] },
      gearHeld: [...h.gearHeld, ...gear.filter((g) => !h.gearHeld.some((x) => x.gear === g.gear)).map((g) => ({ gear: g.gear, held: 0, free: 0, worn: 0 }))],
      packs: [...h.packs, ...atPress.packs.filter((p) => sealed.some((x) => x.id === p.pack))],
    };
  };
  const hand = waiting || busy ? atPress ?? live : withChosen(live);
  /* Whether the hand has been read whole while this dialog was open: a read after that keeps what is on show, and says beside it if it failed. */
  const [seen, setSeen] = useState(false);
  if (!seen && hand.loaded && !hand.failed) setSeen(true);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const wantList = useRef<HTMLOListElement>(null);
  const addLine = useRef<HTMLButtonElement>(null);
  /* Where focus goes after a line is removed: the next line's first field, or Add a line where it was the last. */
  const refocus = useRef<number | null>(null);
  /* Where focus goes after a line's pickers open (its first picker) or close (its name). */
  const focusLine = useRef<{ readonly at: number; readonly to: 'picker' | 'name' } | null>(null);
  useEffect(() => {
    const at = refocus.current;
    if (at !== null) {
      refocus.current = null;
      const row = wantList.current?.children[at] as HTMLElement | undefined;
      (row?.querySelector<HTMLElement>('select, .kb-trade-want-name') ?? addLine.current)?.focus();
    }
    const line = focusLine.current;
    if (line !== null) {
      focusLine.current = null;
      const row = wantList.current?.children[line.at] as HTMLElement | undefined;
      row?.querySelector<HTMLElement>(line.to === 'picker' ? 'select' : '.kb-trade-want-name')?.focus();
    }
  }, [wants]);
  /* Escape in a made line's pickers closes them, and nothing else: the dialog's own Escape listens on the document, so this one stands ahead of it, on the window's capture phase. A line with nothing chosen has no name to close to, so its Escape is the dialog's. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !(e.target instanceof Element) || wantList.current === null) return;
      const row = e.target.closest('[data-kb-closable]')?.closest('li');
      const at = row === null || row === undefined ? -1 : [...wantList.current.children].indexOf(row);
      if (at < 0) return;
      e.preventDefault();
      e.stopPropagation();
      focusLine.current = { at, to: 'name' };
      setWants((was) => was.map((d, j) => (j === at ? { ...d, open: false } : d)));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  /* An arrow key on a picker changes its value a step at a time, so a pick made by the keys is shut with Enter, and one made with the pointer at once. */
  const keyed = useRef(false);

  /** What a hand makes of what is chosen: the lines to give, and why a count typed cannot go. */
  const judged = (h: Hand) => {
    const lines: GiveLine[] = [
      ...h.holdings.cards.flatMap((c): GiveLine[] => { const n = Math.min(c.count, whole(give[`card:${c.card}`] ?? '')); return n > 0 ? [{ item: 'card', card: c.card, n }] : []; }),
      ...h.holdings.gear.flatMap((g): GiveLine[] => { const n = Math.min(g.count, whole(give[`gear:${g.gear}`] ?? '')); return n > 0 ? [{ item: 'gear', gear: g.gear, n }] : []; }),
      ...h.holdings.packs.flatMap((p): GiveLine[] => (packs.has(p.id) ? [{ item: 'pack', pack: p.id }] : [])),
    ];
    /* A count above what is held is never changed under the player's hands: it is said, and Post stays off until they change it. A count to give is a whole number from 0: one below it is said, not dropped from the offer without a word. */
    const over = (): string | null => {
      const notWhole = (t: string): boolean => typedCount(t) === null;
      for (const c of h.holdings.cards) { const t = give[`card:${c.card}`] ?? ''; if (notWhole(t)) return notWholeSentence(names.card(c.card), t); }
      for (const g of h.holdings.gear) { const t = give[`gear:${g.gear}`] ?? ''; if (notWhole(t)) return notWholeSentence(names.gear(g.gear), t); }
      for (const [i, d] of wants.entries()) if (d.n !== '' && typedCount(d.n) === null) return `For line ${i + 1}, counts are whole numbers from 1; you typed ${d.n}.`;
      for (const c of h.holdings.cards) if (whole(give[`card:${c.card}`] ?? '') > c.count) return `You typed ${whole(give[`card:${c.card}`] ?? '')} ${names.card(c.card)}, but you hold ${c.count}.`;
      for (const g of h.holdings.gear) if (whole(give[`gear:${g.gear}`] ?? '') > g.count) return `You typed ${whole(give[`gear:${g.gear}`] ?? '')} ${names.gear(g.gear)}, but only ${g.count} ${g.count === 1 ? 'is' : 'are'} free.`;
      /* Only one the hand had at the last press: it is still in the tray (`withChosen`), to be taken off. */
      if (h.loaded && h !== atPress) for (const pack of packs) if (atPress?.holdings.packs.some((p) => p.id === pack) && !live.holdings.packs.some((p) => p.id === pack)) return 'You do not hold that pack.';
      return null;
    };
    return { lines, over: over() };
  };
  const { lines: giveLines, over: overProblem } = judged(hand);
  const labels = useMemo(() => packLabels(hand.packs, names.pack), [hand.packs, names]);
  const wantLines = useMemo(() => wants.flatMap((d) => { const l = wantOf(d); return l === null ? [] : [l]; }), [wants]);

  const atCap = openMost !== null && open >= openMost;
  const capped = atCap ? `You have ${open} of ${openMost} offers open. Withdraw one on the Mine tab, or wait for one to end.` : null;
  const unread = (h: Hand): string | null => (h.failed ? 'What you hold could not be read.' : !h.loaded ? 'Looking at what you hold.' : null);
  /* A full book does not keep a press that may be there to learn the offer was posted. */
  const problem = unread(hand) ?? (waiting ? null : capped) ?? overProblem ?? offerProblem(giveLines, wantLines, trading, names.catalog);
  const blocked = problem !== null;
  /* Why the offer cannot be posted as things stand now, asked after the older presses are; a hand still being read is left to the server. */
  const nowProblem = () => { const j = judged(withChosen(live)); return live.loaded ? unread(live) ?? capped ?? j.over ?? offerProblem(j.lines, wantLines, trading, names.catalog) : null; };
  const stands = useRef(nowProblem);
  stands.current = nowProblem;
  /* What the player chose, never what the hand holds of it: a post that landed took those cards out of the hand. */
  const chosenCounts = Object.entries(give).flatMap(([key, typed]) => (whole(typed) > 0 ? [[key, whole(typed)] as const] : [])).sort(([a], [b]) => a.localeCompare(b));
  const said = JSON.stringify([chosenCounts, [...packs].sort(), wantLines]);
  const nothingChosen = chosenCounts.length === 0 && packs.size === 0;

  const ends = expiry(api.now() + trading.offerHours * 3_600_000, api.now());
  const edit = (i: number, patch: Partial<Draft>) => setWants((was) => was.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const full = wants.length >= trading.linesMost;
  const add = (mode: Draft['mode']) => { if (!full) setWants((w) => [...w, blank(next.current++, mode)]); };
  /* What is chosen to give, in words: "2 Whoops!, 1 Hot Box". */
  const chosen = giveLines.map((l) => `${l.item === 'pack' ? 1 : l.n} ${l.item === 'card' ? names.card(l.card) : l.item === 'gear' ? names.gear(l.gear) : names.pack(hand.holdings.packs.find((p) => p.id === l.pack)?.kind ?? '')}`).join(', ');

  const submit = async () => {
    if (busy || once.current || blocked) return;
    once.current = true;
    setBusy(true);
    setRefusal(null);
    setAtPress(hand);
    const send = (): Promise<Answer<OfferPosted>> => {
      const why = stands.current();
      return why === null ? player.postOffer(giveLines, wantLines) : Promise.resolve({ ok: false, error: why });
    };
    const end = endOf(await press({ kind: 'offer', about: 'post', said, changed: 'stop', send }));
    /* Once posted, a press on a dialog still on its way out posts no second one. */
    once.current = end.how === 'done';
    setBusy(false);
    if (end.how === 'done') { onPosted(end.value, mounted.current); return; }
    if (end.how === 'second') { onMoved?.(); setRefusal(SECOND_OFFER); return; }
    if (end.how === 'stopped') { setRefusal(SAFE_AGAIN); return; }
    /* One that waits has its line from `waiting`. */
    if (end.how !== 'refused') return;
    setRefusal(end.after ? `${didNotGo('offer')} ${sentence(end.error, refusalNames)}` : end.error);
  };

  /* What the page found with nobody pressing. */
  const told = useRef<(came: Earlier) => boolean>(() => false);
  told.current = (came) => {
    if (came.landed && came.said === said) { once.current = true; onPosted(came.value as OfferPosted, true); return true; }
    if (nothingChosen) return false;
    setRefusal(came.landed ? SECOND_OFFER : didNotGo('offer'));
    return true;
  };
  useEffect(() => {
    if (!heard) return undefined;
    heard.current = (came) => told.current(came);
    return () => { heard.current = null; };
  }, [heard]);
  const line = standing(refusal, waiting, 'offer') ?? (waiting && !busy ? SAFE_AGAIN : null);

  const cardOptions = instance.cards.filter((c) => names.catalog.cards.includes(c.key));
  const artOf = (d: Draft): Art | null => (d.mode === 'group'
    ? { kind: 'group', ...(d.item === 'card' && d.alignment !== '' ? { alignment: d.alignment } : {}) }
    : d.key === '' ? null : { kind: d.item, key: d.key });
  const wantName = (d: Draft, at: number): string => {
    const line = wantOf(d);
    if (line === null) return `item on line ${at}`;
    return ('group' in line ? names.group({ ...line, n: 1 }) : null) ?? names.wanted([{ ...line, n: 1 }]);
  };
  /* A made line's words as it reads: an item by its name, a group as its plural ("Sweet cards"). */
  const display = (d: Draft): string => {
    const line = wantOf(d);
    if (line === null) return '';
    return ('group' in line ? names.group({ ...line, n: 2 }) : null) ?? names.wanted([{ ...line, n: 1 }]);
  };
  const lit = (n: number) => (n > 0 ? '' : undefined);
  const tileCount = (key: string): string => give[key] ?? '0';
  const cards = hand.holdings.cards;
  const gearTiles = hand.gearHeld;
  const packTiles = hand.holdings.packs;
  return (
    <Overlay title="Post an offer" kicker={ui.copy.tradingPostName} surface="trading" className="kb-trade-dialog" onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="kb-trade-form">
        <div className="kb-trade-halves">
          <div role="group" aria-labelledby={`${id}-give`} className="kb-trade-half">
            <div className="kb-trade-half-head">
              <h3 id={`${id}-give`} className="kb-trade-side-label">You give</h3>
              <span className="kb-trade-half-note">{chosen}</span>
            </div>
            {seen && hand.failed && <RefusalLine className="kb-trade-failure">What you hold could not be read. Close this and open the composer again.</RefusalLine>}
            {cards.length > 0 && (
              <>
                <h4 className="kb-trade-kind">Cards</h4>
                <ul className="kb-trade-tiles">
                  {cards.map((c) => {
                    const key = `card:${c.card}`;
                    const name = names.card(c.card);
                    return (
                      <li key={key} className="kb-trade-tile" data-kb-lit={lit(whole(give[key] ?? ''))}>
                        <ItemArt of={{ kind: 'card', key: c.card }} width={ART_WIDTH.tile} />
                        <span className="kb-trade-tile-name">{name}</span>
                        <Stepper value={tileCount(key)} onChange={(v) => setGive((g) => ({ ...g, [key]: v }))} min={0} max={c.count} label={name} fewer={`One fewer ${name}`} more={`One more ${name}`} describedBy={`${id}-${key}-held`} />
                        <span id={`${id}-${key}-held`} className="kb-trade-held">{`${c.count} in hand`}</span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {/* The cards are the player's own and stand already; the gear and the sealed packs are this read. */}
            <Reading what="what you hold" busy={!seen && !hand.loaded && hand.gearHeld.length + hand.packs.length === 0} failed={!seen && hand.failed ? 'What you hold could not be read.' : null} onRetry={hand.retry}>
            {hand.loaded && cards.length + gearTiles.length + packTiles.length === 0 && <p className="kb-trade-note">You hold nothing you can offer.</p>}
            {gearTiles.length > 0 && (
              <>
                <h4 className="kb-trade-kind">Gear</h4>
                <ul className="kb-trade-tiles">
                  {gearTiles.map((g) => {
                    const key = `gear:${g.gear}`;
                    const name = names.gear(g.gear);
                    return (
                      <li key={key} className="kb-trade-tile" data-kb-lit={lit(whole(give[key] ?? ''))}>
                        <ItemArt of={{ kind: 'gear', key: g.gear }} width={ART_WIDTH.tile} />
                        <span className="kb-trade-tile-name">{name}</span>
                        {(g.free > 0 || give[key] !== undefined) && <Stepper value={tileCount(key)} onChange={(v) => setGive((x) => ({ ...x, [key]: v }))} min={0} max={g.free} label={name} fewer={`One fewer ${name}`} more={`One more ${name}`} describedBy={`${id}-${key}-held`} />}
                        <span id={`${id}-${key}-held`} className="kb-trade-held">{`${g.free} free`}</span>
                        {g.worn > 0 && <span className="kb-trade-held">{`${g.worn} worn`}</span>}
                        {g.worn > 0 && <GlassLink to={GLASS_NAV.wardrobe} className="kb-trade-dress">Dress-up page</GlassLink>}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {packTiles.length > 0 && (
              <>
                <h4 className="kb-trade-kind">Sealed packs</h4>
                <ul className="kb-trade-tiles">
                  {packTiles.map((p) => {
                    const key = `pack:${p.id}`;
                    return (
                      <li key={key} className="kb-trade-tile" data-kb-lit={lit(packs.has(p.id) ? 1 : 0)}>
                        <ItemArt of={{ kind: 'pack', key: p.kind }} width={ART_WIDTH.tile} />
                        <label htmlFor={`${id}-${key}`} className="kb-trade-tile-name">{labels.get(p.id)}</label>
                        <span className="kb-trade-tile-check">
                          <input id={`${id}-${key}`} type="checkbox" checked={packs.has(p.id)} onChange={(e) => setPacks((s) => { const t = new Set(s); if (e.target.checked) t.add(p.id); else t.delete(p.id); return t; })} />
                        </span>
                        <span className="kb-trade-held">sealed</span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            </Reading>
          </div>

          <div role="group" aria-labelledby={`${id}-want`} className="kb-trade-half">
            <div className="kb-trade-half-head">
              <h3 id={`${id}-want`} className="kb-trade-side-label">You want</h3>
              <span className="kb-trade-half-note">{`${wantLines.length} of ${trading.linesMost} lines`}</span>
            </div>
            <ol className="kb-trade-wants" ref={wantList}>
              {wants.map((d, i) => {
                const at = i + 1;
                const art = artOf(d);
                const nm = wantName(d, at);
                const made = wantOf(d) !== null;
                return (
                  <li key={d.id} className="kb-trade-want">
                    {art === null ? <span className="kb-trade-art kb-trade-art-group" aria-hidden="true" data-kb-art data-kb-blank style={{ '--kb-trade-art-w': `${ART_WIDTH.row}px` } as CSSProperties} /> : <ItemArt of={art} width={ART_WIDTH.row} />}
                    <div className="kb-trade-want-pick" data-kb-closable={made && d.open ? '' : undefined}>
                      {made && !d.open ? (
                        /* Named outright: a visually hidden suffix is laid out apart from the words, and Chrome speaks a space before its comma ("Steel Chair , change"). The name begins with the words shown. */
                        <button type="button" className="kb-trade-want-name" aria-label={`${display(d)}, change`} onClick={() => { focusLine.current = { at: i, to: 'picker' }; edit(i, { open: true }); }}>
                          {display(d)}
                        </button>
                      ) : (
                        <>
                          {d.mode === 'group' && (
                            <select className="kb-trade-field" aria-label={`Kind of thing, line ${at}`} value={d.item} onChange={(e) => edit(i, { item: e.target.value as Draft['item'], alignment: '', play: '', rarity: '', kind: '' })}>
                              <option value="card">Cards</option>
                              <option value="gear">Gear</option>
                              <option value="pack">Packs</option>
                            </select>
                          )}
                          {d.mode === 'exact' ? (
                            <select
                              className="kb-trade-field" aria-label={`Item, line ${at}`} value={d.key === '' ? '' : `${d.item}:${d.key}`}
                              onKeyDown={(e) => { if (e.key === 'Enter' && d.key !== '') { e.preventDefault(); focusLine.current = { at: i, to: 'name' }; edit(i, { open: false }); } else if (e.key !== 'Escape' && e.key !== 'Tab') keyed.current = true; }}
                              onKeyUp={() => { keyed.current = false; }} onBlur={() => { keyed.current = false; }}
                              onChange={(e) => {
                                const [item, ...rest] = e.target.value.split(':');
                                if (e.target.value === '') { edit(i, { key: '' }); return; }
                                /* A pick by the pointer is made; one by an arrow key may be the first of several steps, and waits for Enter. */
                                if (!keyed.current) focusLine.current = { at: i, to: 'name' };
                                edit(i, { item: item as Draft['item'], key: rest.join(':'), ...(keyed.current ? {} : { open: false }) });
                              }}
                            >
                              <option value="">Choose an item</option>
                              <optgroup label="Cards">{cardOptions.map((c) => <option key={c.key} value={`card:${c.key}`}>{c.name}</option>)}</optgroup>
                              {instance.gear.length > 0 && <optgroup label="Gear">{instance.gear.map((g) => <option key={g.key} value={`gear:${g.key}`}>{g.name}</option>)}</optgroup>}
                              {instance.packs.length > 0 && <optgroup label="Packs">{instance.packs.map((p) => <option key={p.key} value={`pack:${p.key}`}>{names.pack(p.key)}</option>)}</optgroup>}
                            </select>
                          ) : d.item === 'card' ? (
                            <>
                              <select className="kb-trade-field" aria-label={`Alignment, line ${at}`} value={d.alignment} onChange={(e) => edit(i, { alignment: e.target.value })}>
                                <option value="">Any alignment</option>
                                {ALIGNMENTS.map((a) => <option key={a} value={a}>{alignmentTag(a)}</option>)}
                              </select>
                              <select className="kb-trade-field" aria-label={`Card type, line ${at}`} value={d.play} onChange={(e) => edit(i, { play: e.target.value })}>
                                <option value="">Any type</option>
                                {(['cast', 'set', 'use'] as const).map((p) => <option key={p} value={p}>{playWord(p, ui.copy.cardKinds)}</option>)}
                              </select>
                              <select className="kb-trade-field" aria-label={`Rarity, line ${at}`} value={d.rarity} onChange={(e) => edit(i, { rarity: e.target.value })}>
                                <option value="">Any rarity</option>
                                {RARITIES.map((r) => <option key={r} value={r}>{rarityName(r)}</option>)}
                              </select>
                            </>
                          ) : d.item === 'gear' ? (
                            <select className="kb-trade-field" aria-label={`Rarity, line ${at}`} value={d.rarity} onChange={(e) => edit(i, { rarity: e.target.value })}>
                              <option value="">Any rarity</option>
                              {RARITIES.map((r) => <option key={r} value={r}>{rarityName(r)}</option>)}
                            </select>
                          ) : (
                            <select className="kb-trade-field" aria-label={`Pack, line ${at}`} value={d.kind} onChange={(e) => edit(i, { kind: e.target.value })}>
                              <option value="">Any pack</option>
                              {instance.packs.map((p) => <option key={p.key} value={p.key}>{names.pack(p.key)}</option>)}
                            </select>
                          )}
                          {d.mode === 'group' && <GlassButton size="s" aria-label={`Done, line ${at}`} onClick={() => { focusLine.current = { at: i, to: 'name' }; edit(i, { open: false }); }}>Done</GlassButton>}
                        </>
                      )}
                      {d.mode === 'group' && <span className="kb-trade-held">the taker picks which</span>}
                    </div>
                    <div className="kb-trade-want-count">
                      <Stepper value={d.n} onChange={(v) => edit(i, { n: v })} min={1} max={trading.copiesMost} label={`How many, line ${at}`} fewer={`One fewer ${nm}`} more={`One more ${nm}`} />
                    </div>
                    {wants.length > 1 && <GlassButton kind="quiet" size="s" className="kb-trade-remove" aria-label={made ? `Remove ${names.wanted([wantOf(d)!])}` : `Remove line ${at}`} onClick={() => { refocus.current = i; setWants((w) => w.filter((_, j) => j !== i)); }}><span aria-hidden="true">×</span></GlassButton>}
                  </li>
                );
              })}
            </ol>
            <ButtonRow>
              <GlassButton ref={addLine} size="s" aria-disabled={full || undefined} aria-describedby={full ? `${id}-lines` : undefined} onClick={() => add('exact')}>Add an item</GlassButton>
              <GlassButton size="s" aria-disabled={full || undefined} aria-describedby={full ? `${id}-lines` : undefined} onClick={() => add('group')}>Add &ldquo;any of…&rdquo;</GlassButton>
            </ButtonRow>
            {full && <p id={`${id}-lines`} className="kb-trade-hint">{`An offer asks for at most ${trading.linesMost} lines.`}</p>}
          </div>
        </div>

        {problem !== null && <p id={`${id}-reason`} className="kb-trade-hint">{problem}</p>}
        {line !== null && <RefusalLine className="kb-trade-failure">{line}</RefusalLine>}
        <FormFoot line={`What you give leaves your hand now. It comes back if you withdraw the offer, or when it expires ${ends}.`}>
          <GlassButton onClick={onClose}>Cancel</GlassButton>
          <GlassButton kind="primary" busy={busy} aria-disabled={blocked || undefined} aria-describedby={problem !== null ? `${id}-reason` : undefined} onClick={() => void submit()}>Post offer</GlassButton>
        </FormFoot>
      </div>
    </Overlay>
  );
}
