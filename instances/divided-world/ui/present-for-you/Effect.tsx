/**
 * Present For You's box (docs/plans/2026-11-27-season-two-cards-plan.md, Task 12, docs/plans/2026-12-05-present-renders-design.md, section 3, and docs/plans/2026-12-13-paper-confetti-design.md, section 5): a rendered present
 * (`Box.tsx`, the giver's paper and ribbon on a sprite sheet) drawn under the post's words, centered, 10.5rem wide and never more than half the content area's width, with nothing beside it. It fills nothing: its room
 * is a block after the words inside the content area and the box is drawn over that room, so no effect's frame is broken and nothing it holds covers a reader's controls. The words are drawn exactly as they would be without it.
 *
 * The box is one button named `BOX_NAME`, drawn the same for every reader (its attributes, its description and the sheet it warms do not depend on who reads), so anyone is tempted to press it. What a press brings is
 * `pressOf`'s (press.ts): from the reader's own screen, a reader who is not the post's author is denied (the box shakes and rattles for `DENY_MS` and the glass's tooltip says whose it is; no request is made and nothing is
 * written to the box's memory, so no other effect reads the denial as an open in flight), and the author is asked (the glass's Overlay) before anything is sent. In a moment and in History the box is a picture and no button.
 *
 * `Open it` asks the database to open the box (`openGift`), and the box shakes for as long as that request or the asking after it is out: no longer on a refusal, no answer
 * to the asking or an asking that finds the box still shut (it settles on its rest frame and the refusal is said as ever), and not at all in a moment, in History or under reduced motion. The open's shake is the author's screen's alone;
 * a reader who is not the author gets only a denial's short shake (`DENY_MS`), which is the presser's own screen's.
 * An open with no answer is not guessed at (docs/plans/2026-12-24-one-press-design.md, section 3): it is kept (engine/ui/data/unanswered.ts) and asked after at once, on the next Open and when the page asks
 * (back online, seen again, loaded anew). One that landed goes on as an answer would, unless the page already draws the box opened, when it is dropped with nothing replayed; one that did not leaves the box shut.
 *
 * The answer opens the box, in beats a reader can follow (timing.ts): the box settles still for a breath, then pops (its opening frames, the lid thrown by `Lid.tsx`, the pop), then the burst goes off,
 * read from the open Act's `inside` by `burstOf` and from nothing else: confetti (It's Curtains',
 * thrown from the content area) for a sweet card and any gear, Steel Chair's puff from the box's mouth, clearing over 3 s, for a salty one, both for pepperoni, and a small gray fizzle for a gift that
 * came back. Nothing in the unwrap is computed before the answer names what was inside: the shake and the box are the same whatever it holds, and the burst's flags are written by the answer. The open box holds
 * while the burst plays out, then it fades and the gift rises out of it, in the box's own place, centered (`Reveal`; the line that says what it was sits under it); the gift lands as the giver's play, which the open's answer carries and the thread's channel brings too. A gift that landed on the post says no line: the post's marks and the Lens say what landed, and focus goes to the post's present mark, its box fading where it stood. A gift that could not land is said in a line that
 * stays while the page does, under the box, centered. The Lens says "A present for {author}" to a reader, and its Open control asks the same question the box's press does.
 *
 * Where it is drawn. The box fills nothing. It and the pieces that leave it are drawn in the content area's effect bands (docs/plans/2026-12-18-effect-bands-design.md, section 2; engine/ui/cards/effect-bands.ts): the box in
 * `surface` (one slot for its play, no piece name), the lid in `thrown` (piece `lid`), the puff and the fizzle in `air`, each in a slot of its own that fills the content area's padding box, in a thread and in a spun
 * thread's ORIGIN box alike, and the host element (the slot `position: relative` after the words) where there is no area. The words' flow keeps only the box's room (`.dw-present-room`, the box's own size,
 * so the post's layout is what it was) and the refusal line under it; the box is placed over the room at the room's offset from its `surface` slot and the room's width (`OnSurface`), measured after
 * every commit and when the room or the area is resized. The slot takes no pointer, so the box takes its own; its button is reached after the post's words, as a band's pieces are (the design, section 4). A slot has no clip, so the lid can leave the area through its top, which is the joke; the puff fills the content area border to border,
 * because Steel Chair's `Puff` is mounted with its `air` slot as its host and finds the area from it (`bodyOf`) and `place` is the post's own. The box's own `geo` is measured from the slot to the area's padding box
 * (`bodyBox`), which is where a band's slot is, so the lid's arc and the fizzle's place, which are in the area's px, are drawn as they were. The confetti is thrown on the page's one canvas, over every band.
 * The lid's arc, the fizzle and the puff's mouth are measured from the box's sprite where it is drawn, in its band, so they leave from the box's mouth. While the box fades its room leaves the flow
 * and lies over the gift's place, so the box, drawn over its room, stands where the gift rises. The lid, the puff and the fizzle take no pointer and are gone within seconds; only the opener has them.

 * Nothing acts in a moment or in History: the box is drawn as it was and is a picture, whoever the reader is said to be. A box whose open or end is known (`CardPlay.opened`, `reversed`) draws nothing at all.
 * Privacy: this screen never holds what the box holds until the answer names it.
 *
 * Sounds (plan Task 9, design section 4), in the group `present-for-you`. The rattle loops for as long as a box's request is out (`unwrapping`, which the memory keeps: an effect starts it when one is and stops it when
 * none is, and on unmount, so a refusal, a lost answer and a remount each leave exactly one loop or none). The answer's sounds are played once, by `finish`, which `arrive` reaches once for a box: the pop as the lid leaves, then
 * the ta-da with confetti, the extinguisher's hiss with the puff, the fizzle with a fizzle, each at its beat. They play in a group with room for all three at once (`ONE_SHOT`), so none fades out another:
 * the ta-da rings its whole length over the pop. A remount plays none again: the beats are timers that write to the memory, set once by the answer. Motion does not decide them: reduced motion shows no shake, lid or burst, and the game's sound settings
 * alone decide whether these sound, as It's Curtains' do.
 */
