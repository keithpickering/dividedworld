/**
 * The Take dialog (the Trading Post plan, Task 7; its design, sections 6 and 7): what the offer gives, and a fieldset for each line it asks, prefilled with the rules' greedy fill (`fillOffer`) from what the reader holds
 * free to trade. A group line (and a pack asked for by its kind) lists the held things that match it, each with a count (a pack a box), so a pick can be changed among them; an exact card or gear line is read as it
 * stands. A line that is short is marked in Salty's color with its box, and what is missing is said once, in words, under the lines ("You are missing: any 2 Sweet cards"), where Take's reason is; Take stays off, with the reason beside it, until `picksProblem` is null.
 * Take never trusts the fill: the picks sent are the ones on the screen, and the database checks them again.
 *
 * "This offer is no longer open." is the page's to answer (`onGone`: it closes the dialog, says so and reads the list again); a lost answer is the page's too (`onUncertain`). Any other refusal is said here, and the dialog
 * stays open with the picks as they were. The dialog says nothing of who posted the offer: nothing it is given does.
 */
import { useId, useMemo, useRef, useState } from 'react';
import { fillOffer, matches, picksProblem, type Holdings, type Pick, type WantLine } from '../../rules/trades.ts';
import { useKayfa } from '../context.tsx';
import type { TradeOffer } from '../data/api.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { usePlayer } from '../player.tsx';
import { useHand } from './hand.ts';
import { Side, shownLines } from './Lines.tsx';
import { packLabels, useTradeNames, type TradeNames } from './names.tsx';

export interface TakeOfferProps {
  readonly offer: TradeOffer;
  readonly onClose: () => void;
  /** The offer was taken. */
  readonly onTaken: (offer: TradeOffer) => void;
  /** The offer was answered "no longer open". */
  readonly onGone: () => void;
  /** No answer came back, so the take may have gone through. */
  readonly onUncertain: () => void;
  readonly returnFocusTo?: () => HTMLElement | null;
}

/** One held thing a line could be filled with: its place in the line's picks, its words, how many are held and what a pick of `n` of it is. */
interface Candidate {
  readonly key: string;
  readonly item: 'card' | 'gear' | 'pack';
  readonly name: string;
  readonly held: number;
  readonly pick: (n: number) => Pick;
}

/** What a line may be filled with, in the order the holdings give: the cards, then the gear, then the packs. */
function candidatesOf(line: WantLine, holdings: Holdings, names: TradeNames, labels: ReadonlyMap<string, string>): Candidate[] {
  const exact = 'exact' in line ? line.exact : null;
  const group = 'group' in line ? line.group : null;
  const out: Candidate[] = [];
  for (const c of holdings.cards) {
    if (exact !== null ? !(exact.item === 'card' && exact.card === c.card) : !(group !== null && matches(group, { item: 'card', alignment: c.alignment, play: c.play, rarity: c.rarity }))) continue;
    out.push({ key: `card:${c.card}`, item: 'card', name: names.card(c.card), held: c.count, pick: (n) => ({ item: 'card', card: c.card, n }) });
  }
  for (const g of holdings.gear) {
    if (exact !== null ? !(exact.item === 'gear' && exact.gear === g.gear) : !(group !== null && matches(group, { item: 'gear', rarity: g.rarity }))) continue;
    out.push({ key: `gear:${g.gear}`, item: 'gear', name: names.gear(g.gear), held: g.count, pick: (n) => ({ item: 'gear', gear: g.gear, n }) });
  }
  for (const p of holdings.packs) {
    if (exact !== null ? !(exact.item === 'pack' && exact.kind === p.kind) : !(group !== null && matches(group, { item: 'pack', kind: p.kind }))) continue;
    out.push({ key: `pack:${p.id}`, item: 'pack', name: labels.get(p.id) ?? names.pack(p.kind), held: 1, pick: () => ({ item: 'pack', pack: p.id, n: 1 }) });
  }
  return out;
}

/** The place a pick has in a line's counts. */
const keyOfPick = (p: Pick): string => (p.item === 'card' ? `card:${p.card}` : p.item === 'gear' ? `gear:${p.gear}` : `pack:${p.pack}`);
/** What a typed count means: a whole number from 0 to what is held. */
const count = (typed: string | undefined, held: number): number => Math.min(held, Math.max(0, Math.floor(Number(typed)) || 0));
const sentence = (text: string): string => (/[.!?]$/u.test(text) ? text : `${text}.`);

