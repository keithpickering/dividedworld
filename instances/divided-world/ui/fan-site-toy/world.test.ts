/**
 * The banner toy's world (docs/plans/2026-12-07-fan-site-banner-design.md, section 11; the plan's Task 8): a lit `?` block bumped from below
 * goes spent and a mushroom rises from it; mushrooms turn at each other; a risen one lost to a pit relights its block; a coin waits a beat after
 * the first walk, sits where a mushroom can reach and the banner's content is not, and moves on when collected.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seededRng } from '../../../../engine/ui/shine/seeded.ts';
import { charged, type Body } from './body.ts';
import { makeLevel, solid, type Level, type Tile } from './level.ts';
import { BODY_H, BODY_W, BOUNCE, CHARGE_MS, CHARGE_SQUASH, CLEAR_PAD, COIN_REACH, EASY_COINS, FLOAT_ROW, GRAVITY, LAUNCH, RISE_MS, ROWS, SQUASH_DEPTH, SQUASH_MS, STEP, SUPER_JUMP, TILE, WALK } from './numbers.ts';
import { COIN_FRAMES } from './art.ts';
import { begin, busy, cancel, coinBox, coinCells, drawBox, grab, keepCoinClear, letGo, press, pressable, squashOf, step, type Cell, type Events, type Mushroom, type Rect, type Room, type World } from './world.ts';

/** A hand-made level: `cols` of ground, with pits, floating blocks and `?` blocks where asked. */
function level(cols: number, x: number, { pits = [] as number[], floats = [] as number[], questions = [] as number[] } = {}): Level {
  const tiles: Tile[][] = Array.from({ length: ROWS }, (_, r) => Array<Tile>(cols).fill(r === 0 ? 'ground' : 'empty'));
  for (const c of pits) tiles[0]![c] = 'empty';
  for (const c of floats) tiles[FLOAT_ROW]![c] = 'block';
  for (const c of questions) tiles[FLOAT_ROW]![c] = 'question';
  return { cols, offset: 0, tiles, start: { x } };
}
const room = (l: Level, more: Partial<Room> = {}): Room => ({ level: l, height: 144, clear: [], random: seededRng('world'), ...more });
const walker = (id: number, x: number, vx: number, origin: Cell | null = null): Mushroom =>
  ({ id, origin, body: { x, y: 1, vx, vy: 0, mode: vx === 0 ? 'standing' : 'walking', goneMs: 0, acc: 0 } });
/** Steps a world for `seconds` in frames of 1/60 s, gathering every event. */
function run(w: World, r: Room, seconds: number, each?: (w: World) => void): { world: World; events: Events } {
  const all: Events = { bumped: [], spawned: [], removed: [], relit: [], collected: [], bounced: [], over: [], charged: [] };
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
    const s = step(w, r, 1 / 60);
    w = s.world;
    for (const k of Object.keys(all) as (keyof Events)[]) (all[k] as unknown[]).push(...s.events[k]);
    each?.(w);
  }
  return { world: w, events: all };
}
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('a lit ? bumped from below goes spent, and a mushroom rises out of its top and walks away from the bumper', () => {
  const l = level(40, 21.5 - BODY_W / 2, { floats: [20, 22], questions: [21] });
  const r = room(l);
  let w = press(begin(l), 0, l);
  assert.equal(w.mushrooms[0]!.body.vx, -WALK, 'the first walks left, away from the nearer edge');
  w = press(w, 0, l);
  const { world, events } = run(w, r, 0.3);
  assert.deepEqual(events.bumped, [{ col: 21, row: FLOAT_ROW }]);
  assert.deepEqual(events.spawned, [1]);
  assert.deepEqual(world.spent, [{ col: 21, row: FLOAT_ROW }]);
  const risen = world.mushrooms.find((m) => m.id === 1)!;
  assert.deepEqual(risen.origin, { col: 21, row: FLOAT_ROW });
  assert.equal(risen.body.mode, 'rising');
  assert.ok(risen.body.y < FLOAT_ROW + 1, 'still in the block');
  assert.equal(pressable(risen, r), false, 'rising, it takes no press');
  const later = run(world, r, RISE_MS / 1000).world.mushrooms.find((m) => m.id === 1)!.body;
  assert.equal(later.mode, 'walking');
  assert.equal(later.y, FLOAT_ROW + 1, 'on the block\'s top');
  assert.equal(later.vx, WALK, 'the bumper came from the left of the block\'s middle, so it walks right');
});

test('a spent block bumped again only nudges: nothing rises', () => {
  const l = level(40, 21.5 - BODY_W / 2, { floats: [20, 22], questions: [21] });
  const w0: World = { ...begin(l), spent: [{ col: 21, row: FLOAT_ROW }] };
  const { world, events } = run(press(press(w0, 0, l), 0, l), room(l), 1.5);
  assert.deepEqual(events.bumped, [{ col: 21, row: FLOAT_ROW }]);
  assert.deepEqual(events.spawned, []);
  assert.equal(world.mushrooms.length, 1);
});

test('a coin on the tile just above a block bumped from below is collected; one higher up is not', () => {
  const l = level(40, 21.5 - BODY_W / 2, { floats: [20, 21, 22] });
  const bump = (coin: Cell) => run(press(press({ ...begin(l), coin }, 0, l), 0, l), room(l), 0.3);
  const { world, events } = bump({ col: 21, row: FLOAT_ROW + 1 });
  assert.deepEqual(events.bumped, [{ col: 21, row: FLOAT_ROW }]);
  assert.deepEqual(events.collected, [{ col: 21, row: FLOAT_ROW + 1 }]);
  assert.equal(world.coins, 1, 'counted');
  assert.ok(world.coin && !(world.coin.col === 21 && world.coin.row === FLOAT_ROW + 1), 'moved on');
  assert.deepEqual(bump({ col: 21, row: FLOAT_ROW + 2 }).events.collected, [], 'two tiles up, out of the bump\'s reach');
  assert.deepEqual(bump({ col: 23, row: FLOAT_ROW + 1 }).events.collected, [], 'over a block that was not bumped');
});

test('two mushrooms walking into each other both turn; one walking into a standing one turns alone', () => {
  const l = level(40, 2);
  const both = run({ ...begin(l), mushrooms: [walker(0, 10, WALK), walker(1, 13, -WALK)], next: 2 }, room(l), 1).world;
  assert.ok(both.mushrooms[0]!.body.vx < 0 && both.mushrooms[1]!.body.vx > 0, 'both turned');
  const one = run({ ...begin(l), mushrooms: [walker(0, 13, 0), walker(1, 10, WALK)], next: 2 }, room(l), 1).world;
  assert.equal(one.mushrooms[0]!.body.x, 13, 'the standing one stays');
  assert.ok(one.mushrooms[1]!.body.vx < 0, 'the walker turned');
});

