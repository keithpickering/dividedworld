/**
 * A board's thread list, drawn as a story against board 02 of the board look design (`docs/research/2026-11-06-board-look/02-board.html`,
 * 1440 by 1000): the banner and the boards' bar, the crumb, the board's name and words, Start a thread, the list with its pinned group, its
 * four folders and the key under it, Users browsing this board, and the footer. The world is the board's: Spritey's pinned thread, a new
 * thread of Mrs. Hooligan's, a long thread that is new and hot, and a quiet one that has been read (e2e/boards/2026-11-06-board-look/02-board.ts
 * compares it). The backend's clock stands at Oct 29, so the threads' times are dated in the week before it, where the board draws Oct 5 and 6:
 * a folder is hot on replies this week, which a thread dated Oct 6 cannot have on Oct 29. The reader's clock is the real one, so a time reads
 * "9 days ago" for a while and then a date; the manifest names no time.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useKayfa } from '../context.tsx';
import { Frame } from '../frame/Frame.tsx';
import { LoadedBoard } from '../loaded.tsx';
import type { World } from '../story.tsx';
import { storyWait, storyWork } from '../story-moves.ts';

const HOUR = 3_600_000;
const OCT = (day: number, hour = 12) => Date.UTC(2026, 9, day, hour);

const world: World = (fake, instance) => {
  const [first, second] = instance.classes;
  const me = fake.seed.account('story-player', { seasoned: true });
  const other = fake.seed.account('story-other');
  const hooligan = fake.seed.character(me, 'Mrs. Hooligan', (second ?? first)!.key, { at: OCT(1) });
  const pipewrench = fake.seed.character(me, 'Pipewrench', first!.key, { at: OCT(1) });
  const spritey = fake.seed.character(other, 'Spritey', first!.key, { at: OCT(1) });
  const gloomba = fake.seed.character(other, 'Gloomba', (second ?? first)!.key, { at: OCT(1) });
  const general = instance.boards.find((b) => !b.system)!.slug;

  /* The pinned thread: 45 replies, the last Gloomba's, hot; the Main Event that pins it ends a day from the real time, which the board reads a play's end against. */
  const pinned = fake.seed.thread(general, spritey, 'who keeps splatting my posts', 'Again.', { at: OCT(24) });
  for (let i = 1; i <= 45; i++) fake.seed.post(pinned.thread, i % 2 ? gloomba : spritey, `Reply ${i}`, { at: OCT(26) + i * HOUR });
  fake.seed.views(pinned.thread, 12);
  fake.seed.reach(spritey, 'thread', pinned.thread, 'main-event', { ends: Math.max(fake.clock.now(), Date.now()) + 24 * HOUR });

  /* The long one: 169 replies, the last Pipewrench's, the latest a few hours before the clock's week turns, so it is hot. */
  const long = fake.seed.thread(general, spritey, 'The long one', 'Where to begin.', { at: OCT(20) });
  for (let i = 1; i <= 169; i++) fake.seed.post(long.thread, i === 169 ? pipewrench : spritey, `Reply ${i}`, { at: OCT(21, 11) + i * HOUR });
  fake.seed.views(long.thread, 4);

  /* A quiet thread, read to its last post. */
  const quiet = fake.seed.thread(general, spritey, 'Who keeps reacting with a thumbs up?', 'Asking for a friend.', { at: OCT(20, 8) });
  fake.seed.post(quiet.thread, hooligan, 'Not me.', { at: OCT(20, 9) });
  fake.seed.post(quiet.thread, spritey, 'Sure.', { at: OCT(20, 10) });
  fake.seed.post(quiet.thread, hooligan, 'Truly.', { at: OCT(20, 11) });
  fake.seed.views(quiet.thread, 3);

  /* The newest, with no replies: new, and not hot. */
  fake.seed.thread(general, hooligan, 'Rate my avatar', 'Be kind.', { at: OCT(28, 18) });

  fake.seed.settle({ at: OCT(28), wallet: { [me]: 240 } });
  fake.signInAs(me);
  void storyWork((async () => {
    await fake.markRead(pinned.thread, 46, null);
    await fake.markRead(quiet.thread, 4, null);
    const board = await fake.board(general);
    if (board) await fake.here({ kind: 'board', board: board.id }, hooligan);
  })()).catch(() => {});
};

/**
 * The bar over the list when a thread waits (docs/plans/2026-11-25-live-lists-and-self-design.md, section 2). A seeded Act sends no row, so the
 * world posts one live, a moment after the board is shown: the oldest thread is bumped above the one before it, and "1 thread has new posts"
 * and Show appear above the list. Compared with no manifest.
 */
const waitingWorld: World = (fake, instance) => {
  world(fake, instance);
  void storyWork((async () => {
    const page = await fake.boardPage('general', 1, []);
    const last = page?.threads.at(-1);
    const mine = [...(page?.characters ?? [])].find((c) => c.name === 'Mrs. Hooligan');
    if (!last || !mine) return;
    await storyWait(800);
    await fake.post(last.id, mine.id, 'Bumping this one.', null);
  })()).catch(() => {});
};

/**
 * A thread spun from post 1 of another, with one reply from a character whose name is long, and a newest thread whose title is long: what the
 * list rows' end-to-end cases (e2e/list-rows.spec.ts, docs/plans/2026-11-12-list-rows-design.md, sections 2.1 and 2.2) need to see a "spun from"
 * line and a last post that does not fit one line. Compared with no manifest. The spin is an Act dated at the clock, so the spun thread is the
 * board's first row.
 */
