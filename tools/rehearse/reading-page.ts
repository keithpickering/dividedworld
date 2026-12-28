// The trial's reading page, for after the picks (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7): the score, the counts by setup, what each talk settled on and
// six whole talks. It names setups and tiers only, never a model's id, and needs no script. Pure.
import { esc } from '../../engine/rehearsal/report.ts';
import type { Instance } from '../../engine/rules/types.ts';
import { seededRng } from '../../engine/ui/chance.ts';
import type { Score } from './trial.ts';
import type { RunResult, SetupCounts } from './trial-counts.ts';

/** A page names tiers only: a provider's error or a talk may carry a model's id. */
export function scrubModels(html: string, instance: Instance): string {
  return Object.entries(instance.settings.modelTiers)
    .reduce((out, [tier, model]) => out.replaceAll(model, `the ${tier} tier`), html)
    .replace(/\bclaude-[a-z0-9.-]*[a-z0-9]/g, 'a model');
}

export interface ReadingData {
  readonly scores: readonly Score[];
  readonly chosen: string | null;
  /** Pairs of the key with no pick. */
  readonly unpicked: number;
  readonly seed: number;
  /** The stand-in's run: its answers and dollars are made up. */
  readonly pretend: boolean;
  readonly deadlineMs: number;
  readonly talkStop: number;
  /** The repeats every setup held, over which sameness is measured. */
  readonly repeats: number;
  readonly counts: readonly SetupCounts[];
  readonly runs: readonly RunResult[];
  /** Each speaker's name, by key. */
  readonly names: Readonly<Record<string, string>>;
  readonly about: Readonly<Record<string, string>>;
}

/** Two talks of each setup that talked, in different situations, drawn by the seed. */
export function pickTalks(runs: readonly RunResult[], seed: number): RunResult[] {
  const talked = runs.filter((r) => r.talk && r.talk.turns.length);
  return [...new Set(talked.map((r) => r.setup))].flatMap((setup) => {
    const rng = seededRng(`trial-talks ${seed} ${setup}`);
    const draw = <T,>(of: readonly T[]): T => of[Math.floor(rng() * of.length)]!;
    const mine = talked.filter((r) => r.setup === setup);
    let situations = [...new Set(mine.map((r) => r.situation))];
    return [0, 1].flatMap(() => {
      if (!situations.length) return [];
      const at = draw(situations);
      situations = situations.filter((s) => s !== at);
      return [draw(mine.filter((r) => r.situation === at))];
    });
  });
}

const dollars = (micro: number): string => `$${(micro / 1e6).toFixed(3)}`;
const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
/** A wide table scrolls inside its own box, so the page never scrolls sideways on a phone. */
const table = (head: readonly string[], rows: readonly (readonly string[])[]): string =>
  `<div class="scroll"><table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th>${c}</th>` : `<td>${c}</td>`)).join('')}</tr>`).join('')}</table></div>`;

/** Setups did not all hold the same number of meetings, so what grows with that number is given a meeting, or as a share. */
function countsTable(d: ReadingData): string {
  const rate = (n: number, of: number): string => (of ? (n / of).toFixed(2) : '0.00');
  const share = (n: number, of: number): string => (of ? `${Math.round((n / of) * 100)}%` : '0%');
  const each = (of: Readonly<Record<string, number>>, over: number): string =>
    Object.entries(of).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `${esc(k)}: ${rate(n, over)}`).join('<br>') || 'none';
  const talking = (c: SetupCounts, value: () => string): string => (c.talks ? value() : 'no talk');
  const rows: readonly (readonly [string, (c: SetupCounts) => string])[] = [
    ['Meetings held', (c) => String(c.meetings)],
    ['Closed ok', (c) => share(c.ok, c.meetings)],
    ['Moves made a meeting, by kind', (c) => each(c.moves, c.meetings)],
    ['Dropped a meeting, by predicate', (c) => each(c.dropped, c.meetings)],
    ['Parts that failed, a meeting', (c) => each(c.failedParts, c.meetings)],
    [`Sameness of closing posts (first ${d.repeats} meetings of each situation)`, (c) => `${Math.round(c.sameness * 100)}%`],
    ['Talks, by how they ended', (c) => talking(c, () => Object.entries(c.ended).map(([k, n]) => `${esc(k)}: ${share(n, c.talks)}`).join('<br>'))],
    ['Posts a talk', (c) => talking(c, () => (c.posts / c.talks).toFixed(1))],
    [`Talks that reached ${d.talkStop} posts`, (c) => talking(c, () => share(c.atStop, c.talks))],
    ['Agreed things done', (c) => talking(c, () => share(c.agreedDone, c.agreedDone + c.agreedNot))],
    ['Agreed things a talk', (c) => talking(c, () => rate(c.agreedDone + c.agreedNot, c.talks))],
    ['Texts holding a leak word, a meeting', (c) => each(c.leaks, c.meetings)],
    ['Cost a meeting', (c) => dollars(c.costPerMeeting)],
    ['Talk time a meeting', (c) => seconds(c.talkMs)],
    ['Other time a meeting', (c) => seconds(c.restMs)],
    [`Meetings whose talk was over ${d.deadlineMs / 1000} s`, (c) => share(c.talkOver, c.meetings)],
    [`Meetings whose other calls were over ${d.deadlineMs / 1000} s`, (c) => share(c.restOver, c.meetings)],
  ];
  return table(['', ...d.counts.map((c) => esc(c.setup))], rows.map(([title, of]) => [esc(title), ...d.counts.map(of)]));
}

