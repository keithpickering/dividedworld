/**
 * The haze loop's draw, the parts that are numbers (the plan's Task 5): the ink a layer is drawn in, the fade between two, and where a canvas pixel reads the
 * frame. jsdom has no WebGL; what the shader draws is e2e/haze-motion.spec.ts's, against 2a's still composite.
 */
import assert from 'node:assert/strict';
import { describe, test as it } from 'node:test';
import type { FieldMotion } from '../types.ts';
import { readFileSync } from 'node:fs';
import { fakeCanvas } from './fake-gl.ts';
import { LOW, MAX_LAYERS, bandSample, createMotionGl, bandUniforms, createFades, easeInOut, inkOf, mixInk, topEnvelope, parseColor, parseMs, windowFraction } from './motion-gl.ts';

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

/* The wide loop's shape: a 1440 by 720 window in a 1440 by 1586 frame, the first band the window's top 398 rows, the second 324 rows standing at its top as well. */
const motion: FieldMotion = {
  sources: [{ src: 'x', codec: 'av01.0.08M.08', bitrate: 1 }], seconds: 24, fps: 24, width: 1440, height: 1586, view: { width: 1440, height: 720 },
  layers: [
    { rect: { x: 0, y: 0, width: 1440, height: 398 }, view: { y: 0, height: 398 } },
    { rect: { x: 0, y: 398, width: 1440, height: 324 }, view: { y: 360, height: 324 } },
  ],
};

describe('parseColor', () => {
  it('reads 8-bit hex in three forms', () => {
    assert.deepEqual(parseColor('#ff0000'), [1, 0, 0, 1]);
    assert.deepEqual(parseColor('#0f0'), [0, 1, 0, 1]);
    near(parseColor('#00000080')[3], 128 / 255);
  });
  it('refuses what is not hex, naming it', () => {
    assert.throws(() => parseColor('rebeccapurple'), /rebeccapurple/);
  });
});

describe('inkOf', () => {
  it('is the color times the opacity, premultiplied', () => {
    const [r, g, b, a] = inkOf({ color: '#ff8000', opacity: 0.5 });
    near(a, 0.5); near(r, 0.5); near(g, (128 / 255) * 0.5); near(b, 0);
  });
  it('is a third of the opacity under low', () => {
    near(inkOf({ color: '#ffffff', opacity: 0.9 }, 'low')[3], 0.9 * LOW);
  });
  it('is nothing where the recipe names no color, or an opacity of 0', () => {
    assert.deepEqual(inkOf(undefined), [0, 0, 0, 0]);
    assert.deepEqual(inkOf({ color: '#ffffff', opacity: 0 }), [0, 0, 0, 0]);
  });
});

describe('easeInOut and parseMs', () => {
  it('runs 0 to 1 and is the CSS curve: slow at the ends, half at half', () => {
    assert.equal(easeInOut(0), 0);
    assert.equal(easeInOut(1), 1);
    near(easeInOut(0.5), 0.5, 1e-4);
    assert.ok(easeInOut(0.1) < 0.1 && easeInOut(0.9) > 0.9);
  });
  it('reads a CSS time in milliseconds', () => {
    assert.equal(parseMs('400ms'), 400);
    assert.equal(parseMs(' 0.4s '), 400);
    assert.equal(parseMs(''), null);
    assert.equal(parseMs('fast'), null);
  });
});

describe('createFades', () => {
  const red = inkOf({ color: '#ff0000', opacity: 1 });
  const blue = inkOf({ color: '#0000ff', opacity: 1 });
  const none = inkOf(undefined);
  const linear = (t: number) => t;

  it('shows a region it has not seen at its colors, not fading', () => {
    const fades = createFades(400, linear);
    const s = fades.step('a', [red], 1000);
    assert.deepEqual(s.inks, [red]);
    assert.equal(s.animating, false);
  });
  it('fades a changed color over the duration and ends on it', () => {
    const fades = createFades(400, linear);
    fades.step('a', [red], 0);
    const start = fades.step('a', [blue], 100);
    assert.deepEqual(start.inks[0], red);
    assert.equal(start.animating, true);
    const mid = fades.step('a', [blue], 300);
    assert.deepEqual(mid.inks[0], mixInk(red, blue, 0.5));
    assert.equal(mid.animating, true);
    const end = fades.step('a', [blue], 500);
    assert.deepEqual(end.inks[0], blue);
    assert.equal(end.animating, false);
  });
  it('fades a layer in from nothing as premultiplied color: the alpha rises with the color', () => {
    const fades = createFades(400, linear);
    fades.step('a', [none], 0);
    fades.step('a', [red], 0);
    assert.deepEqual(fades.step('a', [red], 200).inks[0], [0.5, 0, 0, 0.5]);
  });
  it('starts a new fade from where the last one stands', () => {
    const fades = createFades(400, linear);
    fades.step('a', [red], 0);
    fades.step('a', [blue], 0);
    const here = fades.step('a', [blue], 200).inks[0]!;
    const turned = fades.step('a', [red], 200);
    assert.deepEqual(turned.inks[0], here);
    assert.equal(turned.animating, true);
  });
  it('keeps each region on its own, and forgets one that is no longer drawn', () => {
    const fades = createFades(400, linear);
    fades.step('a', [red], 0);
    fades.step('b', [red], 0);
    fades.step('a', [blue], 0);
    assert.equal(fades.step('b', [red], 100).animating, false);
    fades.keep(['b']);
    assert.equal(fades.step('a', [blue], 150).animating, false, 'forgotten, so it is seen again at its colors');
  });
  it('is no fade at all for a duration of 0', () => {
    const fades = createFades(0);
    fades.step('a', [red], 0);
    assert.equal(fades.step('a', [blue], 0).animating, false);
  });
});

