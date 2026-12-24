/**
 * Stick Around's full-screen view (screens design, section 10 as amended 2026-10-30): the held post lifted out of its
 * thread into a glass view of its own, on the `effect` smoke, with the thread dimmed and inert behind it (Overlay).
 *
 * The post scrolls inside the view, so a long post is read whole there, and the caster's checkbox stands at its end.
 * In the view's foot are the bar (`progressbar "Break free"`) and a BREAK FREE button. Only scrolling pushed past an end
 * of the post fills the bar (hold.ts, `pushPastEnd`), counted by the distance it would have scrolled, so wheel, touch,
 * trackpad and the keyboard's scrolling keys all count alike; the bar drains at a constant rate (`barStep`). A full bar
 * frees the reader for this visit, on the side they were pushing toward. The button fills it by presses against the same
 * drain, so the way for a keyboard or a screen reader costs about what scrolling does.
 *
 * It is a dialog with no Close: its ways out are the bar, the checkbox, and leaving the page, and it says so. Esc, which
 * would otherwise close it, breaks free instead (the owner's answer on the view's story, #74): each Esc keydown is one press
 * of BREAK FREE, through the same press gap and against the same drain, so Esc costs what the button costs and a held key's
 * auto-repeat counts no more than as many presses would. An Esc that closed it would be a free way out.
 *
 * The view is a takeover's (marks-and-the-lens design, section 4): the post's head carries the post's marks (`marks`), and a mark
 * opens the Lens in the overlay beside this dialog's box (`LensHost` names the element; the box's chamfer would clip it inside), where
 * focus is held (the layer counts it) and the page behind is inert. Scrolling and keys typed in the Lens are the Lens's own and push nothing past the post, and Esc in it closes the Lens (the float
 * answers the key first, glass/Float.tsx), so the next Esc is a press of Break free again. The post's words are not drawn here: they
 * are moved into `words` by the effect (Effect.tsx), so nothing in them is drawn again.
 *
 * Under a rewind's picture the view's panel is one of the pieces the rewind brought back (`panel`): the tape lies on the glass, out to the box's cut corners (Overlay's `onOver`), and its read-out stands in the title bar.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode, type RefCallback } from 'react';
import { useIsPresent } from 'motion/react';
import type { CardPlay, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { LensHost } from '../../../../engine/ui/cards/Lens.tsx';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { Act } from '../../../../engine/ui/data/api.ts';
import { GlassButton } from '../../../../engine/ui/glass/Button.tsx';
import { Overlay } from '../../../../engine/ui/glass/Overlay.tsx';
import { Pane } from '../../../../engine/ui/glass/Pane.tsx';
import { when } from '../../../../engine/ui/thread/lines.tsx';
import { stickAround } from '../../cards/stick-around.ts';
import type { HoldStageValue } from './Effect.tsx';
import { barStep, countPresses, FULL, pushPastEnd } from '../../cards/stick-around/hold.ts';
import { RefusalLine } from '../../../../engine/ui/glass/RefusalLine.tsx';

/** What a scrolling key scrolls by, as the browser would: a line of arrows, or most of a screen for a page. */
const ARROW = 48;
const PAGE = 0.9;

/** The bar is announced to a screen reader in steps of this many percent; the drawn bar is smooth. */
const ANNOUNCE_STEP = 10;

/* The Lens says the same ways out in `LENS_ENDS` (Effect.tsx): change one, change both. */
export const WAYS_OUT = 'Scroll past either end of the post, press Break free, or check the box.';
/** What the view says after an Esc, and after a press on the dimmed page behind: the first is a way out, the second is not. */
const ON_ESC = `Esc breaks free, like the Break free button: each press fills the bar a little, and it drains when you stop. ${WAYS_OUT}`;
const ON_PAGE = `Pressing the page behind does not close this. ${WAYS_OUT}`;