test('two mushrooms that already overlap and are moving apart are left to part, so none turns in place', () => {
  const l = level(40, 2);
  let gap = 0.5;
  const { world } = run({ ...begin(l), mushrooms: [walker(0, 10, -WALK), walker(1, 10.5, WALK)], next: 2 }, room(l), 0.5, (w) => {
    const now = w.mushrooms[1]!.body.x - w.mushrooms[0]!.body.x;
    assert.ok(now > gap, `they part: ${now} after ${gap}`);
    gap = now;
  });
  assert.ok(world.mushrooms[1]!.body.x - world.mushrooms[0]!.body.x > BODY_W, 'apart');
});

test('no coin sits in the two tiles over a ? block, where a mushroom rises, even where a top lies under them', () => {
  const l = level(40, 30);
  (l.tiles[1] as Tile[])[12] = 'question';
  const cells = coinCells(begin(l), room(l));
  assert.ok(cells.some((c) => c.col === 11 && c.row === 2), 'beside it, a coin may sit');
  assert.ok(!cells.some((c) => c.col === 12 && (c.row === 2 || c.row === 3)), 'over it, none');
  assert.ok(cells.some((c) => c.col === 12 && c.row === 4), 'above the rise, one may');
});

test('a risen mushroom lost to a pit is gone, and the block it rose from lights again; the first comes back where it started', () => {
  const l = level(40, 30, { pits: [5, 6], questions: [21] });
  const w0: World = { ...begin(l), mushrooms: [walker(0, 14, -WALK), walker(1, 8, -WALK, { col: 21, row: FLOAT_ROW })], spent: [{ col: 21, row: FLOAT_ROW }], next: 2 };
  const { world, events } = run(w0, room(l), 2);
  assert.deepEqual(events.removed, [1]);
  assert.deepEqual(events.relit, [{ col: 21, row: FLOAT_ROW }]);
  assert.deepEqual(world.spent, []);
  assert.deepEqual(world.mushrooms.map((m) => m.id), [0], 'the first is kept');
  const first = run(world, room(l), 3).world.mushrooms[0]!.body;
  assert.equal(first.mode, 'standing');
  assert.equal(first.x, 30, 'back at its start');
});

test('a world begun in a room has its first coin already, on an easy tile, before any mushroom moves (design, section 16)', () => {
  const l = level(40, 30);
  const r = room(l);
  const w = begin(l, r);
  assert.ok(w.coin, 'a coin from the start');
  assert.ok(coinCells({ ...w, coin: null }, r).some((c) => c.col === w.coin!.col && c.row === w.coin!.row), 'on a tile a first coin may take');
  assert.equal(w.mushrooms[0]!.body.mode, 'standing', 'the mushroom still waits for a press');
  assert.equal(begin(l).coin, null, 'begun without a room, it has none to place one in');
});

test('with no coin, because no tile was open, one is placed the first step a tile is', () => {
  const l = level(40, 30);
  const w = press(begin(l), 0, l);
  assert.ok(step(w, room(l), STEP).world.coin, 'placed at once, with no beat to wait');
  const all = room(l, { clear: [{ x: 0, y: 0, width: 40 * TILE, height: 144 }] });
  assert.equal(step(w, all, STEP).world.coin, null, 'none where no tile is open');
});

test('over 300 seeded levels, every coin tile is empty, within reach of a top a walker reaches, never over a ? block, and inside the banner', () => {
  for (let i = 0; i < 300; i++) {
    const width = [360, 768, 1200, 1440][i % 4]!;
    const l = makeLevel(width, seededRng(`coin-${i}`));
    const r = room(l, { height: 144 });
    const cells = coinCells(begin(l), r);
    assert.ok(cells.length > 0, `seed ${i}: somewhere to put a coin`);
    const qs: Cell[] = [];
    for (let c = 0; c < l.cols; c++) for (let row = 0; row < ROWS; row++) if (l.tiles[row]![c] === 'question') qs.push({ col: c, row });
    for (const { col, row } of cells) {
      assert.equal(solid(l, col, row), false, `seed ${i}: (${col}, ${row}) is empty`);
      let s = row;
      while (s > 0 && !solid(l, col, s - 1)) s--;
      assert.ok(s > 0 && s - 1 < FLOAT_ROW, `seed ${i}: (${col}, ${row}) has a top under it a walker reaches`);
      assert.ok(row - s <= COIN_REACH, `seed ${i}: (${col}, ${row}) is within ${COIN_REACH} of the top at ${s}`);
      assert.ok(!qs.some((q) => q.col === col && row > q.row && row <= q.row + 2), `seed ${i}: (${col}, ${row}) is over a ? block`);
      assert.ok(144 - (row + 1) * TILE >= 0, `seed ${i}: (${col}, ${row}) is inside the banner`);
    }
  }
});

test('no coin tile overlaps the banner\'s content, with room to spare', () => {
  const l = makeLevel(1200, seededRng('clear'));
  const words: Rect = { x: 0, y: 0, width: 600, height: 100 };
  const cells = coinCells(begin(l), room(l, { clear: [words] }));
  assert.ok(cells.length > 0);
  const padded = { x: words.x - CLEAR_PAD, y: words.y - CLEAR_PAD, width: words.width + 2 * CLEAR_PAD, height: words.height + 2 * CLEAR_PAD };
  for (const c of cells) assert.ok(!overlap({ x: l.offset + c.col * TILE, y: 144 - (c.row + 1) * TILE, width: TILE, height: TILE }, padded), `(${c.col}, ${c.row})`);
  assert.ok(coinCells(begin(l), room(l)).some((c) => c.col * TILE + l.offset < 600 && 144 - (c.row + 1) * TILE < 100), 'without the box, coins go there');
});

test('a moving mushroom that touches the coin collects it, and a new coin appears on another tile', () => {
  const l = level(40, 30);
  const w0: World = { ...begin(l), mushrooms: [walker(0, 12, -WALK)], coin: { col: 8, row: 1 } };
  const { world, events } = run(w0, room(l), 2);
  assert.deepEqual(events.collected, [{ col: 8, row: 1 }]);
  assert.ok(world.coin && !(world.coin.col === 8 && world.coin.row === 1), 'moved on');
});

test('a standing mushroom does not collect a coin it stands on', () => {
  const l = level(40, 30);
  const w0: World = { ...begin(l), mushrooms: [walker(0, 8, 0)], coin: { col: 8, row: 1 } };
  assert.deepEqual(run(w0, room(l), 1).events.collected, []);
});

test('a mushroom takes presses only standing or walking, and never while its drawing overlaps the banner\'s content', () => {
  const l = level(40, 30);
  const m = walker(0, 10, WALK);
  const r = room(l);
  assert.equal(pressable(m, r), true);
  const box = drawBox(m.body, r);
  assert.equal(pressable(m, room(l, { clear: [{ x: box.x + box.width - 1, y: box.y, width: 40, height: 10 }] })), false, 'over the content');
  const up: Body = { ...m.body, mode: 'jumping', vy: 3, y: 2, vx: 0 };
  assert.equal(pressable({ ...m, body: up }, r), false, 'in the air with no speed across');
  const flying: Mushroom = { ...m, body: { ...up, vx: WALK } };
  assert.equal(pressable(flying, r), true, 'in the air, going across, not yet turned');
  assert.equal(pressable({ ...flying, body: { ...flying.body, turned: true } }, r), false, 'turned');
  assert.equal(pressable({ ...flying, body: { ...flying.body, mode: 'falling' } }, r), true, 'falling');
  for (const mode of ['rising', 'perched', 'gone'] as const) assert.equal(pressable({ ...flying, body: { ...flying.body, mode } }, r), false, mode);
  const fbox = drawBox(flying.body, r);
  assert.equal(pressable(flying, room(l, { clear: [{ x: fbox.x, y: fbox.y, width: 40, height: 10 }] })), false, 'in the air, over the content');
});

