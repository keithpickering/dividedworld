import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import { seedMoves } from '../board/move-world.ts';
import { MOVES_LOG_PAGE } from '../data/api.ts';
import { pageOf, threadHref } from '../thread/pages.ts';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { axeViolations, describeViolations } from '../a11y.ts';
import { ProfileScreen } from './Profile.tsx';
import { LoadedProfile } from '../loaded.tsx';

beforeEach(() => localStorage.clear());

function open(who: 'director' | 'bot' | 'spritey', build?: (fake: ReturnType<typeof buildWorld>, w: ReturnType<typeof seedMoves>) => void) {
  const fake = buildWorld();
  const w = seedMoves(fake, testInstance);
  build?.(fake, w);
  const id = { director: w.director, bot: w.bot, spritey: w.spritey }[who];
  renderIn(fake, <LoadedProfile id={id} />, { path: `/c/${id}` });
  return { fake, w };
}

const careerCell = async () => (await screen.findByRole('rowheader', { name: 'Career' })).closest('tr')!;
const log = () => screen.findByRole('table', { name: 'Moderation log' });
const rows = async () => within(await log()).getAllByRole('row').filter((r) => r.parentElement?.tagName === 'TBODY');

describe('a staff profile\'s pronouns', () => {
  test('shows a persona\'s set in a Pronouns row under the title, the default for one with none, and a custom persona\'s own', async () => {
    const { fake } = open('director');
    expect(await screen.findByText('she/her')).toHaveClass('kb-profile-pronouns', 'kb-muted');
    expect(screen.getByRole('rowheader', { name: 'Pronouns' }).closest('tr')).toHaveTextContent('she/her');
    cleanup();
    const sage = fake.seed.staff('sage', 'Sage', 'mod', { pronouns: PRONOUN_PRESETS.they });
    renderIn(fake, <LoadedProfile id={sage} />, { path: `/c/${sage}` });
    expect(await screen.findByText('they/them')).toHaveClass('kb-profile-pronouns', 'kb-muted');
  });
});

describe('a staff profile\'s last active', () => {
  test('is a row after Joined, as the board writes a time, and absent where it has done nothing', async () => {
    const { fake, w } = open('director');
    await screen.findByRole('rowheader', { name: 'Joined' });
    expect(screen.queryByRole('rowheader', { name: 'Last active' })).toBeNull();
    cleanup();
    const { thread } = fake.seed.thread('general', w.spritey, 'Pipes', 'first');
    fake.seed.staffPost(w.bot, thread, 'Order.', { at: fake.clock.now() - 3 * 3_600_000 });
    renderIn(fake, <LoadedProfile id={w.bot} />, { path: `/c/${w.bot}` });
    await screen.findByRole('rowheader', { name: 'Joined' });
    const labels = screen.getAllByRole('rowheader').map((h) => h.textContent);
    expect(labels[labels.indexOf('Joined') + 1]).toBe('Last active');
    const row = screen.getByRole('rowheader', { name: 'Last active' }).closest('tr');
    expect(row).toHaveTextContent(/3 hr ago$/u);
    expect(row).toHaveAttribute('data-kb-fact', 'last-active');
  });
});

