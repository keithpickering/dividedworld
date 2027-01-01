import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AvatarUpload } from '../data/api.ts';
import { resetSound } from '../audio/sound.ts';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { bytesOf, type Picture, type PictureIo } from './crops.ts';
import { webpBlob } from './fixtures.ts';
import { AvatarEditor } from './Cropper.tsx';
import { webpProblem } from './webp.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const sounded = async () => { await settle(); return heard(); };

beforeEach(() => { heard(); });
afterEach(async () => { cleanup(); vi.restoreAllMocks(); await settle(); heard(); resetSound(); });

const pic = (width: number, height: number, url = 'blob:mine'): Picture => ({ width, height, url, source: {} as CanvasImageSource, release: () => {} });

function io(loaded: { file?: Picture; stored?: Picture | Error; exif?: boolean } = {}) {
  const encode = vi.fn((_p: Picture, _c: unknown, out: { width: number; height: number }) => Promise.resolve(webpBlob(out.width, out.height, { exif: loaded.exif })));
  const api: PictureIo = {
    loadFile: vi.fn(() => Promise.resolve(loaded.file ?? pic(400, 2000))),
    loadUrl: vi.fn(() => (loaded.stored instanceof Error ? Promise.reject(loaded.stored) : Promise.resolve(loaded.stored ?? pic(400, 800, 'https://avatars.fake.test/p.webp')))),
    encode,
    encodeLossless: () => Promise.reject(new Error('not used')),
  };
  return { api, encode };
}

function world() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const pipe = fake.seed.character(me, 'Pipewrench', 'face');
  fake.signInAs(me);
  return { fake, me, pipe };
}

async function mount(w: ReturnType<typeof world>, cropIo: PictureIo, onSaved = vi.fn(), options: Parameters<typeof renderIn>[2] = {}) {
  const [character] = await w.fake.characters([w.pipe]);
  renderIn(w.fake, <AvatarEditor character={character!} onSaved={onSaved} io={cropIo} />, options);
  return onSaved;
}
const pick = async () => {
  await userEvent.upload(screen.getByLabelText('Choose a picture'), new File([Uint8Array.from([1, 2, 3])], 'me.png', { type: 'image/png' }));
  await screen.findByRole('group', { name: 'Portrait frame' });
};
const portrait = () => screen.getByRole('group', { name: 'Portrait frame' });
const square = () => screen.getByRole('group', { name: 'Square frame' });

