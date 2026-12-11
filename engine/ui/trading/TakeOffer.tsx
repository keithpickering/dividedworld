/**
 * The Take dialog (the Trading Post plan, Task 7; its design, sections 6 and 7; the look design, section 5): You get on the left (each of what the offer gives, a face, a count and a name), a swap mark, and You give on the right, a block for
 * each line the offer asks, prefilled with the rules' greedy fill (`fillOffer`) from what the reader holds free to trade. A group line (and a pack asked for by its kind) lists the held things that match it, each with a stepper (a pack a box),
 * so a pick can be changed among them; an exact card or gear line is shown as itself with how many are held, and no stepper. Each block's head carries its tally, gold when met and Salty pink when short, and a short block's border is Salty's
 * too; what is missing is said once, in words, under the lines ("You are missing: any 2 Sweet cards"), where Take's reason is; Take stays off, with the reason beside it, until `picksProblem` is null.
 * Take never trusts the fill: the picks sent are the ones on the screen, and the database checks them again.
 *
 * "This offer is no longer open." is the page's to answer (`onGone`: it closes the dialog, says so and reads the list again); a lost answer is the page's too (`onUncertain`). Any other refusal is said here, and the dialog
 * stays open with the picks as they were. The dialog says nothing of who posted the offer: nothing it is given does.
 */
import { useId, useMemo, useRef, useState } from 'react';
import { fillOffer, matches, picksProblem, type Holdings, type Pick, type WantLine } from '../../rules/trades.ts';
import { useKayfa } from '../context.tsx';
import type { TradeOffer } from '../data/api.ts';
import { GlassButton } from '../glass/Button.tsx';
import { FormFoot } from '../glass/FormFoot.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { Stepper } from '../glass/Stepper.tsx';
import { usePlayer } from '../player.tsx';
import { useHand } from './hand.ts';
import { shownLines, wantLines } from './Lines.tsx';
import { ART_WIDTH, ItemArt, packLabels, useTradeNames, type Art, type TradeNames } from './names.tsx';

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
  readonly art: Art;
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
    out.push({ key: `card:${c.card}`, item: 'card', name: names.card(c.card), art: { kind: 'card', key: c.card }, held: c.count, pick: (n) => ({ item: 'card', card: c.card, n }) });
  }
  for (const g of holdings.gear) {
    if (exact !== null ? !(exact.item === 'gear' && exact.gear === g.gear) : !(group !== null && matches(group, { item: 'gear', rarity: g.rarity }))) continue;
    out.push({ key: `gear:${g.gear}`, item: 'gear', name: names.gear(g.gear), art: { kind: 'gear', key: g.gear }, held: g.count, pick: (n) => ({ item: 'gear', gear: g.gear, n }) });
  }
  for (const p of holdings.packs) {
    if (exact !== null ? !(exact.item === 'pack' && exact.kind === p.kind) : !(group !== null && matches(group, { item: 'pack', kind: p.kind }))) continue;
    out.push({ key: `pack:${p.id}`, item: 'pack', name: labels.get(p.id) ?? names.pack(p.kind), art: { kind: 'pack', key: p.kind }, held: 1, pick: () => ({ item: 'pack', pack: p.id, n: 1 }) });
  }
  return out;
}