const sentenceOf = (play: CardPlay): string => {
  const given = stickAround.validateConfig(play.config);
  return given.ok ? given.value.sentence : (stickAround.validateConfig({}) as { value: { sentence: string } }).value.sentence;
};

interface Props {
  readonly post: Act;
  readonly play: CardPlay;
  readonly stage: HoldStageValue;
  readonly release: EffectProps['release'];
  /** The bar filled: the reader is free for this visit; `pushed` is the last push's direction (positive down). */
  readonly onBreakFree: (pushed: number) => void;
  /** The post's marks, drawn in its head. */
  readonly marks: ReactNode;
  /** Told the element the post's words are moved into, and null when it goes (they are drawn once, by the effect, and never here). */
  readonly words: RefCallback<HTMLDivElement>;
  /**
   * Told the elements of the view's post box a moment's slot is made of (engine/ui/cards/moment-slot.tsx): the div the plate is portaled into, and the box the edge surrounds,
   * each null when it goes. The view gives them, and the effect gives the moment's frame the slot they make.
   */
  readonly slot: { readonly plate: RefCallback<HTMLDivElement>; readonly frame: RefCallback<HTMLElement> };
  /**
   * Given only under a rewind's picture (`EffectProps.panel`): the view then makes an element over its box and one in its title bar, between the title and the caster's tag, and says them for as long as it is up (not while it leaves, when another
   * play's view may already have said its own).
   */
  readonly panel?: EffectProps['panel'];
}

