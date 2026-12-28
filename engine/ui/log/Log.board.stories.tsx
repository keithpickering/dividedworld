/*
 * Backfill boards 30 (`Empty`: My log before anything has settled, Mrs. Hooligan's tab, the next settlement 7 h 42 min off) and 31 (`Open`, with
 * its phone twin, board 32's third screen; `EmptyPhone` is its second). The Empty story is the log the 12-log moment reads, with every line taken
 * away and the next settlement set, so the page is the one a player sees before their first settlement.
 */
/**
 * "12 Log, open": My log with a settlement's breakdown open under its row, drawn first as a story for
 * the owner (the log shares plan's Task 5; the glass plan, section 8), because no board draws it. The
 * Log board (12-log.html) draws the rows closed; this is the same page at the board's moment
 * (`12-log`: Pipewrench's tab at 08:30 on Oct 30), with the Oct 30 settlement's Show posts pressed:
 * each reason with its exact total, its share on each post the estimate valued, with the post's link
 * and the quadrant's label, and the sentence that says what a share is. The settlement before it was
 * made before shares were kept, so its row has no control and says why.
 *
 * Its tests wait on the owner's word on this story (the plan's Task 5); the page is the screen's own
 * `Log`, read as the route's loader reads it, in the glass's page shell.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useState } from 'react';
import { useKayfa } from '../context.tsx';
import type { KayfaApi, LogPage } from '../data/api.ts';
import { Page } from '../glass/Page.tsx';
import { loadLog, type LogDoc } from '../glass-docs.ts';
import { usePlayer } from '../player.tsx';
import { isSignedOutDoc } from '../screen-docs.ts';
import { Log } from './Log.tsx';
import { SettlementScreen } from './Settlement.tsx';
import type { LogData } from './lines.ts';
import { useLog } from './useLog.ts';
import { storyWork } from '../story-moves.ts';

/** The boards' count down to the settlement: 7 h 42 min, from when the story is drawn. */
const SETTLEMENT_IN = (7 * 60 + 42) * 60_000;

/** The log's document, read as the route's loader reads it (a story has no router to do it). */
function useDoc(): LogDoc | null {
  const { api } = useKayfa();
  const [doc, setDoc] = useState<LogDoc | null>(null);
  useEffect(() => {
    void storyWork(loadLog({ api, signedIn: async () => (await api.session()).signedIn }, () => Promise.resolve())).then((d) => setDoc(isSignedOutDoc(d) ? null : d));
  }, [api]);
  return doc;
}

/** The log at the board's moment, the newest settlement's breakdown open until it is closed. */
function LogOpen() {
  const doc = useDoc();
  return doc === null ? <div className="kb-log" aria-busy="true" /> : <LogOpenView doc={doc} />;
}

function LogOpenView({ doc }: { readonly doc: LogDoc }) {
  const { api } = useKayfa();
  const { hudCharacter, characters } = usePlayer();
  const { data } = useLog(api, doc, characters, null);
  const [open, setOpen] = useState<ReadonlySet<number> | null>(null);
  const [tab, setTab] = useState<string | null | undefined>(undefined);
  const shown = open ?? new Set(data.log.settlements.slice(0, 1).map((s) => s.id));
  const toggle = (id: number, to?: boolean) => {
    const next = new Set(shown);
    if (to ?? !shown.has(id)) next.add(id); else next.delete(id);
    setOpen(next);
  };
  return <Log data={data} tab={tab !== undefined ? tab : (hudCharacter?.id ?? null)} onTab={setTab} open={shown} onToggle={toggle} />;
}

/** The log a player sees before their first settlement: the moment's characters, no line of any, the next settlement 7 h 42 min off, on Mrs. Hooligan's tab. */
function LogEmpty() {
  const doc = useDoc();
  return doc === null ? <div className="kb-log" aria-busy="true" /> : <LogEmptyView doc={doc} />;
}

function LogEmptyView({ doc }: { readonly doc: LogDoc }) {
  const { api } = useKayfa();
  const { characters } = usePlayer();
  const { data } = useLog(api, doc, characters, null);
  const [tab, setTab] = useState<string | null | undefined>(undefined);
  const bare: LogData = {
    ...data,
    log: { settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], cosmetics: [], falls: [], before: null },
    estimate: null, turns: [], newestSettlement: null, nextSettlement: new Date(Date.now() + SETTLEMENT_IN).toISOString(),
  };
  const hooligan = bare.mine.find((c) => c.name === 'Mrs. Hooligan')?.id ?? null;
  return <Log data={bare} tab={tab !== undefined ? tab : hooligan} onTab={setTab} open={new Set()} onToggle={() => {}} />;
}

