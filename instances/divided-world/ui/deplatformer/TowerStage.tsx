/**
 * The Tower stories' stage (Tower.board.stories.tsx), so the owner can play the tower before the card exists: the title in the
 * post's row, the climb in the row on a desk and filling the window on a phone, a stick and a Jump button under the thumbs, the
 * count, and the end. Only the stories import it. Task 8's cover is the real one, and shares nothing with it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOwnFaces } from '../../../../engine/ui/own-faces.ts';
import { usePlayer } from '../../../../engine/ui/player.tsx';
import { instance } from '../../index.ts';
import { adsOn, dealt, itemsOn } from './deal.ts';
import { headOf } from './faces.ts';
import { hands as newHands, type Hands } from './hands.ts';
import { listenKeys } from './keys.ts';
import { pictureOf, type Picture } from './picture.ts';
import { piecesOf, type Piece } from './pieces.ts';
import { run as newRun, type Run, type RunEvent } from './run.ts';
import { reached, sceneOf, type Scene } from './scene.ts';
import { titleOf } from './title.ts';
import type { Kind, Tower } from './tower.ts';
import './Tower.board.css';

const KINDS = instance.reactions.filter((k) => !k.retired);
const emoji = (key: string) => KINDS.find((k) => k.key === key)?.emoji ?? '?';
/** A held reaction sends after this long, as a post's row does. */
const WAIT = 5000;
/** The stories draw no 3D where there is no WebGL (the accessibility sweep's jsdom). */
const draws = () => typeof WebGL2RenderingContext !== 'undefined';

export interface StageProps {
  readonly seed: number;
  readonly chairs?: 0 | 1 | 2 | 3;
  readonly ads?: boolean;
  readonly by: string;
  readonly chance: () => number;
  /** The story's own controls, laid over the stage where the forum's bars do not cover them. */
  readonly over?: React.ReactNode;
  /** The still on the column. The head's is the character the HUD has now. */
  readonly author: string | null;
  /** A tower made by hand, in place of the one the seed deals. */
  readonly make?: () => Tower;
}

type Phase = 'loading' | 'title' | 'climb' | 'paused' | 'won' | 'none';

interface Made { readonly picture: Picture | null; readonly pieces: readonly Piece[]; readonly length: number }

/** The row of the post, once it is on the page and has words. */
function useRow(root: React.RefObject<HTMLElement | null>): HTMLElement | null {
  const [row, setRow] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let frame = 0;
    const look = () => {
      const found = root.current?.querySelector<HTMLElement>('[data-kb-post-row]');
      if (found?.textContent?.trim()) setRow(found);
      else frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [root]);
  return row;
}

export function TowerStage({ holder, ...props }: StageProps & { readonly holder: React.RefObject<HTMLElement | null> }) {
  const row = useRow(holder);
  const [made, setMade] = useState<Made | null>(null);
  /* The picture is taken before the row is covered. */
  useEffect(() => {
    if (!row) return;
    let gone = false;
    void (async () => {
      const length = [...(row.querySelector('[data-kb-words-box]')?.textContent ?? '')].length;
      const pieces = piecesOf(row);
      const picture = draws() ? await pictureOf(row) : null;
      if (gone) return;
      row.classList.add('tower-row');
      setMade({ picture, pieces, length });
    })();
    return () => {
      gone = true;
      row.classList.remove('tower-row');
    };
  }, [row]);
  return row && made ? createPortal(<Stage {...props} made={made} />, row) : null;
}

const coarse = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;

interface Climb { scene: Scene; run: Run; hands: Hands; timers: number[] }