test('over 200 seeded levels with presses at random, every spent block has its mushroom out, mushrooms never outnumber the ? blocks and the first, none is ever inside a tile, and no two stay in each other', () => {
  for (let i = 0; i < 200; i++) {
    const l = makeLevel(i % 2 ? 1200 : 390, seededRng(`fuzz-${i}`));
    const r = room(l);
    const chance = seededRng(`presses-${i}`);
    let questions = 0;
    for (const row of l.tiles) for (const t of row) if (t === 'question') questions++;
    let w = press(begin(l), 0, l);
    /* How long each pair has been in each other: a moment as they part or land is allowed, staying is not. */
    const tangled = new Map<string, number>();
    for (let t = 0; t < 30; t += 1 / 60) {
      if (chance() < 0.05) { const m = w.mushrooms[Math.floor(chance() * w.mushrooms.length)]!; w = press(w, m.id, l); }
      w = step(w, r, 1 / 60).world;
      assert.ok(w.mushrooms.length <= questions + 1, `seed ${i}: ${w.mushrooms.length} mushrooms`);
      const out = w.mushrooms.filter((m) => m.origin).map((m) => `${m.origin!.col},${m.origin!.row}`).sort();
      assert.deepEqual(w.spent.map((c) => `${c.col},${c.row}`).sort(), out, `seed ${i}: spent blocks and their mushrooms`);
      const solidOnes = w.mushrooms.filter((m) => m.body.mode !== 'gone' && m.body.mode !== 'rising' && m.body.y >= 0);
      const now = new Set<string>();
      for (const a of solidOnes) for (const b of solidOnes) {
        if (a.id >= b.id) continue;
        const across = Math.min(a.body.x, b.body.x) + BODY_W - Math.max(a.body.x, b.body.x);
        const up = Math.min(a.body.y, b.body.y) + BODY_H - Math.max(a.body.y, b.body.y);
        if (!(across > 0.2 && up > 0.2)) continue;
        const pair = `${a.id},${b.id}`;
        now.add(pair);
        tangled.set(pair, (tangled.get(pair) ?? 0) + 1 / 60);
        assert.ok(tangled.get(pair)! <= 0.3, `seed ${i}: mushrooms ${a.id} and ${b.id} stay in each other (${across.toFixed(2)} across, ${up.toFixed(2)} up)`);
      }
      for (const k of [...tangled.keys()]) if (!now.has(k)) tangled.delete(k);
      for (const m of w.mushrooms) {
        const b = m.body;
        if (b.mode === 'gone' || b.mode === 'rising' || b.y < 0) continue;
        for (let c = Math.floor(b.x + 1e-6); c <= Math.floor(b.x + BODY_W - 1e-6); c++)
          for (let row = Math.floor(b.y + 1e-6); row <= Math.floor(b.y + BODY_H - 1e-6); row++)
            assert.ok(!solid(l, c, row), `seed ${i}: mushroom ${m.id} inside (${c}, ${row}) at ${b.x}, ${b.y}`);
      }
    }
  }
});

test('when the banner\'s content moves over the coin (a width or a font changes), the coin moves to a tile clear of it; a clear coin stays', () => {
  const l = level(40, 30);
  const w: World = { ...begin(l), coin: { col: 8, row: 2 } };
  assert.equal(keepCoinClear(w, room(l)), w, 'clear, it stays');
  const r = room(l, { clear: [{ x: 8 * TILE, y: 144 - 3 * TILE, width: TILE, height: TILE }] });
  const moved = keepCoinClear(w, r);
  assert.ok(moved.coin && coinCells({ ...moved, coin: null }, r).some((c) => c.col === moved.coin!.col && c.row === moved.coin!.row));
});

test('while the first mushroom is gone, no coin is put where it comes back', () => {
  const l = level(40, 30);
  const w: World = { ...begin(l), mushrooms: [{ ...walker(0, 6, 0), body: { ...walker(0, 6, 0).body, mode: 'gone', y: -3 } }] };
  const cells = coinCells(w, room(l));
  assert.ok(!cells.some((c) => c.row === 1 && (c.col === 30 || c.col === 31)), 'not on its start');
  assert.ok(cells.some((c) => c.row === 1 && c.col === 6), 'where it fell, a coin may sit');
});

const faller = (id: number, x: number, y: number, vx = 0): Mushroom => ({ id, origin: null, body: { x, y, vx, vy: 0, mode: 'falling', goneMs: 0, acc: 0 } });

test('a mushroom falling onto another perches on its top while the one under it squashes and springs back, then bounces up at a jump\'s speed', () => {
  const l = level(40, 30);
  let w: World = { ...begin(l), mushrooms: [walker(0, 10, 0), faller(1, 10.3, 4)], next: 2 };
  const r = room(l);
  let perchedAt = -1, deepest = 0;
  let launch = null as Body | null;
  const all = run(w, r, 1, (x) => {
    const top = x.mushrooms[1]!.body;
    if (top.mode === 'perched' && perchedAt < 0) perchedAt = 1;
    deepest = Math.max(deepest, squashOf(x, 0));
    if (top.mode === 'perched') assert.equal(top.y, 1 + BODY_H, 'on the other\'s top, not in it');
    if (!launch && perchedAt > 0 && top.mode === 'jumping') launch = top;
    if (!launch) assert.ok(top.y >= 1 + BODY_H - 1e-6, `never into the one under it: ${top.y}`);
  });
  w = all.world;
  assert.ok(perchedAt > 0, 'it perched');
  assert.ok(deepest > 0.1, `the one under it squashed (${deepest})`);
  assert.deepEqual(all.events.bounced.slice(0, 1), [1]);
  assert.ok(launch, 'it bounced');
  assert.ok(Math.abs(launch!.vy - BOUNCE) < 0.2, `at a jump's speed: ${launch!.vy}`);
  assert.equal(w.mushrooms[0]!.body.x, 10, 'the one under it stays where it stood');
});

test('a bounce off a mushroom that is rising itself takes its speed too, so two mushrooms together reach higher than a jump', () => {
  const l = level(40, 30);
  const under: Mushroom = { id: 0, origin: null, body: { x: 10, y: 2, vx: 0, vy: 6, mode: 'jumping', goneMs: 0, acc: 0 } };
  const top: Mushroom = { id: 1, origin: null, body: { x: 10, y: 2 + BODY_H, vx: 0, vy: 0, mode: 'perched', goneMs: 0, acc: 0 }, perch: { on: 0, ms: STEP * 1000 } };
  const s = step({ ...begin(l), mushrooms: [under, top], next: 2 }, room(l), STEP);
  const after = s.world.mushrooms[1]!.body;
  assert.equal(after.mode, 'jumping');
  assert.ok(after.vy > BOUNCE + 5, `${after.vy}`);
});

