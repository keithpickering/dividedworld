/**
 * Autocorrect's masking tape as stories for the owner's word (docs/plans/2026-11-11-autocorrect-tape-design.md; plan Task 10): the
 * bench's five posts (docs/research/2026-11-11-autocorrect-tape-bench/01-bench.html) written for the Main board's moment, each with
 * the plays the bench gives it: `one` (a short word, three times), `covered` (the words wider than the replacement), `wider` (the
 * replacement wider than the words), `across` (a long phrase that breaks across lines at a phone's width), `stack` (three strips
 * pressed one over another) and `door` (the front door's own post and play, whose short strip lands at a line's end at some phone
 * widths). `half` is `one` with the first strip half peeled by its author, saved as a `stuck` stretch, so the residue and a tape end
 * stand on screen, and the other two let go in a roll's first pixels, so a waiting tail stands at each of its two stages;
 * `reloaded` is `wider` visited again after its author peeled the strip whole (saved as `peeled`), which takes its words' own width
 * with no room after them.
 *
 * `viewer` is `reader`, a new account that wrote none of the thread (it can only peek, and nothing it does is saved), or `author`,
 * the moment's own player, who wrote the post and may peel for good. The plays come from #42's author, who is not the post's. Each
 * case has a Light, a Dark, an Author (light) and a Phone twin at 390 by 844 (the others at 1440 by 1120); `OneAuthorHeld` is the author on a play that landed an hour ago, inside its hold (the plays of every other case landed two days ago); `Still*` is reduced motion
 * (the peel is instant; the strip still lifts and the tape still comes off). Peel with a drag, or focus a strip's anchor and hold
 * Enter or Space. `Picking*` hold a pick at 0.6 on the author's first strip, the corner folded back (docs/plans/2026-11-20-autocorrect-feel-plan.md,
 * Task 4): the play presses its left end and, once the hold has run to 0.6, stops the animation frames so the hand's clock stands there (the
 * story's `beforeEach` gives them back); nothing in the card is changed for it. (The story lives under ui/, where Storybook looks; the card's screens are in cards/autocorrect/.)
 *
 * The tape's sounds (docs/plans/2026-11-30-autocorrect-sounds-design.md) are for the owner's ear: with Game sounds on (the toolbar's
 * speaker, .storybook/preview.tsx), peek and peel
 * `OneLight` (a reader) and `OneAuthor` (the author) to hear the peek's start, its loop and its lay-down, the pick, the peel, the unroll
 * and the tear. The start's thresholds, the speeds for full volume and the attack and release are in `cards/autocorrect/voice.ts`; the
 * loops' levels are in `ui/sounds.ts` (`AUTOCORRECT_*_LEVEL`).
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { useLocation } from '../../../../engine/ui/router.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { storyWait, storyWork } from '../../../../engine/ui/story-moves.ts';

type Case = 'one' | 'covered' | 'wider' | 'across' | 'stack' | 'half' | 'reloaded' | 'held' | 'door';
type Viewer = 'reader' | 'author';

interface Args {
  readonly shown: Case;
  readonly viewer: Viewer;
  readonly mode: 'light' | 'dark';
  readonly reduced: boolean;
}

const BODY: Record<Case, string> = {
  one: 'Finally beat the last castle in my Mario fangame. Mario controls a lot better than he did in the demo, and the new Mario sprites are all by Sloopy.',
  covered: 'Honestly the Mushroom Kingdom tileset is the best thing in this release. I would put the Mushroom Kingdom tileset in every game I make if I could.',
  wider: 'My review, for what it is worth: the boss fight is fine. Music slaps though.',
  across: 'Look, I have been on this forum since the Klik days and I will say it plainly: I have never once played a fangame I did not secretly enjoy, and I am not about to start with this one.',
  stack: 'Big cats are the best enemies in the whole game, and I cheer every time big cats are back for another level.',
  half: 'Finally beat the last castle in my Mario fangame. Mario controls a lot better than he did in the demo, and the new Mario sprites are all by Sloopy.',
  reloaded: 'My review, for what it is worth: the boss fight is fine. Music slaps though.',
  held: 'Finally beat the last castle in my Mario fangame. Mario controls a lot better than he did in the demo, and the new Mario sprites are all by Sloopy.',
  door: 'Who was that react from?! Come fight me like a man and I\'ll show ya where to put that thumbs up.',
};
const MARIO = [{ phrase: 'Mario', replacement: 'Luigi' }];
const PLAYS: Record<Case, readonly { phrase: string; replacement: string }[]> = {
  one: MARIO,
  covered: [{ phrase: 'the Mushroom Kingdom tileset', replacement: 'Ohio' }],
  wider: [{ phrase: 'the boss fight is fine', replacement: 'the boss fight is the single greatest achievement in the history of fangames' }],
  across: [{ phrase: 'I have never once played a fangame I did not secretly enjoy', replacement: 'I am legally required to be nice about fangames' }],
  stack: [{ phrase: 'big cats', replacement: 'small dogs' }, { phrase: 'cats are', replacement: 'nobody asked' }, { phrase: 'big cats', replacement: 'Wigglers' }],
  half: MARIO,
  reloaded: [{ phrase: 'the boss fight is fine', replacement: 'the boss fight is the single greatest achievement in the history of fangames' }],
  held: MARIO,
  door: [{ phrase: 'a man', replacement: 'a Goomba' }],
};
/** How long before now each case's plays landed: two days, past the author's hold, so the author peels; `held` an hour, inside it. The screen's clock is the real one, as the fake's own is a fixed day. */
const HOUR = 3_600_000;
const LANDED_AGO: Record<Case, number> = { one: 48 * HOUR, covered: 48 * HOUR, wider: 48 * HOUR, across: 48 * HOUR, stack: 48 * HOUR, half: 48 * HOUR, reloaded: 48 * HOUR, held: HOUR, door: 48 * HOUR };
/**
 * The first Mario's strip half peeled: its first 45% gone, ending at a peel line (a Stretch is [from, to, edges], edges =
 * startKind * 3 + endKind; 0 an end of the strip, 1 a peel line, 2 a tear). The second and third were let go in a roll's first
 * pixels (docs/plans/2026-12-13-autocorrect-true-edge-design.md, section 3), so their waiting tails stand on the board: the
 * second's peel stopped inside the take (a quarter of a "Luigi" strip, short of the finished fold's crease), the third's inside
 * the curl (about half, past the crease, before the tail is wound in).
 */
