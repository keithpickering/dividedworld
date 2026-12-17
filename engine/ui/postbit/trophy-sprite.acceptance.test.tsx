import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { ShownTrophy } from '../data/api.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { TrophyBadge } from './Trophy.tsx';

afterEach(cleanup);

const S = { spr: { art: 'spr.png', sprite: { width: 14, height: 16 } }, flat: { art: 'flat.svg' } };
type Shown = Pick<ShownTrophy, 'trophy' | 'name' | 'art' | 'belt'> & { sprite: { width: number; height: number } | null };
const shown = (t: Shown) => t;

function badge(t: Shown, options: { trophies?: typeof S } = {}) {
  return renderIn(buildWorld(), <TrophyBadge trophy={shown(t)} />, options as never);
}

describe('a trophy badge draws a sprite at a whole scale', () => {
  test('an instance sprite is an img carrying its pixel size as attributes and as custom properties', () => {
    badge({ trophy: 'spr', name: 'Sprite Cup', art: null, belt: false, sprite: null }, { trophies: S });
    const img = screen.getByRole('img', { name: 'Sprite Cup' });
    expect(img.getAttribute('title')).toBe('Sprite Cup');
    expect(img.getAttribute('src')!.endsWith('spr.png')).toBe(true);
    expect(img.classList.contains('kb-trophy')).toBe(true);
    expect(img.classList.contains('kb-trophy-sprite')).toBe(true);
    expect(img.getAttribute('width')).toBe('14');
    expect(img.getAttribute('height')).toBe('16');
    expect((img as HTMLElement).style.getPropertyValue('--kb-sprite-w')).toBe('14');
    expect((img as HTMLElement).style.getPropertyValue('--kb-sprite-h')).toBe('16');
  });

  test('[holds] a smooth instance trophy is no sprite and has no width', () => {
    badge({ trophy: 'flat', name: 'Flat', art: null, belt: false, sprite: null }, { trophies: S });
    const img = screen.getByRole('img', { name: 'Flat' });
    expect(img.classList.contains('kb-trophy')).toBe(true);
    expect(img.classList.contains('kb-trophy-sprite')).toBe(false);
    expect(img.hasAttribute('width')).toBe(false);
  });

  test('[holds] a plain instance trophy is an img of its art', () => {
    badge({ trophy: 'p1', name: 'P1', art: null, belt: false, sprite: null });
    const img = screen.getByRole('img', { name: 'P1' });
    expect(img.getAttribute('src')!.endsWith('p1.svg')).toBe(true);
    expect(img.classList.contains('kb-trophy')).toBe(true);
  });

  test('an admin-made sprite takes its size from the read', () => {
    badge({ trophy: 'made-1', name: 'Made', art: 'https://t.test/a.webp', belt: false, sprite: { width: 16, height: 14 } });
    const img = screen.getByRole('img', { name: 'Made' });
    expect(img.getAttribute('src')).toBe('https://t.test/a.webp');
    expect(img.classList.contains('kb-trophy-sprite')).toBe(true);
    expect(img.getAttribute('width')).toBe('16');
    expect(img.getAttribute('height')).toBe('14');
  });

  test('[holds] a trophy\'s own art never takes its key\'s sprite', () => {
    badge({ trophy: 'spr', name: 'Own', art: 'https://t.test/b.webp', belt: false, sprite: null }, { trophies: S });
    const img = screen.getByRole('img', { name: 'Own' });
    expect(img.getAttribute('src')).toBe('https://t.test/b.webp');
    expect(img.classList.contains('kb-trophy-sprite')).toBe(false);
  });

  test('a belt sprite carries all three classes', () => {
    badge({ trophy: 'spr', name: 'Belt', art: null, belt: true, sprite: null }, { trophies: S });
    const img = screen.getByRole('img', { name: 'Belt' });
    for (const c of ['kb-trophy', 'kb-trophy-belt', 'kb-trophy-sprite']) expect(img.classList.contains(c), c).toBe(true);
  });

  test('[holds] a trophy with no art is its name in a span', () => {
    badge({ trophy: 'none', name: 'No Art', art: null, belt: false, sprite: null });
    expect(screen.queryByRole('img')).toBeNull();
    const span = screen.getByText('No Art');
    expect(span.tagName).toBe('SPAN');
    expect(span.classList.contains('kb-trophy')).toBe(true);
  });
});

describe('the fake keeps a sprite\'s size', () => {
  function admin() {
    const fake = buildWorld();
    const root = fake.seed.account('root', { admin: true });
    const ana = fake.seed.account('ana');
    const pipe = fake.seed.character(ana, 'Pipewrench', 'heel');
    fake.signInAs(root);
    return { fake, pipe };
  }
  const kindOf = async (fake: ReturnType<typeof buildWorld>, key: string) => {
    const page = await fake.adminAwards();
    if (!page.ok) throw new Error('adminAwards refused');
    return page.value.kinds.find((k) => k.key === key)!;
  };
  const made = async (fake: ReturnType<typeof buildWorld>, name: string, art: unknown) => {
    const answer = await (fake.makeTrophy as (n: string, l: null, a: unknown, b: boolean) => ReturnType<typeof fake.makeTrophy>)(name, null, art, false);
    if (!answer.ok) throw new Error('makeTrophy refused');
    return answer.value.trophy;
  };

  test('a 16 by 14 picture is a sprite kind', async () => {
    const { fake } = admin();
    const key = await made(fake, 'Pixel', { file: new Blob(['x']), width: 16, height: 14 });
    expect((await kindOf(fake, key)).sprite).toEqual({ width: 16, height: 14 });
  });

  test('a 20 by 20 picture is no sprite', async () => {
    const { fake } = admin();
    const key = await made(fake, 'Pixel', { file: new Blob(['x']), width: 20, height: 20 });
    expect((await kindOf(fake, key)).sprite).toBeNull();
  });

  test('a trophy with no picture is no sprite', async () => {
    const { fake } = admin();
    const key = await made(fake, 'Plain', null);
    expect((await kindOf(fake, key)).sprite).toBeNull();
  });

  test('an awarded sprite reads as a sprite on the character\'s trophies', async () => {
    const { fake, pipe } = admin();
    const key = await made(fake, 'Pixel', { file: new Blob(['x']), width: 16, height: 14 });
    const given = await fake.awardTrophy(key, pipe);
    expect(given.ok).toBe(true);
    const page = await fake.trophies(pipe);
    expect(page.awards.find((a) => a.trophy === key)!.sprite).toEqual({ width: 16, height: 14 });
  });
});
