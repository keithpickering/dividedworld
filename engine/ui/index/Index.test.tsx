import { act, screen, waitFor, within } from '@testing-library/react';
import { Profiler, useState } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { buildWorld, holdReads, renderIn, renderInWorld, testInstance } from '../test-world.tsx';
import { seedMoves } from '../board/move-world.ts';
import { IndexScreen } from './Index.tsx';
import { SIGNED_OUT_DOC } from '../screen-docs.ts';
import { LoadedIndex } from '../loaded.tsx';
import { Routes, type Route } from '../routes.tsx';
import { loadIndex, type LoadEnv, type ScreenDoc } from '../screen-docs.ts';
import type { BoardSummary, IndexListener, IndexPage } from '../data/api.ts';

/* A switch for one test: the router hands the screen a retry that is new on every render. */
const routerFlags = vi.hoisted(() => ({ freshRetry: false }));
vi.mock('../router.tsx', async (orig) => {
  const real = await orig<typeof import('../router.tsx')>();
  return { ...real, useRouterInternals: () => { const r = real.useRouterInternals(); return routerFlags.freshRetry ? { ...r, retry: () => r.retry() } : r; } };
});

const T0 = Date.UTC(2026, 9, 20, 12);

beforeEach(() => { localStorage.clear(); routerFlags.freshRetry = false; });

