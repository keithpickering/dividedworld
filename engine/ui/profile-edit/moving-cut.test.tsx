/** The moving half of cutting, beyond its acceptance tests: where the work stops, what a recrop and a failed save say, and what Cancel leaves. */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { AvatarEditor } from './Cropper.tsx';
import { cutAvatar, type AvatarFrames, type Picture, type PictureIo } from './crops.ts';
import { webpBlob } from './fixtures.ts';
import type { Motion } from './moving/motion.ts';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const motionOf = (width: number, height: number): Motion => ({ kind: 'moves', width, height, frames: [], keep: [] });
const pic = (width: number, height: number, motion?: Motion, release = () => {}): Picture => ({ width, height, url: 'blob:mine', source: {} as CanvasImageSource, release, ...(motion ? { motion } : {}) });
type EncodeMoving = NonNullable<PictureIo['encodeMoving']>;
const WHOLE: AvatarFrames = { portrait: { x: 0, y: 0, w: 1, h: 0.4 }, square: { x: 0, y: 0, w: 1, h: 0.5 } };

function browser(picture: Picture, encodeMoving: EncodeMoving) {
  const moving = vi.fn<EncodeMoving>(encodeMoving);
  const io: PictureIo = {
    loadFile: () => Promise.resolve(picture),
    loadUrl: () => Promise.resolve(picture),
    encode: (_p, _c, out) => Promise.resolve(webpBlob(out.width, out.height)),
    encodeLossless: () => Promise.reject(new Error('not used')),
    encodeMoving: moving,
  };
  return { io, moving };
}

describe('cutting the moving files', () => {
  test('a cut rounded on a motion of odd size stays inside it', async () => {
    const b = browser(pic(800, 800, motionOf(101, 101)), async () => ({ file: null, flashes: false }));
    await cutAvatar(b.io, pic(800, 800, motionOf(101, 101)), { portrait: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, square: { x: 0, y: 0, w: 1, h: 1 } });
    const cut = b.moving.mock.calls[0]![1];
    expect(cut.x + cut.width).toBeLessThanOrEqual(101);
    expect(cut.y + cut.height).toBeLessThanOrEqual(101);
  });

  test.each([
    ['flashes', { file: null, flashes: true }, 1],
    ['is too large at every try', { file: null, flashes: false }, 4],
  ])('a portrait that %s never has its square encoded', async (_what, answer, tries) => {
    const picture = pic(400, 2000, motionOf(400, 2000));
    const b = browser(picture, async () => answer);
    await cutAvatar(b.io, picture, WHOLE);
    expect(b.moving.mock.calls.map((c) => c[2].width === 192)).toEqual(Array(tries).fill(false));
  });

  test('the caller hears the frames, and a recrop that flashes stays still', async () => {
    const picture = pic(400, 800, motionOf(400, 800));
    const b = browser(picture, async (_m, _c, _o, _q, _l, onFrame) => { onFrame?.(3, 9); return { file: null, flashes: true }; });
    const heard = vi.fn();
    const got = await cutAvatar(b.io, picture, { portrait: null, square: { x: 0, y: 0, w: 1, h: 0.5 } }, heard);
    expect(heard).toHaveBeenCalledWith(3, 9);
    expect(got).toMatchObject({ moving: null, held: 'It flashes more than three times in a second, which can cause seizures.' });
    expect(got.square.size).toBeGreaterThan(0);
  });
});

const status = () => screen.queryAllByRole('status').map((s) => s.textContent!.trim()).filter(Boolean).join(' ');

async function editor(b: ReturnType<typeof browser>, portrait: string | null = null) {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const id = fake.seed.character(me, 'Pipewrench', 'face');
  if (portrait) fake.seed.avatar(id, { portrait, square: portrait });
  fake.signInAs(me);
  const [character] = await fake.characters([id]);
  const setAvatar = vi.spyOn(fake, 'setAvatar');
  renderIn(fake, <AvatarEditor character={character!} onSaved={() => {}} io={b.io} />);
  return { setAvatar };
}
const choose = async () => {
  await userEvent.upload(screen.getByLabelText('Choose a picture'), new File([Uint8Array.from([1])], 'me.gif', { type: 'image/gif' }));
  await screen.findByRole('group', { name: 'Portrait frame' });
};
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

