/**
 * The composer (the Trading Post plan, Task 7; its design, section 7): a dialog with two halves. GIVES is a tray of what the reader holds free to trade, and only that: cards a play keeps are never held to trade, a gear a
 * character wears is not free (the tray says how many copies are, and how many are worn, with a way to the dress-up page), and a sealed pack is offered one at a time by its kind and the month it was bought. WANTS is a
 * list of lines, each an exact item with a count or any N of a group. Under them, in plain words, what happens to what is given and the date the offer expires; then Post.
 *
 * Post is off, with its reason beside it, while the rules (`offerProblem`) find the offer wrong or the reader already holds the most offers open, and a press on it then asks the database nothing. It is `aria-disabled`, never
 * `disabled`, so focus stays on it and the reason is read with it. A refusal from the database is said under the halves and keeps what was typed; a lost answer says the offer may have been posted.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { RARITIES } from '../../rules/cards.ts';
import { offerProblem, type GiveLine, type Group, type WantLine } from '../../rules/trades.ts';
import { ALIGNMENTS } from '../../rules/types.ts';
import { alignmentTag, playWord, rarityName } from '../cards/faces.ts';
import { useKayfa } from '../context.tsx';
import type { OfferPosted } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { GlassLink } from '../glass/Link.tsx';
import { GLASS_NAV } from '../glass/nav.ts';
import { Overlay } from '../glass/Overlay.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { shortDate, shortTime } from '../postbit/dates.ts';
import { usePlayer } from '../player.tsx';
import { useHand } from './hand.ts';
import { packLabels, useTradeNames } from './names.tsx';

export interface PostOfferProps {
  /** How many offers the reader holds open now, and the most one account may (null where the instance has no setting). */
  readonly open: number;
  readonly openMost: number | null;
  readonly onClose: () => void;
  readonly onPosted: (posted: OfferPosted) => void;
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
}

const blank = (id: number): Draft => ({ id, mode: 'exact', item: 'card', key: '', n: '1', alignment: '', play: '', rarity: '', kind: '' });
const whole = (typed: string): number => Math.floor(Number(typed)) || 0;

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

