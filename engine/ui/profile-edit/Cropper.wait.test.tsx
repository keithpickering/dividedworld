/** The cropper's two ways to a picture while one loads, the flag lit and dark. */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import type { Picture, PictureIo } from './crops.ts';
import { AvatarEditor } from './Cropper.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const CHOOSE = 'Choose a picture';
const RECROP = 'Recrop the square from my stored portrait';
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const press = (name: string) => userEvent.click(button(name));
const pic = (): Picture => ({ width: 400, height: 800, url: 'blob:mine', source: {} as CanvasImageSource, release: () => {} });

/** An editor whose loads stay out until the test answers them, each by the order it was asked in. */
async function open() {
  const loads: { readonly done: () => Promise<void>; readonly fail: () => Promise<void> }[] = [];
  const out = () => new Promise<Picture>((resolve, reject) => loads.push({ done: () => act(async () => { resolve(pic()); }), fail: () => act(async () => { reject(new Error('unreadable')); }) }));
  const io = { loadFile: vi.fn(out), loadUrl: vi.fn(out), encode: vi.fn(), encodeLossless: vi.fn() } as unknown as PictureIo;
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const pipe = fake.seed.character(me, 'Pipewrench', 'face');
  fake.seed.avatar(pipe, { square: 'https://img.test/sq.webp', portrait: 'https://img.test/p.webp' });
  fake.signInAs(me);
  const [character] = await fake.characters([pipe]);
  renderIn(fake, <AvatarEditor character={character!} onSaved={() => {}} io={io} />);
  const dialog = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
  const give = () => userEvent.upload(screen.getByLabelText(CHOOSE, { selector: 'input' }), new File([Uint8Array.from([1])], 'me.png', { type: 'image/png' }));
  return { io, loads, dialog, give };
}

describe('lit', () => {
  test.each(['done', 'fail'] as const)('a chosen file, %s: Choose is busy with a meter until it answers, and opens no dialog meanwhile', async (end) => {
    const o = await open();
    await o.give();
    expect(attrs(button(CHOOSE))).toEqual(BUSY);
    expect(attrs(button(RECROP))).toEqual(REST);
    await waitFor(() => expect(button(CHOOSE)).toHaveAttribute('data-kb-waiting'));
    await press(CHOOSE);
    expect(o.dialog).not.toHaveBeenCalled();
    await o.loads[0]![end]();
    expect(attrs(button(CHOOSE))).toEqual(REST);
    await press(CHOOSE);
    expect(o.dialog).toHaveBeenCalledTimes(1);
  });

  test.each(['done', 'fail'] as const)('Recrop, %s: busy with focus until the load answers, loading once', async (end) => {
    const o = await open();
    await press(RECROP);
    expect(attrs(button(RECROP))).toEqual(BUSY);
    expect(button(RECROP)).toHaveFocus();
    expect(attrs(button(CHOOSE))).toEqual(REST);
    await waitFor(() => expect(button(RECROP)).toHaveAttribute('data-kb-waiting'));
    await press(RECROP);
    expect(o.io.loadUrl).toHaveBeenCalledTimes(1);
    await o.loads[0]![end]();
    expect(attrs(button(RECROP))).toEqual(REST);
  });

  test('a file chosen while a recrop loads takes its place, and only its own answer ends the wait', async () => {
    const o = await open();
    await press(RECROP);
    await o.give();
    expect(attrs(button(CHOOSE))).toEqual(BUSY);
    expect(attrs(button(RECROP))).toEqual(REST);
    await o.loads[0]!.done();
    expect(attrs(button(CHOOSE))).toEqual(BUSY);
    await o.loads[1]!.done();
    expect(attrs(button(CHOOSE))).toEqual(REST);
  });

  test('a recrop asked while a file loads takes its place, and a superseded failure ends nothing', async () => {
    const o = await open();
    await o.give();
    await press(RECROP);
    expect(attrs(button(RECROP))).toEqual(BUSY);
    expect(attrs(button(CHOOSE))).toEqual(REST);
    await o.loads[0]!.fail();
    expect(attrs(button(RECROP))).toEqual(BUSY);
    await o.loads[1]!.done();
    expect(attrs(button(RECROP))).toEqual(REST);
  });

  test('Cancel ends the wait', async () => {
    const o = await open();
    await press(RECROP);
    await o.loads[0]!.done();
    await press(RECROP);
    expect(attrs(button(RECROP))).toEqual(BUSY);
    await press('Cancel');
    expect(attrs(button(RECROP))).toEqual(REST);
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('nothing of the wait is drawn: Choose opens the dialog and Recrop loads again', async () => {
    const o = await open();
    await o.give();
    expect(attrs(button(CHOOSE))).toEqual(REST);
    await press(CHOOSE);
    expect(o.dialog).toHaveBeenCalledTimes(1);
    await press(RECROP);
    await press(RECROP);
    expect(attrs(button(RECROP))).toEqual(REST);
    expect(o.io.loadUrl).toHaveBeenCalledTimes(2);
  });
});