/** An encoder that stops at its first frame until let go, then reports another, as a real one does between frames. */
function paused() {
  let release!: () => void;
  const until = new Promise<void>((resolve) => { release = resolve; });
  const ended = vi.fn();
  const encode: EncodeMoving = async (_m, _c, out, _q, _l, onFrame) => {
    onFrame?.(1, 2);
    await until;
    try { onFrame?.(2, 2); } catch (error) { ended('stopped'); throw error; }
    ended('finished');
    return { file: webpBlob(out.width, out.height), flashes: false };
  };
  return { encode, ended, release: () => act(async () => { release(); await new Promise((r) => setTimeout(r, 10)); }) };
}

describe('the cropper while it cuts', () => {
  test('shows no notice before anything is saved', async () => {
    await editor(browser(pic(320, 640), async () => ({ file: null, flashes: false })));
    expect(document.querySelectorAll('.kb-avatar-editor .kb-notice')).toHaveLength(0);
  });

  test('a held stored portrait says why on recrop, as no refusal', async () => {
    const why = 'This picture\'s frames could not be read, so your avatar will stay still.';
    const b = browser(pic(320, 640, { kind: 'held', why }), async () => ({ file: null, flashes: false }));
    await editor(b, 'https://avatars.fake.test/p.moves.webp');
    await press('Recrop the square from my stored portrait');
    /* The stored portrait goes on moving, so it is the square alone that is said to stay still. */
    await waitFor(() => expect(status()).toBe('The moving version of your portrait could not be read, so the new square will stay still.'));
    expect(document.querySelector('[data-kb-tone="refusal"]')).toBeNull();
  });

  test('a recrop whose moving square could not be made says the square stays still, not the avatar', async () => {
    const b = browser(pic(320, 640, motionOf(320, 640)), async () => ({ file: null, flashes: true }));
    const { setAvatar } = await editor(b, 'https://avatars.fake.test/p.moves.webp');
    await press('Recrop the square from my stored portrait');
    await press('Save the new square');
    await waitFor(() => expect(status()).toBe('Square saved, but it stays still. It flashes more than three times in a second, which can cause seizures.'));
    expect(setAvatar).toHaveBeenCalledTimes(1);
  });

  test('a save already sent that fails is told, though the player has canceled since', async () => {
    const b = browser(pic(400, 2000), async () => ({ file: null, flashes: false }));
    const { setAvatar } = await editor(b);
    let fail!: (e: Error) => void;
    setAvatar.mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
    await choose();
    await press('Save the avatar');
    await waitFor(() => expect(setAvatar).toHaveBeenCalled());
    await press('Cancel');
    expect(document.querySelector('[data-kb-tone="refusal"]')).toBeNull();
    await act(async () => { fail(new Error('lost')); });
    expect(document.querySelector('[data-kb-tone="refusal"]')).not.toBeNull();
  });

  test('Cancel stops the cutting, sends nothing and says nothing', async () => {
    const release = vi.fn();
    const p = paused();
    const b = browser(pic(400, 2000, motionOf(400, 2000), release), p.encode);
    const { setAvatar } = await editor(b);
    await choose();
    await press('Save the avatar');
    await waitFor(() => expect(status()).toBe('Cutting frame 1 of 2.'));
    await press('Cancel');
    expect(release).toHaveBeenCalled();
    expect(status()).toBe('');
    await p.release();
    expect(p.ended.mock.calls).toEqual([['stopped']]);
    expect(b.moving).toHaveBeenCalledTimes(1);
    expect(setAvatar).not.toHaveBeenCalled();
    expect(status()).toBe('');
    expect(screen.queryByText(/could not/u)).toBeNull();
    /* And the next picture can be saved. */
    await choose();
    expect(screen.getByRole('button', { name: 'Save the avatar' })).toBeEnabled();
  });

  test('a save the server refuses clears the frame count', async () => {
    const p = paused();
    const b = browser(pic(400, 2000, motionOf(400, 2000)), p.encode);
    const { setAvatar } = await editor(b);
    setAvatar.mockResolvedValue({ ok: false, error: 'that request is too long' });
    await choose();
    await press('Save the avatar');
    await waitFor(() => expect(status()).toBe('Cutting frame 1 of 2.'));
    await p.release();
    await waitFor(() => expect(document.querySelector('[data-kb-tone="refusal"]')?.textContent).toMatch(/request is too long/iu));
    expect(status()).toBe('');
  });
});