function Stage({ seed, chairs = 0, ads = false, by, chance, author, make, over, made }: StageProps & { readonly made: Made }) {
  const stage = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const titled = useRef<HTMLCanvasElement>(null);
  const climbing = useRef<Climb | null>(null);
  const [phase, setPhase] = useState<Phase>(draws() ? 'loading' : 'none');
  const [counted, setCounted] = useState('');
  const [stick, setStick] = useState<Hands['stick']>(null);
  const [full, setFull] = useState(false);
  const { hudCharacter, actingCharacters, setHudCharacter } = usePlayer();
  const faceOf = useOwnFaces(actingCharacters.map((c) => c.id));
  const head = headOf(hudCharacter ? faceOf(hudCharacter.id) : null);
  const wearing = useMemo(() => ({ author, climber: head }), [author, head]);
  const wore = useRef(wearing);
  wore.current = wearing;
  /* Draws the title again; set below, and read by a title whose avatar came late. */
  const again = useRef<() => void>(() => {});

  /* A fresh tower each climb, since a climb leaves its sinks and bridges moved. */
  const fresh = useCallback((): { tower: Tower; run: Run } => {
    const tower = make?.() ?? dealt(seed, made.length);
    return { tower, run: newRun({ tower, items: itemsOn(tower, KINDS), ...(ads ? { ads: adsOn(tower) } : {}), chairs }) };
  }, [make, seed, made.length, ads, chairs]);

  /* The title being waited for, taken back when another is asked for or the stage goes. */
  const wanted = useRef<AbortController | null>(null);
  useEffect(() => () => wanted.current?.abort(), []);
  const retitle = useCallback(async () => {
    const el = holder.current, into = titled.current;
    if (!draws() || !el || !into) return;
    wanted.current?.abort();
    const mine = (wanted.current = new AbortController());
    const { tower, run } = fresh();
    const got = await titleOf({ signal: mine.signal, host: el, tower, run, picture: made.picture, pieces: made.pieces, emoji, wearing: wore.current, chance, by, into, late: () => again.current() });
    /* A host with no size yet is drawn when it has one. */
    if (mine.signal.aborted || (!got && !el.clientWidth)) return;
    setPhase((p) => (p === 'loading' ? (got ? 'title' : 'none') : p));
  }, [fresh, made, by, chance]);
  again.current = () => void retitle();

  const end = useCallback(() => {
    const c = climbing.current;
    if (!c) return;
    for (const t of c.timers) window.clearTimeout(t);
    c.scene.letGo();
    climbing.current = null;
    setStick(null);
  }, []);

  useEffect(() => end, [end]);

  /* The title is drawn again for a new size, theme or head; a climb takes the theme and head as it goes. */
  useEffect(() => {
    climbing.current?.scene.wear(wearing);
    void retitle();
  }, [wearing, retitle]);
  useEffect(() => {
    /* The root is marked once the theme's sheet is in. */
    const watch = new MutationObserver(() => {
      climbing.current?.scene.skin();
      void retitle();
    });
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-kb-theme', 'data-kb-mode'] });
    return () => watch.disconnect();
  }, [retitle]);
  useEffect(() => {
    if (!holder.current || typeof ResizeObserver === 'undefined') return;
    let size = '';
    const watch = new ResizeObserver(([entry]) => {
      const next = `${Math.round(entry!.contentRect.width)}x${Math.round(entry!.contentRect.height)}`;
      if (size && next !== size && !climbing.current) void retitle();
      size = next;
    });
    watch.observe(holder.current);
    return () => watch.disconnect();
  }, [retitle]);

  const pause = useCallback(() => {
    climbing.current?.scene.pause();
    setStick(null);
    setPhase((p) => (p === 'climb' ? 'paused' : p));
    setFull(false);
  }, []);

  const happened = useCallback((e: RunEvent) => {
    const c = climbing.current;
    if (!c) return;
    if (e.is === 'take') {
      c.timers.push(window.setTimeout(() => {
        if (c.run.items[e.item]?.state === 'held') c.run.sent(e.item);
      }, WAIT));
    } else if (e.is === 'star') {
      setStick(null);
      setPhase('won');
    }
  }, []);

  const begin = useCallback((near: boolean) => {
    const el = holder.current;
    if (!el) return;
    end();
    const { tower, run } = fresh();
    const hands = newHands();
    const scene = sceneOf({
      host: el, tower, run, picture: made.picture, pieces: made.pieces, emoji, wearing: wore.current, chance, hands,
      happened,
      lost: () => setPhase('none'),
      stopped: pause,
      drawn: () => setCounted(`Platform ${reached(tower, run.body.y, run.t)} of ${tower.platforms.length} · ${Math.floor(run.clock)} s`),
    });
    if (!scene) {
      setPhase('none');
      return;
    }
    climbing.current = { scene, run, hands, timers: [] };
    if (near) Object.assign(run.body, { x: 0, z: 2.6, y: tower.top + 0.4, vy: 0, on: null });
    setFull(coarse());
    setPhase('climb');
    scene.title();
    scene.start();
    stage.current?.focus({ preventScroll: true });
  }, [end, fresh, made, chance, happened, pause]);

  const resume = useCallback(() => {
    setFull(coarse());
    setPhase('climb');
    climbing.current?.scene.start();
    stage.current?.focus({ preventScroll: true });
  }, []);
  const leave = useCallback(() => {
    end();
    setFull(false);
    setPhase('title');
    void retitle();
  }, [end, retitle]);

  /* Scrolled away is paused. */
  useEffect(() => {
    if (phase !== 'climb' || !stage.current || typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver(([e]) => { if (e!.intersectionRatio < 0.3) pause(); }, { threshold: [0, 0.3] });
    watch.observe(stage.current);
    return () => watch.disconnect();
  }, [phase, pause]);

  useEffect(() => {
    const c = climbing.current;
    if (phase !== 'climb' || !c || !stage.current) return;
    return listenKeys(stage.current, c.hands, {
      escape: pause,
      letGo: () => {
        const held = c.run.items.reduce((last, i, k) => (i.state === 'held' ? k : last), -1);
        if (held >= 0) c.scene.tell(c.run.letGo(held));
      },
    });
  }, [phase, pause]);

  const drags = useRef(new Map<number, number>());
  const canvasDown = (e: React.PointerEvent) => {
    const c = climbing.current;
    if (phase !== 'climb' || !c) return;
    const item = c.scene.itemAt(e.clientX, e.clientY);
    if (item !== null) {
      c.scene.tell(c.run.letGo(item));
      return;
    }
    const ad = c.scene.adAt(e.clientX, e.clientY);
    if (ad !== null) {
      c.scene.tell(c.run.close(ad));
      return;
    }
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (coarse() && e.clientX - box.left < box.width / 2 && c.hands.stickDown(e.pointerId, e.clientX, e.clientY)) setStick(c.hands.stick);
    else drags.current.set(e.pointerId, e.clientX);
  };
  const canvasMove = (e: React.PointerEvent) => {
    const c = climbing.current;
    if (!c) return;
    const was = drags.current.get(e.pointerId);
    if (was !== undefined) {
      c.scene.turn(e.clientX - was);
      drags.current.set(e.pointerId, e.clientX);
      return;
    }
    c.hands.stickMove(e.pointerId, e.clientX, e.clientY);
    setStick(c.hands.stick);
  };
  const lift = (e: React.PointerEvent) => {
    const c = climbing.current;
    if (drags.current.delete(e.pointerId)) c?.scene.turned();
    c?.hands.lift(e.pointerId);
    setStick(c?.hands.stick ?? null);
  };

  const climbNow = phase === 'climb' || phase === 'paused' || phase === 'won';
  const origin = stage.current?.getBoundingClientRect();
  return (
    <div ref={stage} role="group" aria-label="The tower" tabIndex={0} className={`tower-stage${full ? ' tower-full' : ''}${phase === 'climb' ? ' tower-on' : ''}`}>
      <div className="tower-view" ref={holder} onPointerDown={canvasDown} onPointerMove={canvasMove} onPointerUp={lift} onPointerCancel={lift} />
      <canvas ref={titled} className="tower-title" aria-hidden="true" hidden={climbNow || phase === 'none'} />
      {(over || (full && hudCharacter)) && (
        <div className="tower-over">
          {over}
          {/* The window is filled and the HUD's own switch is under it. */}
          {full && hudCharacter && (
            <button type="button" className="tower-button" onClick={() => setHudCharacter(actingCharacters[(actingCharacters.findIndex((c) => c.id === hudCharacter.id) + 1) % actingCharacters.length]!.id)}>
              {hudCharacter.name} (swap)
            </button>
          )}
        </div>
      )}
      {phase === 'none' && <p className="tower-card">This device can&apos;t draw the tower.</p>}
      {phase === 'title' && (
        <div className="tower-press">
          <button type="button" className="tower-button" onClick={() => begin(false)}>Start</button>
          <button type="button" className="tower-button" onClick={() => begin(true)}>Start near the top</button>
        </div>
      )}
      {phase === 'paused' && (
        <div className="tower-press">
          <button type="button" className="tower-button" onClick={resume}>Keep climbing</button>
          <button type="button" className="tower-button" onClick={leave}>Leave</button>
        </div>
      )}
      {phase === 'won' && (
        <div className="tower-press">
          <p className="tower-card">You made the top.</p>
          <button type="button" className="tower-button" onClick={() => begin(false)}>Play again</button>
          <button type="button" className="tower-button" onClick={leave}>Leave</button>
        </div>
      )}
      {climbNow && <p className="tower-count">{counted}</p>}
      {phase === 'climb' && (
        <div className="tower-top">
          <button type="button" className="tower-button" onClick={pause}>Pause</button>
        </div>
      )}
      {phase === 'climb' && stick && (
        <div className="tower-stick" aria-hidden="true" ref={(el) => {
          if (!el) return;
          el.style.left = `${stick.x - (origin?.left ?? 0)}px`;
          el.style.top = `${stick.y - (origin?.top ?? 0)}px`;
        }}>
          <div className="tower-nub" ref={(el) => { if (el) el.style.transform = `translate(${stick.dx}px, ${stick.dy}px)`; }} />
        </div>
      )}
      {phase === 'climb' && coarse() && (
        <button
          type="button" className="tower-button tower-jump"
          onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); climbing.current?.hands.jumpDown(e.pointerId); }}
          onPointerUp={lift} onPointerCancel={lift} onLostPointerCapture={lift}
        >
          Jump
        </button>
      )}
    </div>
  );
}