import { useSound } from '../../../../engine/ui/audio/sound.ts';
import { Fragment, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ThreadCtx } from '../../../../engine/ui/thread/context.ts';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { usePlayer } from '../../../../engine/ui/player.tsx';
import type { Id, KayfaApi } from '../../../../engine/ui/data/api.ts';
import { presses, type Kept, type Outcome as Came } from '../../../../engine/ui/data/unanswered.ts';
import { endingSentence } from '../../../../engine/ui/log/lines.ts';
import { cardNameOf } from '../../../../engine/rules/card-names.ts';
import { faceOf, withCardEconomy } from '../../../../engine/ui/cards/faces.ts';
import { Postcard } from '../../../../engine/ui/cards/Postcard.tsx';
import { CARD_GONE_WHY, markOf } from '../../../../engine/ui/cards/marks.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { bodyBox, bodyOf, unturned } from '../../../../engine/ui/cards/body.ts';
import { useBand, type EffectBand } from '../../../../engine/ui/cards/effect-bands.ts';
import { RefusalLine } from '../../../../engine/ui/glass/RefusalLine.tsx';
import { ButtonRow, GlassButton } from '../../../../engine/ui/glass/Button.tsx';
import { Overlay } from '../../../../engine/ui/glass/Overlay.tsx';
import { Tooltip } from '../../../../engine/ui/glass/Tooltip.tsx';
import { DEFAULT_WRAP, paperOf, ribbonOf, type Wrapping } from '../../cards/present-wrapping.ts';
import { presentForYou } from '../../cards/present-for-you.ts';
import { throwConfetti } from '../confetti/canvas.ts';
import { colorsOf, confettiThrow, seedOf } from '../confetti/paper.ts';
import { Puff } from '../steel-chair/Puff.tsx';
import manifest from './art/manifest.json';
import { burstOf, type Did } from './burst.ts';
import { Box } from './Box.tsx';
import { Lid } from './Lid.tsx';
import { releaseSheet, tintedSheet, warmSheets } from './sheets.ts';
import { ASK, BOX_NAME, DENY_MS, onlyWords, pressOf } from './press.ts';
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
/* A gift that landed on the post is told by the post's marks and drawn by its own effect, so its outcome says nothing (#1829): the empty line keeps the outcome region and draws no row, and focus goes to the post's present mark (#1844). */
const LANDED = '';
export const GIVEN_UNSEEN = "You opened it, and what was inside is yours: it's in your hand or your wardrobe.";
const gotCard = (name: string, was?: string): string => `You got ${endingSentence(name)} It's in your hand.${was === undefined ? '' : ` It was ${was} when it was wrapped.`}`;
const gotGear = (name: string): string => `You got ${endingSentence(name)} It's in your wardrobe.`;
/* A card that left the game while in the box went nowhere: card_leaves had already refunded or renamed the giver's copy (0463), so the line says only that. */
const returnedWords = (why: string | null, giver: string): string => why === CARD_GONE_WHY ? 'It held a card that has left the game.' : `It could not land${why ? `: ${why}` : ''}. It went back to ${giver}'s hand.`;

