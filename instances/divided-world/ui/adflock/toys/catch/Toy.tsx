/**
 * The catching toy (docs/plans/2026-12-19-adflock-toys-design.md; the plan's Task 9), drawn in the place of the ad's art. `whack`: six holes,
 * each a button, the target up in one at a time. `fly`: a sprite drifting across the stage at FLY_PX_S, bouncing off its walls, which
 * a press takes as a hit and a press on the stage as a miss; the Swing button is the keyboard's way, a hit when the target is on the
 * crosshair at the stage's center. The game is catch/model.ts's; this draws it, runs its clock and moves the target. Every timer and
 * frame is cleared when the game ends, when the toy goes, and never started in a version's still, which draws one frame and takes
 * no presses. Under reduced motion the flier moves in jumps of a fifth of the stage every JUMP_MS instead of drifting.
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

export default function CatchToy({ toy, reduced, random, still, spawn, setCta }: ToyProps<Extract<Toy, { kind: 'catch' }>>) {
  const sound = useSound();
  const stage = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Catch>(() => catchGame(toy));
  const [now, setNow] = useState(0);
  const [say, setSay] = useState('');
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
        setFlier((f) => {
          const dir = (v: number) => (v < 0 ? -1 : 1);
          return move(f, (dir(f.vx) * w) / 5, (dir(f.vy) * h) / 5, w, h);
        });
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

  const secs = left(game, now);
  const hud = `${toy.motion === 'fly' ? 'CAUGHT' : 'HITS'}: ${game.hits}/${toy.hits}`;

  if (game.phase === 'won' || game.phase === 'timeout') {
    const won = game.phase === 'won';
    return (
      <div className="dw-ad-stage dw-ad-catch-over">
        {won ? <div className={reduced || still ? 'dw-ad-catch-win' : 'dw-ad-catch-win dw-ad-catch-blink'}>{WIN_WORDS.heading}</div> : null}
        <div className="dw-ad-catch-line">{won ? toy.prize : toy.timeout}</div>
        <button type="button" className="dw-ad-catch-again" onClick={playAgain}>{WIN_WORDS.again}</button>
      </div>
    );
  }

  return (
    <div ref={stage} className="dw-ad-stage dw-ad-catch" onClick={toy.motion === 'fly' ? () => press('miss') : undefined}>
      <div className="dw-ad-catch-hud">
        <span>{hud}</span>
        {secs === null ? null : <span>{`TIME: ${clock(secs)}`}</span>}
      </div>
      <div className="dw-ad-catch-say" role="status">{say}</div>
      {toy.motion === 'whack' ? (
        <div className="dw-ad-catch-holes">
          {Array.from({ length: HOLES }, (_, k) => (
            <button
              key={k}
              type="button"
              className="dw-ad-catch-hole"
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
            onClick={(e) => { e.stopPropagation(); press('hit'); }}
          >
            {toy.sprite}
          </span>
          <button
            type="button"
            className="dw-ad-catch-swing"
            aria-label="Swing: hits when the target crosses the crosshair"
            onClick={(e) => { e.stopPropagation(); swing(); }}
          >
            Swing
          </button>
        </>
      )}
    </div>
  );
}