describe('a Boss\'s profile', () => {
  test('is the ordinary profile with an admin\'s fields: name, an Administrator bar, its title and the table the Boss wrote about itself', async () => {
    const { w } = open('director');
    expect(await screen.findByRole('heading', { level: 1, name: 'The Director' })).toBeInTheDocument();
    const card = await screen.findByRole('table', { name: 'About The Director' });
    await waitFor(() => expect(card).toHaveTextContent('Disappointed but Hopeful'));
    expect(within(card).getByText('Administrator')).toBeInTheDocument();
    expect(within(card).getByText('Test Cores')).toBeInTheDocument();
    const row = (name: string) => within(card).getByRole('rowheader', { name }).closest('tr')!;
    expect(row('Title')).toHaveTextContent('Head of Board Operations (Toast Division)');
    expect(row('Interests')).toHaveTextContent('toast, artisanal breads, the 1998 film Small Soldiers (since Tuesday)');
    expect(within(row('Favorite Members')).getByRole('link', { name: 'Spritey' })).toHaveAttribute('href', `/c/${w.spritey}`);
    expect(within(row('Favorite Members')).getByRole('link', { name: 'Pipewrench' })).toHaveAttribute('href', `/c/${w.pipewrench}`);
    expect(row('Current Mood')).toHaveTextContent('Disappointed but Hopeful');
    expect(row('Posts')).toHaveTextContent(/^Posts0/u);
    expect(row('Joined')).toHaveTextContent(/^Joined[A-Z][a-z]{2} \d{4}$/u);
    expect(card).toHaveTextContent('A forum is like a loaf of bread. Somebody has to slice it.');
    expect(card).toHaveTextContent('what she says about herself, in character, and she may bluff');
  });

  test('is one table under an About band: the group, the office badge, title, pronouns, interests, favorite members, mood, career, posts, threads started and joined each a label row, the signature and the plain note closing it', async () => {
    open('director');
    const card = await screen.findByRole('table', { name: 'About The Director' });
    await waitFor(() => expect(card).toHaveTextContent('No office held yet.'));
    await waitFor(() => expect(card).toHaveTextContent('Joined'));
    expect(within(card).getByRole('columnheader', { name: 'About The Director' })).toBeInTheDocument();
    expect(card.querySelector('caption')).toBeNull();
    expect(within(card).getAllByRole('rowheader').map((h) => h.textContent)).toEqual(['Staff', 'Title', 'Group', 'Pronouns', 'Interests', 'Favorite Members', 'Current Mood', 'Career', 'Posts', 'Threads started', 'Joined']);
    expect(card.querySelector('td.kb-about-avatar')).toHaveAttribute('role', 'presentation');
    const rows = within(card).getAllByRole('row');
    const last = rows[rows.length - 1]!;
    expect(last).toHaveTextContent('A forum is like a loaf of bread.');
    expect(last).toHaveTextContent('The moderation log is a plain record.');
    expect(card.querySelectorAll('tr:not([role="row"]), th:not([role="columnheader"]):not([role="rowheader"])')).toHaveLength(0);
  });

  test('its moderation log is one full-width table under the card, headed When, What she did, How it ended, with its own band', async () => {
    open('director');
    const card = await screen.findByRole('table', { name: 'About The Director' });
    const table = await log();
    expect(card.contains(table)).toBe(false);
    expect(table.contains(card)).toBe(false);
    expect(card.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['When', 'What she did', 'How it ended']);
    /* One name, once: the table is named by its own heading, and there is no region around it. */
    const h = within(table).getByRole('heading', { level: 2, name: 'Moderation log' });
    expect(table).toHaveAttribute('aria-labelledby', h.id);
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.getAllByText(/Moderation log/u)).toHaveLength(1);
    expect(screen.getAllByRole('table')).toHaveLength(2);
    /* The phone lays the table out in blocks, so its roles are named outright. */
    expect(table).toHaveAttribute('role', 'table');
    expect(table.querySelectorAll('thead[role="rowgroup"], tbody[role="rowgroup"]')).toHaveLength(2);
    expect(table.querySelectorAll('tr:not([role="row"]), th:not([role="columnheader"])')).toHaveLength(0);
    expect(table.querySelectorAll('tbody td:not([role="cell"])')).toHaveLength(0);
  });

  test('has no standing, no class and no season record', async () => {
    open('director');
    await screen.findByRole('heading', { level: 1, name: 'The Director' });
    await log();
    expect(screen.queryByText(/Aura this season/u)).toBeNull();
    expect(screen.queryByText(/Place \d/u)).toBeNull();
    expect(screen.queryByText(/Nothing has settled/u)).toBeNull();
    expect(screen.queryByText(/Revealed:/u)).toBeNull();
    expect(screen.queryByRole('img', { name: /^Rank / })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Public record' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'season standings' })).toBeNull();
  });

  test('shows its moderation log beside it: each move\'s date, what was done with links to the boards, and how it ended, newest first', async () => {
    const { w } = open('director');
    await waitFor(async () => expect(await rows()).toHaveLength(4));
    const [inForce, met, expired, reversed] = await rows();
    expect(inForce).toHaveTextContent('Renamed General to Pointless Toast Palace');
    expect(within(inForce!).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([`/b/${w.general}`, `/b/${w.general}`]);
    expect(within(inForce!).getAllByRole('cell').at(-1)).toHaveTextContent('in force');
    expect(met).toHaveTextContent('Renamed Off Topic to Lawn Bowling Lounge');
    expect(within(met!).getAllByRole('cell').at(-1)).toHaveTextContent('undone: 12 posted');
    expect(expired).toHaveTextContent('Renamed General to Pirate Puns Palace');
    expect(within(expired!).getAllByRole('cell').at(-1)).toHaveTextContent(/^ran out Oct \d+$/u);
    expect(reversed).toHaveTextContent('Renamed Off Topic to Small Soldiers Situation Room');
    expect(within(reversed!).getAllByRole('cell').at(-1)).toHaveTextContent('reversed by an admin');
    expect(within(inForce!).getAllByRole('cell')[0]).toHaveTextContent(/^[A-Z][a-z]{2} \d{1,2}$/u);
    expect(screen.getByText(/Every move this staff member has made, newest first\./u)).toBeInTheDocument();
  });

  test('pages its log by keyset: Older shows the next page after the last row, and goes when nothing older is left', async () => {
    const { fake, w } = open('director', (f, world) => {
      for (let i = 0; i < 20; i++) f.seed.move('director', { board: world.second, name: `Old Hall ${String(i).padStart(2, '0')}`, at: f.clock.now() - (30 + i) * 86_400_000, expiresAt: f.clock.now() - 20 * 86_400_000 });
    });
    await waitFor(async () => expect(await rows()).toHaveLength(MOVES_LOG_PAGE));
    const older = screen.getByRole('button', { name: /^Older/u });
    await userEvent.click(older);
    await waitFor(async () => expect(await rows()).toHaveLength(24));
    expect((await rows()).at(-1)).toHaveTextContent('Old Hall 19');
    expect(screen.queryByRole('button', { name: /^Older/u })).toBeNull();
    expect(fake).toBeTruthy();
  });
});

describe('a staff profile\'s career', () => {
  const led = (season: number, from: string, until: string | null, how: string) => ({ season, since: from, until, how });
  test('lists the seasons it led and the offices it held, newest first, in plain words', async () => {
    open('director', (f) => f.seed.career('director', {
      led: [led(2, '2026-02-01T00:00:00+00:00', '2026-03-29T00:00:00+00:00', 'rotation'), led(5, '2026-06-07T00:00:00+00:00', null, 'nomination')],
      offices: [{ office: 'mod', since: '2026-03-29T00:00:00+00:00', until: '2026-06-07T00:00:00+00:00', cause: 'handover' }],
    }));
    const career = await careerCell();
    await waitFor(() => expect(within(career).getAllByRole('listitem')).toHaveLength(3));
    const items = await within(career).findAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Boss in Season 5, from 2026-06-07 until now, named by the previous Boss.');
    expect(items[1]).toHaveTextContent('Mod Bot from 2026-03-29 to 2026-06-07, at a handover.');
    expect(items[2]).toHaveTextContent('Boss in Season 2, from 2026-02-01 to 2026-03-29 (8 weeks), by rotation.');
  });
  test('says plainly that a persona that never served has no career, and keeps another persona\'s seasons out of it', async () => {
    open('bot', (f) => f.seed.career('director', { led: [led(1, '2026-01-01T00:00:00+00:00', null, 'seed')], offices: [] }));
    const career = await careerCell();
    await waitFor(() => expect(career).toHaveTextContent('No office held yet.'));
    expect(career).not.toHaveTextContent('Season 1');
    expect(within(career).queryAllByRole('listitem')).toHaveLength(0);
  });
});

describe('a Boss who has made no move', () => {
  test('says so in the Boss\'s own set: "They have not made a move", with the profile\'s lines in the same words', async () => {
    const fake = buildWorld();
    fake.signInAs(fake.seed.account('x'));
    const quiet = fake.seed.staff('quiet', 'Quiet Boss', 'boss', { pronouns: PRONOUN_PRESETS.they });
    renderIn(fake, <LoadedProfile id={quiet} />, { path: `/c/${quiet}` });
    expect(await screen.findByText('Nothing here yet. They have not made a move.')).toBeInTheDocument();
    expect(screen.getByText(/what they say about themself, in character, and they may bluff/u)).toBeInTheDocument();
  });
});

describe('a Mod Bot\'s profile', () => {
  test('is the same screen with a Moderator bar and its own title, and says plainly that its log is empty until it has made a visit', async () => {
    open('bot');
    expect(await screen.findByRole('heading', { level: 1, name: 'Hall Monitor' })).toBeInTheDocument();
    const card = await screen.findByRole('table', { name: 'About Hall Monitor' });
    expect(within(card).getByText('Moderator')).toBeInTheDocument();
    expect(within(card).getByText('Test Cores')).toBeInTheDocument();
    expect(within(card).queryByText('Administrator')).toBeNull();
    expect(card).toHaveTextContent('Keeper of the Hall');
    expect(await screen.findByText(/Nothing here yet\. A Mod Bot's log lists their visits, the reports they judged and the appeals they heard, once they have any\./u)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Moderation log' })).toBeNull();
  });
});