test('a mushroom jumping up into the foot of one above it puts that one on its top, which bounces off it', () => {
  const l = level(40, 30, { floats: [9, 10, 11] });
  const above: Mushroom = { id: 1, origin: null, body: { x: 11.2, y: FLOAT_ROW + 1, vx: WALK, vy: 0, mode: 'walking', goneMs: 0, acc: 0 } };
  const under: Mushroom = { id: 0, origin: null, body: { x: 12.4, y: 1, vx: 0, vy: 9, mode: 'jumping', goneMs: 0, acc: 0 } };
  const { events } = run({ ...begin(l), mushrooms: [under, above], next: 2 }, room(l), 0.6);
  assert.ok(events.bounced.includes(1), 'the one above bounced');
});

test('perched, a mushroom takes no press, and the squash ends as it bounces', () => {
  const l = level(40, 30);
  const w: World = { ...begin(l), mushrooms: [walker(0, 10, 0), faller(1, 10, 1 + BODY_H + 0.01)], next: 2 };
  const r = room(l);
  const perched = run(w, r, 0.05).world;
  assert.equal(perched.mushrooms[1]!.body.mode, 'perched');
  assert.equal(pressable(perched.mushrooms[1]!, r), false);
  assert.ok(squashOf(perched, 0) > 0);
  const after = run(perched, r, SQUASH_MS / 1000 + 0.05).world;
  assert.equal(squashOf(after, 0), 0);
});

/* Section 14: the coin count, higher coins and the game over. */

const sameCell = (a: Cell) => (b: Cell) => a.col === b.col && a.row === b.row;

test('a coin collected is counted', () => {
  const l = level(40, 30);
  const w0: World = { ...begin(l), mushrooms: [walker(0, 12, -WALK)], coin: { col: 8, row: 1 } };
  assert.equal(w0.coins, 0, 'a game starts at 0');
  assert.equal(run(w0, room(l), 2).world.coins, 1);
});

test('over 300 seeded levels, once EASY_COINS are collected a coin may be on any open-sky tile over a solid top, the easy ones among them, up to the banner\'s top', () => {
  let higher = 0;
  for (let i = 0; i < 300; i++) {
    const width = [360, 768, 1200, 1440][i % 4]!;
    const l = makeLevel(width, seededRng(`high-${i}`));
    const r = room(l, { height: 144 });
    const easy = coinCells(begin(l), r);
    const hard = coinCells({ ...begin(l), coins: EASY_COINS }, r);
    assert.deepEqual(coinCells({ ...begin(l), coins: EASY_COINS - 1 }, r), easy, `seed ${i}: the coin before the last easy one is easy`);
    for (const c of easy) assert.ok(hard.some(sameCell(c)), `seed ${i}: easy (${c.col}, ${c.row}) is among the hard`);
    const qs: Cell[] = [];
    for (let c = 0; c < l.cols; c++) for (let row = 0; row < ROWS; row++) if (l.tiles[row]![c] === 'question') qs.push({ col: c, row });
    for (const { col, row } of hard) {
      assert.equal(solid(l, col, row), false, `seed ${i}: (${col}, ${row}) is empty`);
      let below = false;
      for (let b = row - 1; b >= 0; b--) if (solid(l, col, b)) below = true;
      assert.ok(below, `seed ${i}: (${col}, ${row}) is over a solid top, not a pit`);
      assert.ok(!qs.some((q) => q.col === col && row > q.row && row <= q.row + 2), `seed ${i}: (${col}, ${row}) is over a ? block`);
      assert.ok(144 - (row + 1) * TILE >= 0, `seed ${i}: (${col}, ${row}) is inside the banner`);
    }
    if (hard.some((c) => c.row === 144 / TILE - 1)) higher++;
  }
  assert.ok(higher > 250, `the banner's top row is open on most levels (${higher} of 300)`);
});

test('the coin placed after the last easy one is collected may be high; the ones before are easy', () => {
  const l = level(40, 30);
  const r = room(l);
  const after = (coins: number) => {
    const w0: World = { ...begin(l), mushrooms: [walker(0, 12, -WALK)], coin: { col: 8, row: 1 }, coins };
    const { world } = run(w0, r, 1.5);
    assert.equal(world.coins, coins + 1);
    return { world, coin: world.coin! };
  };
  const easyRows = new Set<number>();
  const hardRows = new Set<number>();
  for (let i = 0; i < 40; i++) {
    const r2 = room(l, { random: seededRng(`after-${i}`) });
    const one = run({ ...begin(l), mushrooms: [walker(0, 12, -WALK)], coin: { col: 8, row: 1 }, coins: EASY_COINS - 2 }, r2, 1.5).world;
    assert.ok(coinCells({ ...one, coin: null }, r2).length > 0);
    easyRows.add(one.coin!.row);
    const three = run({ ...begin(l), mushrooms: [walker(0, 12, -WALK)], coin: { col: 8, row: 1 }, coins: EASY_COINS - 1 }, r2, 1.5).world;
    hardRows.add(three.coin!.row);
  }
  assert.ok(Math.max(...easyRows) <= 1 + COIN_REACH, `before the last easy coin, within a jump (rows ${[...easyRows]})`);
  assert.ok(Math.max(...hardRows) > 1 + COIN_REACH, `after it, higher (rows ${[...hardRows]})`);
  after(0);
});

test('the first mushroom, back from a pit while another is out, comes back walking away from the nearer edge, and the game goes on', () => {
  const l = level(40, 30, { pits: [5, 6] });
  const w0: World = { ...begin(l), mushrooms: [walker(0, 9, -WALK), walker(1, 20, 0, { col: 21, row: FLOAT_ROW })], spent: [{ col: 21, row: FLOAT_ROW }], next: 2, coins: 4 };
  const { world, events } = run(w0, room(l), 3);
  const first = world.mushrooms[0]!.body;
  assert.equal(first.mode, 'walking', 'it needs looking after, like the rest');
  assert.equal(first.vx, -WALK, 'from x 30 of 40, the right edge is nearer, so it walks left');
  assert.deepEqual(events.over, []);
  assert.equal(world.coins, 4);
});