/** The wrapping a box was played with, or the default where its configuration is refused. */
const wrappingOf = (config: unknown): Wrapping => { const v = presentForYou.validateConfig?.(config); return v !== undefined && v.ok ? v.value : DEFAULT_WRAP; };

/** What an open came to: the gift landed, or went back with the words the refusal used. */
type Outcome = { readonly did: Did; readonly why: string | null };
const outcomeOf = (payload: Readonly<Record<string, unknown>>): Outcome => ({ did: payload.did === 'returned' ? 'returned' : payload.did === 'given' ? 'given' : 'landed', why: typeof payload.why === 'string' && payload.why !== '' ? payload.why : null });
/** What an open answers, and what the asking after one that landed answers. */
type Opened = Extract<Awaited<ReturnType<KayfaApi['openGift']>>, { ok: true }>['value'];
/** The kind a box's opens are kept under, one for each box: a press is asked after only where its own box's effect listens, so no other box's can take what came of it. */
const opensOf = (box: Id): string => `openGift:${box}`;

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

/**
 * A piece drawn in a band's slot of the content area the host stands in (engine/ui/cards/effect-bands.ts `useBand`): nothing until the slot arrives, then `children` is given the slot.
 * The slot is the engine's: it fills the area's padding box and takes no pointer, and the piece's place in the band is the play's `at`, so a later play's piece lands over an earlier one's.
 */
function InBand({ host, band, play, at, piece, children }: { readonly host: RefObject<HTMLElement | null>; readonly band: EffectBand; readonly play: Id; readonly at: string; readonly piece: string; readonly children: (slot: HTMLElement) => ReactNode }) {
  const into = useBand(host, band, { play, at, piece });
  return into === null ? null : <>{children(into)}</>;
}

/** Where a box is drawn in its `surface` slot: its room's offset from the slot's corner, and its room's width, in CSS px. */
type Place = { readonly left: number; readonly top: number; readonly width: number };
const samePlace = (a: Place, b: Place): boolean => Math.abs(a.left - b.left) < 0.01 && Math.abs(a.top - b.top) < 0.01 && Math.abs(a.width - b.width) < 0.01;

/**
 * A box drawn in its play's slot of the `surface` band (one piece for the play, so it is named by the play alone), over the room `room` holds for it in the words' flow. The slot fills the content
 * area's padding box (or the host, where there is no area), so the box is placed at the room's offset from the slot's own corner, at the room's width; the sprite's frame gives its height, which is the
 * room's. It is measured when the slot arrives and when something that moves the room changes (`className` and `roomMoved`: a fade takes the room out of the flow and into the gift's place, and a gift that landed puts it in place), and again when the room, the area or what stands above the room is resized (the words reflowing above it); a render that changes none of these reads nothing. Until the
 * first measure it is drawn hidden. The slot takes no pointer; the box sets its own (present.css).
 */
