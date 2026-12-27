/**
 * Acceptance tests for Task 5 of the old voice in pieces: the in-memory backend hands over a tail that is still growing
 * (docs/plans/2026-12-24-old-voice-pieces-plan.md). Written from the Spec before the code; laid in unchanged by the build.
 */
import { describe, expect, test, vi } from 'vitest';
import { testInstance } from '../../rules/test-instance.ts';
import { createFake } from './fake.ts';

const typewriter: (typeof testInstance)['cards'][number] = {
  key: 'typewriter', name: 'Typewriter', alignment: 'salty', rarity: 'common', stack: 3, playPrice: () => 0,
  canApply: () => ({ ok: true, value: undefined }), validateConfig: (c) => ({ ok: true, value: c ?? {} }),
  writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] }) },
};

/** A post with a cast of a card that writes on it, and a listener on its thread. */
function world() {
  const fake = createFake({ instance: { ...testInstance, cards: [typewriter] } });
  const ana = fake.seed.account('ana');
  const face = fake.seed.character(ana, 'Ana Face', testInstance.classes[0]!.key);
  const { thread, act: post } = fake.seed.thread(testInstance.boards[0]!.slug, face, 'Hello', 'First post');
  fake.signInAs(ana);
  const play = fake.seed.card(face, post, 'typewriter');
  const heard = vi.fn();
  fake.subscribeThread(thread, { onText: heard });
  return { fake, face, post, play, heard };
}
/** The events go out in a microtask or so. */
const settled = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('a piece of a tail', () => {
  test('is the words so far on the waiting row, and each longer one takes its place', async () => {
    const { fake, post, play } = world();
    fake.seed.piece(play, post, 'one two');
    expect(await fake.tails([post])).toEqual([{ post, play, version: post, text: 'one two', waiting: true, failed: false, createdAt: null }]);
    fake.seed.piece(play, post, 'one two three');
    expect(await fake.tails([post])).toEqual([{ post, play, version: post, text: 'one two three', waiting: true, failed: false, createdAt: null }]);
  });

  test('tells the thread the play and the version', async () => {
    const { fake, post, play, heard } = world();
    fake.seed.piece(play, post, 'one two');
    await settled();
    expect(heard.mock.calls).toEqual([[play, post]]);
  });

  test('tells no one when it is quiet, and is there all the same', async () => {
    const { fake, post, play, heard } = world();
    fake.seed.piece(play, post, 'one two', { quiet: true });
    await settled();
    expect(heard).not.toHaveBeenCalled();
    expect((await fake.tails([post])).map((r) => r.text)).toEqual(['one two']);
  });

  test('is gone with an edit: the row waits at the new version with no text', async () => {
    const { fake, face, post, play } = world();
    fake.seed.piece(play, post, 'one two');
    expect((await fake.tails([post])).map((r) => r.text)).toEqual(['one two']);
    fake.clock.advance(60_000);
    expect((await fake.edit(post, face, 'Edited post')).ok).toBe(true);
    const edit = (await fake.history(post)).at(-1)!.id;
    expect(edit).not.toBe(post);
    expect(await fake.tails([post])).toEqual([{ post, play, version: edit, text: null, waiting: true, failed: false, createdAt: null }]);
  });

  test('gives way to the finished text: one row, not waiting', async () => {
    const { fake, post, play } = world();
    fake.seed.piece(play, post, 'one two');
    expect((await fake.tails([post])).map((r) => [r.text, r.waiting])).toEqual([['one two', true]]);
    fake.seed.text(play, post, { text: 'one two three' });
    expect(await fake.tails([post])).toEqual([{ post, play, version: post, text: 'one two three', waiting: false, failed: false, createdAt: expect.any(String) }]);
  });

  test('is held back while an admin has hidden the version: the row waits with no text', async () => {
    const { fake, post, play } = world();
    fake.seed.piece(play, post, 'one two');
    expect((await fake.tails([post])).map((r) => r.text)).toEqual(['one two']);
    fake.seed.hide(post, 'hide');
    expect(await fake.tails([post])).toEqual([{ post, play, version: post, text: null, waiting: true, failed: false, createdAt: null }]);
  });

  test('is refused for a play with no job at that version: an older version, or one already finished', async () => {
    const { fake, face, post, play } = world();
    fake.clock.advance(60_000);
    expect((await fake.edit(post, face, 'Edited post')).ok).toBe(true);
    const edit = (await fake.history(post)).at(-1)!.id;
    expect(() => fake.seed.piece(play, post, 'one two')).toThrow();
    fake.seed.piece(play, edit, 'one two');
    fake.seed.text(play, edit, { text: 'one two three' });
    expect(() => fake.seed.piece(play, edit, 'one two three four')).toThrow();
  });
});
