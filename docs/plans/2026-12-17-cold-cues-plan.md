Record, written 2026-12-17.

# A press's cue is fetched before the press: plan

Carries out `docs/plans/2026-12-17-cold-cues-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-17-cold-cues-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-cold-cues-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run build -- --without-ui` once after the last task, with the tail in the PR. No
database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Engine only (`engine/ui/glass/`, `engine/ui/frame/`). No instance file changes.

**The masks.** A warm fetches a static file the instance ships, decided by what the page draws and the reader's own
sound setting; nothing is computed from a private fact.

**Ways out.** No state is added.

## Task 1. The glass's crossings and buttons warm their cues

Model: inline

**Files:**

- `engine/ui/glass/useCue.ts`: a hook `useWarmCue(cue: GlassCue | null, variant?: CueVariant)` that warms the one key
  `cuePlay(cues, cue, variant)` names, through `useWarmSoundsWhenInterfaceOn`, and nothing for `null` or a cue the map
  leaves silent. A lookup, never a scan of the map.
- `engine/ui/glass/Button.tsx` (`GlassButton`): the cue its press plays is computed once (the `sound` closure's
  expression, `asked ?? (disabledNow ? 'dead' : kind === 'primary' && inDialog ? 'dialog.confirm' : `btn.${kind}`)`,
  null when `asked === null`), played by the press and warmed by `useWarmCue`.
- `engine/ui/frame/Hud.tsx`: the `useWarmCues` call warms `menu.open` always, beside `pane.open` and `pane.close` when
  signed in.
- `engine/ui/glass/Page.tsx`: the `useWarmCues` call adds `menu.back`.
- The builder's own tests beside each (`engine/ui/glass/useCue.test.tsx`, `engine/ui/glass/Button.test.tsx`): a disabled
  button warms `dead`, a primary in an Overlay warms `dialog.confirm`, `cue={null}` warms nothing, a button whose kind
  changes warms its new cue.

Boundary: engine/ui/glass/Button.tsx, engine/ui/frame/Hud.tsx, engine/ui/glass/Page.tsx, engine/ui/audio/sound.ts, engine/ui/audio/mixer.ts, engine/ui/cards/play.tsx

Spec:

```ts
// engine/ui/glass/Button.tsx (as on main)
export function GlassButton(props: GlassButtonProps): JSX.Element;
// engine/ui/frame/Hud.tsx (as on main)
export function Hud(): JSX.Element;
// engine/ui/glass/Page.tsx (as on main)
export function Page(props: PageProps): JSX.Element;
// engine/ui/cards/play.tsx (as on main): the HUD is drawn inside it, as the Frame draws it
export function PlayProvider(props: { children: ReactNode }): JSX.Element;
// engine/ui/audio/sound.ts (as on main)
export function resetSound(deps?: MixerDeps): void;
export function stageSound(s: SoundStage): () => void;
```

A cue is **warmed** when the mixer's `fetchBytes` is called with the `src` of the slot the instance's
`glassSounds.cues` names for it, before anything plays it. Every case below draws in `renderInWorld` with interface
slots and a cue map, after `resetSound(deps)` with deps whose `fetchBytes` records each `src`, and with the interface
bus held on by `stageSound({ gameSound: 'off', interfaceSound: 'on' })`, unless the case says otherwise.

| drawn | warmed |
| --- | --- |
| `<GlassButton kind="secondary">` | `btn.secondary` |
| `<GlassButton kind="primary">` | `btn.primary` |
| `<GlassButton>` (no kind) | `btn.secondary` |
| `<GlassButton kind="quiet">` | `btn.quiet` |
| `<GlassButton aria-disabled="true">` | `dead`, and not `btn.secondary` |
| `<GlassButton cue="toggle.on">` | `toggle.on` |
| `<GlassButton cue={null}>` | none of the map's cues |
| `<GlassButton to="/somewhere">` (a link) | `btn.secondary` |
| `<Hud />`, signed out | `menu.open` |
| `<Hud />`, signed in | `menu.open` |
| `<Page>` | `menu.back` |

- With the interface bus off (no stage held, and the default preference), drawing `<GlassButton kind="primary">` and
  the signed-out `<Hud />` fetches nothing (`[holds]`: no cue is warmed while the bus is off).
- A button drawn with the bus off fetches its cue once the bus is turned on by a stage, without a press.

**The reproduction.** Deps whose clock (`now`) moves 300ms forward with each fetch, so a file's first fetch is later
than any glass cue's bound. The signed-out `<Hud />` is drawn with the bus held on, the test waits for the fetches to
settle, a `pointerdown` on the document unlocks the page, and the reader presses the HUD's Sign in button: the press
sounds (the context's buffer source is started) on the first press. On `main` it is dropped as late, and no source
starts.

Acceptance: `engine/ui/glass/cold-cues.acceptance.test.tsx`

## Review focus

- A page of many glass buttons: one warm effect and one interface listener per button, the key a lookup; the mixer
  fetches each file once a page. Check nothing scans the cue map per render per button.
- A visitor's mute on the door (`useVisitorStage` off) still fetches none of the glass's files.
- A cue that changes while the button is drawn (a button turned disabled, a kind changed) warms the new one and does
  not fetch the old one again.
