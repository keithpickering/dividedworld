Record, written 2026-12-11.

# Captions that say what the screen does not: plan

Carries out `docs/plans/2026-12-11-caption-levels-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-11-caption-levels-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-11-caption-levels-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`, and `node tools/test-sql.mjs` for Task 3's SQL). Run
`npm run typecheck` and `npm run build` once after the last task, with the tail in the PR. The migration is tested
against Postgres on localhost; no deployed database, bucket or connector is touched, and applying the migration to an
instance stays the owner's go-ahead.

**Release order.** Task 3's migration adds a column with a default and a new optional parameter of `set_preferences`,
so the client of the release before it keeps working against it. The client sends `captions` only once it is
deployed, and a release applies migrations before it deploys (`docs/plans/2026-11-27-release-order-design.md`). It is
one release.

**The layers.** Tasks 1 to 3 are engine code under `engine/ui/`, the composition root's `web/src/`, and a migration.
Task 4 is Divided World's content under `instances/divided-world/`. The engine names no card, no sound and no caption.

**The masks.** The setting is the account's own preference, read by that account alone. Which captions show depends
on the reader's setting and the sound's slot, never on who cast a card, wrote a post or owns a character. Nothing is
sent anywhere new.

**Ways out.** No state a player, a character or a post can be put in is added. A hidden hold ends at its release, as a
shown one does, and `reset` ends everything.

## Task 1. The caption store holds a level, and every say and hold a kind

Model: sonnet

**Files:** `engine/ui/audio/captions.ts` (`CaptionWords`, `Captions`, `createCaptions`, a new exported `CaptionKind`
and `CaptionLevel`), `engine/ui/audio/captions.test.ts`, `engine/ui/audio/Captions.test.tsx` and
`engine/ui/audio/Captions.board.stories.tsx` (their says and holds gain a kind).

