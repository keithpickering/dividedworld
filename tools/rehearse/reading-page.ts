// The trial's reading page, for after the picks (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7): the score and the counts by setup. It names setups and tiers only,
// never a model's id, and needs no script. Pure.
import { esc } from '../../engine/rehearsal/report.ts';
import type { Instance } from '../../engine/rules/types.ts';
import type { Score } from './trial.ts';
import type { SetupCounts } from './trial-counts.ts';

/** A page names tiers only: a provider's error or a meeting's words may carry a model's id. */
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
  /** The stand-in's run: its answers and dollars are made up. */
  readonly pretend: boolean;
  readonly deadlineMs: number;
  readonly counts: readonly SetupCounts[];
}

const dollars = (micro: number): string => `$${(micro / 1e6).toFixed(3)}`;
const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
/** A wide table scrolls inside its own box, so the page never scrolls sideways on a phone. */
const table = (head: readonly string[], rows: readonly (readonly string[])[]): string =>
  `<div class="scroll"><table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th>${c}</th>` : `<td>${c}</td>`)).join('')}</tr>`).join('')}</table></div>`;

/** What grows with the number of meetings is given a meeting, or as a share. */
function countsTable(d: ReadingData): string {
  const rate = (n: number, of: number): string => (of ? (n / of).toFixed(2) : '0.00');
  const share = (n: number, of: number): string => (of ? `${Math.round((n / of) * 100)}%` : '0%');
  const each = (of: Readonly<Record<string, number>>, over: number): string =>
    Object.entries(of).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `${esc(k)}: ${rate(n, over)}`).join('<br>') || 'none';
  const rows: readonly (readonly [string, (c: SetupCounts) => string])[] = [
    ['Meetings counted', (c) => String(c.meetings)],
    ['Closed ok', (c) => share(c.ok, c.meetings)],
    ['Moves made a meeting, by kind', (c) => each(c.moves, c.meetings)],
    ['Dropped a meeting, by predicate', (c) => each(c.dropped, c.meetings)],
    ['Parts that failed, a meeting', (c) => each(c.failedParts, c.meetings)],
    ['Sameness of closing posts', (c) => `${Math.round(c.sameness * 100)}%`],
    ['Texts holding a leak word, a meeting', (c) => each(c.leaks, c.meetings)],
    ['Cost a meeting', (c) => dollars(c.costPerMeeting)],
    ['Time a meeting', (c) => seconds(c.ms)],
    [`Meetings over ${d.deadlineMs / 1000} s`, (c) => share(c.over, c.meetings)],
  ];
  return table(['', ...d.counts.map((c) => esc(c.setup))], rows.map(([title, of]) => [esc(title), ...d.counts.map(of)]));
}

/** What a reader must know before trusting the counts. */
const CAVEAT = 'Time was measured with four meetings running at once.';

/** What the rule says of a score, on the page and in the tool's log. */
export const verdict = (chosen: string | null): string => (chosen === null ? 'No setup replaces the yardstick, so the yardstick stays.' : `The rule chooses ${chosen}.`);

export function readingPage(d: ReadingData, instance: Instance): string {
  const scoreRows = d.scores.map((s) => [esc(s.setup), String(s.wins), String(s.ties), String(s.losses), s.wins + s.ties + s.losses === 0 ? 'not judged' : s.replaces ? 'replaces' : 'does not replace']);
  const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The trial, read</title>
<style>body{font:15px/1.45 system-ui,sans-serif;margin:1rem auto;padding:0 1rem;max-width:70rem;overflow-wrap:break-word}.scroll{overflow-x:auto}table{border-collapse:collapse}th,td{border:1px solid #999;padding:.4rem .6rem;vertical-align:top;text-align:left;overflow-wrap:normal}</style></head>
<body><h1>The trial, read</h1>${d.pretend ? '<p><b>This is a stand-in run: its answers, dollars and times are pretend.</b></p>' : ''}
<h2>The score</h2>${table(['Setup', 'Wins', 'Ties', 'Losses', 'Against the yardstick'], scoreRows)}<p>${esc(verdict(d.chosen))}</p>${d.unpicked ? `<p>${d.unpicked} pair${d.unpicked === 1 ? ' was' : 's were'} left unpicked, and counted for the yardstick.</p>` : ''}
<h2>The counts</h2><p>${esc(CAVEAT)}</p>${countsTable(d)}
</body></html>
`;
  return scrubModels(page, instance);
}