describe('bandUniforms', () => {
  it('gives the band as fractions of the frame, half a texel, and its rows as fractions of the window\'s height', () => {
    const b = bandUniforms(motion.layers[1]!, motion);
    near(b.tex[1], 398 / 1586); near(b.tex[3], 324 / 1586); near(b.tex[2], 1);
    near(b.inset[0], 0.5 / 1440); near(b.inset[1], 0.5 / 1586);
    near(b.top, 0.5); near(b.span, 0.45);
  });
});

describe('bandSample (the shader\'s mapping)', () => {
  const win = { x: 0, y: 0, width: 1920, height: 960 };
  const first = bandUniforms(motion.layers[0]!, motion);
  const second = bandUniforms(motion.layers[1]!, motion);

  it('maps the window across and down to the band\'s texels', () => {
    const [s, t] = bandSample(960, 0.5 * 960 * (398 / 720), win, first)!;
    near(s, 0.5, 1e-3);
    near(t, 199 / 1586, 1e-3);
  });
  it('reads the second band by the share of the window\'s height it stands on', () => {
    /* View row 360 is the window's half; the second band starts there. */
    const top = bandSample(10, 480 + 0.01, win, second)!;
    near(top[1], 398 / 1586 + 0.5 / 1586, 1e-4);
    assert.equal(bandSample(10, 479, win, second), null, 'above the band');
    assert.equal(bandSample(10, 480 + 960 * 0.45 + 2, win, second), null, 'below the band');
  });
  it('stays half a texel inside the band\'s edges, so the next band\'s first row does not bleed', () => {
    const [, tLast] = bandSample(10, 480 + 960 * 0.45 - 0.0001, win, second)!;
    assert.ok(tLast <= (398 + 324 - 0.5) / 1586 + 1e-9, 'inside the last row\'s center');
    const [sLeft] = bandSample(0, 500, win, second)!;
    assert.ok(sLeft >= 0.5 / 1440 - 1e-12);
  });
  it('places a window that starts before the canvas: a popover\'s canvas shows its part of the same frame', () => {
    /* A canvas whose origin is at (300, 200) of the page's window: its pixel (0, 0) is the window's (300, 200). */
    const inPage = bandSample(300, 200, win, first)!;
    const inPopover = bandSample(0, 0, { x: -300, y: -200, width: 1920, height: 960 }, first)!;
    assert.deepEqual(inPopover, inPage);
  });
  it('is null outside the window across', () => {
    assert.equal(bandSample(-1, 10, win, first), null);
    assert.equal(bandSample(1921, 10, win, first), null);
  });
  it('windowFraction is the share across and down', () => {
    assert.deepEqual(windowFraction(150, 60, { x: 100, y: 20, width: 200, height: 80 }), [0.25, 0.5]);
  });
});

/*
 * The top light's envelope, as base.css's veil gives it over the ground: the veil's stops are read out of the stylesheet itself, so the draw's numbers cannot
 * drift from the page's. The veil's alpha is 1 minus the envelope; its places are d half-widths (`--kb-top-spread`) from `--kb-top-at`.
 */
