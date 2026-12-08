/**
 * Present For You's box (docs/plans/2026-11-27-season-two-cards-plan.md, Task 12, and docs/plans/2026-12-05-present-renders-design.md, section 3): a rendered present (`Box.tsx`, the giver's paper and
 * ribbon on a sprite sheet) drawn under the post's words. It fills nothing: it is a small block after the words inside the content area, so no effect's frame is broken and nothing it holds covers a
 * reader's controls. The words are drawn exactly as they would be without it.
 *
 * The post's author has an Open button. Pressing it asks the database to open the box (`openGift`), and the box shakes for exactly as long as that request is out: no longer on a refusal, a lost
 * answer or a read-back that finds the box still shut (it settles on its rest frame and the refusal is said as ever), and not at all in a moment, in History, for any other reader or under reduced motion.
 * An answer that never came back is not guessed at: the box's own open Act is read (`cardEnds`, #1269 F5), which says whether it opened and what was inside; a read-back that finds it goes on as an answer would.
 *
 * The answer opens the box, in beats a reader can follow (timing.ts): the box settles still for a breath, then pops (its opening frames, the lid thrown by `Lid.tsx`, the pop), then the burst goes off,
 * read from the open Act's `inside` by `burstOf` and from nothing else: confetti (It's Curtains',
 * thrown from the content area) for a sweet card and any gear, Steel Chair's puff from the box's mouth, clearing over 3 s, for a salty one, both for pepperoni, and a small gray fizzle for a gift that
 * came back. Nothing in the unwrap is computed before the answer names what was inside: the shake and the box are the same whatever it holds, and the burst's flags are written by the answer. The open box holds
 * while the burst plays out, then it fades and the gift rises out of it, in the box's own place (`Reveal`; the line that says what it was sits where the box's words were); the gift lands as the giver's play, which the open's answer carries and the thread's channel brings too. A gift that could not land is said in a line that
 * stays while the page does. Every other reader sees the line "A present for {author}" and no control.
 *
 * Where it fills. The box fills nothing. The lid, the confetti and the fizzle are drawn on one layer placed over the content area (`placeLayer`, as the chairs' layer is: the slot is `position: relative` and
 * the layer is absolutely placed in it, with no clip of its own), so the lid can leave the area through its top, which is the joke; the puff fills the content area border to border, in a thread and in a spun
 * thread's ORIGIN box alike, because Steel Chair's `Puff` finds the area from the slot (`bodyOf`) and `place` is the post's own. All of it takes no pointer and is gone within seconds; only the opener has it.
 *
 * Nothing acts in a moment or in History: the box is drawn as it was and has no button, whoever the reader is said to be. A box whose open or end is known (`CardPlay.opened`, `reversed`) draws nothing at all.
 * Privacy: this screen never holds what the box holds until the answer names it.
 *
 * Sounds (plan Task 9, design section 4), in the group `present-for-you`. The rattle loops for as long as a box's request is out (`unwrapping`, which the memory keeps: an effect starts it when one is and stops it when
 * none is, and on unmount, so a refusal, a lost answer and a remount each leave exactly one loop or none). The answer's sounds are played once, by `finish`, which an answer reaches once: the pop as the lid leaves, then
 * the ta-da with confetti, the extinguisher's hiss with the puff, the fizzle with a fizzle, each at its beat. They play in a group with room for all three at once (`ONE_SHOT`), so none fades out another:
 * the ta-da rings its whole length over the pop. A remount plays none again: the beats are timers that write to the memory, set once by the answer. Motion does not decide them: reduced motion shows no shake, lid or burst, and the game's sound settings
 * alone decide whether these sound, as It's Curtains' do.
 */
