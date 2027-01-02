import { describe, expect, test } from 'vitest';
import { pictureWordsThrough } from './picture-words.ts';
import { buildWorld } from '../test-world.tsx';

const row = (address: string) => ({ address, description: 'A cat.', motion: '', words: '' });

describe('picture_words through a client', () => {
  test('asks in chunks of 200 and joins the answers', async () => {
    const sizes: number[] = [];
    const ask = pictureWordsThrough(async () => true, async (a) => { sizes.push(a.length); return [row(a[0]!)]; });
    const got = await ask(Array.from({ length: 450 }, (_, i) => `https://x.example/${i}.png`));
    expect(sizes).toEqual([200, 200, 50]);
    expect(got.map((g) => g.address)).toEqual(['https://x.example/0.png', 'https://x.example/200.png', 'https://x.example/400.png']);
  });

  test('signed out, nothing is asked', async () => {
    let calls = 0;
    const ask = pictureWordsThrough(async () => false, async () => { calls++; return []; });
    expect(await ask(['https://x.example/a.png'])).toEqual([]);
    expect(calls).toBe(0);
  });

  test('a row that is not one is left out', async () => {
    const ask = pictureWordsThrough(async () => true, async () => [null, 3, { address: 'https://x.example/a.png' }, row('https://x.example/b.png')]);
    expect(await ask(['https://x.example/a.png'])).toEqual([row('https://x.example/b.png')]);
    expect(await pictureWordsThrough(async () => true, async () => null)(['https://x.example/a.png'])).toEqual([]);
  });
});

describe('the fake', () => {
  test('answers a signed-in player for the addresses it was given a description of, and nobody else', async () => {
    const fake = buildWorld();
    const a = 'https://x.example/a.png';
    fake.describePicture(a, { description: 'A cat.', motion: 'It waves.', words: 'HI' });
    expect(await fake.pictureWords([a])).toEqual([]);
    const me = fake.seed.account('Ann');
    fake.signInAs(me);
    expect(await fake.pictureWords([a, 'https://x.example/other.png'])).toEqual([{ address: a, description: 'A cat.', motion: 'It waves.', words: 'HI' }]);
  });
});