const where = (d: ReadingData, r: RunResult): string => `${esc(r.setup)}, ${esc(r.situation)}, meeting ${r.repeat + 1}, ${esc(d.names[r.boss] ?? r.boss)} is the Boss`;

function settledLists(d: ReadingData): string {
  const talked = d.runs.filter((r) => r.talk && r.talk.turns.length);
  return talked.map((r) => {
    const list = r.settled === null ? '<p>The list could not be had.</p>'
      : r.settled.length === 0 ? '<p>Nothing agreed.</p>'
        : `<ul>${r.settled.map((a) => `<li>${a.done ? 'Done' : '<b>Not done</b>'}: ${esc(a.what)}</li>`).join('')}</ul>`;
    return `<h4>${where(d, r)}</h4>${list}`;
  }).join('');
}

function talkHtml(d: ReadingData, r: RunResult): string {
  const posts = r.talk!.turns.map((t) => `<p><b>${esc(d.names[t.staff] ?? t.staff)}</b></p><p class="words">${esc(t.body)}</p>`).join('');
  return `<h3>${where(d, r)}</h3><p>${esc(d.about[r.situation] ?? '')} The talk ended: ${esc(r.talk!.ended ?? 'cut off')}.</p>${posts}<p><b>Closing post</b></p><p class="words">${r.shown.closing === null ? 'None.' : esc(r.shown.closing)}</p>`;
}

/** What a reader must know before trusting the picks and the counts. */
const CAVEATS = [
  'The length of a closing post, or a phrase like "as we discussed", may have hinted at which side talked.',
  'Time was measured with four meetings running at once.',
  "A Mod's memory or a post can paraphrase its standing order, and a talk may repeat it.",
];

export function readingPage(d: ReadingData, instance: Instance): string {
  const scoreRows = d.scores.map((s) => [esc(s.setup), String(s.wins), String(s.ties), String(s.losses), s.wins + s.ties + s.losses === 0 ? 'not judged' : s.replaces ? 'replaces' : 'does not replace']);
  const chosen = d.chosen === null ? 'No setup replaces the yardstick, so the yardstick stays.' : `The rule chooses ${d.chosen}.`;
  const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The trial, read</title>
<style>body{font:15px/1.45 system-ui,sans-serif;margin:1rem auto;padding:0 1rem;max-width:70rem;overflow-wrap:break-word}.scroll{overflow-x:auto}table{border-collapse:collapse}th,td{border:1px solid #999;padding:.4rem .6rem;vertical-align:top;text-align:left;overflow-wrap:normal}.words{white-space:pre-wrap}</style></head>
<body><h1>The trial, read</h1>${d.pretend ? '<p><b>This is a stand-in run: its answers, dollars and times are pretend.</b></p>' : ''}
<h2>The score</h2>${table(['Setup', 'Wins', 'Ties', 'Losses', 'Against the yardstick'], scoreRows)}<p>${esc(chosen)}</p>${d.unpicked ? `<p>${d.unpicked} pair${d.unpicked === 1 ? ' was' : 's were'} left unpicked, and counted for the yardstick.</p>` : ''}
<ul>${CAVEATS.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
<h2>The counts</h2>${countsTable(d)}
<h2>What each talk settled on</h2>${settledLists(d)}
<h2>Six talks</h2>${pickTalks(d.runs, d.seed).map((r) => talkHtml(d, r)).join('')}
</body></html>
`;
  return scrubModels(page, instance);
}
