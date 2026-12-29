/**
 * Cut to Pieces' row cover (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4): what the engine mounts over a post's whole row while a play of the card is shut for this reader (engine/ui/thread/cover.tsx). The row is
 * held to the picture's height and the foot's (room.ts), and over it lie the pieces (Pieces.tsx), each with a still copy of the row behind its outline (picture.ts), and under them the way through by words (Foot.tsx,
 * words.ts). A reader's first sight of it is the cut (cut.ts); a piece is moved by hand (drag.ts) or by words. The last one releases the reader on every device, the seams fade, and the row opens.
 *
 * What a reader has done is theirs alone, in their browser (`readerMemory`); nothing is sent until the last piece, which is the reader's own release. A moment's cover reads, keeps and sends nothing.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useSound } from '../../../../engine/ui/audio/sound.ts';
import { areaOfRow, rowOf } from '../../../../engine/ui/cards/body.ts';
import { readerMemory, type ReaderMemory } from '../../../../engine/ui/cards/reader-memory.ts';
import type { CardPlay, CoverProps, RowCover } from '../../../../engine/ui/cards/types.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { useFeel } from '../../../../engine/ui/glass/motion.ts';
import { useCovered } from '../../../../engine/ui/thread/cover.tsx';
import { useCut, type Stage } from './cut.ts';
import { useDrag } from './drag.ts';
import { Foot } from './Foot.tsx';
import { useChanges, usePicture } from './picture.ts';
import { Pieces } from './Pieces.tsx';
import { PIECES, deal, drop, gridFor, parseKept, placed, solved, type Count, type Kept } from './puzzle.ts';
import { useRoom } from './room.ts';
import { keyOf, moved, setCount } from './status.ts';
import { START, WAITING, opening, press, type Key, type Walk } from './words.ts';
import './cut-to-pieces.css';

/** The seams' fade and the shine at the last piece (the bench's), and the fade in their place under reduced motion. */
export const END_MS = 1050;
export const FADE_MS = 200;
/** How long the status stands empty before the same words are put in it again, so they are read again. */
const AGAIN_MS = 30;
/** How many frames the post is waited on to stop being inert before focus is given up on. */
const FOCUS_TRIES = 30;
const KEYS: Readonly<Record<string, Key>> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'go', ' ': 'go', Escape: 'back' };

/** A moment's memory: nothing is had from it and nothing put in it reaches the reader's live puzzle. */
const FORGETS: ReaderMemory<Kept> = { get: () => null, set: () => {}, clear: () => {} };

