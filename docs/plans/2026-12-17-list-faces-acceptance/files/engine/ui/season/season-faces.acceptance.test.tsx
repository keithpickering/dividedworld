/**
 * Acceptance (the list faces plan, Task 5): Season news's faces. A results item's podium cards each hold exactly one large face
 * (`.kb-list-face[data-kb-size="card"]`, the character's picture or its first letter, own where the card carries Yours); a tally item's
 * debut and Turn names each have a line face before the name's link. The podium's name link, standing and class are as before.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn } from '../test-world.tsx';
import { SeasonScreen } from './Season.tsx';

afterEach(cleanup);

const at = (day: number, hour = 12) => Date.UTC(2026, 9, day, hour);
const SQUARES: Readonly<Record<string, string | null>> = {
  Spritey: 'https://avatars.test/spritey.webp', Gloomba: null, 'Mrs. Hooligan': 'https://avatars.test/mrs.webp', Pipewrench: null,
  Thwompson: 'https://avatars.test/thwomp.webp', Bo: null, Cy: 'https://avatars.test/cy.webp',
};

/**
 * Season 1's podium is Spritey (the player's, with a picture), Gloomba (another's, none) and Mrs. Hooligan (the player's, with a picture).
 * Its Roster Report holds one debut (Thwompson, the player's, with a picture) and, at one instant, two Turns (Bo with none, and Cy with a picture).
 */
function world() {
  const fake = buildWorld();
  const { seed } = fake;
  const me = seed.account('me');
  const other = seed.account('other');
  const spritey = seed.character(me, 'Spritey', 'face', { at: at(1) });
  const gloomba = seed.character(other, 'Gloomba', 'heel', { at: at(1) });
  const mrs = seed.character(me, 'Mrs. Hooligan', 'face', { at: at(1) });
  const pipe = seed.character(other, 'Pipewrench', 'heel', { at: at(1) });
  const thwomp = seed.character(me, 'Thwompson', 'face', { at: at(1) });
  const bo = seed.character(other, 'Bo', 'heel', { at: at(1) });
  const cy = seed.character(other, 'Cy', 'face', { at: at(1) });
  const ids: Record<string, string> = { Spritey: spritey, Gloomba: gloomba, 'Mrs. Hooligan': mrs, Pipewrench: pipe, Thwompson: thwomp, Bo: bo, Cy: cy };
  for (const [name, id] of Object.entries(ids)) if (SQUARES[name]) seed.avatar(id, { square: SQUARES[name]! });
  seed.season({ number: 1, startsAt: new Date(at(1)).toISOString(), endsAt: new Date(at(28)).toISOString() });
  seed.seasonResults(1, [
    { character: spritey, place: 1, standing: 985 }, { character: gloomba, place: 2, standing: 840 },
    { character: mrs, place: 3, standing: 795 }, { character: pipe, place: 4, standing: 100 },
  ], { at: at(28) });
  seed.debutHistory(thwomp, { at: at(26, 8) });
  seed.announce(bo, 'turn', { at: at(27, 8), was: 'heel' });
  seed.announce(cy, 'turn', { at: at(27, 8), was: 'face' });
  seed.season({ number: 2, startsAt: new Date(at(28)).toISOString() });
  fake.signInAs(me);
  return { fake, ids };
}

async function showNews() {
  const w = world();
  const doc = await w.fake.seasonPage('news', null, null, 1);
  renderIn(w.fake, <SeasonScreen doc={doc!} />, { path: '/season?tab=news', boot: await w.fake.boot() });
  await screen.findByRole('heading', { level: 3, name: 'Season 1 results' });
  return w;
}

const podium = () => [...document.querySelectorAll<HTMLElement>('li.kb-season-podium')];

describe('the podium', () => {
  test('each card holds exactly one large face: the picture or the first letter, own where the card carries Yours', async () => {
    await showNews();
    await waitFor(() => expect(within(podium()[0]!).queryByText('Yours')).not.toBeNull());
    const cards = podium();
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      const faces = card.querySelectorAll('.kb-list-face[data-kb-size="card"]');
      expect(faces).toHaveLength(1);
      expect(card.querySelectorAll('.kb-list-face')).toHaveLength(1);
      const face = faces[0] as HTMLElement;
      const name = card.querySelector<HTMLAnchorElement>('.kb-season-name a')!.textContent!;
      const src = SQUARES[name];
      if (src) expect(face.querySelector('img')).toHaveAttribute('src', src);
      else {
        expect(face.querySelector('img')).toBeNull();
        expect(face.textContent).toBe(name.slice(0, 1));
      }
      expect(face.hasAttribute('data-kb-own'), `${name}: own`).toBe(within(card).queryByText('Yours') !== null);
    }
    expect(cards.filter((c) => c.querySelector('.kb-list-face')!.hasAttribute('data-kb-own'))).toHaveLength(2);
  });

  test('[holds] the name link, the standing and the class are as before', async () => {
    await showNews();
    const cards = podium();
    expect(within(cards[0]!).getByRole('link', { name: 'Spritey' })).toHaveAttribute('href', expect.stringMatching(/^\/c\//u));
    expect(cards[0]).toHaveTextContent('First');
    expect(cards[0]).toHaveTextContent('9.85');
    expect(cards[0]).toHaveTextContent('class not revealed');
    expect(within(cards[1]!).getByRole('link', { name: 'Gloomba' })).toBeInTheDocument();
    expect(cards[1]).toHaveTextContent('Second');
    expect(cards[2]).toHaveTextContent('Third');
    expect(within(cards[2]!).getAllByRole('link')).toHaveLength(1);
  });
});

describe('a tally\'s debut and Turn names', () => {
  const faceBefore = (link: HTMLElement) => link.previousElementSibling as HTMLElement | null;

  test('a single debut\'s name link has a line face before it', async () => {
    await showNews();
    const link = await screen.findByRole('link', { name: 'Thwompson' });
    const face = faceBefore(link);
    expect(face).not.toBeNull();
    expect(face!).toHaveClass('kb-list-face');
    expect(face!.hasAttribute('data-kb-size')).toBe(false);
    expect(face!.querySelector('img')).toHaveAttribute('src', SQUARES['Thwompson']!);
  });

  test('each of several Turns\' name links has a line face before it, the picture or the first letter', async () => {
    await showNews();
    for (const name of ['Bo', 'Cy']) {
      const link = await screen.findByRole('link', { name });
      const face = faceBefore(link);
      expect(face, name).not.toBeNull();
      expect(face!).toHaveClass('kb-list-face');
      expect(face!.hasAttribute('data-kb-size')).toBe(false);
      const src = SQUARES[name];
      if (src) expect(face!.querySelector('img')).toHaveAttribute('src', src);
      else {
        expect(face!.querySelector('img')).toBeNull();
        expect(face!.textContent).toBe(name.slice(0, 1));
      }
    }
  });
});
