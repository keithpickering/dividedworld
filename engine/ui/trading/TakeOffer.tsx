/**
 * The Take dialog (the Trading Post plan, Task 7; its design, sections 6 and 7; the look design, section 5): You get on the left (each of what the offer gives, a face, a count and a name), a swap mark, and You give on the right, a block for
 * each line the offer asks, prefilled with the rules' greedy fill (`fillOffer`) from what the reader holds free to trade. A group line (and a pack asked for by its kind) lists the held things that match it, each with a stepper (a pack a box),
 * so a pick can be changed among them; an exact card or gear line is shown as itself with how many are held, and no stepper. Each block's head carries its tally, gold when met and Salty pink when short, and a short block's border is Salty's
 * too; what is missing is said once, in words, under the lines ("You are missing: any 2 Sweet cards"), where Take's reason is; Take stays off, with the reason beside it, until `picksProblem` is null.
 * Take never trusts the fill: the picks sent are the ones on the screen, and the database checks them again.
 *
 * "This offer is no longer open." is the page's to answer (`onGone`: it closes the dialog, says so and reads the list again). Any other refusal is said here, and the dialog stays open with the picks as they were. The dialog
 * says nothing of who posted the offer: nothing it is given does.
 *
 * A take with no answer is kept (useOnce.ts, the one press plan's Task 6): the dialog says trying again is safe and stays open with the picks, and Take stays on, though the take has moved the cards out of the hand, which stands as
 * it was at the press. The next press asks what came of it first, and a take that had landed is shown as taken. What the page finds by asking on its own is handed to the dialog (`heard`).
 */
