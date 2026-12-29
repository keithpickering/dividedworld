// The trials' reading page, for after the picks (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7; 2026-12-29-talk-before-opus-plan.md, Task 1): the score, the counts by
// setup, what each talk settled on and six whole talks, or in the second trial every talk whole. It names setups and tiers only, never a model's id, and needs no script. Pure.
import { esc } from '../../engine/rehearsal/report.ts';
import type { Instance } from '../../engine/rules/types.ts';
import { seededRng } from '../../engine/ui/chance.ts';
import type { Score } from './trial.ts';
import type { RunResult, SetupCounts } from './trial-counts.ts';
import type { TrialName } from './trials.ts';

/** A page names tiers only: a provider's error or a talk may carry a model's id. */
export function scrubModels(html: string, instance: Instance): string {
  return Object.entries(instance.settings.modelTiers)
    .reduce((out, [tier, model]) => out.replaceAll(model, `the ${tier} tier`), html)
    .replace(/\bclaude-[a-z0-9.-]*[a-z0-9]/g, 'a model');
}

export interface ReadingData {
  /** The first trial where none is named. */
  readonly which?: TrialName;
  readonly scores: readonly Score[];
  readonly chosen: string | null;
  /** Pairs of the key with no pick. */
  readonly unpicked: number;
  readonly seed: number;
  /** The stand-in's run: its answers and dollars are made up. */
  readonly pretend: boolean;
  readonly deadlineMs: number;
  readonly talkStop: number;
  /** The repeats every setup held, over which everything is counted. */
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

/** What grows with the number of meetings is given a meeting, or as a share. */
function countsTable(d: ReadingData): string {
  const rate = (n: number, of: number): string => (of ? (n / of).toFixed(2) : '0.00');
  const share = (n: number, of: number): string => (of ? `${Math.round((n / of) * 100)}%` : '0%');
  const each = (of: Readonly<Record<string, number>>, over: number): string =>
    Object.entries(of).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `${esc(k)}: ${rate(n, over)}`).join('<br>') || 'none';
  const talking = (c: SetupCounts, value: () => string): string => (c.talks ? value() : 'no talk');
  const rows: readonly (readonly [string, (c: SetupCounts) => string])[] = [
    [TOLD[d.which ?? 'first'].counted(d), (c) => String(c.meetings)],
    ['Closed ok', (c) => share(c.ok, c.meetings)],
    ['Moves made a meeting, by kind', (c) => each(c.moves, c.meetings)],
    ['Dropped a meeting, by predicate', (c) => each(c.dropped, c.meetings)],
    ['Parts that failed, a meeting', (c) => each(c.failedParts, c.meetings)],
    ['Sameness of closing posts', (c) => `${Math.round(c.sameness * 100)}%`],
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

function agreedHtml(r: RunResult): string {
  return !r.talk?.turns.length ? '<p>Nothing: nobody spoke.</p>'
    : r.settled === null ? '<p>The list could not be had.</p>'
      : r.settled.length === 0 ? '<p>Nothing agreed.</p>'
        : `<ul>${r.settled.map((a) => `<li>${a.done ? 'Done' : '<b>Not done</b>'}: ${esc(a.what)}</li>`).join('')}</ul>`;
}

function settledLists(d: ReadingData): string {
  return d.runs.filter((r) => r.talk && r.talk.turns.length).map((r) => `<h4>${where(d, r)}</h4>${agreedHtml(r)}`).join('');
}

const talkHead = (d: ReadingData, r: RunResult): string => `<h3>${where(d, r)}</h3><p>${esc(d.about[r.situation] ?? '')} The talk ended: ${esc(r.talk!.ended ?? 'cut off')}.</p>`;
const talkPosts = (d: ReadingData, r: RunResult): string => r.talk!.turns.map((t) => `<p><b>${esc(d.names[t.staff] ?? t.staff)}</b></p><p class="words">${esc(t.body)}</p>`).join('');
const closingWords = (r: RunResult): string => `<p class="words">${r.shown.closing === null ? 'None.' : esc(r.shown.closing)}</p>`;

const talkHtml = (d: ReadingData, r: RunResult): string => `${talkHead(d, r)}${talkPosts(d, r)}<p><b>Closing post</b></p>${closingWords(r)}`;

/** A talk whole, with what came of it beside it. */
function wholeTalk(d: ReadingData, r: RunResult): string {
  const moves = r.shown.moves.length ? `<ul>${r.shown.moves.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : '<p>No move stands.</p>';
  return `<article class="talk">${talkHead(d, r)}<div class="sides"><div>${talkPosts(d, r) || '<p>Nobody spoke.</p>'}</div><div><h4>Moves that stand</h4>${moves}<h4>What the talk settled on</h4>${agreedHtml(r)}<h4>Closing post</h4>${closingWords(r)}</div></div></article>`;
}

/** Every talk, a situation's two together. */
function everyTalk(d: ReadingData): string {
  const situations = [...new Set(d.runs.map((r) => r.situation))];
  return d.runs.filter((r) => r.talk).sort((a, b) => situations.indexOf(a.situation) - situations.indexOf(b.situation) || a.repeat - b.repeat).map((r) => wholeTalk(d, r)).join('');
}

/** What a reader must know before trusting the picks and the counts. */
const CAVEATS = [
  'The length of a closing post, or a phrase like "as we discussed", may have hinted at which side talked.',
  'Time was measured with four meetings running at once.',
  "A Mod's memory or a post can paraphrase its standing order, and a talk may repeat it.",
];

interface Told {
  readonly counted: (d: ReadingData) => string;
  readonly caveats: (d: ReadingData) => readonly string[];
  readonly verdict: (chosen: string | null) => string;
  /** The same in the tool's log. */
  readonly logged: (chosen: string | null) => string;
  readonly talks: (d: ReadingData) => string;
  readonly css: string;
}

const chooses = (chosen: string): string => `The rule chooses ${chosen}.`;
const secondVerdict = (chosen: string | null): string => (chosen === null
  ? 'opus-talk did not win or tie at least half of the pairs, so the talk does not pass and Opus goes on alone.'
  : 'opus-talk won or tied at least half of the pairs. The talk passes only if the owner also enjoyed reading the talks; if not, Opus goes on alone.');
const meetingsOf = (d: ReadingData, setup: string): number => d.counts.find((c) => c.setup === setup)?.meetings ?? 0;

const TOLD: Readonly<Record<TrialName, Told>> = {
  first: {
    counted: (d) => `Meetings counted (the first ${d.repeats} meetings of each situation, which every setup held)`,
    caveats: () => CAVEATS,
    verdict: (chosen) => (chosen === null ? 'No setup replaces the yardstick, so the yardstick stays.' : chooses(chosen)),
    logged: (chosen) => (chosen === null ? 'No setup replaces the yardstick, so it stays.' : chooses(chosen)),
    talks: (d) => `<h2>What each talk settled on</h2>${settledLists(d)}
<h2>Six talks</h2>${pickTalks(d.runs, d.seed).map((r) => talkHtml(d, r)).join('')}`,
    css: '',
  },
  second: {
    counted: (d) => `Meetings counted (every one held: opus-talk held each situation twice (${meetingsOf(d, 'opus-talk')}) and opus once (${meetingsOf(d, 'opus')}))`,
    caveats: (d) => [
      ...CAVEATS,
      'A closing post that owns up to its talk shows which side talked, so the blind is weaker than the first trial\'s.',
      `Sameness of closing posts is over ${meetingsOf(d, 'opus-talk')} posts for opus-talk against ${meetingsOf(d, 'opus')} for opus, so it is not a like-for-like figure.`,
    ],
    verdict: secondVerdict,
    logged: secondVerdict,
    talks: (d) => `<h2>The talks</h2>${everyTalk(d)}`,
    css: '.sides{display:grid;grid-template-columns:minmax(0,1fr);gap:0 1.5rem}@media (min-width:48rem){.sides{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}.talk{border-top:3px solid #999;margin-top:2rem}',
  },
};

/** What the rule says of a score, as the tool logs it. */
export const verdictLine = (which: TrialName, chosen: string | null): string => TOLD[which].logged(chosen);

export function readingPage(d: ReadingData, instance: Instance): string {
  const told = TOLD[d.which ?? 'first'];
  const scoreRows = d.scores.map((s) => [esc(s.setup), String(s.wins), String(s.ties), String(s.losses), s.wins + s.ties + s.losses === 0 ? 'not judged' : s.replaces ? 'replaces' : 'does not replace']);
  const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The trial, read</title>
<style>body{font:15px/1.45 system-ui,sans-serif;margin:1rem auto;padding:0 1rem;max-width:70rem;overflow-wrap:break-word}.scroll{overflow-x:auto}table{border-collapse:collapse}th,td{border:1px solid #999;padding:.4rem .6rem;vertical-align:top;text-align:left;overflow-wrap:normal}.words{white-space:pre-wrap}${told.css}</style></head>
<body><h1>The trial, read</h1>${d.pretend ? '<p><b>This is a stand-in run: its answers, dollars and times are pretend.</b></p>' : ''}
<h2>The score</h2>${table(['Setup', 'Wins', 'Ties', 'Losses', 'Against the yardstick'], scoreRows)}<p>${esc(told.verdict(d.chosen))}</p>${d.unpicked ? `<p>${d.unpicked} pair${d.unpicked === 1 ? ' was' : 's were'} left unpicked, and counted for the yardstick.</p>` : ''}
<ul>${told.caveats(d).map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
<h2>The counts</h2>${countsTable(d)}
${told.talks(d)}
</body></html>
`;
  return scrubModels(page, instance);
}
