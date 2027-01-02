/**
 * Acceptance for Task 3 of docs/plans/2027-01-01-moving-avatars-plan.md: cutAvatar cuts the moving files beside the
 * stills, or says why the avatar stays still, and the cropper sends them and tells the player (cases 12 to 20).
 */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { readMoving } from '../../rules/moving-avatar.ts';
import type { AvatarUpload } from '../data/api.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { AvatarEditor } from './Cropper.tsx';
import { cutAvatar, type AvatarFrames, type Picture, type PictureIo } from './crops.ts';
import type { Motion } from './moving/motion.ts';

afterEach(() => { cleanup(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

const FLASHES = 'It flashes more than three times in a second, which can cause seizures.';
const TOO_LARGE = 'Its moving version is too large to send, even at low quality. A shorter or simpler one may fit.';
const NOT_MADE = 'This browser could not make the moving version. Another browser may.';
const HELD_ON_CHOOSING = 'This picture\'s frames could not be read, so your avatar will stay still.';

/* ---- WebP files, built byte by byte ---- */
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u24 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
const u32 = (n: number) => [...u24(n), (n >>> 24) & 255];
const chunk = (fourcc: string, data: number[]) => [...ascii(fourcc), ...u32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const blob = (chunks: number[][]) => {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Blob([new Uint8Array([...ascii('RIFF'), ...u32(body.length), ...body])], { type: 'image/webp' });
};
const vp8l = (w: number, h: number) => chunk('VP8L', [0x2f, ...u32((w - 1) | ((h - 1) << 14)), 0]);
const still = (w: number, h: number) => blob([vp8l(w, h)]);
const anmf = (w: number, h: number) => chunk('ANMF', [...u24(0), ...u24(0), ...u24(w - 1), ...u24(h - 1), ...u24(100), 0x02, ...vp8l(w, h)]);
const movingBlob = (w: number, h: number) => blob([chunk('VP8X', [0x02, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]), chunk('ANIM', [0, 0, 0, 0, 0, 0]), anmf(w, h), anmf(w, h)]);
const read = async (file: Blob) => readMoving(new Uint8Array(await file.arrayBuffer()));

/* ---- the browser's pieces ---- */
const motionOf = (width: number, height: number): Motion => ({
  kind: 'moves', width, height, keep: [{ index: 0, ms: 100 }, { index: 1, ms: 100 }],
  frames: [0, 1].map(() => ({ x: 0, y: 0, width, height, ms: 100, after: 'keep' as const, over: true, file: new Uint8Array(1), type: 'image/gif' })),
});
const pic = (width: number, height: number, motion?: Motion) => ({ width, height, url: 'blob:mine', stillUrl: 'blob:first', source: {} as CanvasImageSource, release: () => {}, ...(motion ? { motion } : {}) }) as Picture;

type EncodeMoving = NonNullable<PictureIo['encodeMoving']>;
type Made = Awaited<ReturnType<EncodeMoving>>;
const isSquare = (out: { width: number; height: number }) => out.width === 192 && out.height === 192;
const made = (out: { width: number; height: number }): Made => ({ file: movingBlob(out.width, out.height), flashes: false });
const tooLarge: Made = { file: null, flashes: false };

function browser(picture: Picture, answer: (out: { width: number; height: number }, quality: number) => Made | Promise<Made> = made) {
  const encode = vi.fn((_p: Picture, _c: unknown, out: { width: number; height: number }, _q: number) => Promise.resolve(still(out.width, out.height)));
  const encodeMoving = vi.fn<EncodeMoving>(async (_motion, _cut, out, quality) => answer(out, quality));
  const io = {
    loadFile: () => Promise.resolve(picture),
    loadUrl: () => Promise.resolve(picture),
    encode,
    encodeLossless: () => Promise.reject(new Error('not used')),
    encodeMoving,
  } as PictureIo;
  /** Each try: the size asked, the quality, the cut in the motion's pixels and the byte limit. */
  const tries = () => encodeMoving.mock.calls.map(([, cut, out, quality, limit]) => ({ out: [out.width, out.height], quality, cut: [cut.x, cut.y, cut.width, cut.height], limit }));
  return { io, encode, encodeMoving, tries };
}

const WHOLE: AvatarFrames = { portrait: { x: 0, y: 0, w: 1, h: 0.4 }, square: { x: 0, y: 0, w: 1, h: 0.5 } };

describe('cutting a moving avatar', () => {
  test('12. a still picture gets no moving file, and a held one says why; neither is encoded', async () => {
    const cases = [
      [undefined, null],
      [{ kind: 'still' } as const, null],
      [{ kind: 'held', why: HELD_ON_CHOOSING } as const, HELD_ON_CHOOSING],
    ] as const;
    for (const [motion, held] of cases) {
      const b = browser(pic(400, 2000, motion));
      const got = await cutAvatar(b.io, pic(400, 2000, motion), WHOLE);
      expect({ moving: got.moving, held: got.held }).toEqual({ moving: null, held });
      expect(b.encodeMoving).not.toHaveBeenCalled();
      expect(b.encode.mock.calls.map((c) => [c[2].width, c[2].height])).toEqual([[400, 800], [256, 256]]);
      expect(got.portrait).not.toBeNull();
    }
  });

  /* [the picture, its motion's size, the frames, the portrait's size and cut, the square's cut] */
  test.each([
    ['a still 400 wide, held to 320', [400, 2000], [200, 1000], WHOLE, [320, 640], [0, 0, 200, 400], [0, 0, 200, 200]],
    ['a still 256 wide', [400, 2000], [200, 1000], { portrait: { x: 0.25, y: 0.1, w: 0.5, h: 0.2 }, square: { x: 0, y: 0.5, w: 1, h: 0.5 } }, [256, 512], [50, 100, 100, 200], [50, 200, 100, 100]],
    ['a still 300 wide, as it is', [300, 450], [300, 450], { portrait: { x: 0, y: 0, w: 1, h: 1 }, square: { x: 0, y: 0, w: 1, h: 2 / 3 } }, [300, 450], [0, 0, 300, 450], [0, 0, 300, 300]],
  ] as const)('13. %s: the portrait then the square, cut on the motion\'s own pixels', async (_what, [w, h], [mw, mh], frames, out, portraitCut, squareCut) => {
    const picture = pic(w, h, motionOf(mw, mh));
    const b = browser(picture);
    const got = await cutAvatar(b.io, picture, frames);
    expect(b.tries()).toEqual([
      { out, quality: 0.6, cut: portraitCut, limit: 400_000 },
      { out: [192, 192], quality: 0.6, cut: squareCut, limit: 200_000 },
    ]);
    for (const [motion] of b.encodeMoving.mock.calls) expect(motion).toEqual(picture.motion);
    expect(got.held).toBeNull();
    expect(await read(got.moving!.portrait!)).toMatchObject({ ok: true, value: { width: out[0], height: out[1] } });
    expect(await read(got.moving!.square)).toMatchObject({ ok: true, value: { width: 192, height: 192 } });
  });

  test.each([
    ['a portrait 320 wide', [400, 2000], WHOLE, [[0.6, 320, 640], [0.45, 320, 640], [0.45, 256, 512], [0.3, 256, 512]]],
    ['a portrait already 256 wide skips the repeated try', [256, 1280], WHOLE, [[0.6, 256, 512], [0.45, 256, 512], [0.3, 256, 512]]],
    /* 777 over 400 times 320 is 621.6, and times 256 is 497.28. */
    ['a shape that does not divide evenly has its height rounded', [400, 777], { portrait: { x: 0, y: 0, w: 1, h: 1 }, square: { x: 0, y: 0, w: 1, h: 0.5 } }, [[0.6, 320, 622], [0.45, 320, 622], [0.45, 256, 497], [0.3, 256, 497]]],
  ] as const)('13. %s: each smaller try only where the one before was too large', async (_what, [w, h], frames, portraits) => {
    const picture = pic(w, h, motionOf(w, h));
    /* Only the last try of each fits. */
    const b = browser(picture, (out, quality) => (quality === 0.3 && (isSquare(out) || out.width === 256) ? made(out) : tooLarge));
    const got = await cutAvatar(b.io, picture, frames);
    expect(b.tries().map((t) => [t.quality, ...t.out])).toEqual([...portraits, [0.6, 192, 192], [0.45, 192, 192], [0.3, 192, 192]]);
    expect(new Set(b.tries().filter((t) => t.out[0] !== 192).map((t) => JSON.stringify(t.cut))).size).toBe(1);
    expect(got.held).toBeNull();
    expect(await read(got.moving!.portrait!)).toMatchObject({ ok: true, value: { width: 256, height: portraits.at(-1)![2] } });
  });

  test('14. a recrop asks for the square alone', async () => {
    const picture = pic(400, 800, motionOf(200, 400));
    const b = browser(picture);
    const got = await cutAvatar(b.io, picture, { portrait: null, square: { x: 0, y: 0.25, w: 1, h: 0.5 } });
    expect(b.tries()).toEqual([{ out: [192, 192], quality: 0.6, cut: [0, 100, 200, 200], limit: 200_000 }]);
    expect(got.held).toBeNull();
    expect(got.moving!.portrait).toBeNull();
    expect(await read(got.moving!.square)).toMatchObject({ ok: true, value: { width: 192, height: 192 } });
  });

  const answerFor = (which: 'square' | 'portrait', bad: Made) => (out: { width: number; height: number }) => (isSquare(out) === (which === 'square') ? bad : made(out));
  const REASONS: readonly (readonly [string, string, (out: { width: number; height: number }) => Made | Promise<Made>])[] = [
    ['the portrait flashes', FLASHES, answerFor('portrait', { file: movingBlob(320, 640), flashes: true })],
    ['the square flashes', FLASHES, answerFor('square', { file: movingBlob(192, 192), flashes: true })],
    ['every portrait try is too large', TOO_LARGE, answerFor('portrait', tooLarge)],
    ['every square try is too large', TOO_LARGE, answerFor('square', tooLarge)],
    ['the encoder throws', NOT_MADE, () => Promise.reject(new Error('out of memory'))],
    ['the portrait it made does not read', NOT_MADE, answerFor('portrait', { file: still(320, 640), flashes: false })],
    ['the square it made does not read', NOT_MADE, answerFor('square', { file: still(192, 192), flashes: false })],
  ];
  test.each(REASONS)('15. where %s, both moving files are dropped and the stills are answered', async (_what, held, answer) => {
    const picture = pic(400, 2000, motionOf(400, 2000));
    const b = browser(picture, answer);
    const got = await cutAvatar(b.io, picture, WHOLE);
    expect({ moving: got.moving, held: got.held }).toEqual({ moving: null, held });
    expect(got.square.size).toBeGreaterThan(0);
    expect(got.portrait).not.toBeNull();
  });

  test('15. where the browser has no way to encode one, it could not make it', async () => {
    const picture = pic(400, 2000, motionOf(400, 2000));
    const { encodeMoving: _none, ...io } = browser(picture).io;
    const got = await cutAvatar(io as PictureIo, picture, WHOLE);
    expect({ moving: got.moving, held: got.held }).toEqual({ moving: null, held: NOT_MADE });
    expect(got.portrait).not.toBeNull();
  });
});

/** What every status line says. */
const status = () => screen.queryAllByRole('status').map((s) => s.textContent!.trim()).filter(Boolean).join(' ');

/** The cropper for a new character, its browser choosing `picture`, with a picture chosen. */
async function cropper(picture: Picture, answer?: (out: { width: number; height: number }) => Made) {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const id = fake.seed.character(me, 'Pipewrench', 'face');
  fake.signInAs(me);
  const [character] = await fake.characters([id]);
  const setAvatar = vi.spyOn(fake, 'setAvatar');
  const b = browser(picture, answer);
  renderIn(fake, <AvatarEditor character={character!} onSaved={() => {}} io={b.io} />);
  await userEvent.upload(screen.getByLabelText('Choose a picture'), new File([Uint8Array.from([1, 2, 3])], 'me.gif', { type: 'image/gif' }));
  await screen.findByRole('group', { name: 'Portrait frame' });
  const save = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Save the avatar' }));
    await waitFor(() => expect(setAvatar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(status()).toMatch(/Avatar saved/));
    return setAvatar.mock.calls[0]![0] as AvatarUpload;
  };
  const saved = async () => (await fake.characters([id]))[0]!;
  return { ...b, setAvatar, save, saved };
}

describe('the cropper with a picture that moves', () => {
  test('16. a held picture shows why on choosing, and saves as a still', async () => {
    const c = await cropper(pic(400, 2000, { kind: 'held', why: HELD_ON_CHOOSING }));
    await waitFor(() => expect(document.body.textContent).toContain(HELD_ON_CHOOSING));
    const sent = await c.save();
    expect(sent.moving ?? null).toBeNull();
    expect(c.encodeMoving).not.toHaveBeenCalled();
    expect(status()).toBe('Avatar saved.');
    expect((await c.saved()).avatarPortrait).not.toBeNull();
  });

  test('17. a moving picture sends both files and is saved as one that moves; a still one sends no moving key', async () => {
    const moving = await cropper(pic(400, 2000, motionOf(400, 2000)));
    const sent = await moving.save();
    expect(sent.moving?.portrait).toBeTruthy();
    expect(await read(sent.moving!.square)).toMatchObject({ ok: true, value: { width: 192, height: 192 } });
    expect(await read(sent.moving!.portrait!)).toMatchObject({ ok: true, value: { width: 320, height: 640 } });
    expect(status()).toBe('Avatar saved.');
    const now = await moving.saved();
    expect(now.avatarSquare).toMatch(/\.moves\.webp$/);
    expect(now.avatarPortrait).toMatch(/\.moves\.webp$/);
    cleanup();

    const plain = await cropper(pic(400, 2000));
    expect(Object.keys(await plain.save())).not.toContain('moving');
    expect(status()).toBe('Avatar saved.');
  });

  test('17. one found to flash at saving stays still, and says so with the reason', async () => {
    const c = await cropper(pic(400, 2000, motionOf(400, 2000)), (out) => ({ ...made(out), flashes: true }));
    const sent = await c.save();
    expect(sent.moving ?? null).toBeNull();
    await waitFor(() => expect(status()).toMatch(/^Avatar saved, but it stays still\.\s*It flashes more than three times in a second, which can cause seizures\.$/));
    expect((await c.saved()).avatarPortrait).not.toMatch(/\.moves\.webp$/);
  });

  test('18. the intro says what moves', async () => {
    await cropper(pic(400, 2000));
    expect(document.body.textContent).toContain('A GIF, an animated WebP or an APNG moves beside your posts and on your profile, and is a still everywhere else.');
  });

  test('19. with motion reduced only the first frame is shown, and with motion on the picture', async () => {
    const motion = (value: 'reduce' | 'full') => act(async () => { document.documentElement.setAttribute('data-kb-motion', value); });
    await motion('reduce');
    await cropper(pic(400, 2000, motionOf(400, 2000)));
    const stage = () => document.querySelector('.kb-crop-stage img')!.getAttribute('src');
    /* The stage's image, and every other element: an address in an image or a background is in the markup. */
    const still = async () => {
      await waitFor(() => expect(stage()).toBe('blob:first'));
      expect(document.body.innerHTML).not.toContain('blob:mine');
    };
    await still();
    await motion('full');
    await waitFor(() => expect(stage()).toBe('blob:mine'));
    await motion('reduce');
    await still();
  });

  test('20. while a moving picture is cut, a status line says which frame', async () => {
    const c = await cropper(pic(400, 2000, motionOf(400, 2000)));
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    c.encodeMoving.mockImplementation(async (_motion, _cut, out, _quality, _limit, onFrame) => {
      onFrame?.(12, 57);
      await held;
      return made(out);
    });
    await userEvent.click(screen.getByRole('button', { name: 'Save the avatar' }));
    await waitFor(() => expect(status()).toContain('Cutting frame 12 of 57.'));
    release();
    await waitFor(() => expect(status()).toBe('Avatar saved.'));
  });
});