/* The engine's lifting of `inert` is a render of its own, which a real browser may not have made by the next task. */
function handTo(target: HTMLElement, tries: number): void {
  if (tries > 0 && target.closest('[inert]')) { setTimeout(handTo, 16, target, tries - 1); return; }
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

export function CutToPiecesCover({ plays, cover, released, release, moment, settling }: CoverProps) {
  const play = plays[0];
  if (!play) return null;
  return <Puzzle key={play.id} play={play} cover={cover} released={released?.has(play.id) === true} release={release} settling={settling} forgets={moment === true} />;
}

function Puzzle({ play, cover, released, release, settling, forgets }: { readonly play: CardPlay; readonly cover: RowCover; readonly released: boolean; readonly release: CoverProps['release']; readonly settling: CoverProps['settling']; readonly forgets: boolean }) {
  const { chance } = useKayfa();
  const count: Count = PIECES.find((n) => n === (play.config as { pieces?: unknown }).pieces) ?? 12;
  const reduced = useFeel() === null;
  const covered = useCovered();
  const sound = useSound();
  const memory = useMemo(() => (forgets ? FORGETS : readerMemory(play.id, (raw) => parseKept(raw, count))), [play.id, count, forgets]);
  const [had] = useState(() => (released ? null : memory.get()));
  const [kept, setKept] = useState<Kept | null>(had);
  const [walk, setWalk] = useState<Walk>(START);
  const [words, setWords] = useState(false);
  const [asked, setAsked] = useState(false);
  const [said, setSaid] = useState('');
  const [ending, setEnding] = useState(false);
  const [gen, setGen] = useState(0);
  const [near, setNear] = useState(() => typeof IntersectionObserver !== 'function');

  const root = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  /* A release of this cover's own, so the release the engine then shows is not taken for one made elsewhere. */
  const done = useRef(false);
  const opened = useRef(false);
  /* Released when it mounts, or elsewhere while it stands: there is nothing to solve. */
  const through = released && !done.current;
  const size = useRoom(root, foot, count, gen);
  const row = () => (root.current ? rowOf(root.current) : null);

  /* The latest of what a key, a pointer or a timer reads, ahead of the render that shows it. */
  const live = useRef({ kept, walk, size, said: '', shown: '', cover, covered, sound });
  Object.assign(live.current, { size, cover, covered, sound });
  const play1 = (name: 'blade' | 'burst' | 'click' | 'drop' | 'finish') => {
    if (live.current.covered) return;
    try { void live.current.sound.play(`cutToPieces.${name}`); } catch { /* an instance with no such slot has no sound */ }
  };
  const commit = (next: Kept) => { live.current.kept = next; setKept(next); memory.set(next); };
  const walkTo = (next: Walk) => { live.current.walk = next; setWalk(next); };
  const refill = useRef<ReturnType<typeof setTimeout>>(undefined);
  /* The same words twice are emptied between, or a screen reader says nothing the second time. */
  const say = (text: string) => {
    clearTimeout(refill.current);
    const same = live.current.shown === text;
    live.current.said = text;
    live.current.shown = same ? '' : text;
    setSaid(live.current.shown);
    if (same) refill.current = setTimeout(() => say(text), AGAIN_MS);
  };
  /* The opening says to press an arrow, so until one can be pressed the reader is told, once, that it is still being cut. */
  const greet = () => {
    const { said: last, kept: now } = live.current;
    if (stage !== 'heap') { if (!last) say(WAITING); } else if ((!last || last === WAITING) && now) say(opening(now));
  };
  const ask = () => { setAsked(true); greet(); };
  const again = () => { if (live.current.said) say(live.current.said); else greet(); };

  const open = () => {
    if (opened.current) return;
    opened.current = true;
    /* What was focused goes with the cover, so focus is handed to the post. The row is inert while the cover stands, so it is taken once the engine has opened it. */
    const el = root.current;
    const at = el && el.contains(document.activeElement) ? row() : null;
    const target = at ? areaOfRow(at) ?? at : null;
    live.current.cover.open();
    if (target) setTimeout(handTo, 0, target, FOCUS_TRIES);
  };
  /* The last piece: released before anything of it is shown, so it is sent though the cover is taken away at once. What comes of it changes nothing here. */
  const finish = () => {
    if (done.current) return;
    done.current = true;
    if (!forgets) {
      try { release?.(play.id).catch(() => {}); } catch { /* the post still opens; the next visit finds every piece in place and asks again */ }
    }
  };
  const solve = () => { finish(); play1('finish'); setEnding(true); };

  /* Every piece already in place in what was kept: the release did not get through last time. Under another card's cover neither the release nor the opening is heard, so both wait until that one is gone. */
  useEffect(() => {
    if (had && solved(had) && !covered) { finish(); open(); }
  }, [covered]);
  useLayoutEffect(() => { if (through && !covered) open(); }, [through, covered]);
  useEffect(() => {
    if (!ending) return;
    const t = setTimeout(open, reduced ? FADE_MS : END_MS);
    return () => clearTimeout(t);
  }, [ending]);
  useEffect(() => () => clearTimeout(refill.current), []);

  /* Dealt once the row has a width. Where a cut is to come it is kept as the glimpse starts, and dealt again then if the row has come to ask another grid. */
  const cuts = useState(() => !had && !reduced && typeof IntersectionObserver === 'function')[0];
  useLayoutEffect(() => {
    if (!size || live.current.kept || through) return;
    const next = deal(size, count, chance.random);
    if (cuts) { live.current.kept = next; setKept(next); } else commit(next);
  }, [size, through]);

  const gone = through || (had !== null && solved(had));
  const how = size && kept && !gone ? { wide: size.w, tall: size.h, cols: kept.cols, rows: kept.rows } : null;
  const dragging = useRef(false);
  /* Under another card's cover none is made, but for a cut that has begun, which waits for its copies; one already made is kept, so the pieces are not blank as that cover goes. */
  const pictured = useRef(false);
  const at = useRef<Stage>(cuts ? 'whole' : 'heap');
  const drawing = near && (!covered || pictured.current || (at.current !== 'whole' && at.current !== 'heap'));
  const picture = usePicture({ row, board, how, near: drawing, gen, busy: dragging, stage: at });
  pictured.current = picture.made || (pictured.current && near);
  const stage = useCut({
    board, cuts, covered, asked, ready: picture.ready, made: picture.made || !near, /* scrolled far in the glimpse, it goes on without the copies */
    onStart: () => {
      const { kept: was, size: now } = live.current;
      if (was && now) {
        const grid = gridFor(now, count);
        commit(grid.cols === was.cols && grid.rows === was.rows ? was : deal(now, count, chance.random));
      }
      setGen((g) => g + 1);
    },
  });
  at.current = stage;
  /* With no cut to play the heap is there at once, before its copies: the table lies bare till they are in, rather than blank pieces filling one by one. Ones made again for a change stay. */
  const waits = stage === 'heap' && !ending && !pictured.current;
  const cutting = stage !== 'whole' && stage !== 'heap';
  /* A change waits for the drag, for the picture being made and for the cut, which is drawn from it. */
  useChanges(row, () => dragging.current || picture.making.current || cutting, picture.madeAt, picture.tookAt, () => setGen((g) => g + 1));
  useEffect(() => {
    if (stage === 'heap' && asked) {
      if (words || document.activeElement === board.current) greet();
      else if (live.current.said === WAITING) say('');
    }
    if (stage === 'slice') play1('blade');
    if (stage === 'burst') play1('burst');
  }, [stage]);

  /** The puzzle, where it can be pressed: dealt, settled and not solved. */
  const puzzle = () => {
    const { kept: now, size: at } = live.current;
    return stage === 'heap' && !done.current && now && at ? { kept: now, size: at } : null;
  };
  const drag = useDrag(board, dragging, {
    puzzle,
    onLift: () => {
      /* A piece held by words is put back first. */
      if (live.current.walk.spot !== null) walkTo({ at: live.current.walk.at, spot: null });
      if (!forgets) moved(play.id);
    },
    onDrop: (n, at) => {
      const is = puzzle()!;
      const next = drop(is.kept, n, at, is.size);
      if (solved(next)) solve(); else if (!next.at[n]) play1('click');
      commit(next);
      return next;
    },
  });
  const follow = useRef(false);
  const key = (k: Key): boolean => {
    const is = puzzle();
    if (!is || dragging.current) return false;
    if (k !== 'back') setWords(true);
    const r = press(is.kept, live.current.walk, k, picture.faces());
    if (r.did === 'solved') solve();
    else if (r.did === 'clicked') play1('click');
    else if (r.did === 'dropped') play1('drop');
    else if (r.did === 'lifted' && !forgets) moved(play.id);
    if (r.kept !== is.kept) commit(r.kept);
    follow.current = r.walk !== live.current.walk;
    walkTo(r.walk);
    say(r.said);
    return true;
  };
  /* The page follows the piece, or the spot it is held over, once they are drawn where the key put them: a piece that would glide there is there at once, or the page would follow it to where it set off. */
  useLayoutEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    const on = board.current?.querySelector(walk.spot === null ? `[data-dw-piece="${walk.at}"]` : '.dw-cut-spot');
    for (const glide of on?.getAnimations?.() ?? []) glide.finish();
    on?.scrollIntoView?.({ block: 'nearest' });
  }, [walk]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.target !== e.currentTarget) return;
    const k = KEYS[e.key];
    if (e.key === 'r' || e.key === 'R') again();
    else if (!k || !key(k)) return;
    e.preventDefault();
  };

  /* What is within a screen of the window. */
  useEffect(() => {
    const el = board.current;
    if (!el || typeof IntersectionObserver !== 'function') return;
    const close = new IntersectionObserver((entries) => setNear(entries.at(-1)!.isIntersecting), { rootMargin: '100% 0px' });
    close.observe(el);
    return () => close.disconnect();
  }, [gone]);

  const inPlace = kept ? placed(kept) : 0;
  const told = keyOf(play.id, forgets);
  useEffect(() => { if (kept) setCount(told, { placed: inPlace, of: count }); }, [told, kept !== null, inPlace, count]);
  useEffect(() => () => setCount(told, null), [told]);

  /* Busy (CoverProps.settling) while the copies go in and while it is cut; a cover that waits to be seen, or for the effects under it, is not. */
  const busy = how !== null && !ending && ((drawing && picture.begun && !picture.made) || cutting);
  useLayoutEffect(() => { settling(busy); }, [busy, settling]);
  useLayoutEffect(() => () => settling(false), [settling]);

  if (gone) return null;

  const held = walk.spot !== null && walk.at !== null ? { piece: walk.at, spot: walk.spot } : null;
  return (
    <div ref={root} className="dw-cut" data-phase={ending ? 'ending' : stage} data-reduced={reduced ? '' : undefined} data-waits={waits ? '' : undefined}>
      <div ref={board} className="dw-cut-board" role="application" aria-label="This post, in pieces" tabIndex={0} style={{ height: size?.h ?? 0 }} onKeyDown={onKeyDown} onFocus={(e) => { if (e.target === e.currentTarget) ask(); }} {...drag.on}>
        <div aria-hidden="true">
          {size && kept && <Pieces kept={kept} size={size} home={stage === 'whole' || stage === 'glimpse' || stage === 'slice'} at={words ? walk.at : null} held={held} />}
          {size && kept && held && (
            <div className="dw-cut-spot" style={{ left: ((held.spot % kept.cols) * size.w) / kept.cols, top: (Math.floor(held.spot / kept.cols) * size.h) / kept.rows, width: size.w / kept.cols, height: size.h / kept.rows }} />
          )}
        </div>
      </div>
      <Foot ref={foot} placed={inPlace} of={count} open={words} held={held !== null} said={said}
        onToggle={() => { if (!words) ask(); setWords(!words); }} onKey={(k) => { key(k); }} onAgain={again} />
    </div>
  );
}