import { useSound } from '../../../../engine/ui/audio/sound.ts';
import { useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ThreadCtx } from '../../../../engine/ui/thread/context.ts';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { usePlayer } from '../../../../engine/ui/player.tsx';
import type { Id } from '../../../../engine/ui/data/api.ts';
import { endingSentence } from '../../../../engine/ui/log/lines.ts';
import { cardNameOf } from '../../../../engine/rules/card-names.ts';
import { faceOf, withCardEconomy } from '../../../../engine/ui/cards/faces.ts';
import { Postcard } from '../../../../engine/ui/cards/Postcard.tsx';
import { CARD_GONE_WHY } from '../../../../engine/ui/cards/marks.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { bodyBox, bodyOf, placeLayer } from '../../../../engine/ui/cards/body.ts';
import { RefusalLine } from '../../../../engine/ui/glass/RefusalLine.tsx';
import { DEFAULT_WRAP, paperOf, ribbonOf, type Wrapping } from '../../cards/present-wrapping.ts';
import { presentForYou } from '../../cards/present-for-you.ts';
import { confettiPieces, seedOf, throwConfetti } from '../its-curtains/confetti.ts';
import { TUNING } from '../its-curtains/tuning.ts';
import { Puff } from '../steel-chair/Puff.tsx';
import manifest from './art/manifest.json';
import { burstOf, type Did } from './burst.ts';
import { Box } from './Box.tsx';
import { Lid } from './Lid.tsx';
import { warmSheets } from './sheets.ts';
import { BURST_AFTER_MS, FADE_MS, HOLD_MS, HUSH_MS } from './timing.ts';
import { memoryOf, remember, type Entry, type Geo, type Inside } from './memory.ts';
import './present.css';

export { FADE_MS } from './timing.ts';
/** How long a puff takes to clear after its hold, ms: a salty gift's billow fades into what it set off, where the extinguisher's takes 4 s. */
export const PUFF_FADE_MS = 3000;
/** The rattle fades out over this long, ms, when the request ends. */
const RATTLE_FADE_MS = 150;
const SOUND_GROUP = { group: 'present-for-you' } as const;
/** The answer's one-shots: the pop, the burst's sound, and for pepperoni a second one, all at once with room to spare, so none fades out another. */
const ONE_SHOT = { ...SOUND_GROUP, voices: 3 } as const;

export const STATE_YOURS = 'A present for you';
export const ENDS_YOURS = 'Ends when you open it.';
export const LOST_SHUT = 'No answer came back, and the box is still shut. Press Open to try again.';
export const LOST_UNREAD = 'No answer came back, and the box could not be checked. Press Open to check again.';
const forWords = (author: string): string => `A present for ${author}`;
const endsWords = (author: string): string => `Ends when ${author} opens it, or an admin ends it.`;
export const LANDED = 'You opened it, and it landed on this post.';
export const GIVEN_UNSEEN = "You opened it, and what was inside is yours: it's in your hand or your wardrobe.";
export const OPEN_NOTE = 'Once you open it, everyone can see what was inside.';
const gotCard = (name: string, was?: string): string => `You got ${endingSentence(name)} It's in your hand.${was === undefined ? '' : ` It was ${was} when it was wrapped.`}`;
const gotGear = (name: string): string => `You got ${endingSentence(name)} It's in your wardrobe.`;
/* A card that left the game while in the box went nowhere: card_leaves had already refunded or renamed the giver's copy (0463), so the line says only that. */
const returnedWords = (why: string | null, giver: string): string => why === CARD_GONE_WHY ? 'It held a card that has left the game.' : `It could not land${why ? `: ${why}` : ''}. It went back to ${giver}'s hand.`;

/** The wrapping a box was played with, or the default where its configuration is refused. */
const wrappingOf = (config: unknown): Wrapping => { const v = presentForYou.validateConfig?.(config); return v !== undefined && v.ok ? v.value : DEFAULT_WRAP; };

/** What an open came to: the gift landed, or went back with the words the refusal used. */
type Outcome = { readonly did: Did; readonly why: string | null };
/** What a given box held, as the open Act names it. */
const insideOf = (v: unknown): Inside | null => { const o = v as Record<string, unknown> | null; return o && typeof o.card === 'string' ? { card: o.card, ...(typeof o.became === 'string' ? { became: o.became } : {}) } : o && typeof o.gear === 'string' ? { gear: o.gear } : null; };
const outcomeOf = (payload: Readonly<Record<string, unknown>>): Outcome => ({ did: payload.did === 'returned' ? 'returned' : payload.did === 'given' ? 'given' : 'landed', why: typeof payload.why === 'string' && payload.why !== '' ? payload.why : null });

/**
 * What a given box held, lifting out of it: the card's face or the gear's default view, in a slot the box's own size where the box sat. It fills nothing. Under reduced motion it is shown at once, with no lift.
 */