export function HoldView({ post, play, stage, release, onBreakFree, marks, words, slot, panel }: Props) {
  const { api } = useKayfa();
  const [over, setOver] = useState<HTMLElement | null>(null);
  const [line, setLine] = useState<HTMLElement | null>(null);
  const present = useIsPresent();
  useLayoutEffect(() => {
    if (!panel || !present || !over || !line) return undefined;
    panel({ over, line });
    return () => panel(null);
  }, [panel, present, over, line]);
  const frozen = stage.mode === 'view';
  const [level, setLevel] = useState(stage.mode === 'view' ? stage.level : 0);
  const [names, setNames] = useState<{ author: string; caster: string }>({ author: 'A character', caster: 'A character' });
  const [checked, setChecked] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  /* Where the Lens renders: beside the dialog's box, in the overlay (Overlay's `onBeside`). */
  const [lensHost, setLensHost] = useState<HTMLElement | null>(null);
  const touchY = useRef<number | null>(null);
  /* What the reader has done since the last frame, and where the bar has got to: read by the frame loop, written by events. */
  const input = useRef({ pushed: 0, lastPush: 1, presses: [] as number[], lastCounted: -Infinity });
  const told = useRef(onBreakFree);
  told.current = onBreakFree;
  const id = useId();

  useEffect(() => {
    const ids = [post.character, play.caster].filter((c): c is string => c !== null);
    void api.characters(ids).then((found) => {
      const name = (c: string | null) => found.find((f) => f.id === c)?.name ?? 'A character';
      setNames({ author: name(post.character), caster: name(play.caster) });
    }, () => { /* the names are decoration; the view stands without them */ });
  }, [api, post.character, play.caster]);

  /* A staged view may start partway through a long post. */
  useEffect(() => {
    const el = scroller.current;
    if (el && stage.mode === 'view' && stage.scrolled !== undefined) el.scrollTop = (el.scrollHeight - el.clientHeight) * stage.scrolled;
  }, [stage]);

  /* The frame loop: each frame steps the bar by what came in, and frees the reader when it is full. */
  useEffect(() => {
    if (frozen) return;
    let frame = 0;
    let last = performance.now();
    let at = 0;
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      /* A frame of no time counts nothing, so what came in waits for the next. */
      if (dt > 0) {
        last = now;
        const i = input.current;
        const counted = countPresses(i.presses, i.lastCounted);
        at = barStep(at, { push: i.pushed, screen: scroller.current?.clientHeight ?? window.innerHeight, presses: counted.counted }, dt);
        i.lastCounted = counted.lastCountedMs;
        i.pushed = 0;
        i.presses = [];
        setLevel(at);
        if (at >= FULL) { told.current(i.lastPush); return; }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [frozen]);

  /* A scroll the reader asked for, in pixels (positive down): the post takes what it can, and the rest is pushed past its end. */
  const asked = useCallback((delta: number, apply: boolean) => {
    const el = scroller.current;
    if (!el || delta === 0 || !Number.isFinite(delta)) return;
    const { offset, push } = pushPastEnd({ offset: el.scrollTop, max: el.scrollHeight - el.clientHeight }, delta);
    if (apply) el.scrollTop = offset;
    if (push !== 0) {
      input.current.pushed += Math.abs(push);
      input.current.lastPush = push;
    }
  }, []);

  /*
   * Wheel, touch and the scrolling keys are heard natively on the view's inner element, not through React: the post's words are drawn
   * by a portal that belongs to the thread's tree and sits in this element's DOM, and DOM bubbling follows where the words are, so
   * input over the text counts like input over the scroller whichever tree they were drawn from. The Lens stands outside this element
   * (beside the dialog's box), so what is typed or scrolled in it is never counted here.
   */
  const inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const onWheel = (e: globalThis.WheelEvent) => {
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? (scroller.current?.clientHeight ?? 1) : 1;
      asked(e.deltaY * unit, false);
    };
    const onTouchStart = (e: globalThis.TouchEvent) => { touchY.current = e.touches[0]?.clientY ?? null; };
    const onTouchMove = (e: globalThis.TouchEvent) => {
      const y = e.touches[0]?.clientY;
      if (y === undefined || touchY.current === null) return;
      asked(touchY.current - y, false);
      touchY.current = y;
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const room = scroller.current?.clientHeight ?? 0;
      const onControl = e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement;
      let delta = 0;
      if (e.key === 'ArrowDown') delta = ARROW;
      else if (e.key === 'ArrowUp') delta = -ARROW;
      else if (e.key === 'PageDown') delta = room * PAGE;
      else if (e.key === 'PageUp') delta = -room * PAGE;
      else if (e.key === ' ' && !onControl) delta = e.shiftKey ? -room * PAGE : room * PAGE;
      if (delta === 0) return;
      /* A focused control would scroll nothing, so the key is answered here, as the focused post would have answered it. */
      e.preventDefault();
      asked(delta, true);
    };
    el.addEventListener('wheel', onWheel, { passive: true });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('keydown', onKeyDown);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('keydown', onKeyDown);
    };
  }, [asked]);

  const press = (e: { timeStamp: number }) => { input.current.presses.push(e.timeStamp); };

  const certify = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!e.target.checked) return;
    setChecked(true);
    setRefused(null);
    const done = await release(play.id);
    if (!done.ok) { setChecked(false); setRefused(done.error); }
  };

  /*
   * Esc is a press of BREAK FREE. The glass's modal layer answers Esc first, on the document in the capture phase, by calling
   * `onClose` (which a press on the dimmed page calls too); this listener, added before the layer's (a layout effect runs
   * before the layer's), notes the Esc so `onClose` knows which it was, and counts the keydown as a press. Every keydown
   * counts, repeats included: the press gap is what keeps a held key from filling the bar faster than tapping would.
   */
  const hint = useRef<ReturnType<typeof setTimeout> | null>(null);
  const escaping = useRef(false);
  const say = (words: string) => {
    setSaid(words);
    if (hint.current !== null) clearTimeout(hint.current);
    hint.current = setTimeout(() => setSaid(null), 3500);
  };
  useLayoutEffect(() => {
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      /* The layer's listener, which also claims the Esc, is added after the view is painted; a key that comes first would reach the
       * board's Esc (the Menu) and take the reader out of the thread. This one is there from the commit, so it claims the Esc too. */
      e.preventDefault();
      escaping.current = true;
      /* Cleared by a timer: a real key event's microtasks run between its listeners, so a microtask would clear it before the layer's. */
      setTimeout(() => { escaping.current = false; }, 0);
      input.current.presses.push(e.timeStamp);
      say(ON_ESC);
    };
    document.addEventListener('keydown', onEsc, true);
    return () => document.removeEventListener('keydown', onEsc, true);
  }, []);
  const onClose = () => { if (!escaping.current) say(ON_PAGE); };
  useEffect(() => () => { if (hint.current !== null) clearTimeout(hint.current); }, []);

  const clamped = Math.min(Math.max(level, 0), FULL);
  const percent = Math.round(clamped * 100);
  /* A screen reader is told of the bar in tens: every frame's change would be a stream of announcements. */
  const announced = Math.floor(percent / ANNOUNCE_STEP) * ANNOUNCE_STEP;
  const heading = `Held post: ${names.author}${post.seq === null ? '' : `, #${post.seq}`}`;
  const sentence = sentenceOf(play);
  const why = `${id}-why`;
  /* A moment carried into the view wears its plate on the view's post box (docs/plans/2026-12-19-moment-plate-design.md, section 2.7): the box gives the slot first in it, and the edge that surrounds it while the moment shows. */
  return (
    <Overlay
      title="Stick Around" label="Stick Around" className="kb-hold-view" onBeside={setLensHost} surface="effect" closeAt="none" onClose={onClose}
      {...(panel ? { onOver: setOver } : {})}
      aside={(
        <>
          {panel && <div ref={setLine} className="kb-brought-line kb-hold-line" />}
          <p className="kb-hold-tag"><span>{names.caster}{play.message ? `: “${play.message}”` : ''}</span></p>
        </>
      )}
    >
      <LensHost host={lensHost}>
      <div ref={inner} className="kb-hold-inner">
        <div ref={scroller} className="kb-hold-scroll" tabIndex={0} role="region" aria-label="The held post, and how to be released from it">
          <article ref={slot.frame} className="kb-hold-post" aria-label={heading}>
            <div ref={slot.plate} className="kb-moment-plate-slot" />
            <div className="kb-moment-edge" aria-hidden="true" />
            <header className="kb-hold-post-line">
              <b>{names.author}</b>
              <span><time dateTime={post.createdAt}>{when(post.createdAt)}</time> {post.seq !== null && ` · #${post.seq}`}</span>
              {marks}
            </header>
            <div ref={words} className="kb-hold-post-body" data-kb-marks-under="" />
          </article>
          <section className="kb-hold-release" aria-label="Release">
            <Pane as="label" className="kb-hold-check">
              <input type="checkbox" checked={checked} onChange={(e) => { void certify(e); }} />
              <span>
                <span className="kb-hold-check-head">Check to be released</span>
                <span className="kb-hold-check-words">{sentence}</span>
              </span>
            </Pane>
            {refused && <RefusalLine className="kb-hold-refused">{refused}</RefusalLine>}
          </section>
        </div>
        <div className="kb-hold-foot">
          <Pane className="kb-hold-bar">
            <div className="kb-hold-bar-head"><span>Break free</span><span aria-hidden="true">{percent}%</span></div>
            <div className="kb-hold-track" role="progressbar" aria-label="Break free" aria-valuemin={0} aria-valuemax={100} aria-valuenow={announced} aria-valuetext={`${announced}%`}>
              <div className="kb-hold-fill" style={{ width: `${clamped * 100}%` }} />
            </div>
            <p className="kb-hold-hint">
              Keep scrolling away to break free for this visit. Next visit, it holds you again until you check.
            </p>
          </Pane>
          <GlassButton kind="primary" tone="ready" className="kb-hold-button" onClick={press} aria-describedby={why}>Break free</GlassButton>
          <p id={why} className="kb-visually-hidden">Press it again and again to fill the bar, as fast scrolling does. The bar drains whenever you stop.</p>
        </div>
        <p className="kb-hold-ways" role="status">{said ?? ''}</p>
      </div>
      </LensHost>
    </Overlay>
  );
}
