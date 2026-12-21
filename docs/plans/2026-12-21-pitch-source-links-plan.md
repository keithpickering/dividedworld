Record, written 2026-12-21.

# A pitched thread links its headline: plan

Carries out `docs/plans/2026-12-21-pitch-source-links-design.md`. Six PRs from `main`, one task each. Its acceptance
pack is `docs/plans/2026-12-21-pitch-source-links-acceptance/`; each PR lays its own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-21-pitch-source-links-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code; the SQL suite runs against Postgres on localhost. After the task run `npm run typecheck`
and `npm run build` once, with the tails in the PR. No deployed database, bucket or connector is touched, and nothing
in the build fetches a feed.

**Laid tests stay as they are.** A pitch with no link reads and travels exactly as today: `open_pitches` and the
meeting's payload gain the `source_url` key only where there is a link, so the staff pitches pack's laid tests
(`supabase/tests/0495-staff-pitches.acceptance.sql`, `supabase/functions/meet/meet-pitch.acceptance.test.ts`) hold
without an amendment.

**No flag.** Nothing a player can reach changes until PR 6: PRs 1 to 3 add code nothing calls with a link, PR 4 stores
a link no post shows, and PR 5 adds a line only where the instance gives its words, which PR 6 does. PR 6 is the
whole of what a player sees: a pitched thread whose opening post ends with its headline's link.

**Release order.** One release for each PR. PR 2's migration takes a `pitch` payload with or without `source_url`, so
the functions deployed before PR 4 need nothing. The migration is numbered above main's newest when its build begins
(the pack names it `0501`; if main has moved past it, the build renumbers the migration and lays its test under the new
number by an amendment, and the PR waits on the owner for it).

**The layers.** Engine: `engine/system/feed.ts`, `engine/system/chatter.ts`, `engine/rules/types.ts`,
`engine/rules/instance.ts`, `supabase/functions/meet/core.ts`, `supabase/functions/chatter/core.ts`, the migration.
Divided World: `instances/divided-world/system/index.ts`. The interface that carries the instance's words in is
`SystemContent.pitchSourceLine` (optional: an instance with none gets no line).

**The masks.** Added: a column on The System's own row, a sentence in the pitch call's prompt, and a line in a staff
post. The link is outside material copied by code. Nothing reads who owns a character, a class or who reacted, and no
timing changes.

**Ways out.** No state is added that a player, a character or a post can be put in.

## Task 1. The feed reader keeps an item's link

Model: sonnet
PR: 1

**Files:** `engine/system/feed.ts` (`feedItems`, `feedLink`, `FEED_LINK_MOST`; `feedTitles` becomes the titles of
`feedItems`; the header says a link is now kept and still never followed), `engine/system/feed.test.ts` (the builder's
tests).

Boundary: engine/system/feed.ts

Spec:

```ts
export const FEED_LINK_MOST = 400;
export interface FeedItem { readonly title: string; readonly link: string | null }
export function feedLink(raw: string): string | null;
export function feedItems(xml: string, limit: number, most?: number): FeedItem[];
export function feedTitles(xml: string, limit: number, most?: number): string[];
```

`feedLink(raw)` trims `raw` and returns it when every one of these holds, else `null`:

- it is at most `FEED_LINK_MOST` characters;
- it begins `http://` or `https://` (lower case) and `new URL` reads it with a host that is not empty;
- it holds no whitespace, no control character, and none of `[ ] < > " \` or a backtick;
- written after the words `Source: ` and read by `parse` (`engine/bbcode/parse.ts`), it gives exactly one `autolink`
  node, whose `text` is the whole of it. So an address the board would link only part of (one ending in `.` or `)`
  with no opener) is no link.

| raw | result |
| --- | --- |
| `https://example.com/a?b=1&c=2` | the same |
| `  https://example.com/a  ` | `https://example.com/a` |
| `http://example.com` | the same |
| `ftp://example.com/a` | `null` |
| `javascript:alert(1)` | `null` |
| `/relative/path` | `null` |
| `https://example.com/a b` | `null` |
| `https://example.com/[url]` | `null` |
| `https://example.com/a.` | `null` |
| `https://` | `null` |
| `https://example.com/` then 400 more characters | `null` |
| the empty string | `null` |

