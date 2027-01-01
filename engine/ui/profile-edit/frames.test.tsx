import { describe, expect, test } from 'vitest';
import {
  composeFrames, cutRect, defaultPortrait, defaultSquare, dragCorner, framePixels, moveFrame, moveInside, outputSize, portraitProblem, reshapeSquare, scaleFrame, stepSide, tallness,
  type Size,
} from './frames.ts';
import type { Frame } from '../data/api.ts';

const picture = { width: 800, height: 1000 };

describe('portrait frames', () => {
  test('are measured in the picture\'s pixels: a frame is a fraction of each side', () => {
    const f = { x: 0.1, y: 0.2, w: 0.5, h: 0.4 };
    expect(framePixels(f, picture)).toEqual({ width: 400, height: 400 });
    expect(tallness(f, picture)).toBe(1);
    expect(tallness({ x: 0, y: 0, w: 0.5, h: 0.8 }, picture)).toBe(2);
  });

  test('refuse a frame taller than 2:1, in plain words, and one wider than tall', () => {
    const tall = { x: 0, y: 0, w: 0.25, h: 0.6 };
    expect(tallness(tall, picture)).toBeCloseTo(3);
    expect(portraitProblem(tall, picture)).toBe('A portrait can be at most twice as tall as it is wide. Make the frame wider or shorter.');
    const wide = { x: 0, y: 0, w: 0.9, h: 0.4 };
    expect(portraitProblem(wide, picture)).toBe('A portrait is at least as tall as it is wide. Make the frame taller or narrower.');
  });

  test('accept 1:1 and exactly 2:1 (rounding aside), and anything between', () => {
    expect(portraitProblem({ x: 0, y: 0, w: 0.5, h: 0.4 }, picture)).toBeNull();
    expect(portraitProblem({ x: 0, y: 0, w: 0.4, h: 0.64 }, picture)).toBeNull();
    expect(portraitProblem({ x: 0.1, y: 0, w: 0.4, h: 0.64 + 1e-12 }, picture)).toBeNull();
  });

  test('refuse a frame that leaves the picture or is a speck', () => {
    expect(portraitProblem({ x: 0.7, y: 0, w: 0.5, h: 0.5 }, picture)).toBe('The frame has to stay inside the picture.');
    expect(portraitProblem({ x: 0, y: 0, w: 0.01, h: 0.01 }, picture)).toBe('The frame is too small to cut a portrait from.');
  });

  test('default to the whole picture when its shape allows, and to the top 2:1 of a taller one', () => {
    expect(defaultPortrait({ width: 800, height: 1000 })).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(defaultPortrait({ width: 500, height: 2000 })).toEqual({ x: 0, y: 0, w: 1, h: 0.5 });
    const wide = defaultPortrait({ width: 2000, height: 1000 });
    expect(wide).toEqual({ x: 0.25, y: 0, w: 0.5, h: 1 });
    for (const p of [{ width: 800, height: 1000 }, { width: 500, height: 2000 }, { width: 2000, height: 1000 }]) {
      expect(portraitProblem(defaultPortrait(p), p)).toBeNull();
    }
  });
});

describe('the square frame', () => {
  test('defaults to the top of the portrait, full width, and is square in pixels', () => {
    const portrait = { width: 400, height: 800 };
    const sq = defaultSquare(portrait);
    expect(sq).toEqual({ x: 0, y: 0, w: 1, h: 0.5 });
    expect(framePixels(sq, portrait)).toEqual({ width: 400, height: 400 });
  });

  test('is cut from inside the portrait: the two frames compose into the picture\'s coordinates', () => {
    const pf = { x: 0.1, y: 0.2, w: 0.5, h: 0.8 };
    const sq = { x: 0.2, y: 0.5, w: 0.5, h: 0.25 };
    const c = composeFrames(pf, sq);
    expect(c.x).toBeCloseTo(0.2);
    expect(c.y).toBeCloseTo(0.6);
    expect(c.w).toBeCloseTo(0.25);
    expect(c.h).toBeCloseTo(0.2);
  });
});