describe('the avatar cropper', () => {
  test('takes one picture, never uploaded as it is, and shows two frames: the portrait, and the square at its top', async () => {
    const w = world();
    const { api } = io();
    await mount(w, api);
    expect(screen.getByText(/only the two crops are sent/u)).toBeInTheDocument();
    await pick();
    expect(portrait().style.cssText).toMatch(/left: 0%/u);
    expect(portrait().style.height).toBe('40%');
    /* The picture is 400 by 2000; the portrait is its top 2:1; the square is the top half of that. */
    expect(square().style.top).toBe('0%');
    expect(square().style.height).toBe('20%');
    expect(square().style.width).toBe('100%');
    expect(screen.getByText(/Portrait: 400 by 800 pixels/u)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save the avatar' })).toBeEnabled();
  });

  test('moves and resizes a frame with the keyboard: arrows move, plus and minus resize', async () => {
    const w = world();
    await mount(w, io().api);
    await pick();
    portrait().focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(portrait().style.top).toBe('2%');
    await userEvent.keyboard('-');
    expect(parseFloat(portrait().style.width)).toBeLessThan(100);
    expect(parseFloat(portrait().style.width)).toBeCloseTo(parseFloat(portrait().style.height) * 2.5, 0);
    await userEvent.keyboard('+');
    expect(parseFloat(portrait().style.width)).toBeCloseTo(100, 0);
    square().focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(parseFloat(square().style.top)).toBeGreaterThan(parseFloat(portrait().style.top));
  });

  test('the four buttons never leave the shapes allowed: at a limit the frame stops or takes the other side along, and Save stays on', async () => {
    const w = world();
    await mount(w, io({ file: pic(1000, 1000) }).api);
    await pick();
    const press = (way: string) => userEvent.click(screen.getByRole('button', { name: `Make the portrait ${way}` }));
    const shape = () => screen.getByText(/^Portrait: \d/u).textContent;
    await press('wider');
    expect(shape()).toBe('Portrait: 1000 by 1000 pixels, 1.00 times as tall as wide.');
    await press('shorter');
    expect(shape()).toBe('Portrait: 980 by 980 pixels, 1.00 times as tall as wide.');
    await press('narrower');
    expect(shape()).toBe('Portrait: 960 by 980 pixels, 1.02 times as tall as wide.');
    await press('taller');
    expect(shape()).toBe('Portrait: 960 by 1000 pixels, 1.04 times as tall as wide.');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save the avatar' })).toBeEnabled();
  });

  test('a picture too long to cut any portrait from is refused in plain words, and cannot be saved', async () => {
    const w = world();
    await mount(w, io({ file: pic(100, 5000) }).api);
    await pick();
    expect(await screen.findByRole('alert')).toHaveTextContent('The frame is too small to cut a portrait from.');
    expect(screen.getByRole('button', { name: 'Save the avatar' })).toBeDisabled();
  });

  test('the legend says a portrait may be square', async () => {
    const w = world();
    await mount(w, io().api);
    await pick();
    expect(screen.getByText(/Square, cut from inside the portrait/u)).toHaveTextContent('Portrait: square, or up to twice as tall as wide. Square, cut from inside the portrait.');
  });

  describe('dragging a corner', () => {
    /* The stage is 200 by 200 on the screen, and the picture 1000 by 1000: a pixel of the screen is 5 of the picture's. */
    async function stage() {
      const w = world();
      await mount(w, io({ file: pic(1000, 1000) }).api);
      await pick();
      portrait().closest('.kb-crop-stage')!.getBoundingClientRect = () => ({ width: 200, height: 200, left: 0, top: 0, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => ({}) });
    }
    const corner = (frame: HTMLElement) => frame.querySelector('.kb-crop-corner')!;
    const size = (frame: HTMLElement) => [Number.parseFloat(frame.style.width), Number.parseFloat(frame.style.height)].map((n) => Math.round(n * 100) / 100);

    test('the portrait\'s corner stays under the finger through many small moves, past a square and back out', async () => {
      await stage();
      const grip = corner(portrait());
      /* Taken a little off the corner itself: the same distance is kept all the way. */
      fireEvent.pointerDown(grip, { pointerId: 1, clientX: 197, clientY: 196 });
      for (let i = 1; i <= 60; i++) fireEvent.pointerMove(grip, { pointerId: 1, clientX: 197 - i, clientY: 196 });
      expect(size(portrait())).toEqual([70, 100]);
      /* Up to where it would be 20 wider than tall: a square, halfway. */
      for (let i = 1; i <= 80; i++) fireEvent.pointerMove(grip, { pointerId: 1, clientX: 137, clientY: 196 - i });
      expect(size(portrait())).toEqual([65, 65]);
      for (let i = 1; i <= 40; i++) fireEvent.pointerMove(grip, { pointerId: 1, clientX: 137, clientY: 116 + i });
      expect(size(portrait())).toEqual([70, 80]);
      fireEvent.pointerUp(grip, { pointerId: 1 });
      fireEvent.pointerMove(grip, { pointerId: 1, clientX: 50, clientY: 50 });
      expect(size(portrait())).toEqual([70, 80]);
    });

    test('a finger inside a square that fills its portrait moves the portrait, and the square with it', async () => {
      await stage();
      const grip = corner(portrait());
      fireEvent.pointerDown(grip, { pointerId: 1, clientX: 200, clientY: 200 });
      fireEvent.pointerMove(grip, { pointerId: 1, clientX: 100, clientY: 100 });
      fireEvent.pointerUp(grip, { pointerId: 1 });
      const place = (frame: HTMLElement) => [Number.parseFloat(frame.style.left), Number.parseFloat(frame.style.top)].map(Math.round);
      fireEvent.pointerDown(square(), { pointerId: 1, clientX: 50, clientY: 50 });
      fireEvent.pointerMove(square(), { pointerId: 1, clientX: 90, clientY: 70 });
      expect([place(portrait()), place(square())]).toEqual([[20, 10], [20, 10]]);
      fireEvent.pointerMove(square(), { pointerId: 1, clientX: 190, clientY: 70 });
      expect([place(portrait()), place(square())]).toEqual([[50, 10], [50, 10]]);
      fireEvent.pointerUp(square(), { pointerId: 1 });
      square().focus();
      await userEvent.keyboard('{ArrowLeft}{ArrowDown}');
      expect([place(portrait()), place(square())]).toEqual([[49, 11], [49, 11]]);
      expect(size(portrait())).toEqual([50, 50]);
      expect(square()).toHaveAttribute('aria-description', 'Arrow keys move it, and the portrait with it at the portrait\'s edge. Plus and minus resize it.');
    });

    test('the square\'s handle is at its left, clear of the portrait\'s, and pulling it out makes the square bigger', async () => {
      await stage();
      const grip = corner(square());
      fireEvent.pointerDown(grip, { pointerId: 1, clientX: 0, clientY: 200 });
      fireEvent.pointerMove(grip, { pointerId: 1, clientX: 40, clientY: 200 });
      expect(size(square())).toEqual([80, 80]);
      fireEvent.pointerMove(grip, { pointerId: 1, clientX: 20, clientY: 200 });
      expect(size(square())).toEqual([90, 90]);
      expect(size(portrait())).toEqual([100, 100]);
    });
  });

  test('saves the portrait and the square cut from inside it, with their frames, and no original', async () => {
    const w = world();
    const setAvatar = vi.spyOn(w.fake, 'setAvatar');
    const { api, encode } = io();
    const onSaved = await mount(w, api);
    await pick();
    await userEvent.click(screen.getByRole('button', { name: 'Save the avatar' }));
    await waitFor(() => expect(setAvatar).toHaveBeenCalledTimes(1));
    const sent = setAvatar.mock.calls[0]![0] as AvatarUpload;
    expect(Object.keys(sent).sort()).toEqual(['character', 'portrait', 'portraitFrame', 'square', 'squareFrame']);
    expect(sent.character).toBe(w.pipe);
    expect(sent.portraitFrame).toEqual({ x: 0, y: 0, w: 1, h: 0.4 });
    expect(sent.squareFrame).toEqual({ x: 0, y: 0, w: 1, h: 0.5 });
    expect(webpProblem(await bytesOf(sent.square))).toBeNull();
    expect(webpProblem(await bytesOf(sent.portrait!))).toBeNull();
    expect(encode).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Avatar saved.'));
    expect((await w.fake.characters([w.pipe]))[0]!.avatarPortrait).not.toBeNull();
  });

  test('Save the avatar is a busy button while the save is out: aria-busy, its name kept, and a second press saves once', async () => {
    const w = world();
    let release!: () => void;
    const real = w.fake.setAvatar.bind(w.fake);
    const setAvatar = vi.spyOn(w.fake, 'setAvatar').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    const { api } = io();
    await mount(w, api);
    await pick();
    const save = screen.getByRole('button', { name: 'Save the avatar' });
    await userEvent.click(save);
    expect(save).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Save the avatar' })).toBe(save);
    await userEvent.click(save);
    expect(setAvatar).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Avatar saved.'));
  });

  test('sends nothing when the encoded file carries EXIF, and says so', async () => {
    const w = world();
    const setAvatar = vi.spyOn(w.fake, 'setAvatar');
    await mount(w, io({ exif: true }).api);
    await pick();
    await userEvent.click(screen.getByRole('button', { name: 'Save the avatar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/carries metadata \(EXIF\)/u);
    expect(screen.getByRole('alert')).toHaveTextContent('nothing was sent');
    expect(setAvatar).not.toHaveBeenCalled();
  });

  test('shows a refusal from the server in its own words', async () => {
    const w = world();
    vi.spyOn(w.fake, 'setAvatar').mockResolvedValue({ ok: false, error: 'that character is retired; an admin can restore it' });
    await mount(w, io().api);
    await pick();
    await userEvent.click(screen.getByRole('button', { name: 'Save the avatar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That character is retired; an admin can restore it');
  });

  test('says plainly when the file is not a picture', async () => {
    const w = world();
    const { api } = io();
    api.loadFile = vi.fn(() => Promise.reject(Object.assign(new Error('That file is not a picture this browser can read. Choose a JPEG, PNG, WebP or GIF.'), { name: 'CropError' })));
    await mount(w, api);
    await userEvent.upload(screen.getByLabelText('Choose a picture'), new File(['x'], 'x.png', { type: 'image/png' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('not a picture');
    expect(screen.queryByRole('group', { name: 'Portrait frame' })).toBeNull();
  });
});

describe('recropping the square', () => {
  async function withAvatar() {
    const w = world();
    expect((await w.fake.setAvatar({ character: w.pipe, square: webpBlob(256, 256), portrait: webpBlob(400, 800), squareFrame: { x: 0, y: 0.1, w: 1, h: 0.5 }, portraitFrame: { x: 0, y: 0, w: 1, h: 0.4 } })).ok).toBe(true);
    return w;
  }

  test('Recrop and the four shaping buttons are the glass\'s small secondary buttons, and each press sounds as one', async () => {
    const w = await withAvatar();
    /* A picture whose portrait stays in bounds at every step, so no refusal sounds beside a press. */
    await mount(w, io({ file: pic(600, 900) }).api, vi.fn(), CUE_WORLD);
    const glass = (name: string) => {
      const button = screen.getByRole('button', { name });
      expect(button, name).toHaveClass('kb-glass-button', 'kb-glass-skew');
      expect(button, name).toHaveAttribute('data-kb-kind', 'secondary');
      expect(button, name).toHaveAttribute('data-kb-size', 's');
      return button;
    };
    await userEvent.click(glass('Recrop the square from my stored portrait'));
    await screen.findByRole('group', { name: 'Square frame' });
    expect(await sounded()).toEqual(['btn.secondary']);
    await pick();
    await sounded();
    /* Each press moves its own side: narrower before wider, since a frame as wide as the picture cannot widen. */
    const size = (side: 'width' | 'height') => Number.parseFloat(portrait().style[side]);
    for (const [way, side, by] of [['shorter', 'height', -1], ['taller', 'height', 1], ['narrower', 'width', -1], ['wider', 'width', 1]] as const) {
      const was = size(side);
      await userEvent.click(glass(`Make the portrait ${way}`));
      expect(Math.sign(size(side) - was), way).toBe(by);
      expect(await sounded(), way).toEqual(['btn.secondary']);
    }
  });

  test('the four shaping buttons are one named group, tabbed to in order and pressed by key', async () => {
    const w = world();
    await mount(w, io().api);
    await pick();
    const shape = within(screen.getByRole('group', { name: 'Portrait shape' })).getAllByRole('button');
    expect(shape.map((b) => b.textContent)).toEqual(['Make the portrait taller', 'Make the portrait shorter', 'Make the portrait wider', 'Make the portrait narrower']);
    shape[0]!.focus();
    for (const next of shape.slice(1)) {
      await userEvent.tab();
      expect(next).toHaveFocus();
    }
    await userEvent.keyboard('{Enter}');
    expect(parseFloat(portrait().style.width)).toBe(98);
  });

  test('is offered only once a portrait is stored', async () => {
    const w = world();
    await mount(w, io().api);
    expect(screen.queryByRole('button', { name: /Recrop the square/u })).toBeNull();
  });

  test('cuts the square from the stored portrait and sends the square alone, with no portrait and no portrait frame', async () => {
    const w = await withAvatar();
    const setAvatar = vi.spyOn(w.fake, 'setAvatar');
    const { api } = io();
    await mount(w, api);
    await userEvent.click(screen.getByRole('button', { name: 'Recrop the square from my stored portrait' }));
    await screen.findByRole('group', { name: 'Square frame' });
    expect(screen.queryByRole('group', { name: 'Portrait frame' })).toBeNull();
    expect(api.loadUrl).toHaveBeenCalledWith((await w.fake.characters([w.pipe]))[0]!.avatarPortrait);
    expect(square().style.top).toBe('10%');
    expect(square()).toHaveAttribute('aria-description', 'Arrow keys move it, plus and minus resize it.');
    square().focus();
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.click(screen.getByRole('button', { name: 'Save the new square' }));
    await waitFor(() => expect(setAvatar).toHaveBeenCalledTimes(1));
    const sent = setAvatar.mock.calls[0]![0] as AvatarUpload;
    expect(sent.portrait).toBeNull();
    expect(sent.portraitFrame).toBeNull();
    expect(sent.squareFrame.y).toBeCloseTo(0.11);
    expect(Object.keys(sent)).not.toContain('source');
  });

  test('says plainly when the stored portrait cannot be read back', async () => {
    const w = await withAvatar();
    await mount(w, io({ stored: new Error('Your stored portrait could not be read back into this browser to cut a new square from it. Upload a picture again to set both.') }).api);
    await userEvent.click(screen.getByRole('button', { name: 'Recrop the square from my stored portrait' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be read back');
    expect(screen.getByLabelText('Choose a picture')).toBeInTheDocument();
  });
});