/** The poll lines (the polls plan, Task 8): the player's own ballots (cast, changed, withdrawn, secret) and an admin's close of their poll, on the log of the 12-log moment with its other lines taken away. */
function LogPolls() {
  const doc = useDoc();
  return doc === null ? <div className="kb-log" aria-busy="true" /> : <LogPollsView doc={doc} />;
}

function LogPollsView({ doc }: { readonly doc: LogDoc }) {
  const { api } = useKayfa();
  const { characters } = usePlayer();
  const { data } = useLog(api, doc, characters, null);
  const [tab, setTab] = useState<string | null | undefined>(undefined);
  const [a, b] = data.mine;
  if (a === undefined || b === undefined) return <div className="kb-log" aria-busy="true" />;
  const place = { thread: 'story-thread', title: 'Best kart part?', seq: 12 };
  const minutes = (n: number) => new Date(Date.parse('2026-11-20T12:00:00.000Z') - n * 60_000).toISOString();
  const ballot = (act: string, who: string, at: number, picks: number[], over: { secret?: boolean; changed?: boolean } = {}) =>
    ({ act, poll: 'p1', character: who, picks, at: minutes(at), question: 'Best kart part?', secret: over.secret ?? false, options: ['Wheel', 'Pipe Frame', 'Engine'], changed: over.changed ?? false, place });
  const shown: LogData = {
    ...data,
    log: {
      settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], cosmetics: [], falls: [], before: null,
      ballots: [
        ballot('b5', a.id, 5, [0, 2], { changed: true }), ballot('b4', b.id, 20, [], { secret: true, changed: true }), ballot('b3', b.id, 40, [1], { secret: true }),
        ballot('b2', a.id, 90, [2], { changed: true }), ballot('b1', a.id, 150, [1]),
      ],
      pollCloses: [{ act: 'k1', poll: 'p1', character: a.id, at: minutes(1), question: 'Best kart part?', place }],
    },
    estimate: null, turns: [], newestSettlement: null, nextSettlement: null,
  };
  return <Log data={shown} tab={tab !== undefined ? tab : null} onTab={setTab} open={new Set()} onToggle={() => {}} />;
}

/** How long each older read takes in the filling story: slow enough for a person to watch the lines arrive. */
const READ_TAKES = 1500;

/** No lines at all, for a story's own pages to be made from. */
const NO_LINES: LogPage['log'] = { settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], cosmetics: [], falls: [], before: null };

/** `n` polls an admin closed, one character's own lines, the newest `from` minutes before noon. */
const closedPolls = (character: string, n: number, from: number): NonNullable<LogPage['log']['pollCloses']> => Array.from({ length: n }, (_, i) => ({
  act: `story-close-${from + i}`, poll: `story-poll-${from + i}`, character, at: new Date(Date.parse('2026-10-30T12:00:00.000Z') - (from + i) * 60_000).toISOString(),
  question: `Best kart part, round ${from + i}?`, place: { kind: 'post' as const, thread: 'story-thread', title: 'Best kart part?', seq: 12 },
}));

/** A quiet character's tab: the first page holds only another character's lines, and each older one, slowed, four of the quiet one's, so the tab reads on five times. The player's newest settlement is older than all of them. */
function LogFilling() {
  const doc = useDoc();
  const { characters } = usePlayer();
  const [busy, quiet] = characters;
  return doc === null || busy === undefined || quiet === undefined ? <div className="kb-log" aria-busy="true" /> : <LogFillingView doc={doc} busy={busy.id} quiet={quiet.id} />;
}