describe('a Mod Bot\'s threads started', () => {
  test('stand directly after Posts, with the number', async () => {
    open('bot');
    const card = await screen.findByRole('table', { name: 'About Hall Monitor' });
    await waitFor(() => expect(within(card).queryByRole('rowheader', { name: 'Posts' })).not.toBeNull());
    const labels = within(card).getAllByRole('rowheader').map((h) => h.textContent);
    expect(labels[labels.indexOf('Posts') + 1]).toBe('Threads started');
    expect(within(card).getByRole('rowheader', { name: 'Threads started' }).closest('tr')!.querySelector('td:not(.kb-about-avatar)')).toHaveTextContent(/^0$/u);
  });
});

describe('a staff profile\'s bars', () => {
  test('the Staff row is the office bar, in the instance\'s color, and the Group row\'s bar takes its art by key', async () => {
    const fake = buildWorld();
    const w = seedMoves(fake, testInstance);
    renderIn(fake, <LoadedProfile id={w.director} />, { path: `/c/${w.director}`, bars: { offices: { boss: '#b3261e' }, art: { staff: 'https://example.com/c.png' } } });
    const card = await screen.findByRole('table', { name: 'About The Director' });
    const staff = within(card).getByRole('rowheader', { name: 'Staff' }).closest('tr')!.querySelector<HTMLElement>('.kb-group-bar')!;
    expect(staff).toHaveTextContent('Administrator');
    expect(staff.style.getPropertyValue('--kb-group-color')).toBe('#b3261e');
    expect(within(card).getByRole('rowheader', { name: 'Group' }).closest('tr')!.querySelector('.kb-group-bar')).toHaveAttribute('data-kb-face', 'art');
    const bad = await axeViolations(document.body);
    expect(bad, describeViolations(bad)).toEqual([]);
  });

  test('a group\'s smooth picture by key marks the Group row\'s bar smooth; with only art it has neither; axe finds nothing in any style', async () => {
    const fake = buildWorld();
    const w = seedMoves(fake, testInstance);
    renderIn(fake, <LoadedProfile id={w.director} />, { path: `/c/${w.director}`, bars: { art: { staff: 'https://example.com/c.png' }, smooth: { staff: 'https://example.com/c.svg' } } });
    const card = await screen.findByRole('table', { name: 'About The Director' });
    const bar = within(card).getByRole('rowheader', { name: 'Group' }).closest('tr')!.querySelector<HTMLElement>('.kb-group-bar')!;
    expect(bar).toHaveAttribute('data-kb-smooth');
    expect(bar.style.getPropertyValue('--kb-bar-smooth')).toContain('https://example.com/c.svg');
    for (const style of [undefined, 'flat', 'pixel']) {
      if (style) document.documentElement.setAttribute('data-kb-bars', style);
      try {
        const bad = await axeViolations(document.body);
        expect(bad, `${style}: ${describeViolations(bad)}`).toEqual([]);
      } finally { document.documentElement.removeAttribute('data-kb-bars'); }
    }
  });

  test('a group with only a smooth picture, and no art, is drawn smooth on the staff profile', async () => {
    const fake = buildWorld();
    const w = seedMoves(fake, testInstance);
    renderIn(fake, <LoadedProfile id={w.director} />, { path: `/c/${w.director}`, bars: { smooth: { staff: 'https://example.com/c.svg' } } });
    const card = await screen.findByRole('table', { name: 'About The Director' });
    const bar = within(card).getByRole('rowheader', { name: 'Group' }).closest('tr')!.querySelector<HTMLElement>('.kb-group-bar')!;
    expect(bar).toHaveAttribute('data-kb-smooth');
    expect(bar.style.getPropertyValue('--kb-bar-smooth')).toContain('https://example.com/c.svg');
    expect(bar.style.getPropertyValue('--kb-bar-art')).toBe('');
  });

  test('a group with only art has neither data-kb-smooth nor --kb-bar-smooth on the staff profile', async () => {
    const fake = buildWorld();
    const w = seedMoves(fake, testInstance);
    renderIn(fake, <LoadedProfile id={w.director} />, { path: `/c/${w.director}`, bars: { art: { staff: 'https://example.com/c.png' } } });
    const card = await screen.findByRole('table', { name: 'About The Director' });
    const bar = within(card).getByRole('rowheader', { name: 'Group' }).closest('tr')!.querySelector<HTMLElement>('.kb-group-bar')!;
    expect(bar).not.toHaveAttribute('data-kb-smooth');
    expect(bar.style.getPropertyValue('--kb-bar-smooth')).toBe('');
    expect(bar).toHaveAttribute('data-kb-face', 'art');
  });

  test('a persona with no office title has no Staff row', async () => {
    const fake = buildWorld();
    fake.signInAs(fake.seed.account('reader'));
    const id = fake.seed.staff('p-benched', 'Backup Persona', 'benched', { title: 'Understudy', at: fake.clock.now() - 86_400_000 });
    renderIn(fake, <LoadedProfile id={id} />, { path: `/c/${id}` });
    const card = await screen.findByRole('table', { name: 'About Backup Persona' });
    expect(within(card).queryByRole('rowheader', { name: 'Staff' })).toBeNull();
    expect(card.querySelector('[data-kb-office]')).toBeNull();
  });
});