const spunWorld: World = (fake, instance) => {
  const [first, second] = instance.classes;
  const me = fake.seed.account('story-player', { seasoned: true });
  const other = fake.seed.account('story-other');
  const mine = fake.seed.character(me, 'Mrs. Hooligan', (second ?? first)!.key, { at: OCT(1) });
  const long = fake.seed.character(other, 'Sir Reginald Featherstonehaugh-Wetherby the Third', first!.key, { at: OCT(1) });
  const general = instance.boards.find((b) => !b.system)!.slug;
  const origin = fake.seed.thread(general, long, 'Gabe my beloved', 'Where to begin.', { at: OCT(20) });
  fake.seed.thread(general, mine, 'A title that goes on and on and on, well past the width a last post leaves it, so that it has to wrap', 'Be kind.', { at: OCT(21) });
  fake.seed.settle({ at: OCT(28), wallet: { [me]: 240 } });
  fake.signInAs(me);
  void storyWork((async () => {
    const spun = await fake.spin(origin.act, mine, 'Spun out of the first post', 'Carrying on over here.');
    if (spun.ok) fake.seed.post(spun.value.thread.id, long, 'A reply, from a long name.');
  })()).catch(() => {});
};

function BoardStory() {
  return <Frame><LoadedBoard slug="general" /></Frame>;
}

const meta: Meta<typeof BoardStory> = {
  title: 'Boards/02 Board',
  component: BoardStory,
  parameters: { world, path: '/b/general', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof BoardStory>;

/** General's thread list on the Main board's layout, at 1440 wide. */
export const Board: Story = {};

/** The list with a spun thread (one reply, a long-named last poster) and a thread with a long title; compared with no manifest. */
export const Spun: Story = { parameters: { world: spunWorld } };

/** The list with the bar shown: a thread was bumped above the one before it, so it waits behind "1 thread has new posts" and Show. */
export const Waiting: Story = { parameters: { world: waitingWorld } };

/**
 * The staff's board (staff-board-threads design): a thread for each decision, each handover, the season's Roster Report and the Staff Meetings' minutes.
 * Two moves each open a thread of their own, a handover opens one holding the farewell and then the arrival, and the Roster Report and the Staff
 * Meetings are the season's. Compared with no manifest.
 */
const staffWorld: World = (fake, instance) => {
  const [first] = instance.classes;
  const me = fake.seed.account('story-player', { seasoned: true });
  const pipewrench = fake.seed.character(me, 'Pipewrench', first!.key, { at: OCT(1) });
  const general = instance.boards.find((b) => !b.system)!.slug;
  const system = instance.boards.find((b) => b.system)!.slug;
  fake.seed.staff('story-lady-ledger', 'Lady Ledger', 'boss', { at: OCT(1) });
  const boss = fake.seed.staff('story-mister-spreadsheet', 'Mister Spreadsheet', 'boss', { at: OCT(1) });
  fake.seed.move('story-lady-ledger', { board: general, name: 'Pointless Toast Palace', at: OCT(24) });
  fake.seed.move('story-lady-ledger', { board: general, name: 'Crumb Hall', at: OCT(26) });
  fake.seed.handover({ outgoing: 'story-lady-ledger', boss: 'story-mister-spreadsheet', at: OCT(27), farewell: 'The ledger is closed. Balance carried forward.', arrival: 'Efficiency is a virtue. So is fear.' });
  /* The season's two threads are titled as the instance titles them (copy.rosterThreadTitle, copy.meetingsThreadTitle), each holding the Boss's own post: an entry that names the Turns taking effect, and the minutes. */
  const roster = fake.seed.thread(system, null, instance.copy.rosterThreadTitle.replace('{season}', '1'), 'Every new face and Turn, as its player announced it.', { at: OCT(1) });
  fake.seed.season({ number: 1, turnsThread: roster.thread });
  const entry = fake.seed.staffPost(boss, roster.thread, 'The Turns are in. Pipewrench is a Heel no longer, and the ledger has been amended to say so.', { at: OCT(28) });
  fake.seed.rosterEntry(entry, [{ character: pipewrench, name: 'Pipewrench', class: null, was: null }], { at: OCT(28), count: 1 });
  const meetings = fake.seed.thread(system, null, (instance.copy.meetingsThreadTitle ?? 'Season {season}: Staff Meetings').replace('{season}', '1'), 'The minutes of each meeting, in the order they were held.', { at: OCT(1) });
  fake.seed.staffPost(boss, meetings.thread, 'Minutes of the meeting of Oct 29. Present: the staff. Absent: the budget. Resolved: that the minutes be kept, and that nobody read them.', { at: OCT(29) });
  fake.signInAs(me);
};

function StaffBoardStory() {
  const { instance } = useKayfa();
  return <Frame><LoadedBoard slug={instance.boards.find((b) => b.system)!.slug} /></Frame>;
}

/** The staff's board: two move threads, a handover thread, the Roster Report and the Staff Meetings; compared with no manifest. */
export const StaffBoard: Story = { render: () => <StaffBoardStory />, parameters: { world: staffWorld, path: '/b/announcements' } };