test('the last mushroom lost ends the game once: the count goes to 0, a high coin moves to an easy tile, and the first comes back standing', () => {
  const l = level(40, 30, { pits: [5, 6], questions: [21] });
  const high = { col: 20, row: 7 };
  const w0: World = { ...begin(l), mushrooms: [walker(0, 14, -WALK), walker(1, 8, -WALK, { col: 21, row: FLOAT_ROW })], spent: [{ col: 21, row: FLOAT_ROW }], next: 2, coins: 6, coin: high };
  const r = room(l);
  assert.ok(coinCells({ ...w0, coin: null }, r).some(sameCell(high)), 'the high coin was a fair place for a sixth');
  const { world, events } = run(w0, r, 5);
  assert.deepEqual(events.over, [6], 'once, with the count it ended on');
  assert.equal(world.coins, 0);
  assert.ok(world.coin && coinCells({ ...world, coin: null }, r).some(sameCell(world.coin)), 'the coin is on an easy tile');
  assert.ok(world.coin!.row <= 1 + COIN_REACH);
  assert.deepEqual(world.spent, [], 'every block lit');
  const first = world.mushrooms[0]!.body;
  assert.equal(first.mode, 'standing', 'a new game waits for a press');
  assert.equal(first.x, 30);
});

test('a game over leaves an easy coin where it is', () => {
  const l = level(40, 30, { pits: [5, 6] });
  const w0: World = { ...begin(l), mushrooms: [walker(0, 9, -WALK)], coins: 2, coin: { col: 20, row: 2 } };
  const { world, events } = run(w0, room(l), 2.5);
  assert.deepEqual(events.over, [2]);
  assert.deepEqual(world.coin, { col: 20, row: 2 });
});

test('the coin\'s box is as wide as its drawing is on average as it turns, centered in its tile, and as tall as its fill', () => {
  const widths = COIN_FRAMES.map((f) => Math.max(...f.map((row) => row.replaceAll('.', '').length)));
  const box = coinBox({ col: 8, row: 1 });
  assert.equal(box.width, widths.reduce((a, b) => a + b, 0) / 4 / 16);
  assert.equal(box.x - 8, (1 - box.width) / 2, 'centered');
  assert.equal(box.height, 14 / 16, 'inside the outline\'s top and bottom rows');
  assert.equal(box.y - 1, 1 / 16);
});

test('a walker meeting a held mushroom turns while the held one stays', () => {
  const l = level(40, 2);
  const w0: World = { ...begin(l), mushrooms: [walker(0, 13, 0), walker(1, 10, WALK)], next: 2 };
  const held = grab(w0, 0);
  assert.equal(held.mushrooms[0]!.body.mode, 'held');
  const after = run(held, room(l), 1).world;
  assert.equal(after.mushrooms[0]!.body.x, 13, 'the held one stays');
  assert.equal(after.mushrooms[0]!.body.mode, 'held');
  assert.ok(after.mushrooms[1]!.body.vx < 0, 'the walker turned');
});

test('a mushroom falling onto a held one perches and bounces as on a stander', () => {
  const l = level(40, 30);
  const w0: World = grab({ ...begin(l), mushrooms: [walker(0, 10, 0), faller(1, 10.3, 4)], next: 2 }, 0);
  const all = run(w0, room(l), 1);
  assert.deepEqual(all.events.bounced.slice(0, 1), [1]);
  assert.equal(all.world.mushrooms[0]!.body.x, 10);
  assert.equal(all.world.mushrooms[0]!.body.mode, 'held');
});

test('a held mushroom collects no coin it stands on', () => {
  const l = level(40, 30);
  const w0: World = grab({ ...begin(l), mushrooms: [walker(0, 8, WALK)], coin: { col: 8, row: 1 } }, 0);
  assert.deepEqual(run(w0, room(l), 1).events.collected, []);
});

test('a held mushroom is pressable even over content, and a world of charged-held and standing ones is not busy', () => {
  const l = level(40, 30);
  const r = room(l);
  const w = grab({ ...begin(l), mushrooms: [walker(0, 10, WALK), walker(1, 20, 0)], next: 2 }, 0);
  assert.equal(busy(w), true, 'a hold counts its time in frames until it is charged');
  assert.equal(busy(run(w, r, CHARGE_MS / 1000 + 0.1).world), false, 'charged, it needs none');
  assert.equal(pressable(w.mushrooms[0]!, r), true);
  const box = drawBox(w.mushrooms[0]!.body, r);
  assert.equal(pressable(w.mushrooms[0]!, room(l, { clear: [{ x: box.x, y: box.y, width: 40, height: 10 }] })), true, 'its pointer is already on it');
  assert.equal(busy(letGo(w, 0, l, false)), true, 'let go, the walker is moving again');
});

test('grab and letGo change a world only where a body changes', () => {
  const l = level(40, 30);
  const w: World = { ...begin(l), mushrooms: [walker(0, 10, WALK), faller(1, 20, 3)], next: 2 };
  assert.equal(letGo(w, 0, l, true), w, 'not held');
  assert.equal(grab(w, 1), w, 'in the air');
  assert.equal(grab(w, 9), w, 'no such mushroom');
  assert.equal(letGo(w, 9, l, true), w);
  const held = grab(w, 0);
  assert.notEqual(held, w);
  assert.equal(grab(held, 0), held, 'already held');
  assert.equal(letGo(held, 0, l, true).mushrooms[0]!.body.mode, 'jumping');
});

/** A jumper still rising at `JUMP` from the ground under `x`'s box: it bumps the block above it within a few steps. */
const bumper = (id: number, x: number, y = 1): Mushroom => ({ id, origin: null, body: { x, y, vx: 0, vy: 8.57, mode: 'jumping', goneMs: 0, acc: 0 } });
/** A mushroom on the top of the floating row, in the given mode. */
const onTop = (id: number, x: number, mode: Body['mode'], vx = 0): Mushroom =>
  ({ id, origin: null, body: { x, y: FLOAT_ROW + 1, vx, vy: 0, mode, goneMs: 0, acc: 0, ...(mode === 'held' ? { resumeVx: 0 } : {}) } });
const top = FLOAT_ROW + 1;
const FAR: Cell = { col: 2, row: 1 };

test('a bump launches the standing mushroom on the block: it rises LAUNCH² / (2 · GRAVITY), comes back down and stands', () => {
  const l = level(40, 5, { floats: [20, 21, 22] });
  const w0: World = { ...begin(l), coin: FAR, mushrooms: [onTop(0, 20.75, 'standing'), bumper(1, 20.75)], next: 2 };
  let apex = top;
  let launched = false;
  const { world, events } = run(w0, room(l), 1.2, (w) => {
    const b = w.mushrooms[0]!.body;
    apex = Math.max(apex, b.y);
    if (b.mode === 'jumping') { launched = true; assert.equal(b.vx, 0, 'straight up'); }
  });
  assert.deepEqual(events.bumped, [{ col: 21, row: FLOAT_ROW }]);
  assert.ok(launched, 'it left the block');
  const ideal = LAUNCH ** 2 / (2 * GRAVITY);
  /* Semi-implicit steps at 1/120 s undershoot the ideal apex by about LAUNCH * STEP / 2. */
  assert.ok(Math.abs(apex - top - ideal) < 0.03, `apex ${apex - top} above the block, ideal ${ideal}`);
  const b = world.mushrooms[0]!.body;
  assert.equal(b.mode, 'standing');
  assert.equal(b.y, top);
  assert.equal(b.x, 20.75);
});