describe('topEnvelope', () => {
  const css = readFileSync(new URL('./base.css', import.meta.url), 'utf8');
  const veil = /\.kb-smoke-top\[data-kb-veil\]::after \{[^}]*?background: linear-gradient\(to right, ([^;]+)\);/u.exec(css)![1]!;
  const D: Record<string, number> = { lo2: -2, lo1: -1.5, lo0: -1, lom: -0.5, mid: 0, hip: 0.5, hi0: 1, hi1: 1.5, hi2: 2 };
  // The veil's stops are tokens (tokens.css: `--kb-glass-veil-N`, a color-mix of the ground at the curve's alpha), so each is resolved there.
  const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
  // The ground whole is alpha 100 and `transparent` is 0; every other stop is a veil token.
  const alphaOf = (name: string) => name === '--kb-glass-ground' ? 100 : parseFloat(new RegExp(`${name}:\\s*color-mix\\(in srgb, var\\(--kb-glass-ground\\) ([\\d.]+)%, transparent\\)`, 'u').exec(tokens)![1]!);
  const stops = [...veil.matchAll(/(?:var\((--kb-glass-(?:veil-\d|ground))\)|(transparent)) var\(--kb-top-(\w+)\)/gu)].map((m) => ({ d: D[m[3]!]!, e: 1 - (m[2] ? 0 : alphaOf(m[1]!)) / 100 }));
  const top = { at: 0.58, spread: 0.4 };
  const x = (d: number) => top.at + d * top.spread;

  it('reads all eleven of the veil\'s stops', () => assert.equal(stops.length, 11));
  it('is 1 minus the veil\'s alpha at each of its stops (the places a stop is repeated are the cut: what lies inside it)', () => {
    for (const { d, e } of stops) if (Math.abs(d) < 2) near(topEnvelope(x(d), top), e, 1e-9);
    near(topEnvelope(x(2) - 1e-9, top), 0.018, 1e-6);
    near(topEnvelope(x(-2) + 1e-9, top), 0.018, 1e-6);
  });
  it('is a straight line between the stops, as the gradient is, not a smooth curve', () => {
    near(topEnvelope(x(0.25), top), (1 + 0.78) / 2, 1e-9);
    near(topEnvelope(x(-1.25), top), (0.37 + 0.105) / 2, 1e-9);
    near(topEnvelope(x(1.75), top), (0.105 + 0.018) / 2, 1e-9);
  });
  it('is 0 past two half-widths either side, the cut', () => {
    assert.equal(topEnvelope(x(2) + 1e-6, top), 0);
    assert.equal(topEnvelope(x(-2) - 1e-6, top), 0);
    assert.equal(topEnvelope(0, { at: 0.9, spread: 0.1 }), 0);
  });
  it('is 1 everywhere where there is no light to place (narrow)', () => {
    assert.equal(topEnvelope(0.1, undefined), 1);
    assert.equal(topEnvelope(5, undefined), 1);
  });
});