function Reveal({ inside, lift }: { readonly inside: Inside; readonly lift: boolean }) {
  const { instance, settings, ui } = useKayfa();
  let picture = null;
  if ('card' in inside) {
    const rules = instance.cards.find((c) => c.key === (inside.became ?? inside.card));
    if (rules) picture = <Postcard face={faceOf(rules, ui.cards.find((c) => c.key === rules.key), withCardEconomy(instance.settings, settings.cardEconomy), ui.copy.cardKinds)} size="slot" />;
  } else {
    const shipped = ui.gear[inside.gear];
    const art = shipped?.views[shipped.default]?.art;
    if (art !== undefined) picture = <img src={art} alt="" draggable={false} />;
  }
  if (picture === null) return null;
  /* The gift sits in a slot the box's size, so it rises from the box's mouth in the box's place, and the post keeps its height when the box goes. */
  return <span className="dw-present-reveal-slot" aria-hidden="true"><span className={`dw-present-reveal${lift ? ' is-lifting' : ''}`}>{picture}</span></span>;
}

export function PresentEffect({ post, plays, reader, moment, still, show, met, nameOf, place, children }: EffectProps) {
  const { api, instance } = useKayfa();
  /* Where a thread keeps its plays: absent outside one (a story's lone post), where the page's own read brings the gift. */
  const thread = useContext(ThreadCtx);
  const reduced = useMotionReduced();
  const sound = useSound();
  const soundNow = useRef(sound);
  soundNow.current = sound;
  /* The boxes this screen has seen opened, whose place the page's own read has not yet taken, and the words under each box's button. */
  const { session } = usePlayer();
  const memory = memoryOf(api, session.account);
  const boxes = useSyncExternalStore((l) => { memory.listeners.add(l); return () => { memory.listeners.delete(l); }; }, () => memory.boxes);
  /* This post's boxes' entries only: another post's box, and what became of it, is not drawn here. */
  const mine = (id: Id): Entry | undefined => { const e = boxes.get(id); return e !== undefined && e.post === post.id ? e : undefined; };
  const setUnwrapping = (box: Id, to: boolean): void => remember(memory, box, post.id, (was) => ({ ...was, unwrapping: to }));
  /* Whether a box of this post is out (the request) or playing its open: its Open is off until it settles. */
  const busy = (id: Id): boolean => { const e = mine(id); return e !== undefined && (e.unwrapping || e.opening !== null); };
  const [problem, setProblem] = useState<{ readonly box: Id; readonly words: string } | null>(null);
  /* A box this screen opened leaves its place: focus goes to the line that says what became of it, so a keyboard or screen reader reader is not dropped on the page. */
  const said = useRef<HTMLDivElement>(null);
  /* Each box's own Open, so a refusal puts focus back on the box it came from. */
  const buttons = useRef(new Map<Id, HTMLButtonElement>());
  /* Each box's own element, so its sprite can be measured, and the slot and the layer over the content area the lid, the confetti's origin and the fizzle are measured against and drawn on. */
  const asides = useRef(new Map<Id, HTMLElement>());
  const slot = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const entries = [...boxes].filter(([, e]) => e.post === post.id);
  /* What became of a box is said once the box has opened: its line and the gift rising wait for the open's last frame (a box opening is still drawn). */
  const outcomes = entries.flatMap(([box, e]) => (e.said === null || e.opening === 'hush' || e.opening === 'open' || e.opening === 'held' ? [] : [{ box, words: e.said, inside: e.inside }]));
  /* While a box fades the line and the gift are drawn over it, in its place, so the gift rises out of the box and nothing below moves. */
  const revealing = entries.some(([, e]) => e.opening === 'fade');
  const moved = entries.some(([, e]) => e.moved);

  /* A box the page's own plays report opened has no more to remember but a returned gift's words. */
  useEffect(() => {
    /* The thread's channel can say the box is opened before this screen's own open has its answer: the entry of an open still out (unwrapping, nothing said yet) is kept for the answer to fill. */
    for (const p of plays) {
      const was = p.opened ? mine(p.id) : undefined;
      /* Only a change is written: every write is heard by this effect again. */
      if (was !== undefined && !(was.said === null && was.unwrapping) && !(was.said !== null && !was.gone && !was.unwrapping && !was.moved)) remember(memory, p.id, post.id, (e) => (e.said === null ? null : { ...e, gone: false, unwrapping: false, moved: false }));
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /* A box heard opened is still drawn while this screen's own open of it plays out (its unwrap), and goes with it. */
  const author = nameOf(post.character);
  const acts = reader.author && moment === null && !still;
  /* Only the opener's own screen plays an open: a moment, History and every other reader see the box at rest. */
  const playing = (id: Id): boolean => acts && mine(id)?.opening != null;
  const live: readonly CardPlay[] = plays.filter((p) => (!p.opened || mine(p.id)?.unwrapping === true || playing(p.id)) && !p.reversed && mine(p.id)?.gone !== true);
  const shown = live.length > 0;

  /* The box is over: it goes after the unwrap, and a gift that went back says so. */
  /* What a given box held, named by the instance's rules: a card or gear it no longer lists is not named by its key, and the plain line says where it went. */
  const givenWords = (inside: Inside | null): string => {
    const name = inside === null ? undefined : 'card' in inside ? instance.cards.find((c) => c.key === (inside.became ?? inside.card))?.name : instance.gear.find((g) => g.key === inside.gear)?.name;
    /* A card renamed while the box waited is the new card in the hand; the old name is said only where the instance still remembers it (`formerly`). */
    const was = inside !== null && 'card' in inside && inside.became !== undefined ? cardNameOf(instance, inside.card) : undefined;
    return inside === null || name === undefined ? GIVEN_UNSEEN : 'card' in inside ? gotCard(name, was) : gotGear(name);
  };
  const finish = (play: CardPlay, outcome: Outcome, inside: Inside | null = null) => {
    const given = outcome.did === 'given';
    const line = outcome.did === 'returned' ? returnedWords(outcome.why, nameOf(play.caster)) : given ? givenWords(inside) : LANDED;
    /* The burst is read from the open Act's inside and the outcome, here and nowhere else; under reduced motion there is none, and the box goes with the answer. */
    const burst = burstOf(outcome.did, inside, instance.cards);
    const s = soundNow.current;
    /* The burst's sound; the rattle stops with `unwrapping` (above). Once per answer: this is reached once per open, and a remount does not reach it. */
    const burstSound = (): void => {
      if (burst === 'confetti' || burst === 'both') void s.play('its-curtains.tada', ONE_SHOT);
      if (burst === 'smoke' || burst === 'both') void s.play('steel-chair.extinguisher-hiss', ONE_SHOT);
      if (burst === 'fizzle') void s.play('present-for-you.fizzle', ONE_SHOT);
    };
    remember(memory, play.id, post.id, (was) => ({ ...was, said: line, inside: given ? inside : null, unwrapping: false, ...(reduced ? { gone: true, moved: true } : { opening: 'hush' as const }) }));
    if (reduced) { void s.play('present-for-you.pop', ONE_SHOT); burstSound(); setProblem(null); return; }
    /* The beats. Each moves on only from the one before it, and only while the box is still remembered. Not cleared with this effect: the timers only write to the memory, which whichever effect is mounted then reads. */
    const at = (from: Entry['opening']): boolean => memory.boxes.get(play.id)?.opening === from;
    setTimeout(() => {
      if (!at('hush')) return;
      remember(memory, play.id, post.id, (was) => ({ ...was, opening: 'open', lid: true }));
      void s.play('present-for-you.pop', ONE_SHOT);
      setTimeout(() => {
        if (!memory.boxes.has(play.id)) return;
        remember(memory, play.id, post.id, (was) => ({ ...was, confetti: burst === 'confetti' || burst === 'both', smoke: burst === 'smoke' || burst === 'both', fizzle: burst === 'fizzle' }));
        burstSound();
      }, BURST_AFTER_MS);
    }, HUSH_MS);
    setProblem(null);
  };
  /* The box's last opening frame: it holds open while the burst plays out, then fades under the gift, and is gone after. Not cleared with this effect: the timers only write to the memory, which whichever effect is mounted then reads. */
  const opened = (play: CardPlay) => {
    if (mine(play.id)?.opening !== 'open') return;
    remember(memory, play.id, post.id, (was) => ({ ...was, opening: 'held' }));
    setTimeout(() => {
      if (memory.boxes.get(play.id)?.opening !== 'held') return;
      remember(memory, play.id, post.id, (was) => ({ ...was, opening: 'fade' }));
      setTimeout(() => { if (memory.boxes.has(play.id)) remember(memory, play.id, post.id, (was) => ({ ...was, gone: true, opening: null, moved: true })); }, FADE_MS);
    }, HOLD_MS);
  };

  const open = async (play: CardPlay) => {
    if (!acts || busy(play.id)) return;
    setProblem(null);
    setUnwrapping(play.id, true);
    let answer;
    try { answer = await api.openGift(play.id); } catch { answer = undefined; }
    if (answer?.ok) {
      /* The gift the open answered with is added at once, so it shows though the thread's channel dropped; the channel's own copy lands in the same place. */
      if (answer.value.gift) thread?.plays.add([answer.value.gift]);
      const did = outcomeOf({ did: answer.value.did, why: answer.value.why });
      /* What was inside comes with the answer, from the open Act it carries; only an open whose answer was lost is read back (below). */
      finish(play, did, answer.value.inside);
      return;
    }
    if (answer !== undefined && !answer.uncertain) { setUnwrapping(play.id, false); setProblem({ box: play.id, words: answer.error }); return; }
    /* No answer: the open may have gone through, so read what the box's open Act says before anything more is offered. */
    try {
      const read = await api.cardEnds([play.id]);
      const found = read.find((a) => a.kind === 'open_gift' && a.payload.box === play.id);
      if (found) { finish(play, outcomeOf(found.payload), insideOf(found.payload.inside)); return; }
      setUnwrapping(play.id, false);
      setProblem({ box: play.id, words: LOST_SHUT });
    } catch {
      setUnwrapping(play.id, false);
      setProblem({ box: play.id, words: LOST_UNREAD });
    }
  };
  /* A refused or unread open leaves the box shut: the button was disabled while it was out, so focus is put back on it. */
  const problemOut = problem !== null && mine(problem.box)?.unwrapping === true;
  useEffect(() => { if (problem !== null && !problemOut) buttons.current.get(problem.box)?.focus(); }, [problem, problemOut]);
  useEffect(() => {
    if (!moved || !said.current) return;
    said.current.focus();
    for (const [box, e] of entries) if (e.moved) remember(memory, box, post.id, (was) => ({ ...was, moved: false }));
  }, [moved]); // eslint-disable-line react-hooks/exhaustive-deps
  /* The box's parts, in the content area's px: where it is drawn and where its mouth is. The area is the post's content area (a post's body, or an ORIGIN box's), or the slot where there is none. */
  const measure = (id: Id): { readonly area: HTMLElement; readonly geo: Geo } | null => {
    const host = slot.current, sprite = asides.current.get(id)?.querySelector('.dw-present-sprite');
    if (!host || !sprite) return null;
    const body = bodyOf(host), at = bodyBox(host, body), s = sprite.getBoundingClientRect(), h = host.getBoundingClientRect();
    const left = s.left - h.left - at.left, top = s.top - h.top - at.top, scale = s.width / manifest.frame.w;
    return { area: body ?? host, geo: { area: { width: at.w, height: at.h }, drawn: { left, top, width: s.width }, spout: { x: left + manifest.mouth.x * scale, y: top + manifest.mouth.y * scale } } };
  };
  /* The layer follows the content area (the chairs' layer is placed the same way). */
  useLayoutEffect(() => { if (layer.current && slot.current) placeLayer(layer.current, bodyBox(slot.current, bodyOf(slot.current))); });
  /* The box pops: where it is drawn is measured once, and the flag that says so is written first, so the remount the gift's landing causes finds it already kept. The confetti is thrown once it is owed
     (the burst's beat), from where the box was measured, and the owing is cleared before the throw, so a remount throws nothing again. */
  useEffect(() => {
    for (const [id] of entries) {
      const e = memory.boxes.get(id);
      const play = plays.find((p) => p.id === id);
      if (e === undefined || e.opening === null || e.opening === 'hush' || !acts || !play) continue;
      let geo = e.geo;
      if (geo === null) {
        const found = measure(id);
        if (found === null) continue;
        geo = found.geo;
        remember(memory, id, post.id, (was) => ({ ...was, geo }));
      }
      if (e.confetti) {
        const host = slot.current;
        if (!host) continue;
        remember(memory, id, post.id, (was) => ({ ...was, confetti: false }));
        const wrapping = wrappingOf(play.config);
        throwConfetti(bodyOf(host) ?? host, confettiPieces(seedOf(id), { w: geo.area.width, h: geo.area.height }, [paperOf(wrapping.paper).hex, ribbonOf(wrapping.ribbon).hex, TUNING.confetti.gold, TUNING.confetti.white]));
      }
    }
  });
  /* The rattle: one loop while a box of this post has its request out, fading out when none has and on unmount. A remount (the gift's landing) stops this one and starts the next, so one is ever looping. */
  const rattling = entries.find(([, e]) => e.unwrapping)?.[0] ?? null;
  useEffect(() => {
    if (rattling === null) return;
    const h = soundNow.current.loop('present-for-you.rattle', { ...SOUND_GROUP, id: rattling });
    h.setGain(1);
    return () => h.stop(RATTLE_FADE_MS);
  }, [rattling]);
  /* The sheets an open draws (the open box, the flying lid) are tinted and decoded once the author's box is drawn, after its rest sheet, so the pop is drawn on the frame it sounds; they are let go once the
     box is over. Every author's box warms the same two, whatever it holds. */
  const warming = live.find((p) => acts && mine(p.id)?.gone !== true);
  const warmKey = warming === undefined ? null : `${warming.id}|${JSON.stringify(warming.config)}`;
  useEffect(() => (warmKey === null || warming === undefined ? undefined : warmSheets(wrappingOf(warming.config))), [warmKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const openRef = useRef(open);
  openRef.current = open;
  const first = live[0];

  /* The Lens says what the box is and how it ends; the author's Open is also its control. A moment says it with no control. */
  useEffect(() => {
    if (!shown || !first) { show(null); return; }
    const view: CardView = {
      progress: null, state: acts ? STATE_YOURS : forWords(author), ends: acts ? ENDS_YOURS : endsWords(author), yours: acts, notes: {},
      controls: acts ? [{ kind: 'press', label: 'Open', run: () => { void openRef.current(first); } }] : [],
    };
    show(view);
    return () => show(null);
  }, [shown, first?.id, acts, author, show]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (shown && moment === null && !still) met(); }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!shown && outcomes.length === 0) return <>{children}</>;
  return (
    <>
      {children}
      <div className={`dw-present-slot${revealing && acts ? ' is-revealing' : ''}`} ref={slot}>
        <div className="dw-present-layer" ref={layer} data-kb-effect-ink="" aria-hidden="true">
          {entries.map(([id, e]) => {
            const play = plays.find((p) => p.id === id);
            if (!acts || !play || e.geo === null) return null;
            return (
              <span key={id}>
                {e.lid && <Lid wrapping={wrappingOf(play.config)} play={id} area={e.geo.area} drawn={e.geo.drawn} onDone={() => remember(memory, id, post.id, (was) => ({ ...was, lid: false }))} />}
                {e.fizzle && <span className="dw-present-fizzle" style={{ left: `${e.geo.spout.x}px`, top: `${e.geo.spout.y}px` }} onAnimationEnd={() => remember(memory, id, post.id, (was) => ({ ...was, fizzle: false }))} />}
              </span>
            );
          })}
        </div>
        {slot.current && entries.map(([id, e]) => (acts && e.smoke && e.geo !== null ? <Puff key={id} host={slot.current!} place={place} spout={e.geo.spout} fadeMs={PUFF_FADE_MS} done={() => remember(memory, id, post.id, (was) => ({ ...was, smoke: false }))} /> : null))}
        {live.map((play) => (
          <aside key={play.id} ref={(el) => { if (el) asides.current.set(play.id, el); else asides.current.delete(play.id); }} className={`dw-present${mine(play.id)?.opening === 'fade' && acts ? ' is-fading' : ''}`} aria-label={acts ? STATE_YOURS : forWords(author)}>
            <Box wrapping={wrappingOf(play.config)} state={!acts ? 'rest' : mine(play.id)?.opening === 'hush' ? 'rest' : mine(play.id)?.opening != null ? 'open' : mine(play.id)?.unwrapping === true ? 'shake' : 'rest'} onOpened={mine(play.id)?.opening === 'open' ? () => opened(play) : undefined} />
            <div className="dw-present-words">
              <p className="dw-present-line">{acts ? STATE_YOURS : forWords(author)}</p>
              {acts && <p className="dw-present-note">{OPEN_NOTE}</p>}
              {acts && (
                <button type="button" className="dw-present-open" ref={(el) => { if (el) buttons.current.set(play.id, el); else buttons.current.delete(play.id); }} disabled={busy(play.id)} onClick={() => void open(play)} aria-describedby={problem?.box === play.id ? `${play.id}-present-problem` : undefined}>Open</button>
              )}
              {problem?.box === play.id && <RefusalLine id={`${play.id}-present-problem`} className="dw-present-problem">{problem.words}</RefusalLine>}
            </div>
          </aside>
        ))}
        {outcomes.length > 0 && (
          <div className="dw-present-outcomes" role="status" tabIndex={-1} ref={said}>
            {outcomes.map((o) => (
              <div key={o.box} className={`dw-present-outcome${revealing && acts ? ' is-arriving' : ''}`}>
                {o.inside !== null && moment === null && <Reveal inside={o.inside} lift={!reduced} />}
                <p className="dw-present-said">{o.words}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
