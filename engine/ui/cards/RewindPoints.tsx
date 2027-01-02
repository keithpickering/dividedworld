/**
 * The moment picker of a rewind card's play form (docs/plans/2026-12-22-time-machine-moments-plan.md): a radio group of the moments the server offers for the post (`api.rewindPoints`), in its order, each named
 * for what it is (the post as first posted, an edit, a card's landing) with its date and time in the reader's zone; a version's has its first words beneath (`api.history`). It sets `{ to }`. With no moment it
 * says so, and the form's play stays off, since `{}` is no moment (`rewindConfig`). A failed read offers Try again. It reads again when the post is edited or a card on it lands or ends while open. The server decides again; this offers what it
 * will accept. Plain and true, out of character.
 */
import { useEffect, useState } from 'react';
import { cardNameOf } from '../../rules/card-names.ts';
import { dayAndTime } from '../characters/format.ts';
import { useKayfa } from '../context.tsx';
import { Choice } from '../glass/Choice.tsx';
import { Reading } from '../glass/Reading.tsx';
import type { Act, Id, RewindMoment } from '../data/api.ts';
import { REWIND_LEGEND, REWIND_NOTHING, momentWords } from './lens-words.ts';
import { playOver, useAt, usePlays, type Plays } from './plays.ts';
import { useStill, type Held } from './still.ts';

/** A moment's date and time, held together on one line: a name too long for its row breaks before the date and never inside it. */
const whole = (at: string): string => dayAndTime(at).replace(/\s/gu, '\u00a0');

/** How much of a version's words is said beneath its moment. */
export const PREVIEW_MOST = 80;

const preview = (version: Act | undefined): string => {
  if (version === undefined || version.payloadHidden === true || version.hidden === true || version.payloadConcealing === true) return '';
  const body = version.payload.body;
  return typeof body === 'string' ? Array.from(body.replace(/\s+/gu, ' ').trim()).slice(0, PREVIEW_MOST).join('') : '';
};

/* The screen's own sentence, never server text. Closing the form is the other way out. */
const FAILED = 'The moments could not be loaded, so none can be offered. Close this and try again.';

/* A play a card keeps on the post has still ended to the server, so none is held up here. */
const NO_KEEPS: ReadonlySet<string> = new Set();

/** What the last read answered, and for which post. */
type Read = { readonly post: Id; readonly moments: readonly RewindMoment[] | 'failed'; readonly versions: readonly Act[] };

export function RewindPoints({ post, plays, held, config, onChange }: {
  readonly post: Act; readonly plays: Plays;
  /** Set while the form holds still what it reads (still.ts): its own play lands then, and the moments are not read again for it. */
  readonly held: Held;
  readonly config: Readonly<Record<string, unknown>> | undefined;
  readonly onChange: (config: Readonly<Record<string, unknown>>) => void;
}) {
  const { api, instance } = useKayfa();
  const [read, setRead] = useState<Read | null>(null);
  /* Counts Try again, which reads them once more. */
  const [attempt, setAttempt] = useState(0);
  const home = usePlays(plays, post.id);
  const ends = home.plays.flatMap((p) => [p.ends, p.revealed?.until].flatMap((t) => (t === undefined ? [] : [Date.parse(t)])));
  const now = useAt(ends);
  /* Changes when a play lands on the post, or one on it ends, by its time passing (`!`) or by an act (`x`), which may come after its time has passed. */
  const playsKey = useStill(held, home.plays.map((p) => `${p.id}${playOver(p, now, NO_KEEPS) ? '!' : ''}${playOver(p, -Infinity, NO_KEEPS) ? 'x' : ''}`).join(' '));
  useEffect(() => {
    let live = true;
    const id = post.id;
    Promise.all([api.rewindPoints(id), api.history(id).catch((): readonly Act[] => [])]).then(
      ([moments, versions]) => { if (live) setRead({ post: id, moments, versions }); },
      () => { if (live) setRead({ post: id, moments: 'failed', versions: [] }); },
    );
    return () => { live = false; };
  }, [api, post.id, post.editedAt, playsKey, attempt]);
  /* A re-read of the same post keeps the list on screen; another post's moments are never shown. */
  const current = read?.post === post.id ? read : null;
  const chosen = typeof config?.to === 'string' ? config.to : null;
  /* A choice the newest answer does not hold, or one a failed read cannot vouch for, is let go, so the play is never sent for a moment the server would refuse. */
  useEffect(() => { if (chosen !== null && current !== null && (current.moments === 'failed' || !current.moments.some((m) => m.act === chosen))) onChange({}); }, [chosen, current, onChange]);
  const moments = current === null || current.moments === 'failed' ? null : current.moments;
  const byId = new Map<Id, Act>((current?.versions ?? []).map((v) => [v.id, v]));
  return (
    <Reading what="the moments" busy={current === null} failed={current?.moments === 'failed' ? FAILED : null} onRetry={() => { setRead(null); setAttempt((n) => n + 1); }}>
      {moments === null ? null : moments.length === 0 ? <p className="kb-play-fine" role="status">{REWIND_NOTHING}</p> : (
        <Choice
          label={REWIND_LEGEND} direction="down" value={chosen} onChange={(to) => onChange({ to })}
          options={moments.map((m) => {
            const words = preview(byId.get(m.act));
            return { value: m.act, label: momentWords(m.kind, whole(m.at), m.card === null ? undefined : cardNameOf(instance, m.card) ?? m.card), ...(words !== '' ? { hint: words } : {}) };
          })}
        />
      )}
    </Reading>
  );
}
