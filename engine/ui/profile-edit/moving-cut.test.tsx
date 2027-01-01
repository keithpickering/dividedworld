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