test('the bump sets the launched one\'s upward speed to LAUNCH, from the block\'s top', () => {
  const l = level(40, 5, { floats: [20, 21, 22] });
  let w: World = { ...begin(l), coin: FAR, mushrooms: [onTop(0, 20.75, 'standing'), bumper(1, 20.75)], next: 2 };
  for (let i = 0; i < 200 && w.mushrooms[0]!.body.mode === 'standing'; i++) w = step(w, room(l), STEP).world;
  const b = w.mushrooms[0]!.body;
  assert.equal(b.mode, 'jumping');
  assert.equal(b.vy, LAUNCH, 'set at the bump, not yet under a step of gravity');
  assert.equal(b.y, top);
});

test('a walker on the block keeps its speed across and lands walking', () => {
  const l = level(40, 5, { floats: [17, 18, 19, 20, 21, 22, 23, 24, 25, 26] });
  const w0: World = { ...begin(l), coin: FAR, mushrooms: [onTop(0, 20.75, 'walking', WALK), bumper(1, 20.75)], next: 2 };
  let flying = 0;
  const { world } = run(w0, room(l), 1.2, (w) => {
    const b = w.mushrooms[0]!.body;
    if (b.mode === 'jumping') { flying++; assert.equal(b.vx, WALK, 'its own speed'); }
  });
  assert.ok(flying > 0, 'it was launched');
  const b = world.mushrooms[0]!.body;
  assert.equal(b.mode, 'walking');
  assert.equal(b.vx, WALK);
  assert.equal(b.y, top);
});

test('a held mushroom on the block is launched with its old speed and is no longer held', () => {
  const l = level(40, 5, { floats: [17, 18, 19, 20, 21, 22, 23, 24, 25, 26] });
  const held = grab({ ...begin(l), coin: FAR, mushrooms: [onTop(0, 20.75, 'walking', WALK), bumper(1, 20.75)], next: 2 }, 0);
  assert.equal(held.mushrooms[0]!.body.mode, 'held');
  let w = held;
  for (let i = 0; i < 200 && w.mushrooms[0]!.body.mode === 'held'; i++) w = step(w, room(l), STEP).world;
  const b = w.mushrooms[0]!.body;
  assert.equal(b.mode, 'jumping');
  assert.equal(b.vx, WALK, 'its old speed');
  assert.equal(b.vy, LAUNCH);
  assert.equal('resumeVx' in b, false, 'no stale resume speed');
  assert.equal(letGo(w, 0, l, true), w, 'its release later changes nothing');
  const after = run(w, room(l), 1.2).world.mushrooms[0]!.body;
  assert.equal(after.mode, 'walking', 'lands walking');
  assert.equal('resumeVx' in after, false);
});

test('a held stander is launched straight up', () => {
  const l = level(40, 5, { floats: [20, 21, 22] });
  const held = grab({ ...begin(l), coin: FAR, mushrooms: [onTop(0, 20.75, 'standing'), bumper(1, 20.75)], next: 2 }, 0);
  let w = held;
  for (let i = 0; i < 200 && w.mushrooms[0]!.body.mode === 'held'; i++) w = step(w, room(l), STEP).world;
  const b = w.mushrooms[0]!.body;
  assert.deepEqual([b.mode, b.vx, b.vy], ['jumping', 0, LAUNCH]);
  assert.equal(run(w, room(l), 1.2).world.mushrooms[0]!.body.mode, 'standing');
});

test('one standing across two blocks is launched by a bump of the block under its edge; one clear of the bumped column is not', () => {
  const l = level(40, 5, { floats: [20, 21, 22, 23, 24] });
  const launchedBy = (x: number, at: number) => {
    let w: World = { ...begin(l), coin: FAR, mushrooms: [onTop(0, x, 'standing'), bumper(1, at)], next: 2 };
    let bumped = false;
    let went = false;
    for (let i = 0; i < 100; i++) {
      const s = step(w, room(l), STEP);
      w = s.world;
      bumped ||= s.events.bumped.length > 0;
      if (w.mushrooms[0]!.body.mode !== 'standing') went = true;
    }
    assert.ok(bumped, 'the block was bumped');
    return went;
  };
  assert.equal(launchedBy(21.6, 20.75), true, 'its left edge is over column 21');
  assert.equal(launchedBy(22.6, 20.75), false, 'column 21 is clear of it');
  assert.equal(launchedBy(22, 20.75), false, 'touching the column\'s right edge is not over it');
  assert.equal(launchedBy(19.5, 20.75), false, 'nor its left edge');
  assert.equal(launchedBy(19.4, 20.75), false, 'nor does it reach from the left');
  assert.equal(launchedBy(19.6, 19.75), true, 'its right part is over column 20, the bumped one');
});

test('a mushroom in the air, or perched, over the block is not launched', () => {
  const l = level(40, 5, { floats: [20, 21, 22] });
  const air: Mushroom = { id: 0, origin: null, body: { x: 20.75, y: top, vx: 0, vy: 5, mode: 'jumping', goneMs: 0, acc: 0 } };
  const lone = (m: Mushroom) => ({ ...begin(l), coin: FAR, mushrooms: [m], next: 2 }) as World;
  const alone = run(lone(air), room(l), 0.3).world.mushrooms[0]!.body;
  const withBumper = run({ ...lone(air), mushrooms: [air, bumper(1, 20.75)] }, room(l), 0.3);
  assert.equal(withBumper.events.bumped.length, 1);
  assert.deepEqual(withBumper.world.mushrooms[0]!.body, alone, 'the same flight as with no bump');
  const perched: Mushroom = { id: 0, origin: null, perch: { on: 99, ms: 100 }, body: { x: 20.75, y: top, vx: 0, vy: 0, mode: 'perched', goneMs: 0, acc: 0 } };
  let w: World = { ...lone(perched), mushrooms: [perched, bumper(1, 20.75, FLOAT_ROW - BODY_H - 0.03)] };
  let bumps = 0;
  for (let i = 0; i < 100 && bumps === 0; i++) {
    const s = step(w, room(l), STEP);
    w = s.world;
    bumps += s.events.bumped.length;
    if (bumps) assert.equal(w.mushrooms[0]!.body.mode, 'falling', 'its carrier is gone, as the perch pass has it: not launched');
  }
  assert.equal(bumps, 1, 'bumped on the first step');
});

test('a falling mushroom a hair above the block is not launched by a bump under it', () => {
  const l = level(40, 5, { floats: [20, 21, 22] });
  const high: Mushroom = { id: 0, origin: null, body: { x: 20.75, y: top + 0.5, vx: 0, vy: 0, mode: 'falling', goneMs: 0, acc: 0 } };
  const w0: World = { ...begin(l), coin: FAR, mushrooms: [high, bumper(1, 20.75)], next: 2 };
  const { world } = run(w0, room(l), 0.2);
  assert.ok(world.mushrooms[0]!.body.vy < 0, 'still falling');
});