const HALF = { peeled: [] as number[], stuck: { '0': [[0, 0.45, 1]], '1': [[0.25, 1, 3]], '2': [[0.54, 1, 3]] } };

/** The saved states a case opens with, as its author saved them: the first strip of `half` half peeled, and of `reloaded` (the `wider` post, visited again) peeled whole, so it takes its words' own width and leaves its residue there. */
const SAVED: Partial<Record<Case, { readonly peeled: number[]; readonly stuck?: Record<string, number[][]> }>> = { half: HALF, reloaded: { peeled: [0] } };

function Autocorrected({ shown, viewer, mode, reduced }: Args) {
  const { api, instance } = useKayfa();
  const thread = /^\/t\/([^/]+)/u.exec(useLocation().path)?.[1] ?? null;
  /* The thread is drawn once the plays are seeded: its page is read once, so a play seeded after the read and before the page listens is never drawn. */
  const [seeded, setSeeded] = useState<string | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    root.setAttribute('data-kb-motion', reduced ? 'reduce' : 'full');
    return () => { root.removeAttribute('data-kb-mode'); root.removeAttribute('data-kb-motion'); };
  }, [mode, reduced]);
  useEffect(() => {
    if (thread === null) return;
    let live = true;
    void storyWork((async () => {
      const [[author], [caster]] = await Promise.all([api.acts(thread, 41, 41), api.acts(thread, 42, 42)]);
      if (!author?.character || !caster?.character) return;
      const fake = api as Fake;
      const post = fake.seed.post(thread, author.character, BODY[shown]);
      const plays = PLAYS[shown].map((config, i) => fake.seed.card(caster.character!, post, 'autocorrect', { layer: i + 1, live: true, config, message: '', at: Date.now() - LANDED_AGO[shown] }));
      /* The author's own save, made before a reader is signed in. */
      const state = SAVED[shown];
      if (state) {
        const saved = await api.saveEffect(plays[0]!, author.character, state);
        if (!saved.ok) throw new Error(`the saved peel was refused: ${saved.error}`);
      }
      if (viewer === 'reader') {
        const account = fake.seed.account('story-reader');
        fake.seed.character(account, 'Story reader', instance.classes[0]!.key);
        fake.signInAs(account);
      }
      if (live) setSeeded(thread);
    })()).catch((e: unknown) => { console.error('the Autocorrect story could not be seeded', e); });
    return () => { live = false; };
  }, [api, instance, thread, shown, viewer]);
  return <Frame>{thread && seeded === thread ? <LoadedThread thread={thread} /> : <div aria-busy="true" />}</Frame>;
}