- `export type CaptionKind = 'important' | 'incidental'` and `export type CaptionLevel = 'off' | 'important' | 'all'`.
- `CaptionWords` gains a required `readonly kind: CaptionKind`. `CaptionLine` is unchanged in shape apart from
  carrying the kind it extends (a line's kind is `important` once any say or hold on it was important).
- `Captions` gains `setLevel(level: CaptionLevel): void` and `level(): CaptionLevel`. A new store's level is
  `'important'`. `reset()` clears lines, holds and announcements and leaves the level as it is.
- *Shown*: a kind is shown at `all`, `important` is shown at `important`, nothing at `off`.
- `say`: a kind not shown is dropped (no line, no count, no announcement, nothing kept). A shown say folds only into a
  line that is shown; otherwise as today.
- `hold`: a hold whose kind is not shown is kept but is in no line: not in `lines()`, not counted toward
  `CAPTIONS_SHOWN`, announcing nothing. Holds with the same words and ink share one entry as today, whatever their
  kinds; the entry is important if any of its holds is.
- `setLevel`: lowering removes every shown line the new level no longer shows, clears their timers, and announces
  nothing for them (no total, no words). Raising shows every hidden hold the new level shows, in the order they were
  first held, announcing nothing. A said line dropped earlier never returns. Setting the level it already has changes
  nothing and tells no subscriber.
- The header comment says the level, the kinds, and the ways out (a hidden hold ends at its release).

Boundary: engine/ui/audio/captions.ts

Spec: `createCaptions()` with fake timers (`vi.useFakeTimers()`), so `Date.now()` and the timers move together.
`I` is `{ text: 'Audience laughs', ink: 'red', kind: 'important' }` and `N` is `{ text: 'Tape lifts', ink: 'blue',
kind: 'incidental' }`. "Lines" is `store.lines().map((l) => l.text)`; "announced" is
`store.announcements().map((a) => a.text)`.

| case | expected |
| --- | --- |
| a new store | `level()` is `'important'` |
| `say({ ...I, ms: 3000 })` at the default level | lines `['Audience laughs']`; announced `['Audience laughs']` |
| `say({ ...N, ms: 3000 })` at the default level | lines `[]`; announced `[]`; after `setLevel('all')`, still lines `[]` |
| `setLevel('all')`, then say `N` | lines `['Tape lifts']`; announced `['Tape lifts']` |
| `setLevel('off')`, then say `I` and say `N` | lines `[]`; announced `[]` |
| `setLevel('all')`, say `N` three times | one line, `count` 3 (`[holds]` shape of today's counting, now at `all`) |
| at the default level, say `N` then say `I` with `N`'s text and ink but kind important | one line, `count` 1 |
| `setLevel('all')`, say `N` twice (`ms` 3000) without waiting `QUIET_MS`, then `setLevel('important')` | lines `[]` at once; no announcement is `'Tape lifts, 2 times'`, then or after advancing 3000 ms |
| `setLevel('all')`, say `N` then say `{ ...N, kind: 'important' }` (same text and ink), then `setLevel('important')` | lines `['Tape lifts']`, `count` 2 |
| at the default level, `hold('a', N)` | lines `[]`; then `setLevel('all')`: lines `['Tape lifts']`, held, announced `[]` |
| at `all`, `hold('a', N)`, then `setLevel('important')` | lines `[]`; then `release('a')` and `setLevel('all')`: lines `[]` |
| at the default level, `hold('a', N)` and three says of `I`-kind lines with different texts | the three said lines show; the hidden hold counts toward no limit |
| at the default level, `hold('a', N)`, then say `{ ...N, kind: 'important', ms: 3000 }` | a said line `'Tape lifts'` that is not held, announced `['Tape lifts']` |
| `setLevel('important')` at the default level, with a subscriber | the subscriber is not called |
| `setLevel('all')`, then `reset()` | `level()` is still `'all'` |

Acceptance: `engine/ui/audio/captions.levels.acceptance.test.ts`

The pack carries a stub patch for `captions.ts` (the new types and the two methods, typed, throwing `not built`) so
the laid tests typecheck; the build replaces it.

## Task 2. A sound's caption carries its kind and lasts at least 2500 ms, and the preference sets the level

Model: sonnet

**Files:** `engine/ui/audio/types.ts` (`SoundSlot.captionKind`), `engine/ui/audio/sound.ts` (`SoundPreference`,
`createSound`'s `setSoundPreference`, `SoundPlay.play`, `SoundPlay.element`, `wordsOf`, `useSound`'s `play`, `loop`,
`element`, `caption`, `holdCaption`), `engine/ui/audio/sound.test.tsx`, `engine/ui/audio/mixer.test.ts`, every test
or story slot literal the type change reaches (`grep -rln "bus: '\(game\|interface\)'" engine web instances`), and
`instances/divided-world/ui/tune-it-out/Cover.tsx`'s one `element()` call, which passes
`caption: { text: clipVoice.caption, kind: 'important' }` (the design's table) so the build typechecks after this task.

- `SoundSlot` gains a required `readonly captionKind: 'important' | 'incidental'`, documented with the design's two
  meanings.
- `SoundPreference` gains `readonly captions: CaptionLevel`. `setSoundPreference(p)` calls `captions.setLevel(p.captions)`
  as well as setting the buses. A stage (`stageSound`) does not touch the level.
- `play(key, opts)` takes `opts.captionKind?: CaptionKind`; a play's caption kind is `opts.captionKind ?? slot.captionKind`.
  `loop`, `caption` and `holdCaption` use the slot's. `element`'s `caption` is `CaptionWords` with its required kind.
- A said caption's `ms` is `Math.max(r.lengthMs, CAPTION_MS)` when the play sounded, and `CAPTION_MS` when it was a
  skipped game sound, as now. An interface sound's caption is still said only when it sounds. `CAPTION_MS`'s comment
  says it is the least any said caption shows.
- The module's header comment says the kind and the floor.

Boundary: engine/ui/audio/sound.ts, engine/ui/audio/captions.ts, engine/ui/audio/types.ts, engine/ui/audio/mixer.ts, engine/ui/audio/test-sound.ts, engine/ui/test-world.tsx

Spec: `fakeSound()` (`engine/ui/audio/test-sound.ts`: every file decodes to 1.5 s). A component rendered with
`renderInWorld` (or `renderIn`) from `engine/ui/test-world.tsx` with `sounds` holding the test's own slots calls
`useSound()` and exposes it. Slots: `imp` `{ key: 'imp', src: 'imp.mp3', bus: 'game', caption: 'Audience laughs',
captionKind: 'important' }`, `inc` likewise with `'Tape lifts'` and `'incidental'`, `ui` `{ key: 'ui', src: 'ui.mp3',
bus: 'interface', caption: 'Coin chimes', captionKind: 'incidental' }`. A preference is
`{ gameSound, gameVolume: 80, interfaceSound, interfaceVolume: 80, captions }`. A gesture
(`document.dispatchEvent(new Event('pointerdown'))`) unlocks, settled. "Lines" are the page store's
(`captions` from `captions.ts`) `lines().map((l) => l.text)`. Fake timers where a row measures time.

| case | expected |
| --- | --- |
| `setSoundPreference({ …, captions: 'all' })` | `captions.level()` is `'all'`; with `'off'`, `'off'` |
| preference `captions: 'important'`, game sound off, `play('inc')` resolved | lines `[]` |
| preference `captions: 'all'`, game sound off, `play('inc')` resolved | lines `['Tape lifts']` |
| preference `captions: 'important'`, game sound off, `play('inc', { captionKind: 'important' })` resolved | lines `['Tape lifts']` |
| preference `captions: 'important'`, game sound off, `play('imp')` resolved | lines `['Audience laughs']` |
| preference `captions: 'all'`, game sound on, unlocked, `play('imp')` sounded (1.5 s); advance 2000 ms | the line still shows; at 2500 ms from the say, gone |
| preference `captions: 'all'`, interface sound on, unlocked, `play('ui')` sounded; advance 2400 ms | the line still shows; at 2500 ms, gone |
| preference `captions: 'all'`, interface sound off, `play('ui')` resolved | lines `[]` (`[holds]`: an interface sound is captioned only while it sounds) |
| preference `captions: 'important'`, `holdCaption('inc', 'h')`, then `setSoundPreference({ …, captions: 'all' })` | lines `['Tape lifts']`; after `releaseCaption('h')`, `[]` |
| `stageSound({ gameSound: 'on' })` after a preference with `captions: 'off'` | `captions.level()` stays `'off'` |

Acceptance: `engine/ui/audio/sound.caption-levels.acceptance.test.tsx`

The pack carries a stub patch for `types.ts` and `sound.ts` (the new fields, typed) so the laid tests typecheck.

## Task 3. The Captions preference: saved, booted, exported, and chosen in Settings

Model: sonnet

**Files:**
- `supabase/migrations/0483_caption_levels.sql` (new; the next free number when the task runs). `alter table
  account_preferences add column captions text not null default 'important' check (captions in ('off', 'important',
  'all'))`. `preferences_answer` gains `'captions', kept.captions`. `set_preferences` is dropped and made again from its
  newest definition (`supabase/migrations/0482_titlebar_colors.sql`) with `captions text default null` as its last
  parameter, refused with `'captions are off, important or all'` (hint `kayfabb.refusal`, errcode `22023`) for any other
  value, inserted as `coalesce(captions, 'important')` and kept with `coalesce` on conflict; its grants restated for the
  new signature. `boot()` remade from its newest definition (`grep -l "function boot" supabase/migrations/*.sql`, the
  highest number) with the column. The header says what and why, citing the design.
- `supabase/tests/0483-caption-levels.sql` (new): the default, each value saved and answered, a refused value, and an
  earlier call with no `captions` keeping a saved value.
- `supabase/tests/e2e/0003-export.ts`: the fixture's preferences row sets `captions` to a value other than the default,
  so the round trip proves it.
- `engine/ui/data/api.ts`: `Preferences.captions: 'off' | 'important' | 'all'`, `DEFAULT_PREFERENCES.captions:
  'important'`; `PreferencesPatch` takes it.
- `engine/ui/data/fake.ts`: the fake's `setPreferences` takes and refuses `captions` as the SQL does.
- `web/src/data/supabase.ts`: the row mapping (`captions`, falling back to the default for a missing or unknown
  value, as `game_sound` does), the export's column list, and `set_preferences`'s `captions` argument.
- `engine/ui/account/appearanceRows.tsx`: `CAPTIONS: readonly Option<Preferences['captions']>[]` (`off` "Off",
  `important` "Important sounds", `all` "All sounds") and `CaptionsRow` (a `Choice` with legend "Captions" and the
  design's sentence); `SOUND_ROW.game.says` becomes the design's new sentence.
- `engine/ui/account/Settings.tsx`: the Sound section renders `<CaptionsRow>` after the interface row,
  `onChange={(v) => change({ captions: v })}`.
- `engine/ui/account/Settings.test.tsx`: the existing test that names the old Game sounds sentence takes the new one.

Boundary: engine/ui/account/Settings.tsx, engine/ui/loaded.tsx, engine/ui/test-world.tsx, engine/ui/data/api.ts, engine/ui/data/fake.ts, engine/ui/audio/captions.ts, engine/ui/audio/sound.ts, engine/ui/audio/test-sound.ts

Spec: `renderIn(fake, <LoadedSettings />, { path: '/settings?section=sound' })` with a signed-in world from
`buildWorld` (`engine/ui/test-world.tsx`), after `fakeSound()`. The row is `screen.getByRole('radiogroup', { name:
'Captions' })`. "A fresh load" is `cleanup()` and rendering again on the same fake.

| case | expected |
| --- | --- |
| the Sound section | a radio group "Captions" immediately after "Interface sounds" (the next radio group in the section), its radios labeled `Off`, `Important sounds`, `All sounds` in that order, `Important sounds` checked |
| the Sound section | the text "Words for the sounds the board plays, shown whether or not sound is on. Important sounds are the ones the screen doesn't already show you." is shown |
| the Sound section | the text "Sounds that cards and other game effects make on the board. An iPhone set to silent keeps them silent." is shown, and no text contains "Every one is also shown as a caption" |
| choose `All sounds` | after the save settles, the page store's `captions.level()` is `'all'`; after a fresh load `All sounds` is checked |
| choose `Off` | `captions.level()` is `'off'` |
| `DEFAULT_PREFERENCES.captions` | `'important'` |
| the fake's `setPreferences({ captions: 'loud' })` | refused with `'captions are off, important or all'` |

Acceptance: `engine/ui/account/Settings.caption-levels.acceptance.test.tsx`

The SQL is the builder's own tests (`supabase/tests/0483-caption-levels.sql`), red first like any other.

## Task 4. Divided World's sounds say their kind

Model: haiku

**Files:** `instances/divided-world/ui/sounds.ts` (the `slot` helper and `made` take a `captionKind`, required; each
slot passes the design's section 2 table's kind), `instances/divided-world/ui/steel-chair/Effect.tsx` (its header
comment, where it describes the can's lid, says the lid's takes are the important ones; no code change),
`instances/divided-world/ui/cards/laugh-track/ui.ts` (the rules text's caption sentence, design section 2, item 7), and
any test that names the old sentence (`grep -rn "shown as a caption, so it works" instances engine`).

- `slot(key, file, src, caption, ink, captionKind, opts)`: the kind is a positional argument after the ink, so no slot
  can leave it out. `made(key, bytes, caption, captionKind, level)` likewise.
- The rules text's sentence becomes exactly "Every reaction is also shown as a caption unless a reader has turned
  captions off, so it works with sound off."
- The kinds are exactly the design's table (section 2, item 5). The file's header comment gains one sentence: each
  sound says whether its caption is important or incidental (`docs/plans/2026-12-11-caption-levels-design.md`).

Boundary: instances/divided-world/ui/sounds.ts, instances/divided-world/ui/cards/laugh-track/ui.ts

Spec: `sounds.slots` from `instances/divided-world/ui/sounds.ts`. The important keys are exactly
`laugh-track.laugh-1`, `laugh-track.laugh-2`, `laugh-track.laugh-3`, `laugh-track.cheer-1`, `laugh-track.cheer-2`,
`laugh-track.cheer-3`, `laugh-track.boo-1`, `laugh-track.boo-2`, `laugh-track.boo-3`, `laugh-track.chip-laugh`,
`laugh-track.chip-cheer`, `laugh-track.chip-boo`, `steel-chair.can-settle-1`, `steel-chair.can-settle-2`,
`its-curtains.drumroll`, `its-curtains.crash`, `its-curtains.tada`, `present-for-you.rattle`, `tuneItOut.hiss`,
`tuneItOut.bars`, `tuneItOut.card`, `tuneItOut.weather`. Every other slot is incidental.

| case | expected |
| --- | --- |
| every slot | `captionKind` is `'important'` or `'incidental'` |
| the slots whose `captionKind` is `'important'` | exactly the list above, as a set |
| every slot whose key starts `banner-toy.`, `autocorrect.`, `sponge.` or `whoops.` | `'incidental'` |
| Laugh Track's card (`ui` from `instances/divided-world/ui/cards/laugh-track/ui.ts`), its `describe()` | contains "Every reaction is also shown as a caption unless a reader has turned captions off, so it works with sound off." |

Acceptance: `instances/divided-world/ui/sounds.caption-levels.acceptance.test.ts`

## Review focus

- A held loop hidden under Important (the sponge, Autocorrect's tape) must not leak a held line, an announcement or a
  timer when the level is raised and lowered while it holds; the store's `holds` and `entries` must agree after each.
- The level reaches the store only through `setSoundPreference`; a screen that reads preferences without calling it
  (the front door, a visitor) must still get `'important'` from the store's own default, never `'off'`.
- Every existing account moves from every caption to Important at the migration; the session found two promises of
  "every sound is captioned" (the Game sounds row and Laugh Track's rules text) and both change. Confirm no copy added
  between this plan and the build makes the same promise.
- `CAPTION_MS` as a floor lengthens every short heard sound's line; with the three-line limit, check a Steel Chair brawl
  under All still counts its clatters on one line rather than pushing lines out faster than before.
