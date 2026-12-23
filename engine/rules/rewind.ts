/**
 * The moments a rewind card may name (docs/plans/2026-12-22-time-machine-moments-plan.md), computed from the post's versions and its plays. Pure: it reads
 * no clock and imports nothing from the UI or a vendor, and SQL decides again and is the authority: `rewindMoments` is what the server offers
 * (rewind_points, 0510_rewind_moments.sql).
 */
import { refuse, ok, spanMs, type Verdict } from './cards.ts';
import type { Span } from './types.ts';

/** A version of a post: the post's own Act, or one of its `edit` Acts. `at` is when it was saved, an ISO time. */
export type Version = { readonly id: string; readonly at: string };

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

/** The words a rewind's point is refused in: the first by `rewindConfig`, and all three by SQL (rewind_point_problem). */
export const REWIND_PICK = "pick a point from this post's History";
export const REWIND_IN_GRACE = 'that version was saved in the edit grace window, so it is part of the post as first posted';
export const REWIND_SAME = 'this post shows the same at that point as it does now';

/** What a rewind card's configuration is: the version it names (`{ to }`), checked here as a string; SQL checks it is a moment of the post. */
export function rewindConfig(value: unknown): Verdict<{ to: string }> {
  const to = typeof value === 'object' && value !== null ? (value as { to?: unknown }).to : undefined;
  return typeof to === 'string' && to !== '' ? ok({ to }) : refuse(REWIND_PICK);
}