function OnSurface({ host, room, play, at, className, roomMoved, faceRef, children }: { readonly host: RefObject<HTMLElement | null>; readonly room: () => HTMLElement | null; readonly play: Id; readonly at: string; readonly className: string; readonly roomMoved: string; readonly faceRef: (el: HTMLElement | null) => void; readonly children: ReactNode }) {
  const into = useBand(host, 'surface', { play, at });
  const [place, setPlace] = useState<Place | null>(null);
  const roomNow = useRef(room);
  roomNow.current = room;
  const measure = useCallback(() => {
    const r = roomNow.current();
    if (into === null || r === null) return;
    const a = r.getBoundingClientRect(), s = into.getBoundingClientRect();
    const next = { left: a.left - s.left, top: a.top - s.top, width: a.width };
    setPlace((was) => (was !== null && samePlace(was, next) ? was : next));
  }, [into]);
  useLayoutEffect(() => { measure(); }, [measure, className, roomMoved]);
  useEffect(() => {
    const r = roomNow.current();
    if (into === null || r === null || typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(() => measure());
    watch.observe(r);
    /* The slot's layer is a child of the area (or of the host where there is none): the box the slot fills. */
    const area = into.parentElement?.parentElement;
    if (area) watch.observe(area);
    /* What stands above the box's slot in the flow (the post's words): it can grow inside the post's min-height and move the room down without resizing the room
       or the area. One that grows while another shrinks by as much moves nothing. */
    for (let above = host.current?.previousElementSibling; above; above = above.previousElementSibling) watch.observe(above);
    return () => watch.disconnect();
  }, [into, measure, host]);
  if (into === null) return null;
  const style = place === null ? { visibility: 'hidden' as const } : { left: `${place.left}px`, top: `${place.top}px`, width: `${place.width}px` };
  return createPortal(<aside ref={faceRef} className={`dw-present-face${className}`} style={style}>{children}</aside>, into);
}

export function PresentEffect({ post, plays, reader, moment, still, show, nameOf, place, holdLandings, children }: EffectProps) {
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
  /* Ends a box's request with the line that goes under it, or none. */
  const shut = (box: Id, problem: Entry['problem']): void => { if (problem !== null || memory.boxes.has(box)) remember(memory, box, post.id, (was) => ({ ...was, unwrapping: false, problem })); };
  /* Whether a box of this post is out (the request) or playing its open: its Open is off until it settles. */
  const busy = (id: Id): boolean => { const e = mine(id); return e !== undefined && (e.unwrapping || e.opening !== null); };
  /* What a press by a reader the box is not for sets off, kept here and nowhere in the box's shared memory: a denial is the presser's own screen's, so no other effect reads it as an open in flight (the rattle and the busy gate
     would follow it). `denied` is the box that shakes and rattles for DENY_MS, `tip` the tooltip's box and its restart count, `asking` the box whose question is on screen. */
  const [denied, setDenied] = useState<Id | null>(null);
  const [tip, setTip] = useState<{ readonly box: Id; readonly open: boolean; readonly n: number } | null>(null);
  const [asking, setAsking] = useState<Id | null>(null);
  const deniedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tipAt = useRef<HTMLElement | null>(null);
  /* A box this screen opened leaves its place: focus goes to the line that says what became of it (or, for a gift that landed and says none, the post's present mark), so a keyboard or screen reader reader is not dropped on the page. */
  const said = useRef<HTMLDivElement>(null);
  /* Each box's own Open, so a refusal puts focus back on the box it came from. */
  const buttons = useRef(new Map<Id, HTMLButtonElement>());
  /* Each box's drawn element (in its `surface` slot), so its sprite can be measured, and the room each holds in the words' flow; and the slot after the words, which the lid, the confetti's origin and the fizzle are measured against. */
  const faces = useRef(new Map<Id, HTMLElement>());
  const rooms = useRef(new Map<Id, HTMLElement>());
  const slot = useRef<HTMLDivElement>(null);
  const entries = [...boxes].filter(([, e]) => e.post === post.id);
  /* The box whose button is owed the focus: a press here left it shut. */
  const refocus = entries.find(([, e]) => e.problem?.focus === true)?.[0];
  /* What became of a box is said once the box has opened: its line and the gift rising wait for the open's last frame (a box opening is still drawn). */
  const outcomes = entries.flatMap(([box, e]) => (e.said === null || e.opening === 'hush' || e.opening === 'open' || e.opening === 'held' ? [] : [{ box, words: e.said, inside: e.inside }]));
  /* While a box fades the line and the gift are drawn over it, in its place, so the gift rises out of the box and nothing below moves. A gift that landed on the post has no line and no gift to take the
     box's place, so its box fades in its place, in the slot's flow (`is-in-place`, #1844): it draws nothing below the post, and the box and the slot's margin go together when the fade ends. */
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
  /* Whether a box can be pressed at all: not in a moment and not in History, where it is a picture. */
  const pressable = moment === null && !still;
  const acts = reader.author && pressable;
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
  const finish = (play: CardPlay, outcome: Outcome, inside: Inside | null, unasked: boolean) => {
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
    remember(memory, play.id, post.id, (was) => ({ ...was, said: line, inside: given ? inside : null, unasked, problem: null, unwrapping: false, ...(reduced ? { gone: true, moved: true } : { opening: 'hush' as const }) }));
    if (reduced) { void s.play('present-for-you.pop', ONE_SHOT); burstSound(); holdLandings(false); return; }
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

  /* An answer that comes after the effect unmounted takes no hold: the unmount's release has passed and nothing would let it go. */
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const hold = () => { if (mounted.current) holdLandings(true); };
  /* An open that landed, by its answer or by asking. Once for a box, however many effects hear of it: what it came to is in the memory. */
  const arrive = (play: CardPlay, value: Opened) => {
    const was = memory.boxes.get(play.id);
    if (was !== undefined && was.said !== null) return;
    /* The page already draws the box opened or ended, and no open of this screen's is out: nothing is replayed. */
    if (was?.unwrapping !== true && (play.opened || play.reversed)) { if (was !== undefined) remember(memory, play.id, post.id, () => null); return; }
    /* The gift the open answered with is added at once, so it shows though the thread's channel dropped; the channel's own copy lands in the same place. */
    hold();
    if (value.gift) thread?.plays.add([value.gift], { arrived: true });
    finish(play, outcomeOf({ did: value.did, why: value.why }), value.inside ?? null, was?.unwrapping !== true);
  };
  /* Asks what came of an open with no answer. True where nothing landed, so the box is still shut. */
  const nothingCame = async (play: CardPlay, account: Id, kept: Kept): Promise<boolean> => {
    const answer = await presses(api).settle(account, kept);
    if (!answer.ok) { shut(play.id, { words: answer.uncertain || answer.notSent ? LOST_UNREAD : answer.error, focus: true }); return false; }
    if (answer.value.did === 'landed') { arrive(play, answer.value.value as Opened); return false; }
    return true;
  };
  const open = async (play: CardPlay) => {
    if (!acts || busy(play.id)) return;
    const account = session.account ?? '';
    const store = presses(api);
    remember(memory, play.id, post.id, (was) => ({ ...was, problem: null, unwrapping: true }));
    /* An open of this box that got no answer is settled before another is made. */
    for (const kept of store.unanswered(account, opensOf(play.id), play.id, { any: true })) if (!(await nothingCame(play, account, kept))) return;
    const { answer, kept } = await store.make(account, { kind: opensOf(play.id), about: play.id, said: '', note: null }, () => api.openGift(play.id));
    if (answer.ok) { arrive(play, answer.value); return; }
    if (!answer.uncertain) { shut(play.id, { words: answer.error, focus: true }); return; }
    if (kept === null) { shut(play.id, { words: LOST_UNREAD, focus: true }); return; }
    if (await nothingCame(play, account, kept)) shut(play.id, { words: LOST_SHUT, focus: true });
  };
  /* What the page's own asking comes to, for this post's boxes (a press here says its own: the box is unwrapping). */
  const heard = useRef<(came: Came) => void>(() => {});
  heard.current = (came) => {
    const play = plays.find((p) => p.id === came.kept.about);
    if (play === undefined) return;
    if (came.came === 'landed') { arrive(play, came.value as Opened); return; }
    if (memory.boxes.get(play.id)?.unwrapping === true || play.opened || play.reversed) return;
    shut(play.id, came.came === 'nothing' ? { words: LOST_SHUT, focus: false } : null);
  };
  /* Only the opener's screen listens, to each of its post's boxes (an opened one too, so its press is dropped). Each `listen` asks, so a box is listened to once for as long as it is here. */
  const listening = useRef(new Map<Id, () => void>());
  const theirs = acts ? plays.map((p) => p.id).join(' ') : '';
  useEffect(() => {
    const now = new Set(theirs === '' ? [] : theirs.split(' '));
    for (const [box, stop] of listening.current) if (!now.has(box)) { stop(); listening.current.delete(box); }
    for (const box of now) if (!listening.current.has(box)) listening.current.set(box, presses(api).listen(opensOf(box), (came) => heard.current(came)));
  }, [api, theirs]);
  useEffect(() => () => { for (const stop of listening.current.values()) stop(); listening.current.clear(); }, [api]);
  /* The gift is thrown at the post as the box fades: the post's landings are held from the answer (`open`) until the box is gone (the memory's `gone`, which clears `opening`), and every path that
   * ends the unwrap releases: reduced motion at once (`finish`), a remount (the new mount reads the memory and holds again), and unmount. A refusal and a lost answer never took the hold. */
  const unwrapPlaying = entries.some(([, e]) => e.opening !== null);
  const holding = useRef(false);
  useEffect(() => {
    if (unwrapPlaying) { holding.current = true; holdLandings(true); } else if (holding.current) { holding.current = false; holdLandings(false); }
  }, [unwrapPlaying, holdLandings]);
  useEffect(() => () => { if (holding.current) { holding.current = false; holdLandings(false); } }, [holdLandings]);
  /* A refused or unread open leaves the box shut: the button was disabled while it was out, so focus is put back on it. */
  useEffect(() => {
    if (refocus === undefined) return;
    buttons.current.get(refocus)?.focus();
    remember(memory, refocus, post.id, (was) => ({ ...was, problem: was.problem && { ...was.problem, focus: false } }));
  }, [refocus]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!moved || !said.current) return;
    /* A gift that landed on the post says nothing here, so focus goes to the post's present mark, which says what the box held and where it went (the owner's answer on #1844), not to a region with nothing in it.
       Where any box that left says something, or the post has no such mark, focus goes to the line. */
    const quiet = entries.every(([, e]) => !e.moved || e.said === LANDED);
    /* A box the page opened by itself, with no press, leaves the focus where the reader has it: only a box that had it, now gone, passes it on. */
    const elsewhere = entries.some(([, e]) => e.moved && e.unasked) && document.activeElement !== null && document.activeElement !== document.body;
    if (!elsewhere) (quiet ? markOf(said.current, presentForYou.key) ?? said.current : said.current).focus();
    for (const [box, e] of entries) if (e.moved) remember(memory, box, post.id, (was) => ({ ...was, moved: false }));
  }, [moved]); // eslint-disable-line react-hooks/exhaustive-deps
  /* The box's parts, in the content area's px: where it is drawn and where its mouth is. The area is the post's content area (a post's body, or an ORIGIN box's), or the slot where there is none. */
  const measure = (id: Id): { readonly area: HTMLElement; readonly geo: Geo } | null => {
    const host = slot.current, sprite = faces.current.get(id)?.querySelector('.dw-present-sprite');
    if (!host || !sprite) return null;
    const body = bodyOf(host), at = bodyBox(host, body);
    /* With the row laid flat, as the area is read. */
    const [s, h] = unturned(host, () => [sprite.getBoundingClientRect(), host.getBoundingClientRect()] as const);
    const left = s.left - h.left - at.left, top = s.top - h.top - at.top, scale = s.width / manifest.frame.w;
    return { area: body ?? host, geo: { area: { width: at.w, height: at.h }, drawn: { left, top, width: s.width }, spout: { x: left + manifest.mouth.x * scale, y: top + manifest.mouth.y * scale } } };
  };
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
        throwConfetti(bodyOf(host) ?? host, confettiThrow(seedOf(id), { w: geo.area.width, h: geo.area.height }, colorsOf([paperOf(wrapping.paper).hex, ribbonOf(wrapping.ribbon).hex]), { kind: 'mouth', ...geo.spout }));
      }
    }
  });
  /* The rattle: one loop while a box of this post has its request out, or while a denied press shakes one (DENY_MS), fading out when none has and on unmount. A remount (the gift's landing) stops this one and starts the next, so one is ever looping. */
  const rattling = entries.find(([, e]) => e.unwrapping)?.[0] ?? denied;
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
  /* The shake sheet is warmed when a reader first points at, focuses or presses a box, for every reader alike (a request that depends on who reads would say who can open it). Each answered ask is let go on unmount. */
  const shakeAsked = useRef(new Set<string>());
  const shakeHeld = useRef<Wrapping[]>([]);
  const unmounted = useRef(false);
  const warmShake = (play: CardPlay): void => {
    const wrapping = wrappingOf(play.config);
    const key = `${wrapping.paper}|${wrapping.ribbon}`;
    if (shakeAsked.current.has(key)) return;
    shakeAsked.current.add(key);
    void tintedSheet('shake', wrapping).then((url) => {
      if (url === null) return;
      if (unmounted.current) releaseSheet('shake', wrapping); else shakeHeld.current.push(wrapping);
    });
  };
  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      for (const w of shakeHeld.current.splice(0)) releaseSheet('shake', w);
      if (deniedTimer.current !== null) clearTimeout(deniedTimer.current);
    };
  }, []);
  /* The question, for the author's press and the Lens's Open: nothing is sent until its Open it. */
  const ask = (play: CardPlay): void => { if (pressOf({ live: pressable, acts: reader.author, busy: busy(play.id) }) === 'ask') setAsking(play.id); };
  /* A press by a reader the box is not for: the box shakes and rattles for DENY_MS (not at all under reduced motion, which keeps the tooltip), and a press while it stands gives it a fresh 3 seconds and shakes again. */
  const deny = (play: CardPlay): void => {
    tipAt.current = buttons.current.get(play.id) ?? null;
    setTip((t) => ({ box: play.id, open: true, n: (t?.n ?? 0) + 1 }));
    setDenied(play.id);
    if (deniedTimer.current !== null) clearTimeout(deniedTimer.current);
    deniedTimer.current = setTimeout(() => { deniedTimer.current = null; setDenied(null); }, DENY_MS);
  };
  const pressed = (play: CardPlay): void => {
    warmShake(play);
    const what = pressOf({ live: pressable, acts: reader.author, busy: busy(play.id) });
    if (what === 'deny') deny(play);
    else if (what === 'ask') ask(play);
  };
  const askRef = useRef(ask);
  askRef.current = ask;
  const first = live[0];
  /* A box that leaves `live` (opened on another screen, reversed, ended by an admin) takes this screen's local state about it along: its tooltip, its denial (and the denial's rattle and timer) and its question. */
  const stands = (id: Id | null): boolean => id !== null && live.some((p) => p.id === id);
  useEffect(() => {
    if (tip !== null && !stands(tip.box)) setTip(null);
    if (denied !== null && !stands(denied)) { setDenied(null); if (deniedTimer.current !== null) { clearTimeout(deniedTimer.current); deniedTimer.current = null; } }
    if (asking !== null && !stands(asking)) setAsking(null);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /* The Lens says what the box is and how it ends; the author's Open is also its control, and asks the box's question. A moment says it with no control. */
  useEffect(() => {
    if (!shown || !first) { show(null); return; }
    const view: CardView = {
      progress: null, state: acts ? STATE_YOURS : forWords(author), ends: acts ? ENDS_YOURS : endsWords(author), yours: acts, notes: {},
      controls: acts ? [{ kind: 'press', label: 'Open', run: () => { askRef.current(first); } }] : [],
    };
    show(view);
    return () => show(null);
  }, [shown, first?.id, acts, author, show]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!shown && outcomes.length === 0) return <>{children}</>;
  /* The outcomes that have words: a gift that landed says none, and its region is kept only for focus. */
  const spoken = outcomes.filter((o) => o.words !== '');
  return (
    <>
      {children}
      <div className={`dw-present-slot${revealing && acts ? ' is-revealing' : ''}${!shown && spoken.length === 0 ? ' is-quiet' : ''}`} ref={slot}>
        {entries.map(([id, e]) => {
          const play = plays.find((p) => p.id === id);
          if (!acts || !play || e.geo === null) return null;
          const geo = e.geo, wrapping = wrappingOf(play.config);
          /* Each piece is in its band's slot of the content area (effect-bands.ts): the lid that leaves in `thrown`, the puff and the fizzle in `air`. The slot fills the content area's padding box, which is the box `geo` is measured in. */
          return (
            <Fragment key={id}>
              {e.lid && (
                <InBand host={slot} band="thrown" play={id} at={play.playedAt} piece="lid">
                  {(into) => createPortal(
                    <div className="dw-present-layer" aria-hidden="true">
                      <Lid wrapping={wrapping} play={id} area={geo.area} drawn={geo.drawn} onDone={() => remember(memory, id, post.id, (was) => ({ ...was, lid: false }))} />
                    </div>, into)}
                </InBand>
              )}
              {e.fizzle && (
                <InBand host={slot} band="air" play={id} at={play.playedAt} piece="fizzle">
                  {(into) => createPortal(
                    <div className="dw-present-layer" aria-hidden="true">
                      <span className="dw-present-fizzle" style={{ left: `${geo.spout.x}px`, top: `${geo.spout.y}px` }} onAnimationEnd={() => remember(memory, id, post.id, (was) => ({ ...was, fizzle: false }))} />
                    </div>, into)}
                </InBand>
              )}
              {e.smoke && (
                <InBand host={slot} band="air" play={id} at={play.playedAt} piece="puff">
                  {(into) => <Puff host={into} place={place} spout={geo.spout} fadeMs={PUFF_FADE_MS} done={() => remember(memory, id, post.id, (was) => ({ ...was, smoke: false }))} />}
                </InBand>
              )}
            </Fragment>
          );
        })}
        {live.map((play) => {
          const wrapping = wrappingOf(play.config);
          const sprite = (state: 'rest' | 'shake' | 'open', onOpened?: () => void) => <Box wrapping={wrapping} state={state} onOpened={onOpened} />;
          const fading = mine(play.id)?.opening === 'fade' && acts;
          /* The room the box keeps in the words' flow, with the refusal line under it; the box itself is drawn in its `surface` slot over the room (`OnSurface`). */
          return (
            <div key={play.id} className={`dw-present${fading ? ` is-fading${mine(play.id)?.said === LANDED ? ' is-in-place' : ''}` : ''}`}>
              <span className="dw-present-room" aria-hidden="true" ref={(el) => { if (el) rooms.current.set(play.id, el); else rooms.current.delete(play.id); }} />
              {mine(play.id)?.problem && <RefusalLine id={`${play.id}-present-problem`} className="dw-present-problem">{mine(play.id)!.problem!.words}</RefusalLine>}
              <OnSurface host={slot} room={() => rooms.current.get(play.id) ?? null} play={play.id} at={play.playedAt} className={fading ? ' is-fading' : ''} roomMoved={fading ? (mine(play.id)?.said === LANDED ? 'in-place' : 'fading') : ''} faceRef={(el) => { if (el) faces.current.set(play.id, el); else faces.current.delete(play.id); }}>
                {pressable ? (
                  <button type="button" className="dw-present-box" aria-label={BOX_NAME} ref={(el) => { if (el) buttons.current.set(play.id, el); else buttons.current.delete(play.id); }} aria-disabled={busy(play.id) || undefined} aria-describedby={mine(play.id)?.problem ? `${play.id}-present-problem` : undefined} onPointerEnter={() => warmShake(play)} onFocus={() => warmShake(play)} onClick={() => pressed(play)}>
                    {sprite(!acts ? (denied === play.id && !reduced ? 'shake' : 'rest') : mine(play.id)?.opening === 'hush' ? 'rest' : mine(play.id)?.opening != null ? 'open' : mine(play.id)?.unwrapping === true ? 'shake' : 'rest', mine(play.id)?.opening === 'open' ? () => opened(play) : undefined)}
                  </button>
                ) : (
                  <span className="dw-present-box" role="img" aria-label={BOX_NAME}>{sprite('rest')}</span>
                )}
              </OnSurface>
            </div>
          );
        })}
        {tip !== null && <Tooltip key={tip.box} anchor={tipAt} open={tip.open} onClose={() => setTip((t) => (t === null ? t : { ...t, open: false }))} restart={tip.n}>{onlyWords(author)}</Tooltip>}
        {asking !== null && live.some((p) => p.id === asking) && (
          <Overlay title={ASK.title} surface="effect" closeAt="none" className="dw-present-ask-overlay" onClose={() => setAsking(null)} returnFocusTo={() => buttons.current.get(asking) ?? null}>
            <div className="dw-present-ask">
              <span className="dw-present-ask-box" aria-hidden="true"><Box wrapping={wrappingOf(live.find((p) => p.id === asking)!.config)} state="rest" /></span>
              <p className="dw-present-ask-words">{ASK.words}</p>
            </div>
            <div className="dw-present-ask-foot">
              <ButtonRow>
                <GlassButton kind="primary" onClick={() => { const play = live.find((p) => p.id === asking); setAsking(null); if (play) void open(play); }}>{ASK.yes}</GlassButton>
                <GlassButton onClick={() => setAsking(null)}>{ASK.no}</GlassButton>
              </ButtonRow>
            </div>
          </Overlay>
        )}
        {outcomes.length > 0 && (
          <div className="dw-present-outcomes" role="status" tabIndex={-1} ref={said}>
            {spoken.map((o) => (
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