/** The place a pick has in a line's counts. */
const keyOfPick = (p: Pick): string => (p.item === 'card' ? `card:${p.card}` : p.item === 'gear' ? `gear:${p.gear}` : `pack:${p.pack}`);
/** What a typed count means: a whole number from 0 to what is held. */
const count = (typed: string | undefined, held: number): number => Math.min(held, Math.max(0, Math.floor(Number(typed)) || 0));
const sentence = (text: string): string => (/[.!?]$/u.test(text) ? text : `${text}.`);
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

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
    /* A typed count that is not a whole number from 0 to what is held is never changed under the player's hands: it is said, and Take stays off until they change it. */
    const wrong = typed[i] === undefined ? undefined : candidates.find((c) => { const t = typed[i]![c.key] ?? ''; const n = Number(t); return t.trim() !== '' && (!Number.isInteger(n) || n < 0 || n > c.held); });
    const bad = wrong === undefined ? null : `For ${wrong.name}, counts are whole numbers from 0 to ${wrong.held}; you typed ${typed[i]![wrong.key]}.`;
    const picks = candidates.flatMap((c) => (counts.get(c.key)! > 0 ? [c.pick(counts.get(c.key)!)] : []));
    const chosen = picks.reduce((n, p) => n + p.n, 0);
    return { line, candidates, counts, picks, bad, chosen, short: Math.max(0, line.n - chosen), over: Math.max(0, chosen - line.n) };
  }), [offer.want, hand.holdings, names, labels, typed, fill]);

  const picks = lines.map((l) => l.picks);
  const short = lines.filter((l) => l.short > 0);
  const wrongCount = lines.find((l) => l.bad !== null)?.bad ?? null;
  const problem = !hand.loaded ? 'Looking at what you hold.' : wrongCount ?? picksProblem(offer.want, picks, hand.holdings, names.catalog.name);
  const reason = !hand.loaded || wrongCount !== null ? problem : short.length > 0 ? sentence(`You are missing: ${names.wanted(short.map((l) => ({ ...l.line, n: l.short })))}`) : problem;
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

  const asked = wantLines(offer.want, names);
  const gets = shownLines(offer.give, names);
  return (
    <Overlay title="Take this offer" kicker={ui.copy.tradingPostName} surface="trading" className="kb-trade-dialog" onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="kb-trade-form">
        <div className="kb-take-halves">
          <div className="kb-trade-half">
            <div className="kb-trade-half-head"><h3 id={`${id}-get`} className="kb-trade-side-label">You get</h3></div>
            <ul className="kb-trade-tile-lines" aria-labelledby={`${id}-get`}>
              {gets.map((l) => (
                <li key={l.key} className="kb-trade-line" data-kb-tile="">
                  <ItemArt of={l.art} width={ART_WIDTH.tile} />
                  <span className="kb-trade-line-n kb-glass-display-face">{l.n}</span>{' '}
                  <span className="kb-trade-line-text">{l.name}</span>
                </li>
              ))}
            </ul>
          </div>
          <svg className="kb-trade-swap" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" />
          </svg>
          <div className="kb-trade-half">
            <div className="kb-trade-half-head">
              <h3 className="kb-trade-side-label">You give</h3>
              <span className="kb-trade-half-note">your picks</span>
            </div>
            {!hand.loaded && <p className="kb-trade-note" aria-busy="true">Looking at what you hold.</p>}
            {hand.failed && <RefusalLine className="kb-trade-failure">What you hold could not be read. Close this and open the offer again.</RefusalLine>}
            {lines.map((l, i) => {
              const exactStack = 'exact' in l.line && l.line.exact.item !== 'pack';
              const headId = `${id}-line-${i}`;
              const tally = exactStack ? `${l.chosen} of ${l.line.n}` : `${l.chosen} of ${l.line.n} picked`;
              const here = asked[i]!;
              return (
                <div key={i} role="group" aria-labelledby={headId} className="kb-take-line" data-kb-short={l.short > 0 || undefined}>
                  <div className="kb-take-line-head">
                    <h4 id={headId} className="kb-take-line-title"><span className="kb-visually-hidden">{`Line ${i + 1}:`}</span>{' '}{'exact' in l.line ? `${l.line.n} ${here.name}` : capital(names.wanted([l.line]))}</h4>
                    <span className="kb-take-tally" data-kb-tally={l.short > 0 || l.over > 0 ? 'short' : 'met'}>{tally}</span>
                  </div>
                  {exactStack ? (
                    <ul className="kb-take-picks">
                      <li className="kb-take-pick">
                        <ItemArt of={here.art} width={ART_WIDTH.row} />
                        <span className="kb-take-pick-words"><span className="kb-take-pick-name">{here.name}</span><span className="kb-trade-held">{`${l.candidates[0]?.held ?? 0} in hand`}</span></span>
                      </li>
                    </ul>
                  ) : l.candidates.length === 0 ? (
                    <p className="kb-trade-note">You hold nothing that fits.</p>
                  ) : (
                    <ul className="kb-take-picks">
                      {l.candidates.map((c) => {
                        const fieldId = `${id}-${i}-${c.key}`;
                        return (
                          <li key={c.key} className="kb-take-pick">
                            <ItemArt of={c.art} width={ART_WIDTH.row} />
                            <span className="kb-take-pick-words">
                              <label htmlFor={c.item === 'pack' ? fieldId : undefined} className="kb-take-pick-name">{c.name}</label>
                              <span id={`${fieldId}-held`} className="kb-trade-held">{c.item === 'pack' ? 'sealed' : `${c.held} in hand`}</span>
                            </span>
                            {c.item === 'pack' ? (
                              <span className="kb-trade-tile-check"><input id={fieldId} type="checkbox" checked={(l.counts.get(c.key) ?? 0) > 0} onChange={(e) => change(i, c.key, e.target.checked ? '1' : '0')} /></span>
                            ) : (
                              <span className="kb-take-pick-count">
                                <Stepper value={typed[i]?.[c.key] ?? String(l.counts.get(c.key) ?? 0)} onChange={(v) => change(i, c.key, v)} min={0} max={c.held} label={c.name} fewer={`One fewer ${c.name}`} more={`One more ${c.name}`} describedBy={`${fieldId}-held`} />
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {l.over > 0 && <p className="kb-take-short">{`Choose ${l.over} fewer.`}</p>}
                </div>
              );
            })}
          </div>
        </div>
        {blocked && reason !== null && <p id={`${id}-reason`} className={short.length > 0 ? 'kb-trade-hint kb-take-short' : 'kb-trade-hint'}>{reason}</p>}
        {refusal !== null && <RefusalLine className="kb-trade-failure">{refusal}</RefusalLine>}
        <FormFoot line="The trade happens at once and can't be undone.">
          <GlassButton onClick={onClose}>Cancel</GlassButton>
          <GlassButton kind="primary" busy={busy} aria-disabled={blocked || undefined} aria-describedby={blocked ? `${id}-reason` : undefined} onClick={() => void submit()}>Take</GlassButton>
        </FormFoot>
      </div>
    </Overlay>
  );
}
