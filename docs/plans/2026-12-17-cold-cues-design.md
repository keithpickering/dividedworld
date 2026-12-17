Record, written 2026-12-17.

# A press's cue is fetched before the press: design

## 1. The ask

The owner, 2026-12-17: "Can we figure out why on the front door (logged out pages) the sign up/login screens do not play
their interface sounds the first time they are accessed via a hud button? Subsequent attempts play the sound fine." Then,
on the cause below: "Let's write up the plan and build here+pr if it's easy."

## 2. The cause

Every glass cue plays with a lateness bound: the hand voice (`btn.*`, `menu.open`, `dead`, `dialog.confirm`) 120ms,
the pane voice (`menu.back`, `pane.*`) 250ms (`engine/ui/glass/cues.ts`, `VOICES`). The mixer measures it from the call,
and a play whose file is not yet fetched and decoded waits for both, so its first play over a network is later than the
bound and is dropped (`engine/ui/audio/mixer.ts`, `play`). The mixer keeps the decoded file for the page's life, so
every later play is at once. That is the pattern the owner hears.

On a signed-out page nothing fetched the two cues the crossing plays:

- the press of the HUD's Sign in or Register button (`btn.secondary` or `btn.primary`, `engine/ui/glass/Button.tsx`),
  and
- the glass page's arrival, `menu.open` (`engine/ui/glass/Page.tsx`, played from an effect as the page mounts).

The HUD warms only the hand drawer's `pane.open` and `pane.close`, and only signed in (`engine/ui/frame/Hud.tsx`). The
glass page warms `pane.screen`, `pane.strip` and its fills, but at its own mount, after its `menu.open` is asked for,
and never `menu.back`. A signed-in board escapes by accident: Divided World's `menu.open` is the event band's opening
file (#1731), which an event band warms, and the Lens warms `btn.secondary`. A throwaway test on the real mixer showed
the mechanism: a file whose fetch takes 300ms, played with `lateMs: 120`, answers null the first time and sounds the
second.

## 3. What was decided

**A cue that answers a reader's press, or a page's arrival or leaving, is fetched before it is asked for, by the part
that will ask for it.** Three parts:

1. **A glass button warms the cue its press plays.** `GlassButton` warms the one cue its press would play as it is
   drawn now (its `cue`, else `dead` when disabled, `dialog.confirm` for a primary in a dialog, else `btn.<kind>`), and
   warms it again when that changes. A `cue={null}` warms nothing. This fixes the HUD's Sign in and Register and every
   glass button's first press with them (the sign-in screen's own Sign in), rather than the HUD naming the cues of the
   buttons it happens to draw today.
2. **The HUD warms `menu.open`**, signed in or out, beside the drawer's cues. The HUD is on every board page, and every
   crossing from a board into the glass plays `menu.open` on arrival.
3. **The glass page warms `menu.back`** beside its pane cues, so its first leaving is heard.

Every warm goes through `useWarmSoundsWhenInterfaceOn` as the glass's warms already do: only while the interface bus is
on, again each time it turns on, so a player with the interface sounds off fetches nothing, and a visitor's mute on the
door holds.

**Alternatives weighed.**

- *The HUD warms the cues of the buttons it draws* (`btn.primary`, `btn.secondary`). Smallest, but it leaves every other
  glass button's first press cold and ties the HUD to the buttons' cue rules. Rejected.
- *The glass page warms every hand cue it might play* (tabs, steps, toggles, dialogs: about forty files, some 1.4MB on a
  visit). Fetches what most pages never play. Rejected: the part that plays a cue knows it.
- *Loosen the lateness bound on a first play.* A late click is wrong, which is why the bound exists. Rejected.

**Cost at a busy instance.** A warm is per page and per file: the mixer fetches and decodes a file once a page however
many parts ask (`warmed`, keyed by bus and src). A page of many glass buttons adds one effect and one bus listener per
button, and the key is a lookup in the cue map, not a scan of it. Nothing grows with players, characters or Acts.

**The masks.** A warm is a fetch of a static file the instance ships, decided by which buttons a page draws and the
reader's own sound setting. Nothing is computed from a private fact.

**The layers.** Engine only (`engine/ui/glass/`, `engine/ui/frame/`). No instance file changes; the cue map is read
through `InstanceUi.glassSounds` as now.

## 4. Open

- The glass's other controls that ask for a cue on a press, `Tabs`, `Choice`, `Stepper`, `MenuBar`, the appearance
  rows' step and the dialogs' cues, warm nothing of their own either. They follow the same rule, part by part, and are
  filed as an issue to be planned with the owner.