describe('a staff profile\'s Group row', () => {
  test('is keyed "group" in the table, with no instance bars at all', async () => {
    open('director');
    const card = await screen.findByRole('table', { name: 'About The Director' });
    const row = card.querySelector('tr[data-kb-fact="group"]')!;
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByRole('rowheader', { name: 'Group' })).toBeInTheDocument();
    expect(row.querySelector('.kb-group-bar')).not.toBeNull();
  });

  test('a persona with no group has no Group row and no stray row in its place', async () => {
    const fake = buildWorld();
    fake.signInAs(fake.seed.account('reader'));
    const id = fake.seed.staff('p-nogroup', 'Groupless', 'mod', { title: 'Floater', at: fake.clock.now() - 86_400_000 });
    renderIn(fake, <LoadedProfile id={id} />, { path: `/c/${id}`, settings: { groups: [] } });
    const card = await screen.findByRole('table', { name: 'About Groupless' });
    await waitFor(() => expect(card).toHaveTextContent('Joined'));
    expect(card.querySelector('tr[data-kb-fact="group"]')).toBeNull();
    expect(within(card).queryByRole('rowheader', { name: 'Group' })).toBeNull();
    expect(card).not.toHaveTextContent('Stryker');
    const factRows = [...card.querySelectorAll('tr')].filter((r) => r.querySelector('th.kb-about-label'));
    for (const r of factRows) {
      expect(r.getAttribute('data-kb-fact')).toBeTruthy();
      expect(r.querySelector('th.kb-about-label')!.textContent).not.toBe('');
    }
  });
});

