/**
 * The points a rewind card may name (the Time Machine design, sections 3 and 4.1), computed from the post's versions and its plays. Pure: it reads
 * no clock and imports nothing from the UI or a vendor, and SQL decides again and is the authority.
 *
 * `rewindMoments` is what the server offers (rewind_points, 0510_rewind_moments.sql). `rewindPoints` and `rewindPointProblem`, which know only
 * versions, stay until Task 6 of docs/plans/2026-12-22-time-machine-moments-plan.md moves the form to the moments.
 */
import { refuse, ok, spanMs, type Verdict } from './cards.ts';
import type { Span } from './types.ts';

/** A version of a post: the post's own Act, or one of its `edit` Acts. `at` is when it was saved, an ISO time. */
export type Version = { readonly id: string; readonly at: string };

/** A card play on the post, as far as the points need it: its Act id and when it was played, an ISO time. */
export type Play = { readonly id: string; readonly at: string };

/** A point offered to the player: the version it names, its time, and whether it is the post as first posted. */
export type RewindPoint = { readonly version: string; readonly at: string; readonly first: boolean };

/** A card play on the post as the moments need it. `end`: when it ended or will, an ISO time, or null. `changed`: when what it drew last changed (a save, or for a wall a draw or a wash, or for a drive a gift), or null. `eligible`: it may be a moment and stand in a picture. `shows`: it is drawn now. */
export type MomentPlay = { readonly id: string; readonly card: string; readonly at: string; readonly end: string | null; readonly changed: string | null; readonly eligible: boolean; readonly shows: boolean };
export type Moment = { readonly act: string; readonly at: string; readonly kind: 'first' | 'edit' | 'play'; readonly card: string | null };
/** The most moments offered beside the first. */
export const MOMENTS_MOST = 100;

/**
 * Every moment a rewind of the post may name, uncapped (rewind_offered), oldest first: by time, then by Act. A moment at T is offered where T is
 * not after `now` and at least one holds: an edit was saved after T; a play played after T still shows; an eligible play up at T has ended by
 * `now`, or what it drew changed after T.
 */
export function rewindOffered(post: Version, edits: readonly Version[], plays: readonly MomentPlay[], grace: Span, now: Date): readonly Moment[] {
  const first = pointAt(post, post, grace);
  if (first === null) return [];
  const latest = (times: readonly string[]): number => Math.max(-Infinity, ...times.map(time));
  const edited = latest(edits.map((e) => e.at));
  const showing = latest(plays.filter((p) => p.shows).map((p) => p.at));
  /* The times at which an eligible play up then has ended or changed since, each from its time up to, but not at, the end of it. */
  const covered = plays.filter((p) => p.eligible).flatMap((p) => {
    const end = p.end === null ? Infinity : time(p.end);
    return [
      ...(end <= now.getTime() ? [[time(p.at), end] as const] : []),
      ...(p.changed === null ? [] : [[time(p.at), Math.min(end, time(p.changed))] as const]),
    ];
  });
  const candidates: Moment[] = [
    { act: post.id, at: first, kind: 'first', card: null },
    ...edits.filter((e) => pointAt(post, e, grace) !== null).map((e): Moment => ({ act: e.id, at: e.at, kind: 'edit', card: null })),
    ...plays.filter((p) => p.eligible).map((p): Moment => ({ act: p.id, at: p.at, kind: 'play', card: p.card })),
  ];
  return candidates
    .filter(({ at }) => {
      const t = time(at);
      return t <= now.getTime() && (edited > t || showing > t || covered.some(([from, to]) => from <= t && t < to));
    })
    .sort((a, b) => time(a.at) - time(b.at) || (a.act < b.act ? -1 : 1));
}

/** The moments offered to the player (rewind_points): `rewindOffered`'s first moment, where it is offered, and the newest `MOMENTS_MOST` others. */
export function rewindMoments(post: Version, edits: readonly Version[], plays: readonly MomentPlay[], grace: Span, now: Date): readonly Moment[] {
  const all = rewindOffered(post, edits, plays, grace, now);
  const others = all.filter((m) => m.kind !== 'first');
  const past = new Set(others.slice(0, Math.max(0, others.length - MOMENTS_MOST)));
  return all.filter((m) => !past.has(m));
}

const time = (iso: string): number => Date.parse(iso);

/**
 * The time a version names. The post itself: its time plus the grace, since an edit saved inside the grace is part of "as first posted". An edit
 * saved after the grace gives its own time; one saved inside it gives none, and is never a point.
 */
export function pointAt(post: Version, version: Version, grace: Span): string | null {
  const first = time(post.at) + spanMs(grace);
  if (Number.isNaN(first)) return null;
  if (version.id === post.id) return new Date(first).toISOString();
  const saved = time(version.at);
  return !Number.isNaN(saved) && saved > first ? version.at : null;
}

/**
 * The points worth offering, oldest first. A point is offered when showing it would change the post: some version was saved after it, or some play
 * played after it still shows (`shown` says so, so this file reads no UI). A point later than `now` is not offered.
 */
export function rewindPoints(post: Version, edits: readonly Version[], plays: readonly Play[], grace: Span, now: Date, shown: (play: Play) => boolean): RewindPoint[] {
  const versions = [post, ...edits];
  const showing = plays.filter(shown);
  const out: RewindPoint[] = [];
  for (const v of [...versions].sort((a, b) => time(a.at) - time(b.at))) {
    const at = pointAt(post, v, grace);
    if (at === null || time(at) > now.getTime()) continue;
    const later = versions.some((o) => o !== v && time(o.at) > time(at)) || showing.some((p) => time(p.at) > time(at));
    if (later) out.push({ version: v.id, at, first: v.id === post.id });
  }
  return out;
}

/** The words a rewind's point is refused in. SQL (rewind_point_problem) says the same three, in this order, after the first (`rewindConfig`'s). */
export const REWIND_PICK = "pick a point from this post's History";
export const REWIND_IN_GRACE = 'that version was saved in the edit grace window, so it is part of the post as first posted';
export const REWIND_SAME = 'this post shows the same at that point as it does now';

/** What a rewind card's configuration is: the version it names (`{ to }`), checked here as a string; SQL checks it is a point of the post. */
export function rewindConfig(value: unknown): Verdict<{ to: string }> {
  const to = typeof value === 'object' && value !== null ? (value as { to?: unknown }).to : undefined;
  return typeof to === 'string' && to !== '' ? ok({ to }) : refuse(REWIND_PICK);
}

/**
 * Why `to` is no point to rewind the post to, in the server's words and order (rewind_point_problem), or null where it is offered: it names no version of this post; it is an edit saved inside the
 * grace (part of the post as first posted); or showing it would change nothing (`rewindPoints` does not offer it).
 */
export function rewindPointProblem(to: unknown, post: Version, edits: readonly Version[], plays: readonly Play[], grace: Span, now: Date, shown: (play: Play) => boolean): string | null {
  const given = rewindConfig({ to });
  if (!given.ok) return given.why;
  const version = [post, ...edits].find((v) => v.id === given.value.to);
  if (version === undefined) return REWIND_PICK;
  if (pointAt(post, version, grace) === null) return REWIND_IN_GRACE;
  return rewindPoints(post, edits, plays, grace, now, shown).some((p) => p.version === version.id) ? null : REWIND_SAME;
}