describe('the draw, one pass (the plan\'s Task 5 amended: no offscreen)', () => {
  const frame = { width: 8, height: 4 } as unknown as TexImageSource;
  const narrowFrame = { width: 6, height: 4 } as unknown as TexImageSource;
  const win = { x: 0, y: 0, width: 100, height: 100 };
  const colors = [{ color: '#ff0000', opacity: 1 }, { color: '#00ff00', opacity: 1 }, { color: '#0000ff', opacity: 1 }];
  const three: FieldMotion = { ...motion, layers: [motion.layers[0]!, motion.layers[1]!, motion.layers[1]!] };
  const layers = [{ max: 0.5, lit: 'top' as const }, { max: 0.6, lit: 'top' as const }, { max: 0.7, lit: 'floor' as const }];

  it('draws once per region, whatever the layers (a top group and a floor layer make no pass of their own), and makes no framebuffer', () => {
    const { canvas, fake } = fakeCanvas();
    const gl = createMotionGl(canvas)!;
    const regions = [
      { id: 'a', rect: { x: 0, y: 0, width: 50, height: 100 }, window: win, colors, top: { at: 0.5, spread: 0.4 } },
      { id: 'b', rect: { x: 50, y: 0, width: 50, height: 100 }, window: win, colors },
    ];
    gl.draw(frame, three, layers, regions);
    assert.equal(fake.counts.draws, 2, 'draws for two regions in one frame');
    gl.draw(frame, three, layers, regions);
    assert.equal(fake.counts.draws, 4, 'draws after a second frame');
    assert.equal(fake.counts.framebuffers, 0, 'framebuffers made');
  });

  it('gives the shader each layer\'s own cap, from the layer\'s max', () => {
    const { canvas, fake } = fakeCanvas();
    const gl = createMotionGl(canvas)!;
    gl.draw(frame, three, layers, [{ id: 'a', rect: win, window: win, colors }]);
    const caps = Object.fromEntries(fake.uniforms1f.filter((u) => u.name.startsWith('u_cap')).map((u) => [u.name, u.value]));
    assert.deepEqual(caps, { 'u_cap[0]': 0.5, 'u_cap[1]': 0.6, 'u_cap[2]': 0.7 });
  });

  it('refuses a loop with more layers than the shader holds, naming the number', () => {
    const { canvas } = fakeCanvas();
    const gl = createMotionGl(canvas)!;
    const many: FieldMotion = { ...motion, layers: Array.from({ length: MAX_LAYERS + 1 }, () => motion.layers[0]!) };
    assert.throws(() => gl.draw(frame, many, [], [{ id: 'a', rect: win, window: win, colors: [] }]), new RegExp(`at most ${MAX_LAYERS} layers`));
  });

  it('writes a frame of the size it has into its texture, and allocates again where the size changes (the loop switching to the narrow source)', () => {
    const { canvas, fake } = fakeCanvas();
    const gl = createMotionGl(canvas)!;
    const regions = [{ id: 'a', rect: win, window: win, colors }];
    gl.draw(frame, three, layers, regions);
    gl.draw(frame, three, layers, regions);
    assert.deepEqual([fake.counts.texImage2D, fake.counts.texSubImage2D], [1, 1], 'two frames of one size');
    gl.draw(narrowFrame, three, layers, regions);
    assert.deepEqual([fake.counts.texImage2D, fake.counts.texSubImage2D], [2, 1], 'the narrow source allocates once');
    gl.draw(narrowFrame, three, layers, regions);
    assert.deepEqual([fake.counts.texImage2D, fake.counts.texSubImage2D], [2, 2], 'and is written into after');
  });

  it('writes a picture into its texture once: a draw of the picture it holds writes nothing, and the next picture, another source, a draw that names none or a restore writes it', () => {
    const { canvas, fake } = fakeCanvas();
    const gl = createMotionGl(canvas)!;
    const regions = [{ id: 'a', rect: win, window: win, colors }];
    const written = () => fake.counts.texImage2D + fake.counts.texSubImage2D;
    /* The pictures, as the caller names them. */
    const [five, six] = [{}, {}];
    gl.draw(frame, three, layers, regions, 0, five);
    assert.equal(written(), 1, 'the first picture');
    /* A resize, a move, a fade's next step, a second paint as a window mounts: the video shows the picture the texture holds. */
    gl.draw(frame, three, layers, [{ id: 'a', rect: win, window: { ...win, x: 3 }, colors }], 0, five);
    assert.equal(written(), 1, 'the same picture again');
    assert.equal(fake.counts.draws, 2, 'and it is still drawn');
    gl.draw(frame, three, layers, regions, 0, six);
    assert.equal(written(), 2, 'the next picture');
    gl.draw({ width: 8, height: 4 } as unknown as TexImageSource, three, layers, regions, 0, six);
    assert.equal(written(), 3, 'another source named by the same picture');
    gl.draw(frame, three, layers, regions, 0);
    gl.draw(frame, three, layers, regions, 0);
    assert.equal(written(), 5, 'a draw that names no picture');
    gl.draw(frame, three, layers, regions, 0, six);
    assert.equal(written(), 6, 'after a draw that named none');
    fake.lose();
    fake.restore();
    gl.draw(frame, three, layers, regions, 0, six);
    assert.equal(written(), 7, 'after a restore, whose texture is new');
  });

  it('tells the loss and the restore, repainting nothing itself, and draws again after the restore', () => {
    const { canvas, fake } = fakeCanvas();
    const told: string[] = [];
    const gl = createMotionGl(canvas, { onLost: () => told.push('lost'), onRestored: () => told.push('restored') })!;
    const regions = [{ id: 'a', rect: win, window: win, colors }];
    gl.draw(frame, three, layers, regions);
    fake.lose();
    assert.deepEqual(told, ['lost']);
    assert.equal(gl.draw(frame, three, layers, regions).animating, false, 'a lost context draws nothing');
    const draws = fake.counts.draws;
    fake.restore();
    assert.deepEqual(told, ['lost', 'restored']);
    gl.draw(frame, three, layers, regions);
    assert.equal(fake.counts.draws, draws + 1, 'draws after the restore');
  });

  it('answers null where the context cannot be built (a lost one, which makes no shader), and leaves nothing thrown', () => {
    const { canvas, fake } = fakeCanvas();
    fake.lose();
    let made: unknown = 'unset';
    assert.doesNotThrow(() => { made = createMotionGl(canvas); });
    assert.equal(made, null);
  });
});
