/**
 * A staff character's Crowd Response (staff recap design section 9; the mockup is `docs/research/2026-11-26-crowd-response/crowd-response.html`): a plain record, under the
 * profile's card and above its moderation log, of how the crowd reacted to the persona's posts over its last seven days (`staff_days_crowd`) and the stance the persona took
 * at each day's meeting. The same rows for every reader, anonymous included.
 *
 * Two voices, kept apart. The compass, the counts, the stance's label and the history are the glass's plain record. The reason in quotes is the persona speaking, in character,
 * and may bluff; the note under the tables says so. The glass never speaks as the persona here.
 *
 * Everything the compass shows is also in the tables (the counts of each kind, and each day's stance), so the picture is an addition, never the only way to know. It is drawn in the
 * board's tokens alone (`crowd.css`), so light, dark and every theme follow. A quiet or failed day draws no dot, and the dotted path skips it.
 */
import { useEffect, useId, useState } from 'react';
import { useKayfa } from '../context.tsx';
import type { CrowdDay } from '../data/api.ts';
import { dot, dotWords, type CrowdCounts } from '../../system/recap.ts';
import { shortDate } from '../postbit/dates.ts';
import { Link } from '../router.tsx';
import { pageOf, threadHref } from '../thread/pages.ts';
import './crowd.css';

/** The compass: a square plot of `PLOT` units inside a viewBox with room on each side for the axis words. */
const PLOT = 200;
const MARGIN = 34;
const SIDE = PLOT + 2 * MARGIN;
const HALF = PLOT / 2;
/** Dots stay this far inside the frame, so a dot at an extreme is whole. */
const INSET = 10;

/** The four kinds in the order the tables list them. */
const KINDS = ['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative'] as const;

interface Placed { readonly day: CrowdDay; readonly x: number; readonly y: number }

/** Each written day that has reactions, as a point on the compass, newest first. */
function placed(days: readonly CrowdDay[]): readonly Placed[] {
  return days.flatMap((day) => {
    const d = day.outcome === 'written' ? dot(day.counts) : null;
    return d ? [{ day, x: MARGIN + HALF + d.x * (HALF - INSET), y: MARGIN + HALF - d.y * (HALF - INSET) }] : [];
  });
}

/** The older dots fade from 0.2 (the oldest) to 0.8 (the one just before the latest). */
const fade = (olderIndex: number, olderCount: number): number => (olderCount <= 1 ? 0.8 : 0.2 + 0.6 * (1 - olderIndex / (olderCount - 1)));

export function CrowdResponse({ staff, name }: { readonly staff: string; readonly name: string }) {
  const { api, ui } = useKayfa();
  const [days, setDays] = useState<readonly CrowdDay[] | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    setDays(null);
    Promise.resolve(api.staffCrowd(staff)).then((d) => { if (live) setDays(d); }, () => { if (live) setDays('failed'); });
    return () => { live = false; };
  }, [api, staff]);
  const heading = useId();
  const rows = Array.isArray(days) ? days : [];
  return (
    <div role="group" className="kb-crowd" aria-labelledby={heading} aria-busy={days === null || undefined}>
      <div className="kb-crowd-bar"><h2 id={heading}>Crowd Response</h2></div>
      {days === null && <p className="kb-crowd-body kb-muted">Loading the crowd response…</p>}
      {/* refusal-line: the screen's own sentence, never server text */}
      {days === 'failed' && <p role="alert" className="kb-notice kb-crowd-body" data-kb-tone="refusal">The crowd response could not be loaded. Reload the page to try again.</p>}
      {days !== null && days !== 'failed' && rows.length === 0 && <p className="kb-crowd-body">No crowd response yet.</p>}
      {rows.length > 0 && <Record days={rows} name={name} labels={ui.quadrantLabels} stances={ui.stanceLabels} />}
    </div>
  );
}