`feedItems(xml, limit, most = 200)` returns the items `feedTitles` returns today, in the same order, under the same
`limit` and `most`, each with its link:

- An item or entry with no title, or an empty one, is skipped as today, whatever its link.
- A `<link>` inside an item or an entry is read in either form, whichever element holds it. The RSS form is the
  element's text, CDATA unwrapped and entities decoded. The Atom form is its `href`, entities decoded, where its `rel`
  is absent or `alternate`; a `<link rel="self">`, `rel="enclosure"` or any other `rel` is passed over.
- The item's link is the first of its `<link>` elements, in document order, whose address `feedLink` accepts. One
  that `feedLink` refuses is passed over for the next.
- An item with no usable link has `link: null`. A link is never fetched.
- The scan stays linear in the document's length: a feed of many items with no link, or of unclosed `<link` tags,
  costs no more than its length (the existing title scan's rule).

`feedTitles(xml, limit, most)` equals `feedItems(xml, limit, most).map((i) => i.title)` for every input `[holds]`.

| item | link |
| --- | --- |
| `<item><title>A</title><link>https://a.example/1</link></item>` | `https://a.example/1` |
| `<item><title>A</title><link><![CDATA[https://a.example/1?x=1&y=2]]></link></item>` | `https://a.example/1?x=1&y=2` |
| `<item><title>A</title><link>https://a.example/1?x=1&amp;y=2</link></item>` | `https://a.example/1?x=1&y=2` |
| `<entry><title>A</title><link rel="self" href="https://a.example/feed"/><link href="https://a.example/1"/></entry>` | `https://a.example/1` |
| `<entry><title>A</title><link rel="alternate" type="text/html" href="https://a.example/1"/></entry>` | `https://a.example/1` |
| `<item><title>A</title></item>` | `null` |
| `<item><title>A</title><link>javascript:alert(1)</link></item>` | `null` |
| `<item><title>A</title><link>javascript:alert(1)</link><link>https://a.example/2</link></item>` | `https://a.example/2` |
| `<item><title>A</title><link href="https://a.example/1"/></item>` | `https://a.example/1` |
| `<item><link>https://a.example/1</link></item>` | the item is skipped |

Acceptance: `engine/system/feed-link.acceptance.test.ts`

## Task 2. The database: a pitch keeps its link

Model: sonnet
PR: 2, after none

**Files:** `supabase/migrations/0501_pitch_source_url.sql` (new; its header lists what it adds, its masks and that it
adds no state), `supabase/tests/0501-pitch-source-url.sql` (the builder's tests). The newest text of each function it
replaces is copied from the migration that holds it now: `apply_meeting` (`0496_move_places.sql`),
`staff_pitches_one_way` and `open_pitches` (`0495_staff_pitches.sql`); the build checks no later migration has replaced
them. The instance export and import must carry the new column: the build finds how they list a table's columns and
adds the column where they are listed by name.

Boundary: supabase/migrations/0501_pitch_source_url.sql

Spec:

- `staff_pitches` gains `source_url text`, null for every row there is. A row is refused when `source_url` is not
  null and any of: `source_kind` is not `'feed'` (a null `source_kind` is refused too); it is longer than 400 characters; it does not match
  `^https?://[^[:space:]\[\]<>"\\`]+$`.
- `staff_pitches_one_way` refuses an update that changes `source_url`, with the message and code it gives for the
  pitch's other words.
- `apply_meeting` reads `payload -> 'pitch' ->> 'source_url'`. It is stored when the pitch is stored, its
  `source_kind` is kept as `'feed'`, it is a string, and, trimmed, it passes the column's checks. Otherwise the pitch is
  stored with `source_url` null: a bad link never costs the pitch, and the answer's `pitch` is `'stored'` either way.
  A payload with no `source_url` behaves as today `[holds]`.
- `open_pitches` gives a pitch that has a link the key `source_url`; a pitch with none is listed exactly as today,
  with no such key `[holds]`.
- Nothing else of `staff_pitches`, its grants, its policy or the digest's part changes: `kayfabb_digest` is granted no
  read of `source_url`, and `digest_pitches` returns what it returns today `[holds]`.

| pitch in the payload | stored `source_kind`, `source_url` |
| --- | --- |
| `source_kind` feed, `source_text` "A headline", `source_url` `https://a.example/1` | feed, `https://a.example/1` |
| the same with `source_url` `  https://a.example/1  ` | feed, `https://a.example/1` |
| `source_kind` day, `source_text` "1996: X.", `source_url` `https://a.example/1` | day, null |
| `source_kind` feed, `source_url` `javascript:alert(1)` | feed, null |
| `source_kind` feed, `source_url` `https://a.example/[b]` | feed, null |
| `source_kind` feed, `source_url` a number | feed, null |
| `source_kind` feed, no `source_url` | feed, null |
| no source, `source_url` `https://a.example/1` | null, null |

Acceptance: `supabase/tests/0501-pitch-source-url.acceptance.sql`

## Task 3. The engine: the line, the room it takes, and what the persona is told

Model: sonnet
PR: 3, after 1

**Files:** `engine/system/chatter.ts` (`PitchFacts.source` gains `url`; `pitchLines`; `sourceLine`; `repairPitch`'s
`reserve`), `engine/rules/types.ts` (`SystemContent.pitchSourceLine?: string`, with a doc line naming the design's
section 1), `engine/rules/instance.ts` (`instanceProblems`: the line's shape), `engine/system/chatter.test.ts` and
`engine/rules/instance.test.ts` (the builder's tests).

Boundary: engine/system/chatter.ts, engine/rules/instance.ts, instances/divided-world/index.ts

Spec:

```ts
// engine/system/chatter.ts
export interface PitchFacts {
  readonly subject: string;
  readonly source: { readonly kind: 'feed' | 'day'; readonly text: string; readonly url?: string | null } | null;
  readonly board: string;
}
export const SOURCE_LINE_MOST = 480;
export function sourceLine(template: string | undefined, url: string | null | undefined): string | null;
export function repairPitch(raw: unknown, limits: { readonly titleMaxLength: number; readonly postMaxLength: number; readonly reserve?: number }): /* as today */;
```

- `sourceLine(template, url)` is the template with its `{url}` replaced by `url`. It is `null` when the template is
  `undefined` or holds no `{url}`, when `url` is `null`, `undefined` or fails `feedLink` (`engine/system/feed.ts`), or when the result is
  longer than `SOURCE_LINE_MOST`.
- `repairPitch` with `reserve` (a whole number from 0; absent, negative or not whole is 0) cuts a write's `words` to
  `min(postMaxLength, CHATTER_WORDS_MOST) - reserve` characters, at a sentence as today, and names the cut as today
  with that bound. With `reserve` 0 or absent it answers as today `[holds]`. A pass is not changed by `reserve`.
- `chatterPrompt` with a `pitch` whose `source.url` is a string says, once, in the pitch's part of the system prompt:
  `The board adds the headline's link under your post, on a line of its own. Do not write a link or a source line
  yourself.` It never shows the URL: no part of `system` or `message` holds it. With no `url` the prompt is today's
  `[holds]`.
- `instanceProblems`: when `system.pitchSourceLine` is not `undefined`, it is a problem (naming
  `system.pitchSourceLine`) unless it is a string of one line, at most 80 characters, that holds `{url}` exactly once
  and no other `{...}` token. An instance without it has no problem for it `[holds]`.

| template | url | `sourceLine` |
| --- | --- | --- |
| `Source: {url}` | `https://a.example/1` | `Source: https://a.example/1` |
| `Source: {url}` | `null` | `null` |
| `undefined` | `https://a.example/1` | `null` |
| `Source: {url}` | `javascript:alert(1)` | `null` |
| `Source: {url}` | a 400-character link | the line, 408 characters |

Acceptance: `engine/system/chatter-source-line.acceptance.test.ts`, `instances/divided-world/system/source-line-shape.acceptance.test.ts`

## Task 4. The meeting hands the link to the database

Model: sonnet
PR: 4, after 1, 2

**Files:** `supabase/functions/meet/core.ts` (`readFeeds` reads `feedItems` and keeps each item's link beside its
title, in the order the titles are taken today; `pitchSource` returns `source_url`; the digest, the prompt and the ids
`f1`, `f2` are built from the titles as today), `supabase/functions/meet/core.test.ts` (the builder's tests).

Boundary: supabase/functions/meet/core.ts, engine/system/meeting.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts

Spec: a meeting run through `runMeeting` with a fake database and a fake `fetchFeed`, as
`supabase/functions/meet/meet-pitch.acceptance.test.ts` runs one.

- When the answer's pitch names `fN`, the `apply_meeting` payload's `pitch` holds `source_kind: 'feed'`, the
  `source_text` it holds today, and, where the Nth shown item has a link, `source_url`: that link. Where the item has
  none, the `pitch` has no `source_url` key and is today's `[holds]`.
- When the pitch names `dN`, or no source, the payload's `pitch` has no `source_url` key `[holds]`.
- The meeting's prompt and the digest hold no item's link: the model is shown titles only `[holds]`.
- A feed that fails is skipped as today `[holds]`.

Acceptance: `supabase/functions/meet/meet-source-url.acceptance.test.ts`

## Task 5. The thread-writing run adds the line

Model: sonnet
PR: 5, after 2, 3

**Files:** `supabase/functions/chatter/core.ts` (`OpenPitch.source_url`; `onePitch`: the facts' `source.url`, the
line from `sourceLine(tuned.system.pitchSourceLine, url)`, `repairPitch`'s `reserve` as the line's length plus 2 when
there is a line, and the body `write_pitch_thread` is given), `supabase/functions/chatter/core.test.ts` (the builder's
tests).

Boundary: supabase/functions/chatter/core.ts, engine/system/chatter.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts

Spec: a round run through `runChatter` with a fake database, as
`supabase/functions/chatter/pool-pitch.acceptance.test.ts` runs one, on an instance whose `system.pitchSourceLine` is
`'Source: {url}'` (the test sets it on a copy of Divided World's instance).

- An open pitch with `source_kind` feed and `source_url` `https://a.example/1`, answered `write` with words `W`:
  `write_pitch_thread` is called with `body` equal to `W`, a blank line, then `Source: https://a.example/1`.
- The same on an instance with no `pitchSourceLine`: `body` is `W` `[holds]`.
- A pitch with no `source_url`, or one that is null, or `source_kind` day: `body` is `W` `[holds]`.
- A pitch whose `source_url` fails `feedLink`: `body` is `W`.
- Words longer than the room left are cut at a sentence so that the body, line included, is at most
  `min(postMaxLength, CHATTER_WORDS_MOST)` characters, and the line is whole.
- A pass writes no thread and no line `[holds]`.
- The model's prompt holds no part of the URL.

Acceptance: `supabase/functions/chatter/pitch-source-line.acceptance.test.ts`

## Task 6. Divided World's line

Model: inline
PR: 6, after 3, 5

**Files:** `instances/divided-world/system/index.ts` (`pitchSourceLine: 'Source: {url}'`, with a comment naming the
design's section 1), `instances/divided-world/system/system.test.ts` (the builder's test).

Boundary: instances/divided-world/index.ts, engine/rules/instance.ts

Spec: `instance.system.pitchSourceLine` is `'Source: {url}'`, and `instanceProblems(instance)` is empty `[holds]`.

Acceptance: `instances/divided-world/system/source-line-content.acceptance.test.ts`

## Review focus

- **Pitches an instance already holds.** Every row there is has `source_url` null, so a pitch stored before PR 4 and
  written after PR 5 gets no line; check nothing treats null as an error.
- **A rerun.** A round that dies after the model call and before `write_pitch_thread` writes the same body on its
  rerun; a body is built once from the answer and the pitch's own row, never from a second read of a feed.
- **Markup through a feed.** A link is somebody else's text that ends up in a post. Check the three gates agree
  (`feedLink`, the column's check, `sourceLine`), and that nothing but a whole, plain address reaches a body.
- **The export.** An instance exported and imported again holds each pitch's `source_url`.
- **A quote of the post** carries the line, as the owner chose; check a quoted source line still links.