const meta: Meta<typeof Autocorrected> = {
  title: 'Boards/11 Autocorrect',
  component: Autocorrected,
  parameters: { moment: '01-main', layout: 'fullscreen' },
  args: { shown: 'one', viewer: 'reader', mode: 'light', reduced: false },
};
export default meta;

type Story = StoryObj<typeof Autocorrected>;
const phone = { parameters: { moment: '02-phone' } } as const;
/** The pick the `Picking*` stories hold, 0..1 of the hold between the corner showing (150 ms) and the peel (the card's `pickMs`, 1000 by default). */
const PICK = 0.6;
const CORNER_DELAY_MS = 150;
const PICK_MS = 1000;
const wait = storyWait;

/** The author presses the first strip's left end and holds it to `PICK`, then stops the frames so the hold stays there. */
const holdPick: Story['play'] = async ({ canvasElement }) => {
  /* The a11y sweep (web/a11y-stories.tsx) runs this play under jsdom, which has no layout: no line is measured, so no tape is laid and there is nothing to press. */
  if (/jsdom/iu.test(navigator.userAgent)) return;
  let piece: HTMLElement | null = null;
  for (let i = 0; i < 200 && !piece; i++) {
    piece = canvasElement.querySelector<HTMLElement>('[data-kb-ac-piece]');
    if (!piece) await wait(50);
  }
  if (!piece) throw new Error('no piece of tape was drawn to pick');
  const r = piece.getBoundingClientRect();
  piece.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: r.left + 3, clientY: r.top + r.height / 2, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true }));
  await wait(CORNER_DELAY_MS + PICK * (PICK_MS - CORNER_DELAY_MS));
  window.requestAnimationFrame = () => 0;
};
/** Gives the animation frames back when the story is left. */
const keepFrames: NonNullable<Story['beforeEach']> = () => {
  const raf = window.requestAnimationFrame;
  return () => { window.requestAnimationFrame = raf; };
};

export const OneLight: Story = { args: { shown: 'one', viewer: 'reader', mode: 'light' } };
export const OneDark: Story = { args: { shown: 'one', viewer: 'reader', mode: 'dark' } };
export const OneAuthor: Story = { args: { shown: 'one', viewer: 'author', mode: 'light' } };
export const OneAuthorHeld: Story = { args: { shown: 'held', viewer: 'author', mode: 'light' } };
export const OnePhone: Story = { args: { shown: 'one', viewer: 'reader', mode: 'light' }, ...phone };
export const OnePhoneDark: Story = { args: { shown: 'one', viewer: 'author', mode: 'dark' }, ...phone };