describe('moving and resizing', () => {
  test('a move stays inside the picture', () => {
    expect(moveFrame({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, 0.3, 0.3)).toEqual({ x: 0.4, y: 0.4, w: 0.5, h: 0.5 });
    const far = moveFrame({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, 0.9, 0.9);
    expect(far).toMatchObject({ w: 0.5, h: 0.5 });
    expect(far.x).toBeCloseTo(0.5, 9);
    expect(far.y).toBeCloseTo(0.5, 9);
    expect(moveFrame({ x: 0, y: 0, w: 1, h: 0.5 }, 0.3, 0)).toEqual({ x: 0, y: 0, w: 1, h: 0.5 });
    expect(moveFrame({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, -1, -1)).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
  });

  test('a scale keeps the shape and the center, and is held inside the picture and above the least size', () => {
    const f = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
    const bigger = scaleFrame(f, 1.2);
    expect(bigger.w).toBeCloseTo(0.6);
    expect(bigger.h).toBeCloseTo(0.6);
    expect(bigger.x + bigger.w / 2).toBeCloseTo(0.5);
    expect(bigger.y + bigger.h / 2).toBeCloseTo(0.5);
    const edge = scaleFrame({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, 1.5);
    expect(edge.x + edge.w).toBeLessThanOrEqual(1 + 1e-12);
    expect(edge.y + edge.h).toBeLessThanOrEqual(1 + 1e-12);
    expect(edge.w / edge.h).toBeCloseTo(1);
    const tiny = scaleFrame(f, 0.01);
    expect(tiny.w).toBeGreaterThanOrEqual(0.05 - 1e-12);
    const huge = scaleFrame({ x: 0, y: 0, w: 0.5, h: 1 }, 5);
    expect(huge.h).toBeLessThanOrEqual(1);
    expect(huge.w / huge.h).toBeCloseTo(0.5);
  });
});

describe('what is cut and what is sent', () => {
  test('a pixel rectangle is the frame in the picture\'s pixels', () => {
    expect(cutRect({ x: 0.1, y: 0.2, w: 0.5, h: 0.4 }, picture)).toEqual({ x: 80, y: 200, width: 400, height: 400 });
  });

  test('the portrait is scaled to 256 to 512 wide keeping its shape, and never past 2:1', () => {
    expect(outputSize({ width: 400, height: 800 })).toEqual({ width: 400, height: 800 });
    expect(outputSize({ width: 1200, height: 1800 })).toEqual({ width: 512, height: 768 });
    expect(outputSize({ width: 100, height: 150 })).toEqual({ width: 256, height: 384 });
    expect(outputSize({ width: 300, height: 600.4 })).toEqual({ width: 300, height: 600 });
    expect(outputSize({ width: 300, height: 601 }).height).toBeLessThanOrEqual(600);
  });
});

describe('the square follows its portrait', () => {
  test('stays square in pixels when the portrait is reshaped, and inside it', () => {
    const portrait = { width: 400, height: 800 };
    const sq = reshapeSquare({ x: 0.2, y: 0.1, w: 0.5, h: 0.25 }, { width: 400, height: 500 });
    expect(framePixels(sq, { width: 400, height: 500 }).width).toBeCloseTo(framePixels(sq, { width: 400, height: 500 }).height);
    const squeezed = reshapeSquare({ x: 0, y: 0, w: 1, h: 0.5 }, { width: 400, height: 300 });
    expect(squeezed.w).toBeLessThanOrEqual(1);
    expect(squeezed.h).toBeLessThanOrEqual(1);
    expect(framePixels(squeezed, { width: 400, height: 300 }).width).toBeCloseTo(framePixels(squeezed, { width: 400, height: 300 }).height);
    expect(reshapeSquare({ x: 0, y: 0, w: 1, h: 0.5 }, portrait)).toEqual({ x: 0, y: 0, w: 1, h: 0.5 });
    const edge = reshapeSquare({ x: 0.5, y: 0.5, w: 0.5, h: 0.25 }, { width: 400, height: 800 });
    expect(edge.x + edge.w).toBeLessThanOrEqual(1 + 1e-9);
    expect(edge.y + edge.h).toBeLessThanOrEqual(1 + 1e-9);
  });
});

/** Where the corner is asked to be, for a frame of this many pixels at the frame's own top left. */
const cornerAt = (f: Frame, p: Size, width: number, height: number) => ({ x: f.x + width / p.width, y: f.y + height / p.height });
const shaped = (f: Frame, p: Size, width: number, height: number) => framePixels(dragCorner(f, cornerAt(f, p, width, height), p), p);
const whole: Frame = { x: 0, y: 0, w: 1, h: 1 };
const expectSize = (got: Size, width: number, height: number) => {
  expect(got.width).toBeCloseTo(width, 6);
  expect(got.height).toBeCloseTo(height, 6);
};

describe('dragging the portrait\'s corner', () => {
  const p = { width: 1000, height: 2000 };

  test('puts the corner where the pointer is, for every shape allowed', () => {
    expectSize(shaped(whole, p, 400, 600), 400, 600);
    expectSize(shaped({ x: 0.1, y: 0.2, w: 0.5, h: 0.3 }, p, 300, 590), 300, 590);
  });

  test('past a limit, follows the pointer along it: both sides grow or shrink, to the nearest allowed corner', () => {
    expectSize(shaped(whole, p, 600, 400), 500, 500);
    expectSize(shaped(whole, p, 200, 900), 400, 800);
  });

  test('stops at the picture\'s edge, and the other side goes on following', () => {
    expectSize(shaped(whole, p, 1400, 1500), 1000, 1500);
    expectSize(shaped({ x: 0, y: 0.5, w: 0.7, h: 0.4 }, p, 700, 1600), 700, 1000);
    expectSize(shaped({ x: 0.5, y: 0, w: 0.5, h: 0.3 }, p, 900, 200), 500, 500);
  });

  test('stops at the least size, in a shape allowed, however far past the frame\'s own corner the pointer goes', () => {
    /* A twentieth of 1000 by 2000 is 50 by 100. */
    expectSize(shaped(whole, p, 10, 20), 50, 100);
    expectSize(shaped(whole, p, -300, -500), 50, 100);
    expectSize(shaped(whole, { width: 1000, height: 1000 }, -5, -5), 50, 50);
  });

  test('snaps to an exact square near one, and lets go a little further on', () => {
    expectSize(shaped(whole, p, 500, 524), 512, 512);
    expectSize(shaped(whole, p, 500, 480), 490, 490);
    expectSize(shaped(whole, p, 500, 530), 500, 530);
    expect(tallness(dragCorner(whole, cornerAt(whole, p, 500, 510), p), p)).toBe(1);
  });

  test('an exact square is a whole number of the picture\'s pixels, so it is cut as one', () => {
    for (let i = 0; i < 200; i++) {
      const size = { width: 997, height: 1409 };
      const f = { x: 0.1, y: 0.1, w: 0.5, h: 0.5 };
      const made = dragCorner(f, cornerAt(f, size, 300 + i / 7, 302 + i / 7), size);
      const { width } = framePixels(made, size);
      expect(width).toBeCloseTo(Math.round(width), 6);
      const cut = cutRect(made, size);
      expect(cut.width).toBe(cut.height);
    }
  });

  test('the whole picture can be had again exactly, edge to edge', () => {
    expect(dragCorner({ x: 0, y: 0, w: 0.5, h: 0.4 }, { x: 1.2, y: 1.1 }, p)).toEqual(whole);
  });

  test('small movements add up: the snap is judged from the pointer, not from the frame it last made', () => {
    let f: Frame = { x: 0, y: 0, w: 0.5, h: 0.25 };
    for (let height = 500; height <= 560; height++) f = dragCorner(f, cornerAt(f, p, 500, height), p);
    expectSize(framePixels(f, p), 500, 560);
  });

  test('a picture only a little taller than wide can be had whole again, and as a square, with its width at the edge', () => {
    const near = { width: 1000, height: 1040 };
    expectSize(shaped(whole, near, 1300, 1035), 1000, 1000);
    expectSize(shaped(whole, near, 1000, 1070), 1000, 1040);
    expectSize(shaped(whole, near, 1200, 1200), 1000, 1040);
  });

  test('where the room is too narrow for a square, the nearest shape allowed is taken instead', () => {
    /* A twentieth of 3000 is 150, and only 100 is left across. */
    const thin = { width: 100, height: 3000 };
    expectSize(shaped({ x: 0, y: 0, w: 1, h: 0.06 }, thin, 100, 100), 100, 150);
    expectSize(shaped({ x: 0, y: 0, w: 1, h: 0.06 }, thin, 20, 400), 100, 200);
    /* Across a wide one, a twentieth of 1500 is 75 of the 100 down. */
    const flat = { width: 1500, height: 100 };
    expectSize(shaped({ x: 0, y: 0, w: 0.06, h: 1 }, flat, 20, 20), 75, 75);
    expectSize(shaped({ x: 0, y: 0, w: 0.06, h: 1 }, flat, 900, 50), 100, 100);
  });

  test('a picture no portrait can be cut from keeps its frame, for the last check to refuse', () => {
    const ribbon = { width: 100, height: 5000 };
    const f = defaultPortrait(ribbon);
    expect(dragCorner(f, { x: 0.5, y: 0.5 }, ribbon)).toEqual(f);
    expect(stepSide(f, 'h', 0.02, ribbon)).toEqual(f);
    expect(stepSide(f, 'w', -0.02, ribbon)).toEqual(f);
    expect(portraitProblem(f, ribbon)).toBe('The frame is too small to cut a portrait from.');
  });
});

describe('the portrait\'s four buttons', () => {
  const p = { width: 1000, height: 2000 };
  const step = (f: Frame, side: 'w' | 'h', by: number) => framePixels(stepSide(f, side, by, p), p);

  test('change their own side alone while the shape allows', () => {
    const f = { x: 0.1, y: 0.1, w: 0.4, h: 0.3 };
    expectSize(step(f, 'h', 0.02), 400, 640);
    expectSize(step(f, 'h', -0.02), 400, 560);
    expectSize(step(f, 'w', 0.02), 420, 600);
    expectSize(step(f, 'w', -0.02), 380, 600);
  });

  test('at a limit, take the other side along', () => {
    const square = { x: 0, y: 0, w: 0.5, h: 0.25 };
    expectSize(step(square, 'w', 0.02), 520, 520);
    expectSize(step(square, 'h', -0.02), 460, 460);
    const tall = { x: 0, y: 0, w: 0.3, h: 0.3 };
    expectSize(step(tall, 'h', 0.02), 320, 640);
    expectSize(step(tall, 'w', -0.02), 280, 560);
  });

  test('stop where the picture or the least size leaves no room', () => {
    expectSize(step(whole, 'h', 0.02), 1000, 2000);
    expectSize(step({ x: 0.5, y: 0, w: 0.5, h: 0.5 }, 'h', 0.02), 500, 1000);
    expectSize(step({ x: 0, y: 0.75, w: 0.5, h: 0.25 }, 'w', 0.02), 500, 500);
    expectSize(step({ x: 0, y: 0, w: 0.05, h: 0.05 }, 'w', -0.02), 50, 100);
    expectSize(step({ x: 0, y: 0, w: 0.1, h: 0.05 }, 'h', -0.02), 100, 100);
  });

  test('reach an exact square from any shape, pressing shorter or wider', () => {
    for (const [side, by] of [['h', -0.02], ['w', 0.02]] as const) {
      let f: Frame = { x: 0, y: 0, w: 0.437, h: 0.391 };
      for (let i = 0; i < 40 && tallness(f, p) !== 1; i++) f = stepSide(f, side, by, p);
      expect(tallness(f, p), side).toBe(1);
      const cut = cutRect(f, p);
      expect(cut.width, side).toBe(cut.height);
    }
  });
});

/** A JSON number as the database reads it: exact decimal digits, here in units of 1e-40. */
function decimal(n: number): bigint {
  const [mantissa, exponent = '0'] = JSON.stringify(n).split('e');
  const [int, fraction = ''] = mantissa!.split('.');
  return BigInt(int! + fraction) * 10n ** BigInt(40 - fraction.length + Number(exponent));
}
/** The server's own bounds (set_avatar's frame_holds), which allow no rounding at all. */
const serverHolds = (f: Frame) => f.x >= 0 && f.y >= 0 && f.w > 0 && f.h > 0 && decimal(f.x) + decimal(f.w) <= decimal(1) && decimal(f.y) + decimal(f.h) <= decimal(1);

/** The same numbers on every run (mulberry32). */
function dice(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('no path of a pointer ever makes a frame that is refused', () => {
  const PICTURES: Record<string, Size> = {
    'tall': { width: 400, height: 2000 }, 'a little tall': { width: 1000, height: 1040 }, 'phone photo': { width: 3072, height: 4096 },
    'square': { width: 1000, height: 1000 }, 'wide': { width: 2000, height: 1000 }, 'odd': { width: 1237, height: 853 },
    'as tall as can be cut': { width: 100, height: 3900 }, 'as wide as can be cut': { width: 1990, height: 100 }, 'tiny': { width: 7, height: 11 },
  };
  for (const [name, p] of Object.entries(PICTURES)) {
    test(name, () => {
      const roll = dice(p.width * 31 + p.height);
      const wrong: string[] = [];
      let squares = 0;
      for (let path = 0; path < 60; path++) {
        let f = scaleFrame(defaultPortrait(p), 0.2 + roll());
        f = moveFrame(f, roll() * 2 - 1, roll() * 2 - 1);
        let square = defaultSquare(framePixels(f, p));
        let at = { x: f.x + f.w, y: f.y + f.h };
        for (let i = 0; i < 60; i++) {
          const from = f;
          if (roll() < 0.8) {
            /* A walk of short steps and now and then a fling, well outside the picture too. */
            const reach = roll() < 0.1 ? 1.5 : 0.06;
            at = { x: at.x + (roll() * 2 - 1) * reach, y: at.y + (roll() * 2 - 1) * reach };
            f = dragCorner(f, at, p);
          } else {
            f = stepSide(f, roll() < 0.5 ? 'w' : 'h', roll() < 0.5 ? 0.02 : -0.02, p);
          }
          /* The square is somewhere else in its portrait now and then, its edges included, and smaller. */
          if (roll() < 0.3) square = moveFrame(scaleFrame(square, 0.5 + roll()), roll() * 2 - 1, roll() * 2 - 1);
          square = reshapeSquare(square, framePixels(f, p));
          if (tallness(f, p) === 1) squares++;
          const size = framePixels(f, p);
          const inner = framePixels(square, size);
          const problem = portraitProblem(f, p)
            ?? (serverHolds(f) ? null : 'the server would refuse the portrait')
            ?? (serverHolds(square) ? null : 'the server would refuse the square')
            ?? (Math.abs(inner.width - inner.height) < 1e-6 ? null : 'the square is not square')
            ?? (f.x === from.x && f.y === from.y ? null : 'the top left corner moved');
          if (problem) wrong.push(`path ${path} step ${i}: ${problem} ${JSON.stringify({ from, at, f, square })}`);
        }
      }
      expect(wrong.slice(0, 3)).toEqual([]);
      /* A twentieth of 3900 is taller than that picture is wide, so no square fits in it. */
      if (name === 'as tall as can be cut') expect(squares).toBe(0);
      else expect(squares).toBeGreaterThan(0);
    });
  }
});

describe('a frame moved or scaled against any edge', () => {
  test('is one the server takes, to the last decimal', () => {
    const roll = dice(3084);
    const wrong: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const [w, h] = [0.05 + roll() * 0.95, 0.05 + roll() * 0.95];
      const f = { x: roll() * (1 - w) * 0.9, y: roll() * (1 - h) * 0.9, w, h };
      const moved = moveFrame(f, roll() < 0.5 ? 2 : -2, roll() < 0.5 ? 2 : -2);
      const grown = scaleFrame(moved, 1 + roll() * 3);
      const shrunk = scaleFrame(moved, roll());
      for (const [how, made] of Object.entries({ moved, grown, shrunk })) if (!serverHolds(made)) wrong.push(`${how} ${JSON.stringify(made)}`);
    }
    expect(wrong.slice(0, 3)).toEqual([]);
  });
});

describe('moving the square inside its portrait', () => {
  const portrait = { x: 0.2, y: 0.1, w: 0.5, h: 0.4 };
  const near = (got: Frame, want: Frame) => { for (const k of ['x', 'y', 'w', 'h'] as const) expect(got[k], k).toBeCloseTo(want[k], 9); };

  test('moves the square alone while it has room, a move on the picture being a bigger one in the portrait', () => {
    const { portrait: p, square } = moveInside(portrait, { x: 0.1, y: 0.1, w: 0.4, h: 0.5 }, 0.1, 0.08);
    expect(p).toEqual(portrait);
    near(square, { x: 0.3, y: 0.3, w: 0.4, h: 0.5 });
  });

  test('moves the portrait at once where the square fills it, and the square with it', () => {
    const full = { x: 0, y: 0, w: 1, h: 1 };
    const { portrait: p, square } = moveInside(portrait, full, 0.1, -0.05);
    near(p, { x: 0.3, y: 0.05, w: 0.5, h: 0.4 });
    expect(square).toEqual(full);
  });

  test('takes the square to the edge first, then moves the portrait by what is left, each way by itself', () => {
    const { portrait: p, square } = moveInside(portrait, { x: 0.5, y: 0, w: 0.4, h: 0.5 }, 0.15, 0.1);
    near(square, { x: 0.6, y: 0.25, w: 0.4, h: 0.5 });
    near(p, { x: 0.3, y: 0.1, w: 0.5, h: 0.4 });
    const back = moveInside(portrait, { x: 0.1, y: 0.5, w: 0.4, h: 0.5 }, -0.15, 0);
    near(back.square, { x: 0, y: 0.5, w: 0.4, h: 0.5 });
    near(back.portrait, { x: 0.1, y: 0.1, w: 0.5, h: 0.4 });
  });

  test('stops the portrait at the picture\'s edge, in frames the server takes', () => {
    const roll = dice(3088);
    let [p, square]: Frame[] = [{ x: 0.2, y: 0.1, w: 0.437, h: 0.391 }, { x: 0, y: 0, w: 0.83, h: 0.71 }];
    for (let i = 0; i < 400; i++) {
      ({ portrait: p, square } = moveInside(p!, square!, (roll() * 2 - 1) * 0.4, (roll() * 2 - 1) * 0.4));
      expect([serverHolds(p!), serverHolds(square!)]).toEqual([true, true]);
    }
    near(moveInside(p!, square!, 5, 5).portrait, { x: 0.563, y: 0.609, w: 0.437, h: 0.391 });
  });
});
