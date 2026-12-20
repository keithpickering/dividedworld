/**
 * The catching toy (docs/plans/2026-12-19-adflock-toys-design.md; the plan's Task 9), drawn in the place of the ad's art. `whack`: six holes,
 * each a button, the target up in one at a time. `fly`: a sprite drifting across the stage at FLY_PX_S, bouncing off its walls, which
 * a press takes as a hit and a press on the stage as a miss; the Swing button is the keyboard's way, a hit when the target is on the
 * crosshair at the stage's center. The game is catch/model.ts's; this draws it, runs its clock and moves the target. Every timer and
 * frame is cleared when the game ends, when the toy goes, and never started in a version's still, which draws one frame and takes
 * no presses. Under reduced motion the flier moves every JUMP_MS in a jump of the distance it would have drifted in that time
 * (FLY_PX_S * JUMP_MS / 1000, 36 px) along its heading, bouncing off the walls as the drift does, instead of drifting.
 * The whack game's rise is also said, in a visually hidden polite line (`Hole 3`), for a reader who cannot see the target come up. It speaks only while keyboard focus is within the holes (a player who has tabbed in is playing); it is empty before that, with focus anywhere else, while the target is down, once the game is over and in a version's still.
 * A win relabels the window's call to action; Play again gives it back.
 *
 * An Easter egg's neighbor: nothing it does is sent or saved.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSound } from '../../../../../../engine/ui/audio/sound.ts';
import { WIN_WORDS, type Toy } from '../../ads.ts';
import type { ToyProps } from '../types.ts';
import { DOWN_MS, HOLES, UP_MS, again, catchGame, crossing, hit, left, miss, nextHole, tick, type Catch } from './model.ts';

const FLY_PX_S = 90;
const SPRITE = 24;
const JUMP_MS = 400;
const CLOCK_MS = 100;
/** The stage's height as the CSS gives it, and its width where nothing has measured it (a test, a first paint). */
const STAGE_H = 130;
const STAGE_W = 300;

interface Flier { x: number; y: number; vx: number; vy: number }

