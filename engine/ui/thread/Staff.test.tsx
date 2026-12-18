import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { seedMoves } from '../board/move-world.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { ThreadScreen } from './Thread.tsx';
import { LoadedThread } from '../loaded.tsx';

beforeEach(() => localStorage.clear());

/** The Director's staff threads: a post, then a move in force, a move that was reversed (with its end), as the tick and an admin leave them, each move in a thread of its own (0437). */
function announcements() {
  const fake = buildWorld();
  const w = seedMoves(fake, testInstance);
  const thread = fake.seed.thread('announcements', null, 'Announcements', 'The Director has the floor.').thread;
  const say = fake.seed.staffPost(w.director, thread, 'Good morning, everyone. Toast is non-negotiable.', { at: fake.clock.now() - 5000 });
  fake.signInAs(w.me);
  return { fake, w, thread, say };
}

describe('the Boss on The System\'s board', () => {
  test('its post is a post by a character with the Administrator bar and its title', async () => {
    const { fake, thread } = announcements();
    renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
    const post = (await screen.findByText('Good morning, everyone. Toast is non-negotiable.')).closest('article')!;
    const bit = await within(post).findByRole('group', { name: 'About The Director' });
    expect(within(bit).getByText('Administrator')).toBeInTheDocument();
    expect(bit).toHaveTextContent('Head of Board Operations (Toast Division)');
    expect(within(post).getByRole('link', { name: 'The Director' })).toHaveAttribute('href', expect.stringMatching(/^\/c\//u));
  });

  test('its move Act is a post that carries the same glass label as the board\'s notice, in the engine\'s words, and its stock line as its own', async () => {
    const { fake, w } = announcements();
    const moveThread = (await fake.act(w.inForce))!.thread;
    renderIn(fake, <LoadedThread thread={moveThread} />, { path: `/t/${moveThread}` });
    const post = (await screen.findByText(/This board has been IMPROVED/u)).closest('article')!;
    expect(post).toHaveAttribute('data-kb-kind', 'move');
    /* The move's band stands before the post (the move band design, section 3), its headline the kind's title and its sentence the glass's label (the titles design); the post under it has no tag. */
    const band = post.previousElementSibling as HTMLElement;
    expect(band).toHaveAttribute('data-kb-move', '');
    expect(band.querySelector('.kb-event-name')).toHaveTextContent('Board renamed');
    expect(band.querySelector('.kb-event-said')).toHaveTextContent(/^The Boss renamed this board\./u);
    expect(post.querySelector('.kb-move-tag')).toBeNull();
    expect(await within(post).findByRole('group', { name: 'About The Director' })).toHaveTextContent('Administrator');
    /* Reactions are the Act's own, like any post's. */
    expect(await within(post).findByRole('button', { name: /^Fire, 9\./u })).toBeInTheDocument();
  });

  /* Each landed move has a staff thread of its own (0437), so its end is read in that thread. */
  test('a move\'s end is a plain line in the move\'s own thread, never in the Boss\'s voice', async () => {
    const { fake, w } = announcements();
    const moveThread = (await fake.act(w.reversed))!.thread;
    expect((await fake.act(w.met))!.thread).not.toBe(moveThread);
    renderIn(fake, <LoadedThread thread={moveThread} />, { path: `/t/${moveThread}` });
    await waitFor(() => expect(screen.getAllByText('A move has ended: an admin reversed it.').length).toBeGreaterThan(0));
    expect(screen.queryByText('A move has ended: its demand was met.')).toBeNull();
  });

  test('a move that ran its demand out is a plain line in its own thread too', async () => {
    const { fake, w } = announcements();
    const moveThread = (await fake.act(w.met))!.thread;
    renderIn(fake, <LoadedThread thread={moveThread} />, { path: `/t/${moveThread}` });
    await waitFor(() => expect(screen.getAllByText('A move has ended: its demand was met.').length).toBeGreaterThan(0));
  });

  test('a Boss keeping a move is a strip that names the keeper, and the move\'s band is the keeper\'s', async () => {
    const { fake, w } = announcements();
    fake.seed.staff('the-twin', 'The Twin', 'boss', { pronouns: PRONOUN_PRESETS.they });
    const kept = fake.seed.move('director', { board: w.general, name: 'Twin Terrace' });
    fake.seed.keepMove(kept, 'the-twin');
    const moveThread = (await fake.act(kept))!.thread;
    renderIn(fake, <LoadedThread thread={moveThread} />, { path: `/t/${moveThread}` });
    await waitFor(() => expect(screen.getAllByText('The Twin kept this move.').length).toBeGreaterThan(0));
    expect(document.querySelector('[data-kb-strip="kept"]')).toHaveTextContent('Kept by The Twin');
    expect(document.querySelector('[data-kb-move]')).toHaveTextContent('The Twin kept it.');
  });

  test('a handover\'s keep is a strip in the kept move\'s own thread', async () => {
    const { fake, w } = announcements();
    fake.seed.staff('the-clerk', 'The Clerk', 'boss', { pronouns: PRONOUN_PRESETS.she });
    const kept = fake.seed.move('director', { board: w.general, name: 'Kept Kiosk Court' });
    fake.seed.keepMove(kept, 'the-clerk');
    const moveThread = (await fake.act(kept))!.thread;
    renderIn(fake, <LoadedThread thread={moveThread} />, { path: `/t/${moveThread}` });
    await waitFor(() => expect(screen.getAllByText('The Clerk kept this move.').length).toBeGreaterThan(0));
  });

  test('a move set aside at the handover and one used up are plain lines in their own threads', async () => {
    const { fake, w } = announcements();
    const set = fake.seed.move('director', { board: w.general, name: 'Set Aside Alley' });
    fake.seed.endMove(set, { why: 'superseded', by: 'boss' });
    const setThread = (await fake.act(set))!.thread;
    renderIn(fake, <LoadedThread thread={setThread} />, { path: `/t/${setThread}` });
    await waitFor(() => expect(screen.getAllByText('A move has ended: it ended at the handover.').length).toBeGreaterThan(0));
  });

  test('a move used up at the handover is a plain line in its own thread', async () => {
    const { fake, w } = announcements();
    const used = fake.seed.move('director', { board: w.general, name: 'Used Up Ave' });
    fake.seed.endMove(used, { why: 'spent', by: 'handover' });
    const usedThread = (await fake.act(used))!.thread;
    renderIn(fake, <LoadedThread thread={usedThread} />, { path: `/t/${usedThread}` });
    await waitFor(() => expect(screen.getAllByText('A move has ended: it was used up at the handover.').length).toBeGreaterThan(0));
  });
});