import { useEffect, useId, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { fillOffer, matches, picksProblem, type Holdings, type Pick, type WantLine } from '../../rules/trades.ts';
import { useKayfa } from '../context.tsx';
import type { Answer, OfferTaken, TradeOffer } from '../data/api.ts';
import { didNotGo, SAFE_AGAIN, standing } from '../once-words.ts';
import { endOf, useOnce, useWaiting, type Earlier } from '../useOnce.ts';
import { GlassButton } from '../glass/Button.tsx';
import { FormFoot } from '../glass/FormFoot.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { Reading } from '../glass/Reading.tsx';
import { RefusalLine, sentence as refused, useRefusalNames } from '../glass/RefusalLine.tsx';
import { Stepper, notWholeSentence, typedCount } from '../glass/Stepper.tsx';
import { usePlayer } from '../player.tsx';
import { useHand, type Hand } from './hand.ts';
import { shownLines, wantLines } from './Lines.tsx';
import { ART_WIDTH, ItemArt, SwapMark, packLabels, useTradeNames, type Art, type TradeNames } from './names.tsx';

export interface TakeOfferProps {
  readonly offer: TradeOffer;
  readonly onClose: () => void;
  /** The offer was taken. `open` is false where this dialog was closed before the answer came: the page then closes nothing. */
  readonly onTaken: (offer: TradeOffer, open: boolean) => void;
  /** The offer was answered "no longer open". */
  readonly onGone: (open: boolean) => void;
  /** Where the page hands what it found of a take of this offer by asking on its own; the answer is whether the dialog said it. */
  readonly heard?: MutableRefObject<((came: Earlier) => boolean) | null>;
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
/** What a typed count picks: its whole number, or none where it is not one (the line says so, and Take stays off). A count over what is held is not trimmed: `picksProblem` says it. */
const count = (typed: string | undefined): number => typedCount(typed ?? '') ?? 0;
const sentence = (text: string): string => (/[.!?]$/u.test(text) ? text : `${text}.`);
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function TakeOffer({ offer, onClose, onTaken, onGone, heard, returnFocusTo }: TakeOfferProps) {
  const { ui } = useKayfa();
  const names = useTradeNames();
  const live = useHand();
  const refusalNames = useRefusalNames();
  const player = usePlayer();
  const id = useId();
  /* The counts the reader has typed for a line, by line then by pick: a line they have not touched is the fill's. */
  const [typed, setTyped] = useState<Readonly<Record<number, Readonly<Record<string, string>>>>>({});
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const once = useRef(false);
  const press = useOnce();
  const waiting = useWaiting('take', offer.id);
  /* The hand as it was at the press, which stands while the press is unanswered. */
  const [atPress, setAtPress] = useState<Hand | null>(null);
  const hand = waiting || busy ? atPress ?? live : live;
  /* Whether the hand has been read whole while this dialog was open: a read after that keeps what is on show, and says beside it if it failed. */
  const [seen, setSeen] = useState(false);
  if (!seen && hand.loaded && !hand.failed) setSeen(true);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const labels = useMemo(() => packLabels(hand.packs, names.pack), [hand.packs, names]);
  /** What a hand makes of the offer's lines and what is typed: each line's picks, and why Take is off. */
  const judged = (h: Hand, packNames: ReadonlyMap<string, string>) => {
    const fill = fillOffer(offer.want, h.holdings);
    const lines = offer.want.map((line, i) => {
      const candidates = candidatesOf(line, h.holdings, names, packNames);
      const counts = new Map<string, number>(candidates.map((c) => [c.key, 0]));
      if (typed[i] === undefined) for (const p of fill.picks[i]!) counts.set(keyOfPick(p), p.n);
      else for (const c of candidates) counts.set(c.key, count(typed[i]![c.key]));
      /* A typed count that is not a whole number is never changed under the player's hands: it is said, and Take stays off until they change it. */
      const wrong = typed[i] === undefined ? undefined : candidates.find((c) => typedCount(typed[i]![c.key] ?? '') === null);
      const bad = wrong === undefined ? null : notWholeSentence(wrong.name, typed[i]![wrong.key]!);
      const picks = candidates.flatMap((c) => (counts.get(c.key)! > 0 ? [c.pick(counts.get(c.key)!)] : []));
      const chosen = picks.reduce((n, p) => n + p.n, 0);
      return { line, candidates, counts, picks, bad, chosen, short: Math.max(0, line.n - chosen), over: Math.max(0, chosen - line.n) };
    });
    const picks = lines.map((l) => l.picks);
    const short = lines.filter((l) => l.short > 0);
    const wrongCount = lines.find((l) => l.bad !== null)?.bad ?? null;
    const unread = h.failed ? 'What you hold could not be read.' : !h.loaded ? 'Looking at what you hold.' : null;
    const problem = unread ?? wrongCount ?? picksProblem(offer.want, picks, h.holdings, names.catalog.name);
    const reason = unread !== null || wrongCount !== null ? problem : short.length > 0 ? sentence(`You are missing: ${names.wanted(short.map((l) => ({ ...l.line, n: l.short })))}`) : problem;
    return { lines, picks, short, problem, reason };
  };
  const { lines, picks, short, problem, reason } = judged(hand, labels);
  /* A take that landed moved what it picked: that does not keep the press that will say so. */
  const blocked = problem !== null && !waiting;
  /* Why the take cannot be made as things stand now, asked after the older presses are; a hand still being read is left to the server. */
  const nowProblem = () => (live.loaded ? judged(live, packLabels(live.packs, names.pack)).reason : null);
  const stands = useRef(nowProblem);
  stands.current = nowProblem;

  const change = (i: number, key: string, value: string) => setTyped((was) => {
    const row = was[i] ?? Object.fromEntries(lines[i]!.candidates.map((c) => [c.key, String(lines[i]!.counts.get(c.key) ?? 0)]));
    return { ...was, [i]: { ...row, [key]: value } };
  });

  const submit = async () => {
    if (busy || once.current || blocked) return;
    once.current = true;
    setBusy(true);
    setRefusal(null);
    setAtPress(hand);
    const send = (): Promise<Answer<OfferTaken>> => {
      const why = stands.current();
      return why === null ? player.takeOffer(offer.id, picks) : Promise.resolve({ ok: false, error: why });
    };
    /* An offer is taken once, so any take of it that landed is this one, whatever it picked. */
    const end = endOf(await press({ kind: 'take', about: offer.id, said: 'take', changed: 'stop', send }));
    /* Once taken, a press on a dialog still on its way out asks nothing more. */
    once.current = end.how === 'done';
    setBusy(false);
    if (end.how === 'done') { onTaken(offer, mounted.current); return; }
    if (end.how === 'stopped') { setRefusal(SAFE_AGAIN); return; }
    /* One that waits has its line from `waiting`. */
    if (end.how !== 'refused') return;
    if (/no longer open/iu.test(end.error)) { onGone(mounted.current); return; }
    setRefusal(end.after ? `${didNotGo('trade')} ${refused(end.error, refusalNames)}` : end.error);
  };

  /* What the page found with nobody pressing. */
  const told = useRef<(came: Earlier) => boolean>(() => false);
  told.current = (came) => {
    if (came.landed) { once.current = true; onTaken(offer, true); }
    else setRefusal(didNotGo('trade'));
    return true;
  };
  useEffect(() => {
    if (!heard) return undefined;
    heard.current = (came) => told.current(came);
    return () => { heard.current = null; };
  }, [heard]);
  const line = standing(refusal, waiting, 'trade') ?? (waiting && !busy ? SAFE_AGAIN : null);

  const asked = wantLines(offer.want, names);
  const gets = shownLines(offer.give, names);
  const handBusy = !seen && !hand.loaded && hand.gearHeld.length + hand.packs.length === 0;
  const handFailed = !seen && hand.failed ? 'What you hold could not be read.' : null;
  const unreadYet = handBusy || handFailed !== null;
  /* One asked line: its heading and tally, which are the offer's, and with `read`, what the hand has for it. */
  const asks = (l: (typeof lines)[number], i: number, read: boolean) => {
    const exactStack = 'exact' in l.line && l.line.exact.item !== 'pack';
    const headId = `${id}-line-${i}`;
    const tally = exactStack ? `${l.chosen} of ${l.line.n}` : `${l.chosen} of ${l.line.n} picked`;
    const here = asked[i]!;
    return (
      <div key={i} role="group" aria-labelledby={headId} className="kb-take-line" data-kb-short={l.short > 0 || l.over > 0 || l.bad !== null || undefined}>
        <div className="kb-take-line-head">
          <h4 id={headId} className="kb-take-line-title"><span className="kb-visually-hidden">{`Line ${i + 1}:`}</span>{' '}{'exact' in l.line ? `${l.line.n} ${here.name}` : capital(names.wanted([l.line]))}</h4>
          <span className="kb-take-tally" data-kb-tally={l.short > 0 || l.over > 0 ? 'short' : 'met'}>{tally}</span>
        </div>
        {!read ? null : exactStack ? (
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
                    {c.item === 'pack' ? <label htmlFor={fieldId} className="kb-take-pick-name">{c.name}</label> : <span className="kb-take-pick-name">{c.name}</span>}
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
        {read && l.over > 0 && <p className="kb-take-short">{`Choose ${l.over} fewer.`}</p>}
      </div>
    );
  };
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
          <SwapMark />
          <div className="kb-trade-half">
            <div className="kb-trade-half-head">
              <h3 className="kb-trade-side-label">You give</h3>
              <span className="kb-trade-half-note">your picks</span>
            </div>
            {seen && hand.failed && <RefusalLine className="kb-trade-failure">What you hold could not be read. Close this and open the offer again.</RefusalLine>}
            {/* What each line asks stands outside the wait; only what comes from the hand waits, under one meter and one Try again. */}
            {unreadYet && lines.map((l, i) => asks(l, i, false))}
            <Reading what="what you hold" busy={handBusy} failed={handFailed} onRetry={hand.retry} lines={offer.want.length * 3}>
              {lines.map((l, i) => asks(l, i, true))}
            </Reading>
          </div>
        </div>
        {blocked && reason !== null && <p id={`${id}-reason`} className={short.length > 0 ? 'kb-trade-hint kb-take-short' : 'kb-trade-hint'}>{reason}</p>}
        {line !== null && <RefusalLine className="kb-trade-failure">{line}</RefusalLine>}
        <FormFoot line="The trade happens at once and can't be undone.">
          <GlassButton onClick={onClose}>Cancel</GlassButton>
          <GlassButton kind="primary" busy={busy} aria-disabled={blocked || undefined} aria-describedby={blocked ? `${id}-reason` : undefined} onClick={() => void submit()}>Take</GlassButton>
        </FormFoot>
      </div>
    </Overlay>
  );
}
