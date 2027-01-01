/** The fake names a moving avatar as the server does, so `movingOf` finds its moving file. */
import { expect, test } from 'vitest';
import { buildWorld } from '../test-world.tsx';

const frame = { x: 0, y: 0, w: 1, h: 1 };
const file = new Blob(['x'], { type: 'image/webp' });

test('an avatar sent with its moving files is named .moves.webp, each one that has its own', async () => {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const character = fake.seed.character(me, 'Pipewrench', 'face');
  fake.signInAs(me);
  const send = async (portrait: boolean, moving: 'both' | 'square' | null) => {
    const answer = await fake.setAvatar({
      character, square: file, portrait: portrait ? file : null, squareFrame: frame, portraitFrame: portrait ? frame : null,
      ...(moving ? { moving: { square: file, portrait: moving === 'both' ? file : null } } : {}),
    });
    if (!answer.ok) throw new Error(answer.error);
    return [answer.value.avatarSquare!.endsWith('.moves.webp'), answer.value.avatarPortrait!.endsWith('.moves.webp')];
  };
  expect(await send(true, 'both')).toEqual([true, true]);
  /* A recrop whose moving square could not be made: a still square beside a portrait that still moves. */
  expect(await send(false, null)).toEqual([false, true]);
  expect(await send(false, 'square')).toEqual([true, true]);
  expect(await send(true, null)).toEqual([false, false]);
});