describe('the index', () => {
  test('lists the ordinary board and The System\'s, with its thread count, last post and read-only note', async () => {
    renderInWorld(<LoadedIndex />, {
      seed: (f) => {
        const me = f.seed.account('me');
        const spritey = f.seed.character(f.seed.account('other'), 'Spritey', 'face', { at: T0 });
        f.seed.thread('general', spritey, 'One', 'x', { at: T0 });
        f.seed.thread('general', spritey, 'Two', 'x', { at: T0 + 1000 });
        f.seed.thread('announcements', null, 'The Bulletin', 'Tonight.', { at: T0 + 2000 });
        f.signInAs(me);
      },
    });
    const general = await screen.findByRole('link', { name: 'General' });
    expect(general).toHaveAttribute('href', '/b/general');
    const row = general.closest('tr')!;
    expect(row).toHaveTextContent('Anything.');
    expect(within(row).getByText('2', { selector: '.kb-num' })).toBeInTheDocument();
    expect(row).toHaveTextContent('Spritey');
    expect(within(row).getByRole('link', { name: 'Spritey' })).toHaveAttribute('href', expect.stringMatching(/^\/c\//u));
    /* WCAG 2.5.3: the time link's name starts with its visible text and says where it goes. */
    const latest = within(row).getByRole('link', { name: /latest post in General/u });
    expect(latest).not.toHaveAttribute('aria-label');
    expect(latest.textContent!.startsWith(latest.querySelector('time')!.textContent!)).toBe(true);
    const system = screen.getAllByRole('link', { name: 'Staff Announcements' })[0]!.closest('tr')!;
    expect(system).toHaveTextContent('Staff post here; you react and spin');
    expect(system).toHaveTextContent('The staff');
    /* The staff's last-post cell is its name alone: no avatar, no link (the row's own board link is the only one). */
    expect(system.querySelector('.kb-system-name')).toHaveTextContent('The staff');
    expect(system.querySelector('.kb-board-last .kb-mini')).toBeNull();
    expect(system.querySelector('.kb-board-last a[href^="/c/"]')).toBeNull();
    expect(within(row).getByRole('link', { name: 'Spritey' }).closest('td')!.querySelector('.kb-mini')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByText('NEW')).toBeNull();
  });

  test('a board with no threads has no last post', async () => {
    renderInWorld(<LoadedIndex />, { seed: (f) => { f.signInAs(f.seed.account('me')); } });
    const row = (await screen.findByRole('link', { name: 'General' })).closest('tr')!;
    expect(row).toHaveTextContent('None yet');
  });

  test('a signed-out visitor sees the front door, not the index', async () => {
    renderInWorld(<LoadedIndex />, { seed: () => {} });
    expect(await screen.findByRole('heading', { level: 1, name: 'How do we explain this' })).toBeInTheDocument();
    expect(screen.queryByText(/The board is for players\./u)).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('the index table keeps its roles in the phone layout', () => {
  test('rows and cells carry explicit roles', async () => {
    renderInWorld(<LoadedIndex />, { seed: (f) => { f.signInAs(f.seed.account('me')); } });
    const row = (await screen.findByRole('link', { name: 'General' })).closest('tr')!;
    expect(row).toHaveAttribute('role', 'row');
    expect(row.querySelector('td')).toHaveAttribute('role', 'cell');
  });
});

describe('a board a move has renamed', () => {
  test('is listed by the name and description of the move in force, at the same address, and by its own again when the move ends', async () => {
    const { fake, seeded } = renderInWorld(<LoadedIndex />, { seed: (f) => seedMoves(f, testInstance) });
    const renamed = await screen.findByRole('link', { name: 'Pointless Toast Palace' });
    expect(renamed).toHaveAttribute('href', '/b/general');
    expect(renamed.closest('tr')).toHaveTextContent('Welcome to the Pointless Toast Palace. Please butter responsibly.');
    expect(screen.queryByRole('link', { name: 'General' })).toBeNull();
    fake.seed.endMove(seeded.inForce, { why: 'reversed', by: 'admin' });
    expect((await fake.boards()).find((b) => b.slug === 'general')?.name).toBe('General');
  });
});

describe('who is online', () => {
  test('the index\'s foot holds "Who is online", with the window it counts', async () => {
    renderInWorld(<LoadedIndex />, {
      seed: (f) => {
        const me = f.seed.account('me');
        f.seed.character(me, 'Spritey', 'face');
        f.signInAs(me);
      },
    });
    const box = await screen.findByRole('region', { name: 'Who is online' });
    expect(await within(box).findByRole('link', { name: 'Spritey' })).toBeInTheDocument();
    expect(box).toHaveTextContent('Characters active in the past 5 minutes');
  });
});

describe('the index drawn from its document (the forum-load plan, Task 13)', () => {
  test('its boards, last posters and the box of who is online are in the first render, with the reader\'s mask added, and nothing is read', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    const mine = fake.seed.character(me, 'Pipewrench', 'heel', { at: T0 });
    const spritey = fake.seed.character(other, 'Spritey', 'face', { at: T0 });
    fake.seed.thread('general', spritey, 'One', 'x', { at: T0 });
    fake.signInAs(other);
    await fake.here({ kind: 'index' }, spritey);
    fake.signInAs(me);
    const boot = await fake.boot();
    const doc = await fake.indexPage();
    const read = holdReads(fake, ['here', 'session']);
    renderIn(fake, <IndexScreen doc={doc} />, { boot });
    const row = screen.getByRole('link', { name: 'General' }).closest('tr')!;
    expect(within(row).getByRole('link', { name: 'Spritey' })).toBeInTheDocument();
    const box = screen.getByRole('region', { name: 'Who is online' });
    expect(within(box).getAllByRole('link').map((a) => a.textContent)).toEqual(['Spritey', 'Pipewrench']);
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(read).toEqual([]);
    expect(mine).toBeTruthy();
  });

  test('signed out, the loader\'s marker is the front door, with no read', () => {
    const fake = buildWorld();
    /* The player's provider asks the session, as it does for every page; the screen asks nothing. */
    const read = holdReads(fake, ['session']);
    renderIn(fake, <IndexScreen doc={SIGNED_OUT_DOC} />);
    expect(screen.getByRole('heading', { level: 1, name: 'How do we explain this' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(read).toEqual([]);
  });
});

describe('the index in the period table (board-look plan, Task 3)', () => {
  test('the board table draws no icon column and no category row, and its heads are the three words', async () => {
    renderInWorld(<LoadedIndex />, { seed: (f) => { f.signInAs(f.seed.account('me')); } });
    const table = (await screen.findByRole('link', { name: 'General' })).closest('table')!;
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Board', 'Threads', 'Last post']);
    expect(table.querySelector('svg, img')).toBeNull();
    for (const row of within(table).getAllByRole('row').slice(1)) expect(row.querySelectorAll('td')).toHaveLength(3);
    expect(table.querySelector('td[colspan], th[colspan]')).toBeNull();
  });

  test('Last post names the thread it points at, linking to it', async () => {
    renderInWorld(<LoadedIndex />, {
      seed: (f) => {
        const spritey = f.seed.character(f.seed.account('other'), 'Spritey', 'face', { at: T0 });
        f.seed.thread('general', spritey, 'The Title Of It', 'x', { at: T0 });
        f.signInAs(f.seed.account('me'));
      },
    });
    const title = await screen.findByRole('link', { name: 'The Title Of It' });
    expect(title.getAttribute('href')).toMatch(/\/t\//);
    expect(title.closest('td')).toHaveClass('kb-board-last');
  });

  test('Who is online\'s heading is an h2, and a section\'s heading is the one heading of its cell', async () => {
    renderInWorld(<LoadedIndex />, { seed: (f) => { f.signInAs(f.seed.account('me')); } });
    await screen.findByRole('link', { name: 'General' });
    expect(await screen.findByRole('heading', { level: 2, name: 'Who is online' })).toBeInTheDocument();
  });

  test('a last post\'s avatar and name are one unit: a .kb-who holding the mini avatar and the name\'s link', async () => {
    renderInWorld(<LoadedIndex />, {
      seed: (f) => {
        const spritey = f.seed.character(f.seed.account('other'), 'Spritey', 'face', { at: T0 });
        f.seed.thread('general', spritey, 'One', 'x', { at: T0 });
        f.signInAs(f.seed.account('me'));
      },
    });
    const name = await screen.findByRole('link', { name: 'Spritey' });
    const unit = name.parentElement!;
    expect(unit).toHaveClass('kb-who');
    expect(unit.querySelector('.kb-mini')).not.toBeNull();
  });
});

describe('the index rows\' units and last post (list-rows plan, Task 1)', () => {
  const lastCell = async (threads: number) => {
    renderInWorld(<LoadedIndex />, {
      seed: (f) => {
        const spritey = f.seed.character(f.seed.account('other'), 'Spritey', 'face', { at: T0 });
        for (let i = 0; i < threads; i++) f.seed.thread('general', spritey, i === threads - 1 ? 'The Title Of It' : `Earlier ${i}`, 'x', { at: T0 + i * 1000 });
        f.signInAs(f.seed.account('me'));
      },
    });
    const row = (await screen.findByRole('link', { name: 'General' })).closest('tr')!;
    return row;
  };

  test('the thread count\'s unit is singular at one and plural otherwise', async () => {
    const one = await lastCell(1);
    expect(one.querySelector('.kb-board-threads')!.textContent).toBe('1 thread');
    document.body.innerHTML = '';
    const three = await lastCell(3);
    expect(three.querySelector('.kb-board-threads')!.textContent).toBe('3 threads');
  });

  test('the last post reads "last: ", the title, then the unit: "· ", the name, ", " and the date', async () => {
    const row = await lastCell(1);
    const cell = row.querySelector('.kb-board-last')!;
    const title = cell.querySelector('.kb-board-last-title')!;
    /* The mini avatar's initial (aria-hidden) sits before the name. */
    expect(cell.textContent!.startsWith(`last: ${title.textContent} · `)).toBe(true);
    /* The "·" leads the by-unit, so it moves with the unit and no line ends on it. */
    const by = cell.querySelector('.kb-board-last-by')!;
    const whoItem = by.querySelector(':scope > .kb-board-last-who')!;
    expect(whoItem.firstElementChild!.className).toBe('kb-board-sep');
    expect(whoItem.firstElementChild!.textContent).toBe('· ');
    expect(cell.querySelectorAll('.kb-board-sep')).toHaveLength(2);
    expect(title.nextElementSibling!.tagName).toBe('BR');
    /* The date's form (absolute or "N days ago") follows the clock, so only the name and the comma are pinned. */
    expect(cell.textContent!).toMatch(/ · S?Spritey, \S/u);
  });

  test('the title and the date both link to the thread\'s last post, not to its first page', async () => {
    const fake = buildWorld();
    const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face', { at: T0 });
    const { thread } = fake.seed.thread('general', spritey, 'The Title Of It', 'x', { at: T0 });
    fake.signInAs(fake.seed.account('me'));
    renderIn(fake, <LoadedIndex />, { path: '/' });
    expect(await screen.findByRole('link', { name: 'The Title Of It' })).toHaveAttribute('href', `/t/${thread}?page=last`);
    expect(screen.getByRole('link', { name: /latest post in General/u })).toHaveAttribute('href', `/t/${thread}?page=last`);
  });

  test('the name and the time are one .kb-board-last-by, and the title\'s link is not inside it', async () => {
    const row = await lastCell(1);
    const by = row.querySelector('.kb-board-last-by')!;
    expect(by.querySelector('.kb-who')).not.toBeNull();
    expect(within(by as HTMLElement).getByRole('link', { name: /latest post in General/u })).toBeInTheDocument();
    expect(by.querySelector('.kb-board-last-title')).toBeNull();
    expect(by.contains(row.querySelector('.kb-board-last-title'))).toBe(false);
  });

  test('the unit is two items: .kb-board-last-who holds the "· " and the name\'s link, .kb-board-last-when the comma and the date\'s link', async () => {
    const row = await lastCell(1);
    const by = row.querySelector('.kb-board-last-by')!;
    const whos = by.querySelectorAll('.kb-board-last-who');
    const whens = by.querySelectorAll('.kb-board-last-when');
    expect(whos).toHaveLength(1);
    expect(whens).toHaveLength(1);
    expect(whos[0]!.parentElement).toBe(by);
    expect(whens[0]!.parentElement).toBe(by);
    expect(whos[0]!.firstElementChild!.textContent).toBe('· ');
    expect(whos[0]!.querySelector('.kb-who a')).not.toBeNull();
    expect(whos[0]!.querySelector('.kb-board-last-when')).toBeNull();
    const sep = whens[0]!.querySelector('.kb-board-sep')!;
    expect(sep.textContent).toBe(', ');
    expect(sep.getAttribute('aria-hidden')).toBe('true');
    expect(whens[0]!.querySelector('a')!.textContent).toMatch(/latest post in General/u);
    expect(whens[0]!.querySelector('.kb-who')).toBeNull();
  });

  test('a board whose last post has no thread: no "·", the name alone in the first item, and the date\'s span inside the second', async () => {
    const fake = buildWorld();
    const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face', { at: T0 });
    fake.seed.thread('general', spritey, 'One', 'x', { at: T0 });
    fake.signInAs(fake.seed.account('me'));
    const boot = await fake.boot();
    const doc = await fake.indexPage();
    const bare = { ...doc, boards: doc.boards.map((b) => (b.lastAt === null ? b : { ...b, lastThread: null, lastTitle: null })) };
    renderIn(fake, <IndexScreen doc={bare} />, { boot });
    const row = screen.getByRole('link', { name: 'General' }).closest('tr')!;
    const by = row.querySelector('.kb-board-last-by')!;
    const who = by.querySelector('.kb-board-last-who')!;
    expect(who.querySelector('.kb-board-sep')).toBeNull();
    expect(who.firstElementChild).toBe(by.querySelector('.kb-who'));
    const when = by.querySelector('.kb-board-last-when')!;
    expect(when.querySelector('a')).toBeNull();
    expect(when.querySelector(':scope > span.kb-muted')).not.toBeNull();
    expect(when.querySelector('.kb-board-sep')!.textContent).toBe(', ');
  });

  test('a board with no posts reads "last: None yet"', async () => {
    renderInWorld(<LoadedIndex />, { seed: (f) => { f.signInAs(f.seed.account('me')); } });
    const row = (await screen.findByRole('link', { name: 'General' })).closest('tr')!;
    expect(row.querySelector('.kb-board-last')!.textContent).toBe('last: None yet');
  });

  /* Live (docs/plans/2026-11-25-live-lists-and-self-plan.md, Task 5): a board's summary arrives as its threads are posted to. */
  describe('live', () => {
    test('a summary for a listed board updates its count and Last post in place', async () => {
      const { seeded: w, fake } = renderInWorld(<LoadedIndex />, {
        seed: (f) => {
          const me = f.seed.account('me');
          const spritey = f.seed.character(f.seed.account('other'), 'Spritey', 'face', { at: T0 });
          f.seed.thread('general', spritey, 'One', 'x', { at: T0 });
          const mine = f.seed.character(me, 'Mine', 'face', { at: T0 });
          f.signInAs(me);
          return { mine };
        },
      });
      const row = (await screen.findByRole('link', { name: 'General' })).closest('tr')!;
      expect(row).toHaveTextContent('One');
      expect(within(row).getByText('1', { selector: '.kb-num' })).toBeInTheDocument();
      /* findBy resolves outside act, before the screen's passive effects (the subscription) have run; flush them, so the summary has a listener to reach. */
      await act(async () => {});
      await act(async () => { await fake.startThread('general', w.mine, 'Fresh', 'y'); });
      const after = (await screen.findByRole('link', { name: 'General' })).closest('tr')!;
      expect(await within(after).findByText('2', { selector: '.kb-num' })).toBeInTheDocument();
      expect(after).toHaveTextContent('Fresh');
    });

    test('a summary for a board not on the page reads the index again', async () => {
      /* The router's own table, as the app has it, so the re-read is the router's: the shown page read again in place. */
      const fake = buildWorld();
      const me = fake.seed.account('me');
      const mine = fake.seed.character(me, 'Mine', 'face', { at: T0 });
      fake.signInAs(me);
      const env: LoadEnv = { api: fake, signedIn: () => true, postsPerPage: () => 20, effects: [] };
      /* The test waits on what the screen does, never on a clock (#1368): its subscription, and the router's second read of the index. */
      let reads = 0;
      let reread: () => void = () => {};
      const readAgain = new Promise<void>((r) => { reread = r; });
      const routes: readonly Route[] = [{ path: '/', load: async () => { const doc = await loadIndex(env); if (++reads === 2) reread(); return doc; }, render: (_, doc) => <IndexScreen doc={doc as ScreenDoc<IndexPage>} /> }];
      let heard: () => void = () => {};
      const subscribed = new Promise<void>((r) => { heard = r; });
      const subscribe = fake.subscribeIndex.bind(fake);
      fake.subscribeIndex = (l) => { heard(); return subscribe(l); };
      renderIn(fake, <Routes routes={routes} />);
      await screen.findByRole('link', { name: 'General' });
      expect(screen.queryByRole('link', { name: 'Third' })).toBeNull();
      /* findBy resolves on the frame that drew the page, and the subscription is a passive effect, which runs a task later when React's scheduler
         yields (on a loaded machine): a summary sent before it had no listener and was lost. */
      await act(async () => { await subscribed; });
      await act(async () => {
        fake.seed.board('third', 'Third');
        await fake.startThread('third', mine, 'Hello', 'z');
        await readAgain;
        /* The router lands the read in the microtasks after it; one turn of the task queue lets them run inside act. */
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(reads).toBe(2);
      expect(screen.getByRole('link', { name: 'Third' })).toBeInTheDocument();
    });

    test('a Last-post character the page does not know is read once, however many posts it makes, and its name shown', async () => {
      const { seeded: w, fake } = renderInWorld(<LoadedIndex />, {
        seed: (f) => { const me = f.seed.account('me'); const mine = f.seed.character(me, 'Newcomer', 'face', { at: T0 }); f.signInAs(me); return { mine }; },
      });
      await screen.findByRole('link', { name: 'General' });
      await act(async () => {});
      const reads: string[][] = [];
      const real = fake.characters.bind(fake);
      /* The read is held until both posts have been heard, so the second summary arrives while the first read is in flight. */
      let release: () => void = () => {};
      const gate = new Promise<void>((r) => { release = r; });
      fake.characters = async (ids: readonly string[]) => { reads.push([...ids]); await gate; return real(ids); };
      await act(async () => {
        await fake.startThread('general', w.mine, 'Late', 'x');
        await fake.startThread('general', w.mine, 'Later', 'x');
      });
      release();
      const row = (await screen.findByRole('link', { name: 'General' })).closest('tr')!;
      expect(await within(row).findByText('Newcomer')).toBeInTheDocument();
      expect(reads).toHaveLength(1);
    });

    /* The listener the screen subscribes with, taken from the fake, so a test can send summaries by hand. */
    const tapIndex = (fake: ReturnType<typeof buildWorld>) => {
      const taps: { listener: IndexListener; count: number } = { listener: {}, count: 0 };
      const real = fake.subscribeIndex.bind(fake);
      fake.subscribeIndex = (l) => { taps.listener = l; taps.count++; return real(l); };
      return taps;
    };
    const summary = (b: BoardSummary, over: Partial<BoardSummary>): BoardSummary => ({ ...b, ...over });

    test('a new document starts from itself: no render over it shows the last document\'s live summary', async () => {
      const fake = buildWorld();
      const me = fake.seed.account('me');
      const spritey = fake.seed.character(me, 'Spritey', 'face', { at: T0 });
      fake.seed.thread('general', spritey, 'One', 'x', { at: T0 });
      fake.signInAs(me);
      const boot = await fake.boot();
      const doc = await fake.indexPage();
      const next: IndexPage = { ...doc, boards: doc.boards.map((b) => (b.lastAt === null ? b : { ...b, threadCount: 7 })) };
      const taps = tapIndex(fake);
      /* The profiler reports each commit as it lands, before any passive effect could have cleaned it up. */
      const frames: string[] = [];
      let swap: () => void = () => {};
      const Host = () => {
        const [d, setD] = useState<IndexPage>(doc);
        swap = () => setD(next);
        return <Profiler id="index" onRender={() => { frames.push(document.querySelector('.kb-board-threads')?.textContent ?? ''); }}><IndexScreen doc={d} /></Profiler>;
      };
      renderIn(fake, <Host />, { boot });
      await act(async () => {});
      const general = doc.boards.find((b) => b.lastAt !== null)!;
      await act(async () => { taps.listener.onBoard!(summary(general, { threadCount: 2, lastAt: new Date(Date.parse(general.lastAt!) + 1000).toISOString() })); });
      expect(frames.at(-1)).toBe('2 threads');
      frames.length = 0;
      await act(async () => { swap(); });
      expect(frames).not.toContain('2 threads');
      expect(frames.at(-1)).toBe('7 threads');
    });

    test('the latest summary to arrive wins, even where its Last post goes back (a reversal) or to none (the board emptied)', async () => {
      const fake = buildWorld();
      const me = fake.seed.account('me');
      const spritey = fake.seed.character(me, 'Spritey', 'face', { at: T0 });
      fake.seed.thread('general', spritey, 'One', 'x', { at: T0 });
      fake.signInAs(me);
      const boot = await fake.boot();
      const doc = await fake.indexPage();
      const taps = tapIndex(fake);
      renderIn(fake, <IndexScreen doc={doc} />, { boot });
      await act(async () => {});
      const general = doc.boards.find((b) => b.lastAt !== null)!;
      const at = (ms: number) => new Date(Date.parse(general.lastAt!) + ms).toISOString();
      await act(async () => { taps.listener.onBoard!(summary(general, { threadCount: 5, lastAt: at(2000), lastTitle: 'Newer' })); });
      let row = screen.getByRole('link', { name: 'General' }).closest('tr')!;
      expect(row).toHaveTextContent('Newer');
      /* The last post was reversed: the summary sent later has the earlier Last post. */
      await act(async () => { taps.listener.onBoard!(summary(general, { threadCount: 3, lastAt: at(-1000), lastTitle: 'Earlier' })); });
      row = screen.getByRole('link', { name: 'General' }).closest('tr')!;
      expect(row).toHaveTextContent('3 threads');
      expect(row).toHaveTextContent('Earlier');
      /* The board was emptied. */
      await act(async () => { taps.listener.onBoard!(summary(general, { threadCount: 0, lastAt: null, lastTitle: null, lastThread: null, lastCharacter: null })); });
      row = screen.getByRole('link', { name: 'General' }).closest('tr')!;
      expect(row).toHaveTextContent('0 threads');
      expect(row).toHaveTextContent('None yet');
    });

    test('a summary for an unlisted board heard while a re-read is in flight is not lost: the index is read again', async () => {
      const fake = buildWorld();
      fake.signInAs(fake.seed.account('me'));
      let loads = 0;
      let gate: Promise<void> = Promise.resolve();
      let release: () => void = () => {};
      const env: LoadEnv = { api: fake, signedIn: () => true, postsPerPage: () => 20, effects: [] };
      const routes: readonly Route[] = [{ path: '/', load: async () => { loads++; const read = await loadIndex(env); await gate; return read; }, render: (_, doc) => <IndexScreen doc={doc as ScreenDoc<IndexPage>} /> }];
      const taps = tapIndex(fake);
      renderIn(fake, <Routes routes={routes} />);
      await screen.findByRole('link', { name: 'General' });
      await act(async () => {});
      const general = (await fake.indexPage()).boards[0]!;
      gate = new Promise<void>((r) => { release = r; });
      await act(async () => {
        taps.listener.onBoard!(summary(general, { id: 'x-1', slug: 'x1' }));
        await new Promise((r) => setTimeout(r, 120));
      });
      expect(loads).toBe(2);
      /* X arrives while the re-read is held, then the re-read lands with a document that predates X. */
      fake.seed.board('xray', 'Xray');
      gate = Promise.resolve();
      /* Released at once, so the stale document lands while X's own timer is still waiting. */
      await act(async () => { taps.listener.onBoard!(summary(general, { id: 'x-2', slug: 'xray' })); release(); await new Promise((r) => setTimeout(r, 5)); });
      await act(async () => { await new Promise((r) => setTimeout(r, 250)); });
      expect(loads).toBe(3);
      expect(await screen.findByRole('link', { name: 'Xray' })).toBeInTheDocument();
      /* x-1 never appears: it was let go after one re-read, so the reads stop. */
      await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
      expect(loads).toBe(3);
    });

    test('the subscription is made once; a retry that is new on every render does not rebuild it', async () => {
      routerFlags.freshRetry = true;
      const fake = buildWorld();
      fake.signInAs(fake.seed.account('me'));
      const env: LoadEnv = { api: fake, signedIn: () => true, postsPerPage: () => 20, effects: [] };
      const routes: readonly Route[] = [{ path: '/', load: () => loadIndex(env), render: (_, doc) => <IndexScreen doc={doc as ScreenDoc<IndexPage>} /> }];
      const taps = tapIndex(fake);
      let bump: () => void = () => {};
      const Host = () => {
        const [, set] = useState(0);
        bump = () => set((n) => n + 1);
        return <Routes routes={routes} />;
      };
      renderIn(fake, <Host />);
      await screen.findByRole('link', { name: 'General' });
      await act(async () => {});
      await act(async () => { bump(); });
      await act(async () => { bump(); });
      expect(taps.count).toBe(1);
    });

    test('a burst of summaries for boards not on the page reads the index once', async () => {
      const fake = buildWorld();
      const me = fake.seed.account('me');
      fake.signInAs(me);
      let loads = 0;
      const env: LoadEnv = { api: fake, signedIn: () => true, postsPerPage: () => 20, effects: [] };
      const routes: readonly Route[] = [{ path: '/', load: () => { loads++; return loadIndex(env); }, render: (_, doc) => <IndexScreen doc={doc as ScreenDoc<IndexPage>} /> }];
      const taps = tapIndex(fake);
      renderIn(fake, <Routes routes={routes} />);
      await screen.findByRole('link', { name: 'General' });
      await act(async () => {});
      expect(loads).toBe(1);
      const general = (await fake.indexPage()).boards[0]!;
      await act(async () => {
        taps.listener.onBoard!(summary(general, { id: 'nowhere-1', slug: 'n1' }));
        taps.listener.onBoard!(summary(general, { id: 'nowhere-2', slug: 'n2' }));
      });
      await waitFor(() => expect(loads).toBe(2));
      await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
      expect(loads).toBe(2);
    });
  });
});