test('a lit ? block bumped with a mushroom on it both spends, so one rises, and launches it', () => {
  const l = level(40, 5, { floats: [20, 22], questions: [21] });
  let w: World = { ...begin(l), coin: FAR, mushrooms: [onTop(0, 20.75, 'standing'), bumper(1, 20.75)], next: 2 };
  let seen = false;
  for (let i = 0; i < 100; i++) {
    const s = step(w, room(l), STEP);
    w = s.world;
    if (s.events.spawned.length) {
      seen = true;
      assert.equal(w.mushrooms[0]!.body.mode, 'jumping', 'launched in the same step');
      assert.equal(w.mushrooms[0]!.body.vy, LAUNCH);
      assert.equal(w.mushrooms.find((m) => m.id === 2)!.body.mode, 'rising');
      break;
    }
  }
  assert.ok(seen, 'a riser spawned');
  assert.deepEqual(w.spent, [{ col: 21, row: FLOAT_ROW }]);
});

test('one launched under a coin collects it; the same one standing there does not', () => {
  const l = level(40, 5, { floats: [20, 21, 22] });
  const coin: Cell = { col: 21, row: top + 2 };
  const base: World = { ...begin(l), coin, mushrooms: [onTop(0, 20.75, 'standing')], next: 2 };
  assert.deepEqual(run(base, room(l), 0.5).events.collected, [], 'standing, it touches nothing');
  const { world, events } = run({ ...base, mushrooms: [...base.mushrooms, bumper(1, 20.75)] }, room(l), 0.5);
  assert.deepEqual(events.collected, [coin]);
  assert.equal(world.coins, 1);
});

test('a mushroom is launched once a step however many bumps reach it', () => {
  const l = level(40, 5, { floats: [20, 21, 22, 23] });
  let w: World = { ...begin(l), coin: FAR, mushrooms: [onTop(0, 21.5, 'standing'), bumper(1, 20.75), bumper(2, 22.25)], next: 3 };
  let first = true;
  for (let i = 0; i < 200; i++) {
    w = step(w, room(l), STEP).world;
    const b = w.mushrooms[0]!.body;
    if (b.mode === 'jumping' && first) { first = false; assert.equal(b.vy, LAUNCH); }
  }
  assert.equal(first, false);
});

test('a standing mushroom over the bumped column but not with its foot on the block\'s top is not launched', () => {
  const l = level(40, 5, { floats: [20, 21, 22] });
  for (const y of [top + 0.5, top + 0.01, top - 0.01]) {
    const m = onTop(0, 20.75, 'standing');
    const w0: World = { ...begin(l), coin: FAR, mushrooms: [{ ...m, body: { ...m.body, y } }, bumper(1, 20.75)], next: 2 };
    const { world, events } = run(w0, room(l), 0.2);
    assert.equal(events.bumped.length >= 1, true, 'bumped');
    assert.equal(world.mushrooms[0]!.body.mode, 'standing', `foot at ${y}`);
    assert.equal(world.mushrooms[0]!.body.y, y);
  }
});

test('a launched stander carries its perched rider up, which bounces at a jump\'s speed plus the carrier\'s rise when its time is up', () => {
  const l = level(40, 5, { floats: [20, 21, 22] });
  const rider: Mushroom = { id: 1, origin: null, perch: { on: 0, ms: SQUASH_MS }, body: { x: 20.75, y: top + BODY_H, vx: 0, vy: 0, mode: 'perched', goneMs: 0, acc: 0 } };
  let w: World = { ...begin(l), coin: FAR, mushrooms: [onTop(0, 20.75, 'standing'), rider, bumper(2, 20.75, FLOAT_ROW - BODY_H - 0.03)], next: 3 };
  let carried = 0;
  let bounces = 0;
  for (let i = 0; i < 120 && bounces === 0; i++) {
    const s = step(w, room(l), STEP);
    w = s.world;
    const [c, r] = [w.mushrooms[0]!.body, w.mushrooms[1]!.body];
    if (s.events.bounced.length) {
      bounces++;
      assert.deepEqual(s.events.bounced, [1]);
      assert.equal(c.mode, 'jumping', 'the carrier is in the air');
      assert.ok(c.vy > 0, 'and rising');
      assert.equal(r.mode, 'jumping');
      assert.equal(r.vy, BOUNCE + c.vy);
    } else {
      assert.equal(r.mode, 'perched');
      assert.equal(r.y, c.y + BODY_H, 'rides on its top');
      if (c.y > top) carried++;
    }
  }
  assert.equal(bounces, 1);
  assert.ok(carried > 5, `it rode the launch up for ${carried} steps`);
});

test('a launched mushroom rising into a faller\'s foot takes it on its top, which bounces once at a jump\'s speed plus the carrier\'s rise', () => {
  const l = level(40, 5, { floats: [20, 21, 22] });
  const faller0 = faller(1, 20.75, top + BODY_H + 0.2);
  let w: World = { ...begin(l), coin: FAR, mushrooms: [onTop(0, 20.75, 'standing'), faller0, bumper(2, 20.75)], next: 3 };
  let perched = false;
  let bounces = 0;
  for (let i = 0; i < 120; i++) {
    const s = step(w, room(l), STEP);
    w = s.world;
    const [c, f] = [w.mushrooms[0]!.body, w.mushrooms[1]!.body];
    if (f.mode === 'perched') { perched = true; assert.equal(f.y, c.y + BODY_H); }
    if (s.events.bounced.length) {
      bounces += s.events.bounced.length;
      assert.deepEqual(s.events.bounced, [1]);
      assert.equal(f.vy, BOUNCE + Math.max(0, c.vy));
      assert.ok(c.vy > 0, 'the carrier was still rising');
    }
  }
  assert.ok(perched, 'it landed on the launched one');
  assert.equal(bounces, 1, 'one bounce');
});

/** A world with one mushroom held for `ms`. */
const holding = (m: Mushroom, l: Level, ms: number, others: Mushroom[] = []): World =>
  run(grab({ ...begin(l), coin: FAR, mushrooms: [m, ...others], next: others.length + 1 }, m.id), room(l), ms / 1000).world;

test('a hold charges on the step it reaches CHARGE_MS, the charged event comes once, and a new hold charges again', () => {
  const l = level(40, 30);
  const r = room(l);
  let w = grab({ ...begin(l), coin: FAR, mushrooms: [walker(0, 10, 0)] }, 0);
  const seen: number[] = [];
  let at = -1;
  for (let i = 0; i < CHARGE_MS / 1000 / STEP + 200; i++) {
    const s = step(w, r, STEP);
    w = s.world;
    seen.push(...s.events.charged);
    if (s.events.charged.length && at < 0) at = i + 1;
    assert.equal(charged(w.mushrooms[0]!.body), i + 1 >= at && at > 0, `step ${i}`);
  }
  assert.deepEqual(seen, [0], 'once');
  assert.ok(Math.abs(at * STEP * 1000 - CHARGE_MS) < 2 * STEP * 1000, `at ${at}`);
  const again = grab(letGo(cancel(w, 0), 0, l, false), 0);
  assert.deepEqual(run(again, r, CHARGE_MS / 1000 + 0.2).events.charged, [0], 'a second hold');
});