/** A promise the test settles when it likes. */
function later<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const refusal = () => document.querySelector('[data-kb-tone="refusal"]');
const file = () => userEvent.upload(screen.getByLabelText('Choose a picture'), new File([Uint8Array.from([1])], 'me.gif', { type: 'image/gif' }));
const STORED = 'https://avatars.fake.test/p.webp';

/** A browser with a stored portrait whose read is still pending. */
function slowStored() {
  const stored = later<Picture>();
  const release = vi.fn();
  const b = browser(pic(400, 2000), async () => ({ file: null, flashes: false }));
  b.io.loadUrl = () => stored.promise;
  return { b, release, arrive: () => act(async () => { stored.resolve(pic(320, 640, undefined, release)); }), fail: () => act(async () => { stored.reject(new Error('no stored portrait')); }) };
}

describe('a picture that arrives late', () => {
  test('is released and does not replace one chosen since', async () => {
    const s = slowStored();
    await editor(s.b, STORED);
    await press('Recrop the square from my stored portrait');
    await choose();
    await s.arrive();
    expect(screen.queryByRole('button', { name: 'Save the new square' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Save the avatar' })).toBeInTheDocument();
    expect(s.release).toHaveBeenCalledTimes(1);
  });

  test('says nothing when it fails after one chosen since', async () => {
    const s = slowStored();
    await editor(s.b, STORED);
    await press('Recrop the square from my stored portrait');
    await choose();
    await s.fail();
    expect(refusal()).toBeNull();
  });

  test('stays away after Cancel', async () => {
    const s = slowStored();
    await editor(s.b, STORED);
    await choose();
    await press('Recrop the square from my stored portrait');
    await press('Cancel');
    await s.arrive();
    expect(screen.queryByRole('group', { name: 'Square frame' })).toBeNull();
    expect(s.release).toHaveBeenCalledTimes(1);
  });

  test('stays away after Cancel though another has been chosen since', async () => {
    const s = slowStored();
    await editor(s.b, STORED);
    await choose();
    await press('Recrop the square from my stored portrait');
    await press('Cancel');
    await choose();
    await s.arrive();
    expect(screen.getByRole('button', { name: 'Save the avatar' })).toBeInTheDocument();
    expect(s.release).toHaveBeenCalledTimes(1);
  });

  test('is released when the editor is gone', async () => {
    const s = slowStored();
    await editor(s.b, STORED);
    await press('Recrop the square from my stored portrait');
    cleanup();
    await s.arrive();
    expect(s.release).toHaveBeenCalledTimes(1);
  });
});

/** A moving WebP of two frames, `extra` bytes longer than it need be (an even number, as every RIFF length is). */
function movingBlob(width: number, height: number, extra = 0) {
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
  const u24 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
  const u32 = (n: number) => [...u24(n), (n >>> 24) & 255];
  const chunk = (kind: string, data: ArrayLike<number>) => {
    const out = new Uint8Array(8 + data.length + (data.length % 2));
    out.set([...ascii(kind), ...u32(data.length)]);
    out.set(data, 8);
    return out;
  };
  const picture = (pad: number) => {
    const data = new Uint8Array(6 + pad);
    data.set([0x2f, ...u32((width - 1) | ((height - 1) << 14)), 0]);
    return chunk('VP8L', data);
  };
  const frame = (pad: number) => chunk('ANMF', Uint8Array.from([...u24(0), ...u24(0), ...u24(width - 1), ...u24(height - 1), ...u24(100), 0x02, ...picture(pad)]));
  const parts = [chunk('VP8X', [0x02, 0, 0, 0, ...u24(width - 1), ...u24(height - 1)]), chunk('ANIM', new Uint8Array(6)), frame(extra), frame(0)];
  const length = 4 + parts.reduce((sum, p) => sum + p.length, 0);
  return new Blob([Uint8Array.from([...ascii('RIFF'), ...u32(length), ...ascii('WEBP')]), ...parts], { type: 'image/webp' });
}

describe('a moving file as it comes back', () => {
  const RECROP: AvatarFrames = { portrait: null, square: { x: 0, y: 0, w: 1, h: 0.5 } };
  const NOT_MADE = 'This browser could not make the moving version. Another browser may.';
  const LIMIT = 200_000;
  const cutWith = async (first: Blob) => {
    const picture = pic(400, 800, motionOf(400, 800));
    const b = browser(picture, async () => ({ file: movingBlob(192, 192), flashes: false }));
    b.moving.mockResolvedValueOnce({ file: first, flashes: false });
    return { got: await cutAvatar(b.io, picture, RECROP), tries: b.moving.mock.calls.length };
  };
  const padded = (size: number) => movingBlob(192, 192, size - movingBlob(192, 192).size);

  test('of exactly the limit is taken', async () => {
    const first = padded(LIMIT);
    expect(first.size).toBe(LIMIT);
    const { got, tries } = await cutWith(first);
    expect(tries).toBe(1);
    expect(got.moving?.square).toBe(first);
  });

  /* A file that reads has an even length, so the one a byte over is one that would not. */
  test.each([['a byte', new Blob([new Uint8Array(LIMIT + 1)])], ['two bytes', padded(LIMIT + 2)]])('%s over the limit goes to the next try', async (_what, first) => {
    const { got, tries } = await cutWith(first);
    expect(tries).toBe(2);
    expect(got.held).toBeNull();
  });

  test.each([['wide', 193, 192], ['tall', 192, 193]])('a pixel too %s could not be made', async (_what, width, height) => {
    const { got } = await cutWith(movingBlob(width, height));
    expect(got).toMatchObject({ moving: null, held: NOT_MADE });
  });
});

describe('a save overtaken', () => {
  test('no frame count stays while the files are sent', async () => {
    const b = browser(pic(400, 2000, motionOf(400, 2000)), async (_m, _c, out, _q, _l, onFrame) => { onFrame?.(2, 2); return { file: movingBlob(out.width, out.height), flashes: false }; });
    const { setAvatar } = await editor(b);
    setAvatar.mockImplementation(() => new Promise(() => {}));
    await choose();
    await press('Save the avatar');
    await waitFor(() => expect(setAvatar).toHaveBeenCalled());
    expect(status()).toBe('');
  });

  test('Cancel during the stills leaves no refusal when they then fail', async () => {
    const still = later<Blob>();
    const b = browser(pic(400, 2000), async () => ({ file: null, flashes: false }));
    b.io.encode = () => still.promise;
    await editor(b);
    await choose();
    await press('Save the avatar');
    await press('Cancel');
    await act(async () => { still.reject(new Error('the picture was released')); });
    expect(refusal()).toBeNull();
  });

  /** A save of one picture, sent and unanswered, and another chosen over it. */
  async function overtaken() {
    const b = browser(pic(400, 2000), async () => ({ file: null, flashes: false }));
    const sent = later<unknown>();
    const { setAvatar } = await editor(b);
    setAvatar.mockImplementation(() => sent.promise as ReturnType<typeof setAvatar>);
    await choose();
    await press('Save the avatar');
    await waitFor(() => expect(setAvatar).toHaveBeenCalled());
    b.io.loadFile = () => Promise.resolve(pic(500, 500));
    await file();
    const answer = () => act(async () => { sent.resolve({ ok: true, value: { id: 'saved' } }); });
    return { b, answer };
  }

  test('its answer leaves the other picture\'s frames', async () => {
    const o = await overtaken();
    await o.answer();
    expect(status()).toBe('Avatar saved.');
    expect(screen.getByRole('group', { name: 'Portrait frame' })).toBeInTheDocument();
  });

  test('its saved line goes when the other picture is saved', async () => {
    const o = await overtaken();
    await o.answer();
    o.b.io.encode = () => new Promise(() => {});
    await press('Save the avatar');
    expect(status()).toBe('');
  });
});
