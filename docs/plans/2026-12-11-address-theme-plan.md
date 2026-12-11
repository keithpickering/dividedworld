Record, written 2026-12-11.

# A theme named in the address: plan

Carries out `docs/plans/2026-12-11-address-theme-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-11-address-theme-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-11-address-theme-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`). Run `npm run typecheck` and `npm run build` once after the last
task, with the tail in the PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Task 1 is engine (`engine/ui/appearance.ts`), Task 2 the composition root (`web/src/App.tsx`). Neither
names an instance in engine code; the theme keys reach the engine through `InstanceUi.themes`.

## Task 1. The address's look, and applying a look without remembering it

Model: sonnet

**Files:** `engine/ui/appearance.ts` (`addressPreference`, new; `applyAppearance`, its new `options` argument;
`rememberOnceLoaded` and the `remembering` map), `engine/ui/appearance.test.tsx`.

`addressPreference` reads the two parameters. `applyAppearance` gains `{ remember: false }`, which applies the look as
today and writes nothing to the splash's storage: not at once, not on the theme link's `load`, and not on a later change
of the device's light or dark. Its file comment gains a paragraph on both. The `remembering` map's `latest` becomes
nullable (or carries a flag), so the device-change listener and a pending `load` listener from an earlier apply both
skip while the latest apply was not to be remembered.

Boundary: engine/ui/appearance.ts, engine/ui/frame/splash/stored.ts

Spec:

```ts
/** The look the address names, or null when it names none. `search` is a location's search, with or without its `?`. */
export function addressPreference(search: string): AppearancePreference | null;

export function applyAppearance(
  doc: Document, pref: AppearancePreference, themes: readonly ThemeOption[], glass?: GlassTheme,
  options?: { readonly remember?: boolean },
): Appearance;
```