test('a charged stander let go jumps super; a cancelled one stays on the ground', () => {
  const l = level(40, 30);
  const w = holding(walker(0, 10, 0), l, CHARGE_MS + 100);
  const up = letGo(w, 0, l, false).mushrooms[0]!.body;
  assert.deepEqual([up.mode, up.vy, up.vx], ['jumping', SUPER_JUMP, 0]);
  const back = cancel(w, 0).mushrooms[0]!.body;
  assert.deepEqual([back.mode, back.vx, back.y], ['standing', 0, 1]);
  assert.equal(cancel(w, 9), w, 'no such mushroom');
  assert.equal(cancel(letGo(w, 0, l, false), 0).mushrooms[0]!.body.mode, 'jumping', 'not held: untouched');
  const s = begin(l);
  assert.equal(cancel(s, 0), s, 'nothing held');
});

test('the squash: charged holds squash CHARGE_SQUASH, an uncharged one none, a charged one under a perch the larger', () => {
  const l = level(40, 30);
  const fresh = holding(walker(0, 10, 0), l, 500);
  assert.equal(squashOf(fresh, 0), 0);
  const w = holding(walker(0, 10, 0), l, CHARGE_MS + 50);
  assert.equal(squashOf(w, 0), CHARGE_SQUASH);
  assert.equal(squashOf(begin(l), 0), 0);
  /* A perch's swell exceeds CHARGE_SQUASH at its middle; and the larger wins throughout. */
  assert.ok(SQUASH_DEPTH > CHARGE_SQUASH);
  const on = { ...w, mushrooms: [...w.mushrooms, { ...faller(1, 10.1, 1 + BODY_H + 0.2), body: { ...faller(1, 10.1, 1 + BODY_H + 0.2).body, mode: 'perched' as const }, perch: { on: 0, ms: SQUASH_MS / 2 } }] };
  assert.equal(squashOf(on, 0), SQUASH_DEPTH * Math.sin(Math.PI / 2));
  const early = { ...on, mushrooms: [on.mushrooms[0]!, { ...on.mushrooms[1]!, perch: { on: 0, ms: SQUASH_MS - 1 } }] };
  assert.equal(squashOf(early, 0), CHARGE_SQUASH, 'the charge holds where the perch has barely pressed');
});

/** A jumper in the air going `vx`, high over the ground so it stays up a while. */
const jumper = (id: number, x: number, vx: number, y = 2): Mushroom => ({ id, origin: null, body: { x, y, vx, vy: 5, mode: 'jumping', goneMs: 0, acc: 0 } });

test('a turn in the air reverses the speed once, and the world press acts on that mushroom', () => {
  const l = level(40, 30);
  const w = { ...begin(l), coin: FAR, mushrooms: [jumper(0, 10, WALK)] };
  const t = press(w, 0, l);
  assert.equal(t.mushrooms[0]!.body.vx, -WALK);
  assert.equal(t.mushrooms[0]!.body.turned, true);
  assert.equal(press(t, 0, l), t, 'only once');
  const after = run(t, room(l), 0.2).world.mushrooms[0]!.body;
  assert.ok(after.x < 10, 'it flies back');
  assert.equal(after.turned, true);
  const still = { ...w, mushrooms: [jumper(0, 10, 0)] };
  assert.equal(press(still, 0, l), still, 'no speed across');
});

test('a turned mushroom that lands has its turn back', () => {
  const l = level(40, 30);
  const t = press({ ...begin(l), coin: FAR, mushrooms: [jumper(0, 10, WALK, 1)] }, 0, l);
  const landed = run(t, room(l), 1.5).world.mushrooms[0]!.body;
  assert.equal(landed.mode, 'walking');
  assert.equal(landed.turned, undefined);
});

test('a turned mushroom that bounces off another\'s top has its turn back', () => {
  const l = level(40, 30);
  const low = walker(1, 10, 0);
  const up: Mushroom = { ...faller(0, 10.2, 1 + BODY_H + 0.05, WALK), body: { ...faller(0, 10.2, 1 + BODY_H + 0.05, WALK).body, turned: true } };
  const w: World = { ...begin(l), coin: FAR, mushrooms: [up, low], next: 2 };
  let bounced = false;
  run(w, room(l), 0.6, (x) => {
    const b = x.mushrooms.find((m) => m.id === 0)!.body;
    if (b.mode === 'jumping' && b.vy > 0 && !bounced) { bounced = true; assert.equal(b.turned, undefined, 'turn given back'); }
  });
  assert.ok(bounced, 'it bounced');
});

test('a charged mushroom launched by a bump under it is jumping at LAUNCH with no charge', () => {
  const l = level(40, 5, { floats: [20, 21, 22] });
  const m = onTop(0, 20.75, 'walking', WALK);
  let w = grab({ ...begin(l), coin: FAR, mushrooms: [m, bumper(1, 20.75)], next: 2 }, 0);
  /* Charge it first, standing it still: the bumper is held back until the hold has run. */
  w = { ...w, mushrooms: [{ ...w.mushrooms[0]!, body: { ...w.mushrooms[0]!.body, heldMs: CHARGE_MS + 1 } }, w.mushrooms[1]!] };
  assert.equal(charged(w.mushrooms[0]!.body), true);
  for (let i = 0; i < 200 && w.mushrooms[0]!.body.mode === 'held'; i++) w = step(w, room(l), STEP).world;
  const b = w.mushrooms[0]!.body;
  assert.deepEqual([b.mode, b.vy, b.vx], ['jumping', LAUNCH, WALK]);
  assert.equal(b.heldMs, undefined);
  assert.equal(charged(b), false);
});

test('a hold that would charge on the very step a bump launches it lists no charge: the launch ends the hold first', () => {
  const l = level(40, 5, { floats: [20, 21, 22] });
  const held = (heldMs: number): Mushroom => ({ ...onTop(0, 20.75, 'held'), body: { ...onTop(0, 20.75, 'held').body, heldMs } });
  /* The step the bump lands on, counted with a hold far from its charge. */
  let w: World = { ...begin(l), coin: FAR, mushrooms: [held(0), bumper(1, 20.75)], next: 2 };
  let at = 0;
  for (let i = 1; i < 240 && !at; i++) { const s = step(w, room(l), STEP); w = s.world; if (s.events.bumped.length) at = i; }
  assert.ok(at > 0, 'the bumper meets the block');
  /* Now a hold that reaches CHARGE_MS on that same step. */
  w = { ...begin(l), coin: FAR, mushrooms: [held(CHARGE_MS - (at - 0.5) * STEP * 1000), bumper(1, 20.75)], next: 2 };
  const charges: number[] = [];
  for (let i = 1; i <= at; i++) { const s = step(w, room(l), STEP); w = s.world; charges.push(...s.events.charged); }
  assert.equal(w.mushrooms[0]!.body.mode, 'jumping', 'launched');
  assert.deepEqual(charges, [], 'no power-up for a hold the launch ended');
});