function LogFillingView({ doc, busy, quiet }: { readonly doc: LogDoc; readonly busy: string; readonly quiet: string }) {
  const { api } = useKayfa();
  const { characters } = usePlayer();
  const [{ first, slow }] = useState(() => {
    const page = (n: number, log: LogPage['log']): LogPage => ({ ...doc.page, log: { ...log, before: `story-page-${n}` }, newestSettlement: { endsAt: '2026-10-28T08:17:00.000Z', from: '2026-10-28T08:17:00.000Z' } });
    const logPage: KayfaApi['logPage'] = async (before) => {
      await new Promise((resolve) => { setTimeout(resolve, READ_TAKES); });
      const n = Number(before!.slice('story-page-'.length)) + 1;
      return page(n, { ...NO_LINES, pollCloses: closedPolls(quiet, 4, n * 100) });
    };
    return { first: { page: page(0, { ...NO_LINES, pollCloses: closedPolls(busy, 8, 1) }), estimate: null } satisfies LogDoc, slow: { ...api, logPage } };
  });
  const { data, older, olderState } = useLog(slow, first, characters, null);
  const [tab, setTab] = useState<string | null>(quiet);
  return <Log data={data} tab={tab} onTab={setTab} open={new Set()} onToggle={() => {}} onOlder={older} older={olderState} of={first} />;
}

/** The summary after a very busy day: the first page holds only lines newer than the settlement, so the summary draws from the second (`settled`). */
function BusyDay() {
  const doc = useDoc();
  const { characters } = usePlayer();
  const busy = characters[0];
  return doc === null || busy === undefined ? <div className="kb-settled" aria-busy="true" /> : <BusyDayView doc={doc} busy={busy.id} />;
}

function BusyDayView({ doc, busy }: { readonly doc: LogDoc; readonly busy: string }) {
  const shown = useMemo<LogDoc>(() => {
    const endsAt = doc.page.log.settlements[0]?.endsAt ?? '2026-10-30T08:17:00.000Z';
    return {
      estimate: null,
      page: { ...doc.page, log: { ...NO_LINES, pollCloses: closedPolls(busy, 8, 1), before: endsAt }, newestSettlement: { endsAt, from: endsAt } },
      settled: doc.page,
    };
  }, [doc, busy]);
  return <SettlementScreen doc={shown} />;
}

function LogFillingStory() {
  return <Page surface="log"><LogFilling /></Page>;
}

function BusyDayStory() {
  return <Page surface="log"><BusyDay /></Page>;
}

function LogPollsStory() {
  return <Page surface="log"><LogPolls /></Page>;
}

function LogEmptyStory() {
  return <Page surface="log"><LogEmpty /></Page>;
}

function LogOpenStory() {
  return <Page surface="log"><LogOpen /></Page>;
}

const meta: Meta<typeof LogOpenStory> = {
  title: 'Boards/12 Log',
  component: LogOpenStory,
  parameters: { moment: '12-log', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof LogOpenStory>;

/** The Oct 30 settlement's row open, on the Main board's layout at 1440 wide. */
export const Open: Story = { name: '12 Log, open' };
/** The same on the Phone board's layout, at 390 by 844. */
export const OpenPhone: Story = {
  name: '12 Log, open, phone 390 × 844',
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};

/** My log before anything has settled, on Mrs. Hooligan's tab (board 30). */
export const Empty: StoryObj<typeof LogEmptyStory> = { name: '12 Log, empty', render: () => <LogEmptyStory /> };
/** The same on the Phone board's layout, at 390 by 844 (board 32's second screen). */
export const EmptyPhone: StoryObj<typeof LogEmptyStory> = {
  name: '12 Log, empty, phone 390 × 844', render: () => <LogEmptyStory />,
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};

/** The log's poll lines: a ballot cast, changed, withdrawn and secret, and an admin's close of the player's poll, on All. */
export const Polls: StoryObj<typeof LogPollsStory> = { name: '12 Log, poll lines', render: () => <LogPollsStory /> };

/** A quiet character's tab filling itself in over five slowed reads, then offering Show older lines. */
export const Filling: StoryObj<typeof LogFillingStory> = { name: '12 Log, a quiet tab filling in', render: () => <LogFillingStory /> };
/** The same on the Phone board's layout, at 390 by 844. */
export const FillingPhone: StoryObj<typeof LogFillingStory> = {
  name: '12 Log, a quiet tab filling in, phone 390 × 844', render: () => <LogFillingStory />,
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};
/** The settlement's summary where the first page holds no settlement: it is drawn from the document's second page. */
export const AfterABusyDay: StoryObj<typeof BusyDayStory> = { name: '12 Log, summary after a very busy day', render: () => <BusyDayStory /> };
