Record, written 2026-12-11.

# The front door's sound switch: design

The owner's three notes from trying the front door, settled with the owner in one session:

> Can we make the "game sounds" button in the lens work as expected on the front door?
>
> Banner toy sound (possibly interface sounds altogether) isn't working either.
>
> The "game sounds" button is a bit flawed in general since on desktop it doesn't do anything that isn't achieved by
> the lens, and on mobile it doesn't do anything without being unpressed and then pressed again, since one tap is
> required to start playing sound either way.

## 1. What is wrong today

Every signed-out page is the front door (`Board`, `Thread`, `Index`, `Profile`, `Record` and `SearchScreen` draw
`FrontDoor` for a visitor), so this is about the door alone.

- **The Lens's Game sounds toggle reads the account.** Laugh Track's and Steel Chair's effects
  (`instances/divided-world/ui/laugh-track/Effect.tsx`, `instances/divided-world/ui/steel-chair/Effect.tsx`) offer a
  `toggle` from `useGameSound()` (`engine/ui/audio/useGameSound.ts`). It reads and saves the signed-in account's
  `gameSound` through `usePreferenceSaves`. A visitor has no account, so on the door it reads off while the door's
  stage has the game bus on, and pressing it saves nothing and changes nothing.
- **The banner toy is on the interface bus, and a visitor's interface bus is always off.** The toy's sounds
  (`instances/divided-world/ui/sounds.ts`, `banner-toy.*`) are interface sounds (the fan-site banner design, section 12).
  `createSound`'s `applyBusesNow` (`engine/ui/audio/sound.ts`) sets only the game bus while no preference has been told,
  and a stage (`stageSound`) speaks only for the game bus. So a visitor's interface bus stays at the mixer's default,
  off, and the toy is silent on the door. Signed in, the toy works once Interface sounds is on in Settings (the owner
  confirmed the silence was signed out only).
- **The door's button says "on" before anything can be heard.** `FrontDoor`'s **Sound: on** starts on and is
  also the unlock (the front-door impact design, section 1). On a phone nothing sounds until a tap unlocks audio, and the
  first tap a visitor gives the button turns the sound off. They have to press it twice to hear anything. On a desk, the
  first click anywhere unlocks, so the button only repeats what the Lens's toggle would do.

## 2. What was decided

**The door's button shows what is heard** (the owner chose this over a "Turn sound on" call to action that becomes the
toggle, and over dropping the button). The door keeps one switch in memory, `wanted`, which starts on as today. The
button reads **Sound: on** (`aria-pressed="true"`) only while `wanted` is on *and* the page's audio is unlocked;
otherwise it reads **Sound: off**. A press sets `wanted` to the opposite of what the button shows:

| `wanted` | unlocked | the button reads | a press |
| --- | --- | --- | --- |
| on | no | Sound: off | sets `wanted` on (no change); the press is the gesture that unlocks, so it reads Sound: on |
| on | yes | Sound: on | sets `wanted` off |
| off | either | Sound: off | sets `wanted` on, and unlocks if not yet |

So on a phone the first tap on the button turns sound on, and on a desk the button reads **Sound: on** by itself after
the first click anywhere. If a browser refuses the unlock, the button stays **Sound: off**, which is true, and the next
press asks again (`createSound`'s gestures retry until one unlocks, #1235).

**One switch for the door's game and interface sounds.** The door stages both buses from `wanted`, so the banner toy
sounds on the door and the button mutes it. `SoundStage` gains `interfaceSound`. A stage that names it holds the
interface bus as it holds the game bus. A stage that leaves it out leaves the interface bus to the preference, so no
other caller changes. With no preference told, a staged bus plays at full volume, as the game bus already does.

**The Lens's toggle on the door is the same switch, called Sound** (the owner chose this over keeping "Game sounds",
which would be inexact on the door because it mutes the toy too). The door provides its switch through a context in
`engine/ui/staged.ts`, `StagedSoundCtx`, beside `StagedCtx`. `useGameSound()` returns the context's switch when one is
provided: `on` is what the door's button shows, `set` sets `wanted`, and `label` is `'Sound'`. Outside the door it
returns the account's setting as now, with `label` `'Game sounds'`. Both effects take their toggle's label from the
hook, so no card names the door.

**The button is drawn wherever the door can make a sound.** That is when a staged play's card has sounds, as today, or
when the instance's `ui.sounds` has any interface-bus slot (a theme's toy may be on the door through the address's
theme, and the engine does not know which theme has a toy).

**Signed in, nothing changes.** The Lens's toggle there is the account's Game sounds. Opening the Lens is itself a
gesture, so the page is unlocked by the time the toggle is seen.

Weighed and set aside:
- *A separate unlock prompt* ("Turn sound on" until unlocked, then the toggle). It behaves the same, with more words
  that change under the visitor.
- *No door button*, the Lens as the only mute. The toy has no Lens, so the door would have no way to mute it.
- *Queuing a one-shot asked for in the same gesture that unlocks* (so the first press on the toy sounds). The
  laugh-track design (section 1) chose that a one-shot asked before the unlock is skipped. This design leaves that rule
  alone. It is listed as open.

## 3. The rules this touches

- **No player is ever stuck.** Nothing new holds a visitor. The switch is in memory: a reload brings it back on, as it
  does today, and the button and the Lens's toggle each turn it either way. A refused unlock is asked again on the next
  press.
- **The fiction may lie; the log never does.** The button and the Lens's toggle are the glass and speak plainly. The
  button now says what a visitor hears, which it did not before. The door's Lens toggle is named **Sound** because it
  mutes more than the game.
- **A response never proves a private fact.** Nothing here reads or sends anything: the door is staged, and whether a
  page is unlocked is the visitor's own browser.
- **KayfaBB never knows which instance it runs.** All the changes are in the engine, except the two effects, which take
  their label from the engine's hook. No instance is named in the engine.
- **An accessible path costs what the obstacle costs.** The button stays a native button with `aria-pressed` and its
  visible words as its name. Captions are unchanged: a game sound is captioned whether or not it sounds, and an
  interface sound only while heard.
- **Weigh a design at the scale of a busy instance.** The door is staged. The unlock's listeners already exist, and
  one more subscriber per mounted hook costs nothing that grows with the instance.

## 4. Open

- The first press on the toy (or the first throw a click reaches) is silent, because a one-shot asked before the
  unlock is skipped and the unlock settles after the press's own handler runs. The owner may ask for a design that
  lets a one-shot asked in the unlocking gesture sound.