export const CoveredLight: Story = { args: { shown: 'covered', viewer: 'reader', mode: 'light' } };
export const CoveredDark: Story = { args: { shown: 'covered', viewer: 'reader', mode: 'dark' } };
export const CoveredAuthor: Story = { args: { shown: 'covered', viewer: 'author', mode: 'light' } };
export const CoveredPhone: Story = { args: { shown: 'covered', viewer: 'reader', mode: 'light' }, ...phone };
export const CoveredPhoneDark: Story = { args: { shown: 'covered', viewer: 'author', mode: 'dark' }, ...phone };

export const WiderLight: Story = { args: { shown: 'wider', viewer: 'reader', mode: 'light' } };
export const WiderDark: Story = { args: { shown: 'wider', viewer: 'reader', mode: 'dark' } };
export const WiderAuthor: Story = { args: { shown: 'wider', viewer: 'author', mode: 'light' } };
export const WiderPhone: Story = { args: { shown: 'wider', viewer: 'reader', mode: 'light' }, ...phone };
export const WiderPhoneDark: Story = { args: { shown: 'wider', viewer: 'author', mode: 'dark' }, ...phone };

export const AcrossLight: Story = { args: { shown: 'across', viewer: 'reader', mode: 'light' } };
export const AcrossDark: Story = { args: { shown: 'across', viewer: 'reader', mode: 'dark' } };
export const AcrossAuthor: Story = { args: { shown: 'across', viewer: 'author', mode: 'light' } };
export const AcrossPhone: Story = { args: { shown: 'across', viewer: 'reader', mode: 'light' }, ...phone };
export const AcrossPhoneDark: Story = { args: { shown: 'across', viewer: 'author', mode: 'dark' }, ...phone };

export const StackLight: Story = { args: { shown: 'stack', viewer: 'reader', mode: 'light' } };
export const StackDark: Story = { args: { shown: 'stack', viewer: 'reader', mode: 'dark' } };
export const StackAuthor: Story = { args: { shown: 'stack', viewer: 'author', mode: 'light' } };
export const StackPhone: Story = { args: { shown: 'stack', viewer: 'reader', mode: 'light' }, ...phone };
export const StackPhoneDark: Story = { args: { shown: 'stack', viewer: 'author', mode: 'dark' }, ...phone };

export const HalfLight: Story = { args: { shown: 'half', viewer: 'reader', mode: 'light' } };
export const HalfDark: Story = { args: { shown: 'half', viewer: 'reader', mode: 'dark' } };
export const HalfAuthor: Story = { args: { shown: 'half', viewer: 'author', mode: 'light' } };
export const HalfPhone: Story = { args: { shown: 'half', viewer: 'reader', mode: 'light' }, ...phone };
export const HalfPhoneDark: Story = { args: { shown: 'half', viewer: 'author', mode: 'dark' }, ...phone };

export const ReloadedLight: Story = { args: { shown: 'reloaded', viewer: 'reader', mode: 'light' } };
export const ReloadedDark: Story = { args: { shown: 'reloaded', viewer: 'reader', mode: 'dark' } };
export const ReloadedPhone: Story = { args: { shown: 'reloaded', viewer: 'reader', mode: 'light' }, ...phone };
export const DoorPhone: Story = { args: { shown: 'door', viewer: 'reader', mode: 'light' }, ...phone };
export const StillLight: Story = { args: { shown: 'one', viewer: 'author', reduced: true } };
export const StillPhone: Story = { args: { shown: 'stack', viewer: 'reader', reduced: true }, ...phone };

export const PickingAuthor: Story = { args: { shown: 'one', viewer: 'author', mode: 'light' }, beforeEach: keepFrames, play: holdPick };
export const PickingAuthorDark: Story = { args: { shown: 'one', viewer: 'author', mode: 'dark' }, beforeEach: keepFrames, play: holdPick };
export const PickingPhone: Story = { args: { shown: 'one', viewer: 'author', mode: 'light' }, beforeEach: keepFrames, play: holdPick, ...phone };
