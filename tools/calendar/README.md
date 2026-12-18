# The calendar's extraction tool

This tool gathers the facts a calendar of gaming history is drafted from. It is run by hand, never at build time. The
design is sections 4, 5 and 7 of `docs/plans/2026-12-18-staff-pitches-design.md`.

## Running it

```
node --experimental-strip-types tools/calendar/extract.ts \
  --from 1985 --to 2005 --cache <dir> --out <file> [--platforms "NES,SNES,Genesis"]
```

- `--cache` is a directory outside the repository. Each year's page, `<year> in video games` as raw wikitext, is
  fetched once and kept there; a page already in the cache is not fetched again, so a rerun costs nothing.
- `--out` is where the facts are written, as a JSON array sorted by day, year and kind.
- `--platforms` keeps a release only when one of the listed names appears in its platform cell (whole word, any case).
  Left out, every release is kept. The first-release rule runs first, over every release in the years asked for, and the
  platform filter after it: a release is kept only when it is its game's first release, and on a listed platform.

## Its pace

Wikipedia rate limits a client after a few pages, so the tool waits at least 3 seconds between page requests. On a 429
it waits 60 seconds and tries again, at most 4 times; a 5xx or a failed connection is retried the same number of
times with a doubling wait. Any other error status stops the run, except a missing year page, which is skipped. The
tool sends a plain user agent that names the tool and no person. It also runs two Wikidata queries, the foundings of
video game developers and publishers, and the birthdays of game designers, each at day precision.

## What it writes

Facts, and only facts: a day (`MM-DD`), a year, a kind (`release`, `hardware`, `event`, `business`, `legal`,
`memorial`, `birthday`), the names involved, the source's line cleaned of markup, and the page or item it came from.
The line is for whoever drafts the calendar's own words. Wikipedia's sentences are CC BY-SA, so they are never copied
into the committed calendar: a drafted line shares no run of eight words with its source's, which `longestSharedRun` in
`tools/calendar/parse.ts` measures. The output is working material and is never committed.

The parsing is `tools/calendar/parse.ts`, pure and tested by `tools/calendar/parse.test.ts`; the tool only fetches,
caches and writes.

## Left out by hand

Two memorials were taken out of the committed calendar by hand, and a calendar drafted again from new facts leaves them
out too. One is Etika (2019), whose cause of death, given in the same facts, is one the left-out rules exclude. The other is
McSkillet (2018), a YouTuber who died at 18; the owner chose to leave his death out.