describe('a member or benched persona\'s profile', () => {
  test.each(['member', 'benched'] as const)('a %s shows the group chip and no office title', async (office) => {
    const fake = buildWorld();
    fake.signInAs(fake.seed.account('reader'));
    const id = fake.seed.staff(`p-${office}`, 'Backup Persona', office, { title: 'Understudy', at: fake.clock.now() - 86_400_000 });
    renderIn(fake, <LoadedProfile id={id} />, { path: `/c/${id}` });
    await screen.findByRole('heading', { level: 1, name: 'Backup Persona' });
    const card = await screen.findByRole('table', { name: 'About Backup Persona' });
    expect(within(card).getByText('Test Cores')).toBeInTheDocument();
    expect(within(card).queryByText('Administrator')).toBeNull();
    expect(within(card).queryByText('Moderator')).toBeNull();
  });
});

describe('the career\'s loading and failure', () => {
  test('a failed load is announced in an alert region', async () => {
    open('director', (f) => { f.staffCareer = () => Promise.reject(new Error('down')); });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Her career could not be loaded');
    expect(within(await careerCell()).getByRole('alert')).toBe(alert);
  });
  test('loading is announced in a status region, and goes when the career arrives', async () => {
    let arrive!: () => void;
    open('director', (f) => { f.staffCareer = () => new Promise((res) => { arrive = () => res({ led: [], offices: [] }); }); });
    const career = await careerCell();
    expect(within(career).getByRole('status')).toHaveTextContent('Reading the career');
    /* The region is drawn before its request is made (the executor below runs when the screen asks), so under load `arrive` is not set yet. */
    await waitFor(() => expect(arrive).toBeTypeOf('function'));
    arrive();
    await waitFor(() => expect(within(career).getByRole('status')).toBeEmptyDOMElement());
  });
});

describe('an ordinary character\'s profile', () => {
  test('has no badge and no moderation log', async () => {
    open('spritey');
    await screen.findByRole('heading', { level: 1, name: 'Spritey' });
    await waitFor(() => expect(screen.getByRole('table', { name: 'About Spritey' })).toHaveTextContent('Threads spun'));
    expect(screen.queryByText('Administrator')).toBeNull();
    expect(screen.queryByText('Moderator')).toBeNull();
    expect(screen.queryByText(/Moderation log/u)).toBeNull();
  });
});

describe('a Boss\'s log after a handover', () => {
  const DAY = 86_400_000;
  test('says who keeps a move it wrote, and that the others ended at the handover', async () => {
    open('director', (fake, world) => {
      fake.seed.staff('the-clerk', 'The Clerk', 'boss', { title: 'Keeper of Forms' });
      fake.seed.keepMove(world.inForce, 'the-clerk', { at: fake.clock.now() - 3_600_000 });
      const aside = fake.seed.move('director', { board: world.general, name: 'Set Aside Alley', at: fake.clock.now() - 2 * DAY });
      fake.seed.endMove(aside, { why: 'superseded', by: 'boss', at: fake.clock.now() - DAY });
      const forgotten = fake.seed.move('director', { board: world.second, name: 'Forgotten Fen Place', at: fake.clock.now() - 3 * DAY });
      fake.seed.endMove(forgotten, { why: 'superseded', by: 'inheritance', at: fake.clock.now() - 2 * DAY });
    });
    await waitFor(async () => expect(await rows()).toHaveLength(6));
    const all = await rows();
    const byName = (name: string) => all.find((r) => within(r).queryByText(new RegExp(name, 'u')) !== null || r.textContent?.includes(name))!;
    expect(within(byName('Pointless Toast Palace')).getAllByRole('cell').at(-1)).toHaveTextContent('in force, kept by The Clerk');
    expect(within(byName('Set Aside Alley')).getAllByRole('cell').at(-1)).toHaveTextContent('ended at the handover');
    expect(within(byName('Forgotten Fen Place')).getAllByRole('cell').at(-1)).toHaveTextContent('ended at the handover');
  });

  test('names a keeper who has not debuted in plain words to a non-admin, never its key', async () => {
    open('director', (fake, world) => {
      fake.seed.staff('the-waiting', 'Waiting Persona', 'member', { debuted: false });
      fake.seed.keepMove(world.inForce, 'the-waiting', { at: fake.clock.now() - 3_600_000 });
    });
    await waitFor(async () => expect(await rows()).toHaveLength(4));
    const text = (await log()).textContent ?? '';
    expect(text).toContain('kept by a Boss who has not been introduced');
    expect(text).not.toContain('the-waiting');
    expect(text).not.toContain('Waiting Persona');
  });

});