export function PostOffer({ open, openMost, onClose, onPosted, returnFocusTo }: PostOfferProps) {
  const { api, instance, ui } = useKayfa();
  const names = useTradeNames();
  const hand = useHand();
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
  const wantList = useRef<HTMLOListElement>(null);
  const addLine = useRef<HTMLButtonElement>(null);
  /* Where focus goes after a line is removed: the next line's first field, or Add a line where it was the last. */
  const refocus = useRef<number | null>(null);
  useEffect(() => {
    const at = refocus.current;
    if (at === null) return;
    refocus.current = null;
    const row = wantList.current?.children[at] as HTMLElement | undefined;
    (row?.querySelector<HTMLElement>('select, input') ?? addLine.current)?.focus();
  }, [wants]);

  const giveLines = useMemo<GiveLine[]>(() => [
    ...hand.holdings.cards.flatMap((c): GiveLine[] => { const n = Math.min(c.count, whole(give[`card:${c.card}`] ?? '')); return n > 0 ? [{ item: 'card', card: c.card, n }] : []; }),
    ...hand.holdings.gear.flatMap((g): GiveLine[] => { const n = Math.min(g.count, whole(give[`gear:${g.gear}`] ?? '')); return n > 0 ? [{ item: 'gear', gear: g.gear, n }] : []; }),
    ...hand.holdings.packs.flatMap((p): GiveLine[] => (packs.has(p.id) ? [{ item: 'pack', pack: p.id }] : [])),
  ], [hand.holdings, give, packs]);
  const labels = useMemo(() => packLabels(hand.holdings.packs, names.pack), [hand.holdings.packs, names]);
  /* A count above what is held is never changed under the player's hands: it is said, and Post stays off until they change it. */
  const overProblem = useMemo(() => {
    for (const c of hand.holdings.cards) { const t = give[`card:${c.card}`] ?? ''; if (t !== '' && !Number.isInteger(Number(t))) return `For ${names.card(c.card)}, counts are whole numbers; you typed ${t}.`; }
    for (const g of hand.holdings.gear) { const t = give[`gear:${g.gear}`] ?? ''; if (t !== '' && !Number.isInteger(Number(t))) return `For ${names.gear(g.gear)}, counts are whole numbers; you typed ${t}.`; }
    for (const [i, d] of wants.entries()) if (d.n !== '' && !Number.isInteger(Number(d.n))) return `For line ${i + 1}, counts are whole numbers; you typed ${d.n}.`;
    for (const c of hand.holdings.cards) if (whole(give[`card:${c.card}`] ?? '') > c.count) return `You typed ${whole(give[`card:${c.card}`] ?? '')} ${names.card(c.card)}, but you hold ${c.count}.`;
    for (const g of hand.holdings.gear) if (whole(give[`gear:${g.gear}`] ?? '') > g.count) return `You typed ${whole(give[`gear:${g.gear}`] ?? '')} ${names.gear(g.gear)}, but only ${g.count} ${g.count === 1 ? 'is' : 'are'} free.`;
    return null;
  }, [hand.holdings, give, wants, names]);
  const wantLines = useMemo(() => wants.flatMap((d) => { const l = wantOf(d); return l === null ? [] : [l]; }), [wants]);

  const atCap = openMost !== null && open >= openMost;
  const capped = atCap ? `You have ${open} of ${openMost} offers open. Withdraw one on the Mine tab, or wait for one to end.` : null;
  const handReason = hand.failed ? 'What you hold could not be read. Close this and open the composer again.' : !hand.loaded ? 'Looking at what you hold.' : null;
  const problem = handReason ?? capped ?? overProblem ?? offerProblem(giveLines, wantLines, trading, names.catalog);
  const blocked = problem !== null;

  const ends = expiry(api.now() + trading.offerHours * 3_600_000, api.now());
  const edit = (i: number, patch: Partial<Draft>) => setWants((was) => was.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  const submit = async () => {
    if (busy || once.current || blocked) return;
    once.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      const answer = await player.postOffer(giveLines, wantLines);
      if (answer.ok) { onPosted(answer.value); return; }
      setRefusal(answer.uncertain === true ? 'No answer came back, so the offer may have been posted. Look at the Mine tab before you try again.' : answer.error);
      once.current = false;
    } catch {
      setRefusal('That could not be sent. Check your connection and look at the Mine tab before you try again.');
      once.current = false;
    } finally {
      setBusy(false);
    }
  };

  const cardOptions = instance.cards.filter((c) => names.catalog.cards.includes(c.key));
  return (
    <Overlay title="Post an offer" kicker={ui.copy.tradingPostName} surface="trading" className="kb-trade-dialog" onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="kb-trade-form">
        <fieldset className="kb-trade-half">
          <legend>Gives</legend>
          {!hand.loaded && <p className="kb-trade-note" aria-busy="true">Looking at what you hold.</p>}
          {hand.failed && <RefusalLine className="kb-trade-failure">What you hold could not be read. Close this and open the composer again.</RefusalLine>}
          {hand.loaded && hand.holdings.cards.length + hand.gearHeld.length + hand.holdings.packs.length === 0 && <p className="kb-trade-note">You hold nothing you can offer.</p>}
          <ul className="kb-trade-pick-list">
            {hand.holdings.cards.map((c) => {
              const key = `card:${c.card}`;
              return (
                <li key={key} className="kb-trade-pick">
                  <label htmlFor={`${id}-${key}`}>{names.card(c.card)}</label>
                  <input id={`${id}-${key}`} className="kb-trade-count" type="number" inputMode="numeric" min={0} max={c.count} step={1} value={give[key] ?? ''} aria-describedby={`${id}-${key}-held`} onFocus={(e) => e.target.select()} onChange={(e) => setGive((g) => ({ ...g, [key]: e.target.value }))} />
                  <span id={`${id}-${key}-held`} className="kb-trade-held">{`${c.count} in your hand`}</span>
                </li>
              );
            })}
            {hand.gearHeld.map((g) => {
              const key = `gear:${g.gear}`;
              return (
                <li key={key} className="kb-trade-pick" data-kb-noinput={g.free > 0 ? undefined : ''}>
                  <label htmlFor={g.free > 0 ? `${id}-${key}` : undefined} id={`${id}-${key}-name`}>{names.gear(g.gear)}</label>
                  {g.free > 0 && <input id={`${id}-${key}`} className="kb-trade-count" type="number" inputMode="numeric" min={0} max={g.free} step={1} value={give[key] ?? ''} aria-describedby={`${id}-${key}-held`} onFocus={(e) => e.target.select()} onChange={(e) => setGive((x) => ({ ...x, [key]: e.target.value }))} />}
                  <span id={`${id}-${key}-held`} className="kb-trade-held">{g.worn > 0 ? `${g.free} free, ${g.worn} worn` : `${g.free} free`}</span>
                  {g.worn > 0 && <GlassLink to={GLASS_NAV.wardrobe} className="kb-trade-dress">Dress-up page</GlassLink>}
                </li>
              );
            })}
            {hand.holdings.packs.map((p) => {
              const key = `pack:${p.id}`;
              return (
                <li key={key} className="kb-trade-pick">
                  <label htmlFor={`${id}-${key}`}>{labels.get(p.id)}</label>
                  <input id={`${id}-${key}`} type="checkbox" checked={packs.has(p.id)} onChange={(e) => setPacks((s) => { const t = new Set(s); if (e.target.checked) t.add(p.id); else t.delete(p.id); return t; })} />
                  <span className="kb-trade-held">sealed</span>
                </li>
              );
            })}
          </ul>
        </fieldset>

        <fieldset className="kb-trade-half">
          <legend>Wants</legend>
          <ol className="kb-trade-wants" ref={wantList}>
            {wants.map((d, i) => {
              const at = i + 1;
              return (
                <li key={d.id} className="kb-trade-want">
                  <div className="kb-trade-want-row">
                    <select className="kb-trade-field" aria-label={`Ask for, line ${at}`} value={d.mode} onChange={(e) => edit(i, { mode: e.target.value as Draft['mode'], key: '' })}>
                      <option value="exact">An exact item</option>
                      <option value="group">Any of a group</option>
                    </select>
                    {d.mode === 'group' && (
                      <select className="kb-trade-field" aria-label={`Kind of thing, line ${at}`} value={d.item} onChange={(e) => edit(i, { item: e.target.value as Draft['item'], alignment: '', play: '', rarity: '', kind: '' })}>
                        <option value="card">Cards</option>
                        <option value="gear">Gear</option>
                        <option value="pack">Packs</option>
                      </select>
                    )}
                    <span className="kb-trade-want-count" aria-hidden="true">How many</span>
                    <input className="kb-trade-field kb-trade-want-n" type="number" inputMode="numeric" min={1} step={1} aria-label={`How many, line ${at}`} value={d.n} onFocus={(e) => e.target.select()} onChange={(e) => edit(i, { n: e.target.value })} />
                  </div>
                  <div className="kb-trade-want-row">
                    {d.mode === 'exact' ? (
                      <select
                        className="kb-trade-field" aria-label={`Item, line ${at}`} value={d.key === '' ? '' : `${d.item}:${d.key}`}
                        onChange={(e) => { const [item, ...rest] = e.target.value.split(':'); edit(i, e.target.value === '' ? { key: '' } : { item: item as Draft['item'], key: rest.join(':') }); }}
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
                    {wants.length > 1 && <GlassButton size="s" aria-label={`Remove line ${at}`} onClick={() => { refocus.current = i; setWants((w) => w.filter((_, j) => j !== i)); }}>Remove</GlassButton>}
                  </div>
                </li>
              );
            })}
          </ol>
          <GlassButton
            ref={addLine} size="s" aria-disabled={wants.length >= trading.linesMost || undefined} aria-describedby={wants.length >= trading.linesMost ? `${id}-lines` : undefined}
            onClick={() => { if (wants.length < trading.linesMost) setWants((w) => [...w, blank(next.current++)]); }}
          >Add a line</GlassButton>
          {wants.length >= trading.linesMost && <p id={`${id}-lines`} className="kb-trade-hint">{`An offer asks for at most ${trading.linesMost} lines.`}</p>}
        </fieldset>

        <p className="kb-trade-note">{`These leave your hand now. They come back if you withdraw the offer or it expires ${ends}.`}</p>
        {problem !== null && <p id={`${id}-reason`} className="kb-trade-hint">{problem}</p>}
        {refusal !== null && <RefusalLine className="kb-trade-failure">{refusal}</RefusalLine>}
        <ButtonRow align="end">
          <GlassButton onClick={onClose}>Cancel</GlassButton>
          <GlassButton kind="primary" busy={busy} aria-disabled={blocked || undefined} aria-describedby={problem !== null ? `${id}-reason` : undefined} onClick={() => void submit()}>Post</GlassButton>
        </ButtonRow>
      </div>
    </Overlay>
  );
}