/** Moves a flier by (dx, dy) inside a w by h stage, turning back off a wall with what is left of the move. */
function move(f: Flier, dx: number, dy: number, w: number, h: number): Flier {
  const fold = (p: number, v: number, max: number): [number, number] => {
    if (max <= 0) return [0, v];
    const span = max * 2;
    let q = (((p % span) + span) % span);
    const back = q > max;
    if (back) q = span - q;
    const dir = (v < 0) !== back ? -1 : 1;
    return [q, Math.abs(v) * (dir < 0 ? -1 : 1)];
  };
  const [x, vx] = fold(f.x + dx, f.vx, w - SPRITE);
  const [y, vy] = fold(f.y + dy, f.vy, h - SPRITE);
  return { x, y, vx, vy };
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** A press is the primary pointer's main button: a right or middle click, or a second finger, is neither a hit nor a miss. */
const primary = (e: { readonly button: number; readonly isPrimary: boolean }): boolean => e.button === 0 && e.isPrimary !== false;

export default function CatchToy({ toy, reduced, random, still, spawn, setCta }: ToyProps<Extract<Toy, { kind: 'catch' }>>) {
  const sound = useSound();
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const againButton = useRef<HTMLButtonElement>(null);
  /* Whether focus was inside the toy when the game ended: the control that had it goes with the stage. */
  const hadFocus = useRef(false);
  const wasOver = useRef(false);
  const focusFirst = useRef(false);
  const [game, setGame] = useState<Catch>(() => catchGame(toy));
  const [now, setNow] = useState(0);
  const [say, setSay] = useState('');
  /* whack: whether focus is within the holes, which is when the rise is said. */
  const [inHoles, setInHoles] = useState(false);
  /* whack: the hole the target is up in (null while it is down), and the last one it was in. */
  const [hole, setHole] = useState<number | null>(() => nextHole(null, random));
  const lastHole = useRef<number | null>(hole);
  /* fly: where the sprite is, kept in a ref as well so a Swing is judged on what is drawn. */
  const [flier, setFlier] = useState<Flier>(() => {
    const a = random() * Math.PI * 2;
    return { x: random() * (STAGE_W - SPRITE), y: random() * (STAGE_H - SPRITE), vx: FLY_PX_S * Math.cos(a), vy: FLY_PX_S * Math.sin(a) };
  });
  const flierRef = useRef(flier);
  flierRef.current = flier;
  const gameRef = useRef(game);
  gameRef.current = game;

  const clockNow = () => performance.now();
  const size = () => ({ w: stage.current?.clientWidth || STAGE_W, h: stage.current?.clientHeight || STAGE_H });
  const going = game.phase === 'ready' || game.phase === 'playing';

  /** Takes the game to what a press made it, with its words and sound. */
  const press = useCallback((kind: 'hit' | 'miss') => {
    if (still) return;
    const t = clockNow();
    const before = gameRef.current;
    const next = (kind === 'hit' ? hit : miss)(before, t);
    if (next === before) return;
    gameRef.current = next;
    setGame(next);
    setNow(t);
    if (next.phase === 'timeout') return;
    setSay(kind === 'hit' ? toy.hit : toy.miss);
    void sound.play(kind === 'hit' ? 'adflock.bonk' : 'adflock.whiff');
    if (kind === 'hit') setHole(null);
  }, [still, toy.hit, toy.miss, sound]);

  /* The clock: only while playing, and only for a game with seconds. */
  useEffect(() => {
    if (still || game.phase !== 'playing' || toy.seconds === null) return undefined;
    const id = setInterval(() => {
      const t = clockNow();
      setNow(t);
      setGame((g) => tick(g, t));
    }, CLOCK_MS);
    return () => clearInterval(id);
  }, [still, game.phase, toy.seconds]);

  /* whack: up for UP_MS, down for DOWN_MS, then up in another hole. */
  useEffect(() => {
    if (still || toy.motion !== 'whack' || !going) return undefined;
    const id = setTimeout(() => {
      if (hole === null) {
        const k = nextHole(lastHole.current, random);
        lastHole.current = k;
        setHole(k);
      } else {
        setHole(null);
      }
    }, hole === null ? DOWN_MS : UP_MS);
    return () => clearTimeout(id);
  }, [still, toy.motion, going, hole, random]);

  /* fly: drifting by frames, or in jumps under reduced motion. */
  useEffect(() => {
    if (still || toy.motion !== 'fly' || !going) return undefined;
    if (reduced) {
      const id = setInterval(() => {
        const { w, h } = size();
        /* The ground the drift would cover in that time, along the same heading, turning back off a wall as it does: the same rate for everyone (#2064). */
        setFlier((f) => move(f, (f.vx * JUMP_MS) / 1000, (f.vy * JUMP_MS) / 1000, w, h));
      }, JUMP_MS);
      return () => clearInterval(id);
    }
    let frame = 0;
    let last: number | null = null;
    const step = (t: number) => {
      const { w, h } = size();
      if (last !== null) {
        const s = (t - last) / 1000;
        setFlier((f) => move(f, f.vx * s, f.vy * s, w, h));
      }
      last = t;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [still, toy.motion, going, reduced]);

  /* The ends: a win relabels the window's call to action, and either end has its sound. */
  useEffect(() => {
    if (game.phase === 'won') {
      void sound.play('adflock.fanfare');
      setCta({ words: WIN_WORDS.claim, press: spawn });
    } else if (game.phase === 'timeout') {
      void sound.play('adflock.wahwah');
    }
    // The sound and the window's two calls are stable; only a change of phase is an end.
  }, [game.phase]);

  const playAgain = () => {
    focusFirst.current = root.current?.contains(document.activeElement) ?? false;
    setGame(again(game));
    setSay('');
    setCta(null);
    const k = nextHole(lastHole.current, random);
    lastHole.current = k;
    setHole(k);
  };

  const swing = () => {
    const { w, h } = size();
    const f = flierRef.current;
    press(crossing({ x: f.x, y: f.y, w: SPRITE, h: SPRITE }, { x: w / 2, y: h / 2 }) ? 'hit' : 'miss');
  };

  const over = game.phase === 'won' || game.phase === 'timeout';
  /* The holes go when the game ends, with no blur to say so; and they come back unfocused, ahead of the focus effect below, which a Play again from the keyboard hands to the first control. */
  useEffect(() => { setInHoles(false); }, [over]);
  /* Read while the old stage is still on the page: on the render that first shows the end, the pressed control has not gone yet. */
  if (over && !wasOver.current) hadFocus.current = root.current?.contains(document.activeElement) ?? false;
  wasOver.current = over;

  /* Focus follows the game: to Play again at the end, and back to the first control on Play again. */
  useEffect(() => {
    if (over && hadFocus.current) againButton.current?.focus();
    if (!over && focusFirst.current) {
      focusFirst.current = false;
      root.current?.querySelector<HTMLElement>('.dw-ad-catch-hole, .dw-ad-catch-swing')?.focus();
    }
  }, [over]);

  const secs = left(game, now);
  const hud = `${toy.motion === 'fly' ? 'CAUGHT' : 'HITS'}: ${game.hits}/${toy.hits}`;

  const won = game.phase === 'won';
  /* The one live region, outside what the end swaps out: the hit and miss words while playing, the prize or timeout line at the end. */
  const said = !over ? say : won ? `${say} ${toy.prize}`.trim() : toy.timeout;

  return (
    <div ref={root} className="dw-ad-catch-root">
      {/* whack: the rise, for a reader who cannot see it: a short polite line naming the hole, empty while the target is down, once the game is over and in a version's still (#2081). */}
      {toy.motion === 'whack' ? <div className="kb-visually-hidden dw-ad-catch-rise" aria-live="polite">{inHoles && !over && !still && hole !== null ? `Hole ${hole + 1}` : ''}</div> : null}
      <div className={over ? 'dw-ad-catch-say dw-ad-catch-said' : 'dw-ad-catch-say'} role="status">{said}</div>
      {over ? (
        <div className="dw-ad-stage dw-ad-catch-over">
          {won ? <div className={reduced || still ? 'dw-ad-catch-win' : 'dw-ad-catch-win dw-ad-catch-blink'}>{WIN_WORDS.heading}</div> : null}
          <div className="dw-ad-catch-line" aria-hidden="true">{won ? toy.prize : toy.timeout}</div>
          <button ref={againButton} type="button" className="dw-ad-catch-again" disabled={still} onClick={playAgain}>{WIN_WORDS.again}</button>
        </div>
      ) : (
        <div ref={stage} className={`dw-ad-stage dw-ad-catch dw-ad-catch-${toy.motion}`} onPointerDown={toy.motion === 'fly' ? (e) => { if (primary(e)) press('miss'); } : undefined}>
          <div className="dw-ad-catch-hud">
            <span>{hud}</span>
            {secs === null ? null : <span>{`TIME: ${clock(secs)}`}</span>}
          </div>
          {toy.motion === 'whack' ? (
            <div className="dw-ad-catch-holes" onFocus={() => setInHoles(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setInHoles(false); }}>
              {Array.from({ length: HOLES }, (_, k) => (
                <button
                  key={k}
                  type="button"
                  className="dw-ad-catch-hole"
                  disabled={still}
                  aria-label={`Hole ${k + 1} of ${HOLES}${hole === k ? ', the target is up' : ''}`}
                  onClick={() => press(hole === k ? 'hit' : 'miss')}
                >
                  <span aria-hidden="true">{hole === k ? toy.sprite : ''}</span>
                </button>
              ))}
            </div>
          ) : (
            <>
              <span className="dw-ad-catch-cross" aria-hidden="true">+</span>
              <span
                className="dw-ad-catch-target"
                aria-hidden="true"
                data-x={flier.x.toFixed(1)}
                data-y={flier.y.toFixed(1)}
                style={{ transform: `translate(${flier.x}px, ${flier.y}px)` }}
                onPointerDown={(e) => { e.stopPropagation(); if (primary(e)) press('hit'); }}
              >
                {toy.sprite}
              </span>
              <button
                type="button"
                className="dw-ad-catch-swing"
                disabled={still}
                aria-label="Swing: hits when the target crosses the crosshair"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={swing}
              >
                Swing
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