export function TakeOffer({ offer, onClose, onTaken, onGone, onUncertain, returnFocusTo }: TakeOfferProps) {
  const { ui } = useKayfa();
  const names = useTradeNames();
  const hand = useHand();
  const player = usePlayer();
  const id = useId();
  /* The counts the reader has typed for a line, by line then by pick: a line they have not touched is the fill's. */
  const [typed, setTyped] = useState<Readonly<Record<number, Readonly<Record<string, string>>>>>({});
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const once = useRef(false);

  const fill = useMemo(() => fillOffer(offer.want, hand.holdings), [offer.want, hand.holdings]);
  const labels = useMemo(() => packLabels(hand.holdings.packs, names.pack), [hand.holdings.packs, names]);
  const lines = useMemo(() => offer.want.map((line, i) => {
    const candidates = candidatesOf(line, hand.holdings, names, labels);
    const counts = new Map<string, number>(candidates.map((c) => [c.key, 0]));
    if (typed[i] === undefined) for (const p of fill.picks[i]!) counts.set(keyOfPick(p), p.n);
    else for (const c of candidates) counts.set(c.key, count(typed[i]![c.key], c.held));
    const picks = candidates.flatMap((c) => (counts.get(c.key)! > 0 ? [c.pick(counts.get(c.key)!)] : []));
    const chosen = picks.reduce((n, p) => n + p.n, 0);
    return { line, candidates, counts, picks, chosen, short: Math.max(0, line.n - chosen), over: Math.max(0, chosen - line.n) };
  }), [offer.want, hand.holdings, names, labels, typed, fill]);

  const picks = lines.map((l) => l.picks);
  const short = lines.filter((l) => l.short > 0);
  const problem = !hand.loaded ? 'Looking at what you hold.' : picksProblem(offer.want, picks, hand.holdings, names.catalog.name);
  const reason = !hand.loaded ? problem : short.length > 0 ? sentence(`You are missing: ${names.wanted(short.map((l) => ({ ...l.line, n: l.short })))}`) : problem;
  const blocked = problem !== null;

  const change = (i: number, key: string, value: string) => setTyped((was) => {
    const row = was[i] ?? Object.fromEntries(lines[i]!.candidates.map((c) => [c.key, String(lines[i]!.counts.get(c.key) ?? 0)]));
    return { ...was, [i]: { ...row, [key]: value } };
  });

  const submit = async () => {
    if (busy || once.current || blocked) return;
    once.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      const answer = await player.takeOffer(offer.id, picks);
      if (answer.ok) { onTaken(offer); return; }
      if (answer.uncertain === true) { onUncertain(); return; }
      if (/no longer open/iu.test(answer.error)) { onGone(); return; }
      setRefusal(answer.error);
      once.current = false;
    } catch {
      setRefusal('That could not be sent. Check your connection and look at your hand before you try again.');
      once.current = false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <Overlay title="Take this offer" kicker={ui.copy.tradingPostName} surface="trading" className="kb-trade-dialog" onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="kb-trade-form">
        <Side label="You get" lines={shownLines(offer.give, names)} />
        <div className="kb-trade-side">
          <h3 className="kb-trade-side-label">You give</h3>
          {!hand.loaded && <p className="kb-trade-note" aria-busy="true">Looking at what you hold.</p>}
          {hand.failed && <RefusalLine className="kb-trade-failure">What you hold could not be read. Close this and open the offer again.</RefusalLine>}
          {lines.map((l, i) => {
            const said = `Line ${i + 1}: ${names.wanted([l.line])}`;
            const exactStack = 'exact' in l.line && l.line.exact.item !== 'pack';
            return (
              <fieldset key={i} className="kb-take-line" data-kb-short={l.short > 0 || undefined}>
                <legend>{said}</legend>
                {exactStack ? (
                  <p className={l.short > 0 ? 'kb-trade-note kb-take-short' : 'kb-trade-note'}>{l.candidates.length === 0 ? 'You hold none.' : l.short > 0 ? `You hold ${l.candidates[0]!.held} of the ${l.line.n} it asks for.` : `You give ${l.chosen} of the ${l.candidates[0]!.held} you hold.`}</p>
                ) : l.candidates.length === 0 ? (
                  <p className="kb-trade-note">You hold nothing that fits.</p>
                ) : (
                  <ul className="kb-trade-pick-list">
                    {l.candidates.map((c) => {
                      const fieldId = `${id}-${i}-${c.key}`;
                      return (
                        <li key={c.key} className="kb-trade-pick">
                          <label htmlFor={fieldId}>{c.name}</label>
                          {c.item === 'pack' ? (
                            <input id={fieldId} type="checkbox" checked={(l.counts.get(c.key) ?? 0) > 0} onChange={(e) => change(i, c.key, e.target.checked ? '1' : '0')} />
                          ) : (
                            <input
                              id={fieldId} className="kb-trade-count" type="number" inputMode="numeric" min={0} max={c.held} step={1} value={typed[i]?.[c.key] ?? String(l.counts.get(c.key) ?? 0)}
                              aria-describedby={`${fieldId}-held`} onFocus={(e) => e.target.select()} onChange={(e) => change(i, c.key, e.target.value)}
                            />
                          )}
                          <span id={`${fieldId}-held`} className="kb-trade-held">{c.item === 'pack' ? 'sealed' : `${c.held} in your hand`}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {l.over > 0 && <p className="kb-take-short">{`Choose ${l.over} fewer.`}</p>}
              </fieldset>
            );
          })}
        </div>
        {blocked && reason !== null && <p id={`${id}-reason`} className={short.length > 0 ? 'kb-trade-hint kb-take-short' : 'kb-trade-hint'}>{reason}</p>}
        {refusal !== null && <RefusalLine className="kb-trade-failure">{refusal}</RefusalLine>}
        <ButtonRow align="end">
          <GlassButton onClick={onClose}>Cancel</GlassButton>
          <GlassButton kind="primary" busy={busy} aria-disabled={blocked || undefined} aria-describedby={blocked ? `${id}-reason` : undefined} onClick={() => void submit()}>Take</GlassButton>
        </ButtonRow>
      </div>
    </Overlay>
  );
}