function Record({ days, name, labels, stances }: { readonly days: readonly CrowdDay[]; readonly name: string; readonly labels: Readonly<Record<keyof CrowdCounts, string>>; readonly stances: Readonly<Record<NonNullable<CrowdDay['stance']>, string>> }) {
  const { settings } = useKayfa();
  const latest = days[0]!;
  const sums = Object.fromEntries(KINDS.map((k) => [k, days.reduce((n, d) => n + d.counts[k], 0)])) as unknown as CrowdCounts;
  const chosen = days.find((d) => d.outcome === 'written' && d.stance !== null);
  const aboutLink = (d: CrowdDay) => (d.about ? <Link to={threadHref(d.about.thread, pageOf(d.about.seq, settings.postsPerPage), d.about.seq)}>post #{d.about.seq}</Link> : null);
  return (
    <div className="kb-crowd-body kb-crowd-grid">
      <div className="kb-crowd-chart">
        <Compass days={days} name={name} labels={labels} />
        <p className="kb-small kb-muted kb-crowd-legend">The ringed dot is the latest written day with reactions. The fainter dots, joined by a dotted line, are the days before it, the oldest faintest.</p>
      </div>
      <div className="kb-crowd-tables">
        <table className="kb-table kb-crowd-counts">
          <caption className="kb-visually-hidden">The reactions to {name}&rsquo;s posts, by kind</caption>
          <thead>
            <tr>
              <th scope="col">Kind</th>
              <th scope="col" className="kb-crowd-n">Latest day, {shortDate(latest.slot)}</th>
              <th scope="col" className="kb-crowd-n">Last {days.length === 1 ? '1 day' : `${days.length} days`}</th>
            </tr>
          </thead>
          <tbody>
            {KINDS.map((k) => (
              <tr key={k}><th scope="row">{labels[k]}</th><td className="kb-crowd-n">{latest.counts[k]}</td><td className="kb-crowd-n">{sums[k]}</td></tr>
            ))}
          </tbody>
        </table>
        {chosen && (
          <div role="group" aria-label="Latest stance" className="kb-crowd-stance">
            <p className="kb-crowd-stance-label">{stances[chosen.stance!]}</p>
            <p className="kb-small kb-muted">
              Chosen at the meeting, <time dateTime={chosen.slot}>{shortDate(chosen.slot)}</time>
              {chosen.about && <> · about {aboutLink(chosen)}</>}
            </p>
            {chosen.reason && <p className="kb-crowd-reason"><em>&ldquo;{chosen.reason}&rdquo;</em></p>}
          </div>
        )}
        <table className="kb-table kb-crowd-history">
          <caption className="kb-visually-hidden">{days.length === 1 ? 'The last day' : `The last ${days.length} days`}</caption>
          <thead><tr><th scope="col">Meeting</th><th scope="col">Stance</th><th scope="col">About</th></tr></thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.slot}>
                <th scope="row"><time dateTime={d.slot}>{shortDate(d.slot)}</time></th>
                <td>{d.outcome === 'quiet' ? 'Quiet day' : d.outcome === 'written' && d.stance !== null ? stances[d.stance] : 'No new stance'}</td>
                <td>{d.outcome === 'written' ? aboutLink(d) ?? <span className="kb-muted">None named</span> : <><span className="kb-visually-hidden">None</span><span className="kb-muted" aria-hidden="true">&mdash;</span></>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="kb-small kb-muted kb-crowd-note">The counts and stances are a plain record. The quoted words are {name} speaking, in character, and may bluff.</p>
      </div>
    </div>
  );
}

function Compass({ days, name, labels }: { readonly days: readonly CrowdDay[]; readonly name: string; readonly labels: Readonly<Record<keyof CrowdCounts, string>> }) {
  const points = placed(days);
  const latest = points[0];
  const older = points.slice(1);
  const big = latest && KINDS.reduce((a, k) => (latest.day.counts[k] > latest.day.counts[a] ? k : a), KINDS[0]);
  const gist = latest
    ? `Where the crowd's reactions to ${name} fell on ${shortDate(latest.day.slot)}: ${dotWords(dot(latest.day.counts))}, mostly ${labels[big!]}. The tables give the counts.`
    : `The crowd's reactions to ${name}: none in these days to place.`;
  const x0 = MARGIN;
  const y0 = MARGIN;
  const mid = MARGIN + HALF;
  const path = [...points].reverse().map((p) => `${p.x},${p.y}`).join(' ');
  return (
    <svg className="kb-crowd-compass" viewBox={`0 0 ${SIDE} ${SIDE}`} role="img" aria-label={gist}>
      <rect className="kb-crowd-shade" x={x0} y={y0} width={HALF} height={HALF} />
      <rect className="kb-crowd-shade" x={mid} y={mid} width={HALF} height={HALF} />
      <rect className="kb-crowd-frame" x={x0} y={y0} width={PLOT} height={PLOT} />
      <line className="kb-crowd-axis" x1={mid} y1={y0} x2={mid} y2={y0 + PLOT} />
      <line className="kb-crowd-axis" x1={x0} y1={mid} x2={x0 + PLOT} y2={mid} />
      <text className="kb-crowd-corner" x={x0 + 6} y={y0 + 16}>{labels.excitedNegative}</text>
      <text className="kb-crowd-corner" x={x0 + PLOT - 6} y={y0 + 16} textAnchor="end">{labels.excitedPositive}</text>
      <text className="kb-crowd-corner" x={x0 + 6} y={y0 + PLOT - 8}>{labels.boredNegative}</text>
      <text className="kb-crowd-corner" x={x0 + PLOT - 6} y={y0 + PLOT - 8} textAnchor="end">{labels.calmPositive}</text>
      <text className="kb-crowd-side" x={mid} y={y0 - 8} textAnchor="middle">excited</text>
      <text className="kb-crowd-side" x={mid} y={y0 + PLOT + 18} textAnchor="middle">low-key</text>
      <text className="kb-crowd-side" x={x0 - 8} y={mid} textAnchor="middle" transform={`rotate(-90 ${x0 - 8} ${mid})`}>negative</text>
      <text className="kb-crowd-side" x={x0 + PLOT + 14} y={mid} textAnchor="middle" transform={`rotate(90 ${x0 + PLOT + 14} ${mid})`}>positive</text>
      {points.length > 1 && <polyline className="kb-crowd-path" points={path} />}
      {older.map((p, i) => (
        <circle key={p.day.slot} className="kb-crowd-dot" data-kb-dot="older" cx={p.x} cy={p.y} r={4} opacity={fade(i, older.length)}><title>{shortDate(p.day.slot)}</title></circle>
      ))}
      {latest && (
        <g data-kb-dot="latest">
          <circle className="kb-crowd-ring" cx={latest.x} cy={latest.y} r={9} />
          <circle className="kb-crowd-dot" cx={latest.x} cy={latest.y} r={5} />
          <title>{shortDate(latest.day.slot)}</title>
        </g>
      )}
    </svg>
  );
}