describe('a Mod Bot\'s moderation log lists its visits, the reports it judged and the appeals it heard (the Mod Bots design, section 9)', () => {
  function modWorld() {
    return open('bot', (fake, w) => {
      const bot = w.bot;
      const { seed } = fake;
      const poster = seed.character(seed.account('poster'), 'Poster', 'face');
      const { thread } = seed.thread('general', poster, 'A thread', 'post 1');
      const p = seed.post(thread, poster, 'post 2');
      const q = seed.post(thread, poster, 'post 3');
      const v1 = seed.visit(bot, p, { at: Date.now() - 3 * 86_400_000, endsInMs: 3_600_000, charges: [{ cause: 'patrol' }] });
      seed.visitEnd(v1, { outcome: 'filed', line: 'Filed.', at: Date.now() - 3 * 86_400_000 + 3_600_000 });
      const inf = seed.infraction(v1, { points: 2, at: Date.now() - 3 * 86_400_000 + 3_600_000 });
      seed.visit(bot, q, { at: Date.now() - 1000, endsInMs: 3_600_000 });
      const reporter = seed.character(seed.account('reporter'), 'Reporter', 'heel');
      const r = seed.report(reporter, p, 'rude', { at: Date.now() - 2 * 86_400_000 });
      seed.verdict(r, bot, 'dismissed', { line: 'Hmph.', at: Date.now() - 2 * 86_400_000 + 1000 });
      const a = seed.appeal(poster, inf, 'Please.', { at: Date.now() - 86_400_000 });
      seed.ruling(a, bot, 'reduced', { line: 'Half.', at: Date.now() - 86_400_000 + 1000 });
    });
  }

  test('each row says what the Mod did, linked to the post, and how it ended, newest first', async () => {
    modWorld();
    await waitFor(async () => expect((await rows()).length).toBeGreaterThanOrEqual(4));
    const all = await rows();
    const text = all.map((r) => r.textContent!.replace(/\s+/gu, ' '));
    expect(text.map((t) => t.replace(/^[A-Z][a-z]{2} \d+/u, ''))).toEqual([
      'Visited post #3 (Rule 2: No double posting, minor)open',
      'Heard an appeal of warn points from post #2reduced Spin thread',
      'Judged a report of post #2dismissed Spin thread',
      'Visited post #2 (Rule 2: No double posting, minor), on patrolfiled',
    ]);

    const link = within(all.find((r) => /Judged a report/u.test(r.textContent!))!).getByRole('link', { name: 'post #2' });
    expect(link).toHaveAttribute('href', expect.stringMatching(/^\/t\/.+\?page=1#post-2$/u));
  });
});

describe('a staff member\'s moderation log lists the requests it ruled on (staff requests design, section 5)', () => {
  test('each says what was done in the glass\'s words, links its thread and post, and a request passed on says how it ended; it has no Spin thread', async () => {
    open('bot', (fake) => {
      const { seed } = fake;
      const poster = seed.character(seed.account('asker'), 'Asker', 'face');
      const { thread } = seed.thread('general', poster, 'Best Mario game', 'post 1');
      const day = 86_400_000;
      const granted = seed.post(thread, poster, 'Move this please', { at: Date.now() - 5 * day });
      const refused = seed.post(thread, poster, 'Move this too', { at: Date.now() - 4 * day });
      const waiting = seed.post(thread, poster, 'And this', { at: Date.now() - 3 * day });
      const ruled = seed.post(thread, poster, 'And that', { at: Date.now() - 2 * day });
      const lapsed = seed.post(thread, poster, 'And those', { at: Date.now() - day });
      seed.staffRequest('hall-monitor', granted, { ruling: 'fulfill', at: Date.now() - 5 * day });
      seed.staffRequest('hall-monitor', refused, { ruling: 'reject', at: Date.now() - 4 * day });
      seed.staffRequest('hall-monitor', waiting, { ruling: 'confer', at: Date.now() - 3 * day });
      seed.staffRequest('hall-monitor', ruled, { ruling: 'confer', ruled: 'fulfill', at: Date.now() - 2 * day });
      seed.staffRequest('hall-monitor', lapsed, { ruling: 'confer', lapsed: true, at: Date.now() - day });
    });
    await waitFor(async () => expect((await rows()).length).toBe(5));
    /* Each row is a date, what was done, and how it ended: the last two cells are compared apart. */
    const cells = (await rows()).map((r) => within(r).getAllByRole('cell').slice(-2).map((c) => c.textContent!.replace(/\s+/gu, ' ').trim()));
    expect(cells[0]![0]).toMatch(/^Passed a request in Best Mario game \(post #\d+\) to the Boss$/u);
    expect(cells[0]![1]).toBe('lapsed');
    expect(cells[1]![0]).toMatch(/^Passed a request in Best Mario game \(post #\d+\) to the Boss$/u);
    expect(cells[1]![1]).toBe('ruled: granted');
    expect(cells[2]![0]).toMatch(/^Passed a request in Best Mario game \(post #\d+\) to the Boss$/u);
    expect(cells[2]![1]).toMatch(/^waiting, lapses [A-Z][a-z]{2} \d+$/u);
    expect(cells[3]![0]).toMatch(/^Rejected a request in Best Mario game \(post #\d+\)$/u);
    expect(cells[3]![1]).toBe('');
    expect(cells[4]![0]).toMatch(/^Granted a request in Best Mario game \(post #\d+\): moved a thread$/u);
    expect(cells[4]![1]).toBe('');
    const first = within((await rows())[4]!);
    expect(first.getByRole('link', { name: 'Best Mario game' })).toHaveAttribute('href', expect.stringMatching(/^\/t\/.+\?page=1$/u));
    expect(first.getByRole('link', { name: /^post #\d+$/u })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Spin thread/u })).not.toBeInTheDocument();
  });
});

describe('Spin thread in a Mod Bot\'s moderation log', () => {
  test('a report row and an appeal row have it, labeled by the Mod\'s name; a visit row has none; it opens the spin form from the verdict\'s Act', async () => {
    open('bot', (fake, world) => {
      const { seed } = fake;
      const poster = seed.character(seed.account('poster'), 'Poster', 'face');
      const { thread } = seed.thread('general', poster, 'A thread', 'post 1');
      const p = seed.post(thread, poster, 'post 2');
      const v1 = seed.visit(world.bot, p, { at: Date.now() - 3 * 86_400_000, endsInMs: 3_600_000, charges: [{ cause: 'patrol' }] });
      seed.visitEnd(v1, { outcome: 'filed', line: 'Filed.', at: Date.now() - 3 * 86_400_000 + 3_600_000 });
      const inf = seed.infraction(v1, { points: 2, at: Date.now() - 3 * 86_400_000 + 3_600_000 });
      const reporter = seed.character(seed.account('reporter'), 'Reporter', 'heel');
      const r = seed.report(reporter, p, 'rude', { at: Date.now() - 2 * 86_400_000 });
      seed.verdict(r, world.bot, 'dismissed', { line: 'Hmph.', at: Date.now() - 2 * 86_400_000 + 1000 });
      const a = seed.appeal(poster, inf, 'Please.', { at: Date.now() - 86_400_000 });
      seed.ruling(a, world.bot, 'reduced', { line: 'Half.', at: Date.now() - 86_400_000 + 1000 });
    });
    await waitFor(async () => expect((await rows()).length).toBe(3));
    const all = await rows();
    const by = (re: RegExp) => all.find((r) => re.test(r.textContent!))!;
    const name = (await screen.findByRole('heading', { level: 1 })).textContent!;
    expect(within(by(/Visited/u)).queryByRole('button', { name: /Spin/u })).toBeNull();
    const verdict = within(by(/Judged a report/u)).getByRole('button', { name: `Spin thread from ${name}'s verdict` });
    expect(within(by(/Heard an appeal/u)).getByRole('button', { name: `Spin thread from ${name}'s ruling` })).toHaveTextContent('Spin thread');
    await userEvent.click(verdict);
    const form = await screen.findByRole('form', { name: new RegExp(`${name}'s verdict`, 'u') });
    await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(verdict).toHaveFocus());
    /* An opener that is gone when the form closes: focus goes to the log's table, never the page. */
    await userEvent.click(verdict);
    const again = await screen.findByRole('form', { name: new RegExp(`${name}'s verdict`, 'u') });
    verdict.remove();
    await userEvent.click(within(again).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(within(document.body).getByRole('table', { name: 'Moderation log' })).toHaveFocus());
  });
});

describe('a Boss\'s moderation log with a trophy award', () => {
  test('names the character the trophy went to, never "a member"', async () => {
    open('director', (fake) => {
      const ann = fake.seed.character(fake.seed.account('log-ann'), 'Log Ann', testInstance.classes[0]!.key);
      fake.seed.trophyMove('director', { character: ann, trophy: 'p1' });
    });
    const table = await log();
    await waitFor(() => expect(table).toHaveTextContent('Log Ann'));
    expect(table).not.toHaveTextContent('a member');
  });
});

describe('a staff profile\'s Crowd Response', () => {
  const DAY = 86_400_000;
  /** Seven days, newest first by slot: the newest chose Pressing on about a real post, a quiet day and a failed one in the middle. */
  function week(fake: ReturnType<typeof buildWorld>, w: ReturnType<typeof seedMoves>) {
    const t = fake.seed.thread(w.general, w.spritey, 'The fangame rule', 'Closed to anything but fangames.');
    const counts = (n: number) => ({ excitedPositive: n, excitedNegative: 2 * n, calmPositive: 1, boredNegative: 3 });
    const at = (d: number) => fake.clock.now() - d * DAY;
    fake.seed.crowdDay('director', { slot: at(0), counts: counts(4), stance: 'doubleDown', about: { act: t.act, thread: t.thread, seq: 1 }, reason: 'You booed the fangame rule. I cannot process why.' });
    fake.seed.crowdDay('director', { slot: at(1), counts: counts(3), stance: 'listen' });
    fake.seed.crowdDay('director', { slot: at(2), outcome: 'quiet' });
    fake.seed.crowdDay('director', { slot: at(3), counts: counts(2), outcome: 'failed' });
    fake.seed.crowdDay('director', { slot: at(4), counts: counts(2), stance: 'shrug' });
    fake.seed.crowdDay('director', { slot: at(5), counts: counts(1), stance: 'listen' });
    fake.seed.crowdDay('director', { slot: at(6), counts: counts(1), stance: 'shrug' });
    fake.seed.crowdDay('director', { slot: at(9), counts: counts(9), stance: 'shrug' });
    return t;
  }
  const section = () => screen.findByRole('group', { name: 'Crowd Response' });

  test('shows the stance by the instance\'s label, the reason in quotes and a link to the post it was about', async () => {
    let t!: ReturnType<typeof week>;
    open('director', (f, w) => { t = week(f, w); });
    const region = await section();
    const stance = await within(region).findByRole('group', { name: 'Latest stance' });
    expect(stance).toHaveTextContent('Pressing on');
    expect(stance).toHaveTextContent('\u201cYou booed the fangame rule. I cannot process why.\u201d');
    expect(stance.querySelector('em')).toHaveTextContent('You booed the fangame rule');
    const about = within(stance).getByRole('link', { name: /post #1/u });
    expect(about).toHaveAttribute('href', threadHref(t.thread, pageOf(1, 20), 1));
  });

  test('lists seven days of history, a quiet day as "Quiet day" and a failed one as "No new stance"', async () => {
    open('director', week);
    const history = await within(await section()).findByRole('table', { name: 'The last 7 days' });
    const body = within(history).getAllByRole('row').filter((r) => r.parentElement?.tagName === 'TBODY');
    expect(body).toHaveLength(7);
    expect(body[0]).toHaveTextContent('Pressing on');
    expect(body[1]).toHaveTextContent('Hearing it out');
    expect(body[2]).toHaveTextContent('Quiet day');
    expect(body[3]).toHaveTextContent('No new stance');
    expect(body[4]).toHaveTextContent('Shrugging it off');
    expect(within(history).getAllByText('Quiet day')).toHaveLength(1);
  });

  test('names the history by its real length, singular at one, and gives a day with no post named a word for a screen reader', async () => {
    open('director', (f) => {
      f.seed.crowdDay('director', { slot: f.clock.now(), counts: { excitedPositive: 1, excitedNegative: 0, calmPositive: 0, boredNegative: 0 }, stance: 'listen' });
    });
    const one = await within(await section()).findByRole('table', { name: 'The last day' });
    expect(within(await section()).getByRole('columnheader', { name: 'Last 1 day' })).toBeInTheDocument();
    expect(within(one).getByText('None named')).toBeInTheDocument();
    cleanup();
    open('director', (f) => {
      f.seed.crowdDay('director', { slot: f.clock.now(), outcome: 'quiet' });
      f.seed.crowdDay('director', { slot: f.clock.now() - DAY, outcome: 'quiet' });
      f.seed.crowdDay('director', { slot: f.clock.now() - 2 * DAY, outcome: 'failed' });
    });
    const three = await within(await section()).findByRole('table', { name: 'The last 3 days' });
    expect(within(await section()).getByRole('columnheader', { name: 'Last 3 days' })).toBeInTheDocument();
    const dashes = within(three).getAllByText('None');
    expect(dashes.length).toBeGreaterThan(0);
    for (const d of dashes) expect(d).toHaveClass('kb-visually-hidden');
  });

  test('says the ringed dot is the latest written day with reactions', async () => {
    open('director', week);
    expect(await within(await section()).findByText(/The ringed dot is the latest written day with reactions\./u)).toBeInTheDocument();
  });

  test('draws the compass as a named image and the counts as a captioned table, one row per quadrant', async () => {
    open('director', week);
    const region = await section();
    const compass = await within(region).findByRole('img');
    expect(compass).toHaveAccessibleName(/crowd/iu);
    expect(compass.getAttribute('aria-label')).toMatch(/negative and excited|positive and excited|mixed and excited/u);
    const counts = within(region).getByRole('table', { name: /reactions/iu });
    expect(counts.querySelector('caption')).not.toBeNull();
    expect(within(counts).getAllByRole('rowheader').map((h) => h.textContent)).toEqual(['Hype', 'Heat', 'Calm', 'Groan']);
    /* The quiet and the failed day draw no dot: five written days, the latest a ring, four older dots (the path skips none of the written ones). */
    expect(compass.querySelectorAll('[data-kb-dot]')).toHaveLength(5);
    expect(compass.querySelectorAll('[data-kb-dot="latest"]')).toHaveLength(1);
    expect(compass.querySelectorAll('[data-kb-dot] title')).toHaveLength(5);
  });

  test('says so plainly, and as the record, when there is nothing yet; and notes whose words the quotes are', async () => {
    const { fake } = open('director');
    expect(await within(await section()).findByText('No crowd response yet.')).toBeInTheDocument();
    cleanup();
    const { w } = open('director', week);
    void w;
    expect(await screen.findByText(/The counts and stances are a plain record\. The quoted words are The Director speaking, in character, and may bluff\./u)).toBeInTheDocument();
    expect(fake).toBeTruthy();
  });

  test('says plainly that it could not be read, out of character', async () => {
    const { fake } = open('director', (f) => { f.staffCrowd = () => Promise.reject(new Error('down')); });
    expect(await screen.findByText('The crowd response could not be loaded. Reload the page to try again.')).toBeInTheDocument();
    expect(fake).toBeTruthy();
  });

  test('is on no player\'s profile', async () => {
    open('spritey', week);
    await screen.findByRole('heading', { level: 1, name: 'Spritey' });
    await waitFor(() => expect(screen.getByRole('table', { name: 'About Spritey' })).toHaveTextContent('Threads spun'));
    expect(screen.queryByRole('group', { name: 'Crowd Response' })).toBeNull();
    expect(screen.queryByText('Crowd Response')).toBeNull();
  });
});