`addressPreference` reads the first `theme` and the first `mode` parameter (`URLSearchParams.get`). A `theme` counts
when it is not empty, and is returned as given (an unknown key is `resolveAppearance`'s to fall back from). A `mode`
counts only when it is exactly `light` or `dark`. With neither counting it returns null. Otherwise it returns an object
with exactly the keys `theme`, `mode` and `motion`: `theme` is the given key or `'default'`, `mode` the given mode or
`'system'`, `motion` always `'system'`.

| search | result |
| --- | --- |
| `''` | `null` |
| `'?'` | `null` |
| `'?theme=midnight'` | `{ theme: 'midnight', mode: 'system', motion: 'system' }` |
| `'theme=midnight'` | `{ theme: 'midnight', mode: 'system', motion: 'system' }` |
| `'?mode=dark'` | `{ theme: 'default', mode: 'dark', motion: 'system' }` |
| `'?theme=house&mode=light'` | `{ theme: 'house', mode: 'light', motion: 'system' }` |
| `'?fixture=boards&theme=hot-rod'` | `{ theme: 'hot-rod', mode: 'system', motion: 'system' }` |
| `'?theme=midnight&theme=fan-site'` | `{ theme: 'midnight', mode: 'system', motion: 'system' }` |
| `'?theme=nope'` | `{ theme: 'nope', mode: 'system', motion: 'system' }` |
| `'?theme=midnight&mode=blue'` | `{ theme: 'midnight', mode: 'system', motion: 'system' }` |
| `'?theme='` | `null` |
| `'?mode=blue'` | `null` |
| `'?mode=Dark'` | `null` |
| `'?page=2'` | `null` |

`applyAppearance` with `options` left out, or `{ remember: true }`, behaves exactly as on main (`[holds]`). With
`{ remember: false }`:
- the page shows the same as it would with `remember: true`: the `link#kb-theme` href, `data-kb-theme`, `data-kb-mode`,
  `data-kb-motion` and every other mark;
- nothing is written to `localStorage` under `SPLASH_KEY`, at once, when the theme link loads, or when the device's
  `prefers-color-scheme` changes afterwards, while that apply is the latest; and a `load` listener left by an earlier
  remembered apply of the same href writes nothing either once the unremembered apply is the latest;
- a later apply without `remember: false` remembers again as on main: on its link's load, at once when its sheet is
  already in, and on a later device change while its mode follows the device.

Acceptance: `engine/ui/appearance.acceptance.test.tsx`

## Task 2. The app applies the address's look while signed out

Model: sonnet

**Files:** `web/src/App.tsx` (`Appearance`), `web/src/App.test.tsx`.

`Appearance` reads the router's location (`useLocation`; it is rendered inside `RouterProvider`). Signed out, it
applies `addressPreference(query.toString())` with `{ remember: false }` when that is not null, and the device's look
(`{ theme: 'system', motion: 'system' }`, remembered as today) when it is. Its effect re-runs on a change of the search
only while signed out: signed in, a move between addresses applies nothing, so a signed-in player's look never
flickers on a navigation. `web/src/main.tsx` is unchanged: its first apply is the device's look, before the session is
known. The component's comment says what the address may name and that the account wins.

Boundary: web/src/App.tsx, engine/ui/data/fake.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts, web/src/data/settings.ts, web/src/demo.ts

Spec: `<App api={fake} />`, with the address set by `window.history.pushState` before the render, the fake built with
`createFake({ instance, settings: fallbackSettings })`. Signed in is the fake after `seedDemo(fake)`; signed out is that
fake after `await fake.signOut()` before the render, or a fake never signed in. The look is read from the root:
`data-kb-theme`, `data-kb-mode`, and `link#kb-theme`'s href, which is the `href` of the theme with that key in
`instanceUi.themes`.

| session | address | root shows |
| --- | --- | --- |
| signed out | `/?theme=midnight` | `data-kb-theme="midnight"`, `data-kb-mode="dark"`, Midnight's href |
| signed out | `/?theme=blue-steel` | `blue-steel`, `data-kb-mode="light"` |
| signed out | `/?theme=house&mode=dark` | `house`, `data-kb-mode="dark"` |
| signed out | `/?mode=light` | `house`, `data-kb-mode="light"` |
| signed out | `/?theme=midnight&mode=light` | `midnight`, `data-kb-mode="dark"` (its one mode) |
| signed out | `/?theme=nope` | `house`, no `data-kb-mode` (`[holds]`) |
| signed out | `/` | `house`, no `data-kb-mode` (`[holds]`) |
| signed out | `/t/anything?theme=fan-site` | `fan-site` |
| signed in, account theme `default`, mode `system` | `/?theme=midnight&mode=dark` | `house`, no `data-kb-mode` (`[holds]`) |
| signed in, account theme `hot-rod` | `/?theme=midnight` | `hot-rod` (`[holds]`) |

And over time:
- signed out at `/?theme=midnight`, a move in the app (the HUD's Sign in link) to an address without the parameters
  shows `house` and no `data-kb-mode`; `history.back()` to `/?theme=midnight` shows `midnight` again;
- signed out at `/?theme=midnight`, signing in (`fake.signInAs(...)` or the demo's account) shows the account's theme;
- signed in at `/?theme=midnight`, signing out shows `midnight`.

Acceptance: `web/src/App.address-theme.acceptance.test.tsx`

## Review focus

- A signed-in player moving between addresses: `Appearance`'s effect must not re-run on a change of the search while
  signed in, or each navigation applies the device's look and then the account's, a flicker no jsdom test sees.
- The splash memory in a real browser: with `remember: false` nothing is written, including by a `load` listener left
  pending by the device-look apply that `main.tsx` makes on the first frame. jsdom resolves no theme tokens, so the
  app-level test cannot see a write; only Task 1's unit test and a look in a browser can.
- `addressPreference` is called with the router's query, not `window.location.search` read once: Back and Forward
  must re-apply.