/** Twenty title pictures on one page, for the memory they hold: drawn one at a time, each leaving no context. */
export function TwentyTitles({ chance }: { readonly chance: () => number }) {
  const boxes = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!draws()) return;
    const gone = new AbortController();
    void (async () => {
      let i = 0;
      for (const box of boxes.current?.children ?? []) {
        const tower = dealt(20270101 + i++, 600);
        const into = box.querySelector('canvas');
        if (gone.signal.aborted || !into) return;
        await titleOf({ signal: gone.signal, host: box as HTMLElement, tower, run: newRun({ tower }), picture: null, pieces: [], emoji, wearing: { author: null, climber: null }, chance, by: 'Kooper Trooper', into });
      }
    })();
    return () => gone.abort();
  }, [chance]);
  if (!draws()) return <p className="tower-card">This device can&apos;t draw the tower.</p>;
  return (
    <div ref={boxes}>
      {Array.from({ length: 20 }, (_, i) => (
        <div key={i} className="tower-sample">
          <canvas className="tower-title" aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}

/** The nine kinds, low down and in order. */
export function everyPlatform(base: Tower): Tower {
  const kinds: readonly Kind[] = ['slab', 'belt', 'lift', 'slide', 'sink', 'spin', 'bridge', 'roll', 'tick'];
  const sizes: Partial<Record<Kind, { w: number; d: number; h: number }>> = { belt: { w: 4, d: 2.7, h: 0.7 }, spin: { w: 4.6, d: 1.9, h: 0.7 }, bridge: { w: 5.4, d: 2.3, h: 0.7 }, roll: { w: 5.2, d: 2.3, h: 2.3 }, tick: { w: 3.4, d: 1.9, h: 1.9 } };
  const platforms = base.platforms.slice(0, kinds.length).map((p, i) => {
    const kind = kinds[i]!;
    const { blocks: _blocks, pegs: _pegs, ...rest } = p;
    return {
      ...rest, kind, ...(sizes[kind] ?? { w: 3.4, d: 2.7, h: 0.7 }),
      ...(kind === 'bridge' ? { blocks: Array.from({ length: 5 }, () => ({ load: 0, drop: 0, speed: 0, gone: 0 })) } : {}),
      ...(kind === 'roll' ? { pegs: [-1.25, 1.25, 0, -1.25, 1.25, 0].map((x, k) => ({ x, side: k })) } : {}),
    };
  });
  return { ...base, platforms, top: platforms.at(-1)!.y + 1.4 };
}
