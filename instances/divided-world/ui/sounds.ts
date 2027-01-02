/**
 * Divided World's sounds: Fan Site's banner toy's (on the interface bus), the audience's laugh track, Steel Chair's (the chair's and its other objects'), It's Curtains', Below the Fold's, Autocorrect's, the sponge's (Whoops!'s and Graffiti's), Graffiti's spray can, Whoops!'s ink's and Deplatformer's, each with its caption and the ink of its dot.
 * The files are in `sounds/`, listed in `sounds/sounds.json` (tools/check-sounds.mjs holds the two to each other); Tune It Out's four are made in the page and have none.
 * Each sound says whether its caption is important or incidental (docs/plans/2026-12-11-caption-levels-design.md, section 2): at the Captions setting's Important level, only the important ones are shown.
 * The engine plays them on the game bus (engine/ui/audio/types.ts), each with the `gain` that brings its measured
 * loudness (the manifest's `lufs` and `peak`, written by tools/measure-sounds.mjs) to the same level.
 */
import type { SoundsUi, SoundSlot } from '../../../engine/ui/audio/types.ts';
import type { CaptionKind } from '../../../engine/ui/audio/captions.ts';
import manifest from './sounds/sounds.json' with { type: 'json' };
import { PEPPERONI_INK } from './landing-sounds.ts';
import laugh1 from './sounds/laugh-1.mp3?url';
import laugh2 from './sounds/laugh-2.mp3?url';
import laugh3 from './sounds/laugh-3.mp3?url';
import cheer1 from './sounds/cheer-1.mp3?url';
import cheer2 from './sounds/cheer-2.mp3?url';
import cheer3 from './sounds/cheer-3.mp3?url';
import boo1 from './sounds/boo-1.mp3?url';
import boo2 from './sounds/boo-2.mp3?url';
import boo3 from './sounds/boo-3.mp3?url';
import titter from './sounds/titter.mp3?url';
import ooh from './sounds/ooh.mp3?url';
import grumble from './sounds/grumble.mp3?url';
import steelChairHit from './sounds/steel-chair-hit.mp3?url';
import steelChairSettle1 from './sounds/steel-chair-settle-1.mp3?url';
import steelChairSettle2 from './sounds/steel-chair-settle-2.mp3?url';
import steelChairSettle3 from './sounds/steel-chair-settle-3.mp3?url';
import steelChairSettle4 from './sounds/steel-chair-settle-4.mp3?url';
import steelChairCanSettle1 from './sounds/steel-chair-can-settle-1.mp3?url';
import steelChairCanSettle2 from './sounds/steel-chair-can-settle-2.mp3?url';
import steelChairLadderSettle1 from './sounds/steel-chair-ladder-settle-1.mp3?url';
import steelChairLadderSettle2 from './sounds/steel-chair-ladder-settle-2.mp3?url';
import steelChairExtinguisherHit from './sounds/steel-chair-extinguisher-hit.mp3?url';
import steelChairExtinguisherSettle1 from './sounds/steel-chair-extinguisher-settle-1.mp3?url';
import steelChairExtinguisherSettle2 from './sounds/steel-chair-extinguisher-settle-2.mp3?url';
import steelChairExtinguisherHiss from './sounds/steel-chair-extinguisher-hiss.mp3?url';
import itsCurtainsDrumroll from './sounds/its-curtains-drumroll.mp3?url';
import itsCurtainsCrash from './sounds/its-curtains-crash.mp3?url';
import itsCurtainsWhoosh from './sounds/its-curtains-whoosh.mp3?url';
import itsCurtainsTada from './sounds/its-curtains-tada.mp3?url';
import presentRattleLoop from './sounds/present-rattle-loop.mp3?url';
import presentPop from './sounds/present-pop.mp3?url';
import presentFizzle from './sounds/present-fizzle.mp3?url';
import kickMeThud from './sounds/kick-me-thud.mp3?url';
import kickMeRip from './sounds/kick-me-rip.mp3?url';
import belowTheFoldOpen from './sounds/below-the-fold-open.mp3?url';
import belowTheFoldClose from './sounds/below-the-fold-close.mp3?url';
import belowTheFoldSlam from './sounds/below-the-fold-slam.mp3?url';
import chipMurmur from './sounds/chip/chip-murmur.wav?url';
import chipLaugh from './sounds/chip/chip-laugh.wav?url';
import chipCheer from './sounds/chip/chip-cheer.wav?url';
import chipBoo from './sounds/chip/chip-boo.wav?url';
import eventOpen from './sounds/event/event-open.wav?url';
import eventLatch from './sounds/event/event-latch.wav?url';
import eventBlade from './sounds/event/event-blade.wav?url';
import eventArrive from './sounds/event/event-arrive.wav?url';
import eventEmpty from './sounds/event/event-empty.wav?url';
import eventHitFace from './sounds/event/event-hit-face.wav?url';
import eventHitHeel from './sounds/event/event-hit-heel.wav?url';
import eventHitJabroni from './sounds/event/event-hit-jabroni.wav?url';
import eventHitTechnician from './sounds/event/event-hit-technician.wav?url';
import eventHitTweener from './sounds/event/event-hit-tweener.wav?url';
import eventHitLurker from './sounds/event/event-hit-lurker.wav?url';
import eventHitDebut from './sounds/event/event-hit-debut.wav?url';
import eventHitMoveLand from './sounds/event/event-hit-move-land.wav?url';
import eventHitMoveMet from './sounds/event/event-hit-move-met.wav?url';
import eventHitMoveDrain from './sounds/event/event-hit-move-drain.wav?url';
import eventHitMoveStruck from './sounds/event/event-hit-move-struck.wav?url';
import eventHitMoveShort from './sounds/event/event-hit-move-short.wav?url';
import eventHitMoveHandover from './sounds/event/event-hit-move-handover.wav?url';
import landingThrowSweet from './sounds/landing/landing-throw-sweet.wav?url';
import landingThrowSalty from './sounds/landing/landing-throw-salty.wav?url';
import landingThrowPepperoni from './sounds/landing/landing-throw-pepperoni.wav?url';
import landingThrowBack from './sounds/landing/landing-throw-back.wav?url';
import landingHitSweet from './sounds/landing/landing-hit-sweet.wav?url';
import landingHitSalty from './sounds/landing/landing-hit-salty.wav?url';
import landingHitPepperoni from './sounds/landing/landing-hit-pepperoni.wav?url';
import landingHitBack from './sounds/landing/landing-hit-back.wav?url';
import autocorrectPeekStart from './sounds/autocorrect-peek-start.mp3?url';
import autocorrectPeekFast1 from './sounds/autocorrect-peek-fast-1.mp3?url';
import autocorrectPeekFast2 from './sounds/autocorrect-peek-fast-2.mp3?url';
import autocorrectPeekSlowLoop from './sounds/autocorrect-peek-slow-loop.mp3?url';
import autocorrectPick from './sounds/autocorrect-pick.mp3?url';
import autocorrectRollLoop from './sounds/autocorrect-roll-loop.mp3?url';
import autocorrectPop from './sounds/autocorrect-pop.mp3?url';
import spongeDrag from './sounds/sponge-drag-loop.mp3?url';
import spongePops from './sounds/sponge-pops-loop.mp3?url';
import spongeDrips from './sounds/sponge-drips-loop.mp3?url';
import graffitiSpray from './sounds/graffiti-spray.mp3?url';
import whoopsGoop from './sounds/whoops-goop-loop.mp3?url';
import whoopsSplat from './sounds/whoops-splat.mp3?url';
import bannerToyJump from './sounds/banner-toy-jump.mp3?url';
import bannerToyBump from './sounds/banner-toy-bump.mp3?url';
import bannerToyRise from './sounds/banner-toy-rise.mp3?url';
import bannerToyCoin from './sounds/banner-toy-coin.mp3?url';
import bannerToyBounce from './sounds/banner-toy-bounce.mp3?url';
import mayhem from './sounds/music/mayhem.mp3?url';
import overdrive from './sounds/music/overdrive.mp3?url';
import deplatformerJump from './sounds/deplatformer-jump.mp3?url';
import deplatformerLand from './sounds/deplatformer-land.mp3?url';
import deplatformerStep from './sounds/deplatformer-step.mp3?url';
import deplatformerFall from './sounds/deplatformer-fall.mp3?url';
import deplatformerFlop from './sounds/deplatformer-flop.mp3?url';
import deplatformerSlip from './sounds/deplatformer-slip.mp3?url';
import deplatformerHoseLoop from './sounds/deplatformer-hose-loop.mp3?url';
import deplatformerGet from './sounds/deplatformer-get.mp3?url';
import deplatformerSend from './sounds/deplatformer-send.mp3?url';
import deplatformerAway from './sounds/deplatformer-away.mp3?url';
import deplatformerBell from './sounds/deplatformer-bell.mp3?url';
import deplatformerChair from './sounds/deplatformer-chair.mp3?url';
import deplatformerSquash from './sounds/deplatformer-squash.mp3?url';
import deplatformerShove from './sounds/deplatformer-shove.mp3?url';
import deplatformerStar from './sounds/deplatformer-star.mp3?url';
import deplatformerRise from './sounds/deplatformer-rise.mp3?url';
import deplatformerGearsLoop from './sounds/deplatformer-gears-loop.mp3?url';
import deplatformerTune from './sounds/music/deplatformer.mp3?url';
import deplatformerFanfare from './sounds/music/deplatformer-star.mp3?url';
import { MUSIC_FADE_MS } from './adflock/music.ts';
import { GLASS_URLS } from './glass-urls.ts';
import boardNavigate from './sounds/board/board-navigate.wav?url';
import boardLand from './sounds/board/board-land.wav?url';
import boardLandStill from './sounds/board/board-land-still.wav?url';
import adflockChord from './sounds/adflock/adflock-chord.wav?url';
import adflockDing from './sounds/adflock/adflock-ding.wav?url';
import adflockChimes from './sounds/adflock/adflock-chimes.wav?url';
import adflockError from './sounds/adflock/adflock-error.wav?url';
import adflockSqueak from './sounds/adflock/adflock-squeak.wav?url';
import adflockGrowl from './sounds/adflock/adflock-growl.wav?url';
import adflockStomploop from './sounds/adflock/adflock-stomp-loop.wav?url';
import adflockWhoosh from './sounds/adflock/adflock-whoosh.wav?url';
import adflockBlip from './sounds/adflock/adflock-blip.wav?url';
import adflockBonk from './sounds/adflock/adflock-bonk.wav?url';
import adflockWhiff from './sounds/adflock/adflock-whiff.wav?url';
import adflockFanfare from './sounds/adflock/adflock-fanfare.wav?url';
import adflockWahwah from './sounds/adflock/adflock-wahwah.wav?url';
import cutBlade from './sounds/cut-to-pieces/cut-to-pieces-blade.wav?url';
import cutBurst from './sounds/cut-to-pieces/cut-to-pieces-burst.wav?url';
import cutClick from './sounds/cut-to-pieces/cut-to-pieces-click.wav?url';
import cutDrop from './sounds/cut-to-pieces/cut-to-pieces-drop.wav?url';
import cutFinish from './sounds/cut-to-pieces/cut-to-pieces-finish.wav?url';
import { barsBytes, cardBytes, hissBytes, weatherBytes } from './tune-it-out/audio.ts';

const LAUGH = 'The audience laughs';
const CHEER = 'The audience cheers';
const BOO = 'The audience boos';
/** The landings: the chair's settles, the ladder's, and the can-settle takes, which are the lid landing out of sight a beat after the can leaves (steel-chair/Effect.tsx plays them LID_LANDS_MS after the hit). The can itself uses the chair's sounds. They share one caption, so the caption stack counts them on one line. */
const CLATTER = 'Clatter';
const CLUNK = 'Clunk';
const SLAMS = 'Door slams';
/** The sponge's caption, shared by every sponge slot (the drag, the suds and the drips): the cleaning is one thing, so the caption stack shows one line while it goes on (useSponge holds it, and the loops' holds fold into it). Whoops!'s goop and splat keep their own. */
const SCRUB = 'Sponge scrubs';

/** The loudness every sound is brought to, in LUFS. */
export const TARGET_LUFS = -18;
/** The peak no sound is brought above, in dBFS. */
export const CEILING_DBFS = -1;

/** A multiplier that brings a sound to TARGET_LUFS, and no further than puts its peak at CEILING_DBFS. */
export function gainOf(m: { lufs: number; peak: number }): number {
  return 10 ** (Math.min(TARGET_LUFS - m.lufs, CEILING_DBFS - m.peak) / 20);
}

const measured = new Map(manifest.map((e) => [e.file, e]));

/* `level` is a mix the design sets on top of the loudness the manifest brings a sound to, as the owner tuned It's Curtains' four (2026-11-25). */
const slot = (key: string, file: string, src: string, caption: string, ink: string, captionKind: CaptionKind, { loop, level = 1, tone, glideMs, resonance, loopFrom, bus = 'game' }: { readonly loop?: true; readonly loopFrom?: number; readonly level?: number; readonly tone?: true; readonly glideMs?: number; readonly resonance?: NonNullable<SoundSlot['resonance']>; readonly bus?: SoundSlot['bus'] } = {}): SoundSlot => {
  const m = measured.get(file);
  if (!m) throw new Error(`sounds/sounds.json has no entry for ${file} (tools/check-sounds.mjs holds that there is one)`);
  return Object.freeze({ key, src, bus, caption, captionKind, ink, gain: gainOf(m) * level, ...(loop ? { loop } : {}), ...(tone ? { tone } : {}), ...(glideMs !== undefined ? { glideMs } : {}), ...(resonance ? { resonance } : {}), ...(loopFrom !== undefined ? { loopFrom } : {}) });
};
/** The gain of a landing throw: the air is played as the file was made, the file holding its own mix under the hit (as GLASS_LEVEL and BOARD_LEVEL are levels and not loudnesses); the manifest's loudness would bring it up to the hit's. */
export const LANDING_THROW_GAIN = 1;
const throwSlot = (...a: Parameters<typeof slot>): SoundSlot => Object.freeze({ ...slot(...a), gain: LANDING_THROW_GAIN });

/** One of Deplatformer's: its file is in the manifest, and its gain is the level given and not the manifest's loudness. */
const leveled = (gain: number, ...a: Parameters<typeof slot>): SoundSlot => Object.freeze({ ...slot(...a), gain });

/*
 * Tune It Out's sounds are made in the page (tune-it-out/audio.ts), so they have no file, no manifest entry and no measured loudness: `level` is the gain they are mixed at, set by ear
 * against the files'. The three channels' are placeholders, as their pictures are (tune-it-out/channels.ts); the owner's clips bring their own sound.
 */
const made = (key: string, bytes: () => ArrayBuffer, caption: string, captionKind: CaptionKind, level: number): SoundSlot => Object.freeze({ key, src: `generated:${key}`, bus: 'game', caption, captionKind, ink: 'var(--kb-salty)', gain: level, loop: true, bytes });

/*
 * The glass's sounds (docs/plans/2026-12-14-glass-sounds-plan.md, Task 4): the WAVs make.mjs writes in sounds/glass/. The files hold the set's mix, so a slot's gain is a level and not
 * its file's measured loudness. Both levels are tuned by ear.
 */
/** The level of every glass sound but the menu's two. Two knobs on purpose: the menu's two sounds are set apart from the rest (design section 10), so each can be tuned without the other. */
export const GLASS_LEVEL = 0.5;
/** The level of the menu's two sounds, glass.menu-open and glass.menu-back (design section 10): a knob of its own, not GLASS_LEVEL's twin. */
export const GLASS_MENU_LEVEL = 0.5;
/** The board's click (docs/plans/2026-12-16-board-click-plan.md, Task 3): the level of board.navigate, a knob of its own. The file is the sound card's whole signal, so this is a level and not its measured loudness; the owner sets it by ear. */
export const BOARD_LEVEL = 1;
/** A post's stamp (docs/plans/2026-12-20-press-and-landing-sounds-plan.md, Task 4): the level of board.land and board.land-still, a knob of its own. As the click's, the files are the sound card's whole signal, so this is a level and not their measured loudness; the owner sets it by ear. */
export const LAND_LEVEL = 10 ** (-3 / 20);
/** AdFlock's sounds (docs/plans/2026-12-19-adflock-toys-plan.md, Task 4): the level of every `adflock.` slot, a knob of its own. The files hold the bench's mix (docs/research/2026-12-19-adflock-toys/bench.html), so this is a level and not their measured loudness; the owner sets it by ear. */
export const ADFLOCK_LEVEL = 0.6;
/** Cut to Pieces' sounds (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 3): the level of every `cutToPieces.` slot, a knob of its own. The files are the sound card's whole signal (ui/sounds/cut-to-pieces/make.mjs), so this is a level and not their measured loudness; the owner sets it by ear. */
export const CUT_LEVEL = 0.6;
const glassUrl = (name: string): string => {
  const url = GLASS_URLS[name];
  if (url === undefined) throw new Error(`glass-urls.ts has no file ${name}.wav`);
  return url;
};
const glass = (name: string, caption: string, level: number = GLASS_LEVEL, src: string = glassUrl(name)): SoundSlot => Object.freeze({ key: `glass.${name}`, src, bus: 'interface', caption, captionKind: 'incidental', ink: '', gain: level });
const glassSlots: readonly SoundSlot[] = [
  ...['excitedPositive', 'calmPositive', 'boredNegative', 'excitedNegative'].flatMap((q) => [glass(`press-${q}`, 'Click'), glass(`land-${q}`, 'Reaction lands')]),
  ...[1, 2, 3].map((i) => glass(`tick-${i}`, 'Countdown ticks')),
  ...Array.from({ length: 12 }, (_, i) => glass(`tab-${i}`, 'Click')),
  glass('subtab-0', 'Click'), glass('subtab-1', 'Click'),
  ...Array.from({ length: 12 }, (_, i) => glass(`step-${i}`, 'Click')),
  glass('undo', 'Click'), glass('picker-open', 'Click'), glass('picker-close', 'Click'),
  glass('menu-open', 'Menu opens', GLASS_MENU_LEVEL, eventOpen), /* the menu's opening is the event band's opening, one file (issue #1731), so it has no file of the glass's own */ glass('menu-back', 'Menu closes', GLASS_MENU_LEVEL),
  ...['smooth', 'snappy'].flatMap((f) => ['left', 'right'].flatMap((side) => [glass(`screen-${f}-${side}`, 'Screen slides in'), glass(`strip-${f}-${side}`, 'Screen slides in')])),
  ...['smooth', 'snappy', 'still'].flatMap((f) => [glass(`dialog-open-${f}`, 'Dialog opens'), glass(`dialog-close-${f}`, 'Dialog closes')]),
  ...['smooth', 'snappy', 'still'].flatMap((f) => [glass(`pane-open-${f}`, 'Pane opens'), glass(`pane-close-${f}`, 'Pane closes')]),
  glass('confirm', 'Click'), glass('primary', 'Click'), glass('secondary', 'Click'), glass('quiet', 'Click'), glass('link', 'Link tap'), glass('dead', 'Click'),
  ...Array.from({ length: 4 }, (_, i) => glass(`fill-text-${i}`, 'Click')), ...Array.from({ length: 4 }, (_, i) => glass(`fill-set-${i}`, 'Click')),
  ...Array.from({ length: 10 }, (_, i) => glass(`fill-count-${i}`, 'Click')),
  glass('toggle-on', 'Click'), glass('toggle-off', 'Click'), glass('toast', 'Alert chimes'), glass('refusal', 'Refused'),
  glass('arm-sweet', 'Sweet card armed'), glass('arm-salty', 'Salty card armed'), glass('arm-pepperoni', 'Pepperoni card armed'),
];

/**
 * The pick-up, at every peek's start: three soft ticks of tape, 270 ms (the owner's take, 2026-11-30), too short to measure (−70 LUFS), so its gain comes from
 * its peak alone and would put it about 8 dB over the loop. This brings it to about 2 dB over the loop: tuned by ear (design section 4).
 */
const AUTOCORRECT_START_LEVEL = 0.5;
/** The peek's loop, under its start: tuned by ear (design section 4). */
const AUTOCORRECT_PEEK_LEVEL = 0.9;
/** The lay-down's loop, faint: tuned by ear (design section 4). */
const AUTOCORRECT_SETTLE_LEVEL = 0.35;
/** The corner's loop, the peek's tape under a pick's corner as it lifts, below the peel's roll that follows it: tuned by ear (design section 4). */
const AUTOCORRECT_CORNER_LEVEL = 0.5;
/** The unroll's loop, softer than the peel's: tuned by ear (design section 4). */
const AUTOCORRECT_UNROLL_LEVEL = 0.6;
/** The drag loop: tuned by ear (design section 5). */
const SPONGE_DRAG_LEVEL = 0.5;
/** The suds' pops loop: tuned by ear (design section 5). */
const SPONGE_POPS_LEVEL = 0.25;
/** The drag's pitch glide, in milliseconds: the time constant of its rate and tone changes, short enough that the sound follows the hand and long enough that a turn of the stroke does not click (docs/plans/2026-11-30-sponge-friction-design.md, decision 4). */
const SPONGE_DRAG_GLIDE_MS = 20;
/** The panel ring under the drag, the owner's "nice at 0.3" (docs/plans/2026-11-30-sponge-friction-design.md, decision 3): a plate's base pitch in Hz. */
const SPONGE_RING_BASE_HZ = 260;
/** The panel ring's decay, in seconds. */
const SPONGE_RING_DECAY_S = 0.9;
/** The panel ring's damping: how much faster its higher modes die than its base. */
const SPONGE_RING_DAMPING = 0.6;
/** The panel ring's plate aspect, the ratio that spreads its modes. */
const SPONGE_RING_ASPECT = 0.62;
/** The panel ring's wet mix: how much of the ring joins the dry drag. */
const SPONGE_RING_WET = 0.3;
/** The drips loop's mix. The file is the denoised copy (docs/plans/2026-11-30-sponge-friction-design.md, decision 5), measured -30.8 LUFS, peak -3.8 dBFS; this level makes gainOf(file) x level equal main's drips' (gainOf at -29.9 LUFS, -3.2 dBFS, times 0.3) to within 0.1 dB, so the drips sound as the owner heard them. */
const SPONGE_DRIPS_LEVEL = 0.28;
/** The drag's ring as the engine's resonance field takes it. */
const SPONGE_DRAG_RESONANCE = Object.freeze({ baseHz: SPONGE_RING_BASE_HZ, decayS: SPONGE_RING_DECAY_S, damping: SPONGE_RING_DAMPING, aspect: SPONGE_RING_ASPECT, wet: SPONGE_RING_WET });
/** The ink's squelch loop: tuned by ear (design section 5). */
const WHOOPS_GOOP_LEVEL = 0.4;
/** The ink's splat: tuned by ear (design section 5). */
const WHOOPS_SPLAT_LEVEL = 0.6;

/**
 * AdFlock's cracktro music (docs/plans/2026-12-19-adflock-toys-plan.md, Task 6): the two tracks play as the files were mixed, brought to TARGET_LUFS by their measured loudness (gainOf:
 * -7.5 dB for Mayhem, -6.4 dB for Overdrive, the manifest's -10.5 and -11.6 LUFS), times this knob, which is 1. Each loops from the start of bar 8 (docs/research/2026-12-19-adflock-toys/README.md), and
 * its gain follows the window's fade over `MUSIC_FADE_MS`: a time constant of a third of it, which brings a gain change to 95% in the fade.
 */
export const ADFLOCK_MUSIC_LEVEL = 1;
/**
 * Deplatformer's noises (docs/plans/2027-01-01-deplatformer-plan.md, Task 6): the files hold the bench's mix (docs/research/2026-12-31-deplatformer/), so a gain is a level and not a measured loudness,
 * this knob times the bench's own level for each. The bench played the chair's hit as its file was made and the game brings it down by gainOf to 0.68; the same step for all keeps the bench's
 * balance with the chair. The owner sets it by ear.
 */
export const DEPLATFORMER_LEVEL = 0.7;
/** The level of Deplatformer's tune and star fanfare, a knob of its own: the two files hold the bench's two levels (ui/deplatformer/music/make.mjs). The owner sets it by ear. */
export const DEPLATFORMER_MUSIC_LEVEL = 0.7;
/**
 * Fan Site's banner toy (docs/plans/2026-12-07-fan-site-banner-design.md, sections 12 to 14): sounds the board itself makes, apart from the game, so they are on the
 * interface bus, captioned only while they sound (the owner, 2026-12-07). The bump and the coin are shorter than the 400 ms loudness gate, so they measure
 * -70 LUFS and gainOf brings them up by their peak alone; looped ten times they measure -13.5 and -8.3 LUFS, and these levels bring that to TARGET_LUFS.
 */
const BANNER_TOY_BUMP_LEVEL = 0.669;
const BANNER_TOY_COIN_LEVEL = 0.324;

export const sounds: SoundsUi = Object.freeze({
  slots: Object.freeze([
    slot('laugh-track.laugh-1', 'laugh-1.mp3', laugh1, LAUGH, 'var(--kb-pepperoni)', 'important'),
    slot('laugh-track.laugh-2', 'laugh-2.mp3', laugh2, LAUGH, 'var(--kb-pepperoni)', 'important'),
    slot('laugh-track.laugh-3', 'laugh-3.mp3', laugh3, LAUGH, 'var(--kb-pepperoni)', 'important'),
    slot('laugh-track.cheer-1', 'cheer-1.mp3', cheer1, CHEER, 'var(--kb-sweet)', 'important'),
    slot('laugh-track.cheer-2', 'cheer-2.mp3', cheer2, CHEER, 'var(--kb-sweet)', 'important'),
    slot('laugh-track.cheer-3', 'cheer-3.mp3', cheer3, CHEER, 'var(--kb-sweet)', 'important'),
    slot('laugh-track.boo-1', 'boo-1.mp3', boo1, BOO, 'var(--kb-salty)', 'important'),
    slot('laugh-track.boo-2', 'boo-2.mp3', boo2, BOO, 'var(--kb-salty)', 'important'),
    slot('laugh-track.boo-3', 'boo-3.mp3', boo3, BOO, 'var(--kb-salty)', 'important'),
    slot('laugh-track.titter', 'titter.mp3', titter, 'The audience titters', 'var(--kb-pepperoni)', 'incidental', { loop: true }),
    slot('laugh-track.ooh', 'ooh.mp3', ooh, 'The audience goes “ooh”', 'var(--kb-sweet)', 'incidental', { loop: true }),
    slot('laugh-track.grumble', 'grumble.mp3', grumble, 'A grumble rises', 'var(--kb-salty)', 'incidental', { loop: true }),
    /* The chip crowd (laugh-track/Effect.tsx's terminal) is written by sounds/chip/make.mjs and measured like the files; `level` mixes the murmur under the hits. */
    slot('laugh-track.chip-murmur', 'chip/chip-murmur.wav', chipMurmur, 'The audience murmurs', 'var(--kb-salty)', 'incidental', { loop: true, level: 0.6 }),
    slot('laugh-track.chip-laugh', 'chip/chip-laugh.wav', chipLaugh, LAUGH, 'var(--kb-pepperoni)', 'important'),
    slot('laugh-track.chip-cheer', 'chip/chip-cheer.wav', chipCheer, CHEER, 'var(--kb-sweet)', 'important', { level: 0.8 }),
    slot('laugh-track.chip-boo', 'chip/chip-boo.wav', chipBoo, BOO, 'var(--kb-salty)', 'important', { level: 0.8 }),
    /* The event band's sounds (docs/plans/2026-12-14-event-band-plan.md, Task 5) are written by sounds/event/make.mjs and measured like the files: game events, heard under Game sound. The band shows all they say, so each is incidental. */
    slot('event.open', 'event/event-open.wav', eventOpen, 'The lights drop', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.latch', 'event/event-latch.wav', eventLatch, 'A latch clicks', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.blade', 'event/event-blade.wav', eventBlade, 'A blade is drawn', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.arrive', 'event/event-arrive.wav', eventArrive, 'Steel rushes in', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.empty', 'event/event-empty.wav', eventEmpty, 'An empty mount rings', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-face', 'event/event-hit-face.wav', eventHitFace, 'Steel slams home', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-heel', 'event/event-hit-heel.wav', eventHitHeel, 'Steel slams home', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-jabroni', 'event/event-hit-jabroni.wav', eventHitJabroni, 'Steel slams home', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-technician', 'event/event-hit-technician.wav', eventHitTechnician, 'Steel slams home', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-tweener', 'event/event-hit-tweener.wav', eventHitTweener, 'Steel slams home', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-lurker', 'event/event-hit-lurker.wav', eventHitLurker, 'Steel slams home', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-debut', 'event/event-hit-debut.wav', eventHitDebut, 'Steel slams home', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-move-land', 'event/event-hit-move-land.wav', eventHitMoveLand, 'Steel slams down', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-move-met', 'event/event-hit-move-met.wav', eventHitMoveMet, 'Steel rings out, rising', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-move-drain', 'event/event-hit-move-drain.wav', eventHitMoveDrain, 'Steel fades', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-move-struck', 'event/event-hit-move-struck.wav', eventHitMoveStruck, 'Steel is struck hard', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-move-short', 'event/event-hit-move-short.wav', eventHitMoveShort, 'Steel clangs', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('event.hit-move-handover', 'event/event-hit-move-handover.wav', eventHitMoveHandover, 'Steel taps twice', 'var(--kb-glass-caption-ink)', 'incidental'),
    /* The play landing's sounds (docs/plans/2026-12-16-play-landing-plan.md, Task 8) are written by sounds/landing/make.mjs and measured like the files: game events, heard under Game sound. A throw is played uncaptioned in play; a hit is captioned in its flavor's glass color (the caption bar is the glass's). */
    throwSlot('landing.throw-sweet', 'landing/landing-throw-sweet.wav', landingThrowSweet, 'A card is thrown', 'var(--kb-glass-caption-ink)', 'incidental'),
    throwSlot('landing.throw-salty', 'landing/landing-throw-salty.wav', landingThrowSalty, 'A card is thrown', 'var(--kb-glass-caption-ink)', 'incidental'),
    throwSlot('landing.throw-pepperoni', 'landing/landing-throw-pepperoni.wav', landingThrowPepperoni, 'A card is thrown', 'var(--kb-glass-caption-ink)', 'incidental'),
    throwSlot('landing.throw-back', 'landing/landing-throw-back.wav', landingThrowBack, 'A card is thrown', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('landing.hit-sweet', 'landing/landing-hit-sweet.wav', landingHitSweet, 'A sweet card lands', 'var(--kb-glass-sweet)', 'incidental'),
    slot('landing.hit-salty', 'landing/landing-hit-salty.wav', landingHitSalty, 'A salty card lands', 'var(--kb-glass-salty)', 'incidental'),
    slot('landing.hit-pepperoni', 'landing/landing-hit-pepperoni.wav', landingHitPepperoni, 'A pepperoni card lands', PEPPERONI_INK, 'incidental'),
    slot('landing.hit-back', 'landing/landing-hit-back.wav', landingHitBack, 'A card lands face down', 'var(--kb-glass-caption-ink)', 'incidental'),
    slot('steel-chair.hit', 'steel-chair-hit.mp3', steelChairHit, 'Chair clangs', 'var(--kb-salty)', 'incidental'),
    slot('steel-chair.settle-1', 'steel-chair-settle-1.mp3', steelChairSettle1, CLATTER, 'var(--kb-salty)', 'incidental'),
    slot('steel-chair.settle-2', 'steel-chair-settle-2.mp3', steelChairSettle2, CLATTER, 'var(--kb-salty)', 'incidental'),
    slot('steel-chair.settle-3', 'steel-chair-settle-3.mp3', steelChairSettle3, CLATTER, 'var(--kb-salty)', 'incidental'),
    slot('steel-chair.settle-4', 'steel-chair-settle-4.mp3', steelChairSettle4, CLATTER, 'var(--kb-salty)', 'incidental'),
    slot('steel-chair.can-settle-1', 'steel-chair-can-settle-1.mp3', steelChairCanSettle1, CLATTER, 'var(--kb-salty)', 'important'),
    slot('steel-chair.can-settle-2', 'steel-chair-can-settle-2.mp3', steelChairCanSettle2, CLATTER, 'var(--kb-salty)', 'important'),
    slot('steel-chair.ladder-settle-1', 'steel-chair-ladder-settle-1.mp3', steelChairLadderSettle1, CLATTER, 'var(--kb-salty)', 'incidental'),
    slot('steel-chair.ladder-settle-2', 'steel-chair-ladder-settle-2.mp3', steelChairLadderSettle2, CLATTER, 'var(--kb-salty)', 'incidental'),
    slot('steel-chair.extinguisher-hit', 'steel-chair-extinguisher-hit.mp3', steelChairExtinguisherHit, 'Extinguisher thunks', 'var(--kb-salty)', 'incidental'),
    slot('steel-chair.extinguisher-settle-1', 'steel-chair-extinguisher-settle-1.mp3', steelChairExtinguisherSettle1, CLUNK, 'var(--kb-salty)', 'incidental'),
    slot('steel-chair.extinguisher-settle-2', 'steel-chair-extinguisher-settle-2.mp3', steelChairExtinguisherSettle2, CLUNK, 'var(--kb-salty)', 'incidental'),
    slot('steel-chair.extinguisher-hiss', 'steel-chair-extinguisher-hiss.mp3', steelChairExtinguisherHiss, 'Extinguisher hisses', 'var(--kb-salty)', 'incidental'),
    slot('its-curtains.drumroll', 'its-curtains-drumroll.mp3', itsCurtainsDrumroll, 'Drumroll', 'var(--kb-pepperoni)', 'important', { loop: true, level: 0.8 }),
    slot('its-curtains.crash', 'its-curtains-crash.mp3', itsCurtainsCrash, 'Cymbal crash', 'var(--kb-pepperoni)', 'important'),
    slot('its-curtains.whoosh', 'its-curtains-whoosh.mp3', itsCurtainsWhoosh, 'Curtain whooshes', 'var(--kb-pepperoni)', 'incidental', { level: 0.9 }),
    slot('its-curtains.tada', 'its-curtains-tada.mp3', itsCurtainsTada, 'Ta-da!', 'var(--kb-pepperoni)', 'important', { level: 0.9 }),
    slot('present-for-you.rattle', 'present-rattle-loop.mp3', presentRattleLoop, 'Box rattling', 'var(--kb-pepperoni)', 'important', { loop: true }),
    slot('present-for-you.pop', 'present-pop.mp3', presentPop, 'Box pops open', 'var(--kb-pepperoni)', 'incidental'),
    slot('present-for-you.fizzle', 'present-fizzle.mp3', presentFizzle, 'Box fizzles', 'var(--kb-pepperoni)', 'incidental'),
    slot('kick-me.thud', 'kick-me-thud.mp3', kickMeThud, 'Sign kicked', 'var(--kb-pepperoni)', 'incidental'),
    slot('kick-me.rip', 'kick-me-rip.mp3', kickMeRip, 'Tape tears', 'var(--kb-pepperoni)', 'incidental'),
    slot('below-the-fold.open', 'below-the-fold-open.mp3', belowTheFoldOpen, 'Door creaks open', 'var(--kb-salty)', 'incidental'),
    slot('below-the-fold.close', 'below-the-fold-close.mp3', belowTheFoldClose, SLAMS, 'var(--kb-salty)', 'incidental'),
    slot('below-the-fold.slam', 'below-the-fold-slam.mp3', belowTheFoldSlam, SLAMS, 'var(--kb-salty)', 'incidental'),
    slot('autocorrect.peek-start', 'autocorrect-peek-start.mp3', autocorrectPeekStart, 'Tape lifts', 'var(--kb-pepperoni)', 'incidental', { level: AUTOCORRECT_START_LEVEL }),
    slot('autocorrect.peek-fast-1', 'autocorrect-peek-fast-1.mp3', autocorrectPeekFast1, 'Tape lifts', 'var(--kb-pepperoni)', 'incidental'),
    slot('autocorrect.peek-fast-2', 'autocorrect-peek-fast-2.mp3', autocorrectPeekFast2, 'Tape lifts', 'var(--kb-pepperoni)', 'incidental'),
    slot('autocorrect.peek', 'autocorrect-peek-slow-loop.mp3', autocorrectPeekSlowLoop, 'Tape lifts', 'var(--kb-pepperoni)', 'incidental', { loop: true, level: AUTOCORRECT_PEEK_LEVEL }),
    slot('autocorrect.settle', 'autocorrect-peek-slow-loop.mp3', autocorrectPeekSlowLoop, 'Tape sticks back down', 'var(--kb-pepperoni)', 'incidental', { loop: true, level: AUTOCORRECT_SETTLE_LEVEL }),
    slot('autocorrect.corner', 'autocorrect-peek-slow-loop.mp3', autocorrectPeekSlowLoop, 'Corner lifts', 'var(--kb-pepperoni)', 'incidental', { loop: true, level: AUTOCORRECT_CORNER_LEVEL }),
    slot('autocorrect.pick', 'autocorrect-pick.mp3', autocorrectPick, 'Corner lifts', 'var(--kb-pepperoni)', 'incidental'),
    slot('autocorrect.peel', 'autocorrect-roll-loop.mp3', autocorrectRollLoop, 'Tape peels away', 'var(--kb-pepperoni)', 'incidental', { loop: true }),
    slot('autocorrect.unroll', 'autocorrect-roll-loop.mp3', autocorrectRollLoop, 'Tape presses back down', 'var(--kb-pepperoni)', 'incidental', { loop: true, level: AUTOCORRECT_UNROLL_LEVEL }),
    /* A tear is an early pop: the owner's paper flick (2026-11-30), since the recorded tear was too massive. */
    slot('autocorrect.tear', 'autocorrect-pop.mp3', autocorrectPop, 'Tape tears', 'var(--kb-pepperoni)', 'incidental'),
    slot('autocorrect.pop', 'autocorrect-pop.mp3', autocorrectPop, 'Tape pops off', 'var(--kb-pepperoni)', 'incidental'),
    /* A drawing going on by itself (docs/plans/2026-12-23-graffiti-spray-on-design.md): the owner's can, a level tuned by ear. */
    slot('graffiti.spray', 'graffiti-spray.mp3', graffitiSpray, 'A can sprays', 'var(--kb-pepperoni)', 'incidental', { level: 0.6 }),
    slot('sponge.drag', 'sponge-drag-loop.mp3', spongeDrag, SCRUB, 'var(--kb-salty)', 'incidental', { loop: true, level: SPONGE_DRAG_LEVEL, tone: true, glideMs: SPONGE_DRAG_GLIDE_MS, resonance: SPONGE_DRAG_RESONANCE }),
    slot('sponge.pops', 'sponge-pops-loop.mp3', spongePops, SCRUB, 'var(--kb-salty)', 'incidental', { loop: true, level: SPONGE_POPS_LEVEL }),
    slot('sponge.drips', 'sponge-drips-loop.mp3', spongeDrips, SCRUB, 'var(--kb-salty)', 'incidental', { loop: true, level: SPONGE_DRIPS_LEVEL }),
    slot('whoops.goop', 'whoops-goop-loop.mp3', whoopsGoop, 'Ink squelches', 'var(--kb-salty)', 'incidental', { loop: true, level: WHOOPS_GOOP_LEVEL }),
    slot('whoops.splat', 'whoops-splat.mp3', whoopsSplat, 'Ink splats', 'var(--kb-salty)', 'incidental', { level: WHOOPS_SPLAT_LEVEL }),
    slot('banner-toy.jump', 'banner-toy-jump.mp3', bannerToyJump, 'Mushroom jumps', 'var(--kb-sweet)', 'incidental', { bus: 'interface' }),
    slot('banner-toy.bump', 'banner-toy-bump.mp3', bannerToyBump, 'Block bumps', 'var(--kb-sweet)', 'incidental', { bus: 'interface', level: BANNER_TOY_BUMP_LEVEL }),
    slot('banner-toy.rise', 'banner-toy-rise.mp3', bannerToyRise, 'Mushroom rises', 'var(--kb-sweet)', 'incidental', { bus: 'interface' }),
    slot('banner-toy.coin', 'banner-toy-coin.mp3', bannerToyCoin, 'Coin chimes', 'var(--kb-sweet)', 'incidental', { bus: 'interface', level: BANNER_TOY_COIN_LEVEL }),
    slot('banner-toy.bounce', 'banner-toy-bounce.mp3', bannerToyBounce, 'Mushroom bounces', 'var(--kb-sweet)', 'incidental', { bus: 'interface' }),
    /* The game over (section 14): Laugh Track's chip boo, on the interface bus with the toy's others, until a sound of its own (the owner, 2026-12-07). */
    slot('banner-toy.over', 'chip/chip-boo.wav', chipBoo, 'Game over: the crowd boos', 'var(--kb-salty)', 'incidental', { bus: 'interface', level: 0.8 }),
    slot('adflock.mayhem', 'music/mayhem.mp3', mayhem, 'Cracktro music', 'var(--kb-salty)', 'incidental', { loop: true, level: ADFLOCK_MUSIC_LEVEL, loopFrom: 13.715692, glideMs: MUSIC_FADE_MS / 3 }),
    slot('adflock.overdrive', 'music/overdrive.mp3', overdrive, 'Cracktro music', 'var(--kb-salty)', 'incidental', { loop: true, level: ADFLOCK_MUSIC_LEVEL, loopFrom: 13.717891, glideMs: MUSIC_FADE_MS / 3 }),
    /* Deplatformer's: a climb's noises, the tune under them (it loops one bar into its first round) and the star's fanfare. */
    leveled(DEPLATFORMER_LEVEL * 0.42, 'deplatformer.jump', 'deplatformer-jump.mp3', deplatformerJump, 'Jump', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.5, 'deplatformer.land', 'deplatformer-land.mp3', deplatformerLand, 'Landing', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.22, 'deplatformer.step', 'deplatformer-step.mp3', deplatformerStep, 'Footstep', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.3, 'deplatformer.fall', 'deplatformer-fall.mp3', deplatformerFall, 'Falling whistle', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.7, 'deplatformer.flop', 'deplatformer-flop.mp3', deplatformerFlop, 'Splat on the ground', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.75, 'deplatformer.slip', 'deplatformer-slip.mp3', deplatformerSlip, 'Shoes slip', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.3, 'deplatformer.hose', 'deplatformer-hose-loop.mp3', deplatformerHoseLoop, 'Water sprays', 'var(--kb-pepperoni)', 'incidental', { loop: true }),
    leveled(DEPLATFORMER_LEVEL * 0.65, 'deplatformer.get', 'deplatformer-get.mp3', deplatformerGet, 'Reaction picked up', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.65, 'deplatformer.send', 'deplatformer-send.mp3', deplatformerSend, 'Reaction sent', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.7, 'deplatformer.away', 'deplatformer-away.mp3', deplatformerAway, 'Reaction gets away', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.4, 'deplatformer.bell', 'deplatformer-bell.mp3', deplatformerBell, 'Ring bell: a chair is coming', 'var(--kb-pepperoni)', 'important'),
    leveled(DEPLATFORMER_LEVEL * 0.5, 'deplatformer.chair', 'deplatformer-chair.mp3', deplatformerChair, 'Chair whooshes', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.6, 'deplatformer.squash', 'deplatformer-squash.mp3', deplatformerSquash, 'Ad pops shut', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.35, 'deplatformer.shove', 'deplatformer-shove.mp3', deplatformerShove, 'Ad scrapes', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.6, 'deplatformer.star', 'deplatformer-star.mp3', deplatformerStar, 'Star chimes', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.5, 'deplatformer.rise', 'deplatformer-rise.mp3', deplatformerRise, 'Whoosh into the sky', 'var(--kb-pepperoni)', 'incidental'),
    leveled(DEPLATFORMER_LEVEL * 0.12, 'deplatformer.gears', 'deplatformer-gears-loop.mp3', deplatformerGearsLoop, 'Clockwork ticks', 'var(--kb-pepperoni)', 'incidental', { loop: true }),
    leveled(DEPLATFORMER_MUSIC_LEVEL, 'deplatformer.tune', 'music/deplatformer.mp3', deplatformerTune, 'Bouncy platformer music', 'var(--kb-pepperoni)', 'incidental', { loop: true, loopFrom: 6.903084 }),
    leveled(DEPLATFORMER_MUSIC_LEVEL, 'deplatformer.fanfare', 'music/deplatformer-star.mp3', deplatformerFanfare, 'Star fanfare', 'var(--kb-pepperoni)', 'incidental'),
    ...glassSlots,
    /* AdFlock's pop-ups, its Wiggler, its keygen and its catch games (the toys play them; ui/adflock/sounds.ts builds the alerts' keys); adflock.click is the board's click file again, at AdFlock's own level. */
    Object.freeze({ key: 'adflock.chord', src: adflockChord, bus: 'game', caption: 'Pop-up chord', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.ding', src: adflockDing, bus: 'game', caption: 'Pop-up ding', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.chimes', src: adflockChimes, bus: 'game', caption: 'Pop-up chimes', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.error', src: adflockError, bus: 'game', caption: 'Error thunk', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.click', src: boardNavigate, bus: 'game', caption: 'Click', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.squeak', src: adflockSqueak, bus: 'game', caption: 'Wiggler squeaks', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.growl', src: adflockGrowl, bus: 'game', caption: 'Wiggler growls', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.stomp', src: adflockStomploop, bus: 'game', caption: 'Wiggler stomps', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL, loop: true }),
    Object.freeze({ key: 'adflock.whoosh', src: adflockWhoosh, bus: 'game', caption: 'Wiggler launches', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.blip', src: adflockBlip, bus: 'game', caption: 'Keygen blips', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.bonk', src: adflockBonk, bus: 'game', caption: 'Bonk', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.whiff', src: adflockWhiff, bus: 'game', caption: 'Whiff', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.fanfare', src: adflockFanfare, bus: 'game', caption: 'Winner fanfare', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    Object.freeze({ key: 'adflock.wahwah', src: adflockWahwah, bus: 'game', caption: 'Wah-wah', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: ADFLOCK_LEVEL }),
    /* Cut to Pieces': the cuts, the scatter, a piece clicking in or dropping, and the last one home. */
    Object.freeze({ key: 'cutToPieces.blade', src: cutBlade, bus: 'game', caption: 'A blade slices', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: CUT_LEVEL }),
    Object.freeze({ key: 'cutToPieces.burst', src: cutBurst, bus: 'game', caption: 'Pieces scatter', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: CUT_LEVEL }),
    Object.freeze({ key: 'cutToPieces.click', src: cutClick, bus: 'game', caption: 'A piece clicks in', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: CUT_LEVEL }),
    Object.freeze({ key: 'cutToPieces.drop', src: cutDrop, bus: 'game', caption: 'A piece drops', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: CUT_LEVEL }),
    Object.freeze({ key: 'cutToPieces.finish', src: cutFinish, bus: 'game', caption: 'The last piece clicks home', captionKind: 'incidental', ink: 'var(--kb-salty)', gain: CUT_LEVEL }),
    Object.freeze({ key: 'board.navigate', src: boardNavigate, bus: 'interface', caption: 'Page click', captionKind: 'incidental', ink: '', gain: BOARD_LEVEL }),
    Object.freeze({ key: 'board.land', src: boardLand, bus: 'interface', caption: 'Post lands', captionKind: 'incidental', ink: '', gain: LAND_LEVEL }),
    Object.freeze({ key: 'board.land-still', src: boardLandStill, bus: 'interface', caption: 'Post lands', captionKind: 'incidental', ink: '', gain: LAND_LEVEL }),
    made('tuneItOut.hiss', hissBytes, '[static hiss]', 'important', 0.5),
    made('tuneItOut.bars', barsBytes, '[color bars: a steady tone]', 'important', 0.35),
    made('tuneItOut.card', cardBytes, '[test card: a beep every second]', 'important', 0.3),
    made('tuneItOut.weather', weatherBytes, '[weather map: lounge music]', 'important', 0.35),
  ]),
  preview: Object.freeze({ game: 'laugh-track.laugh-1', interface: 'glass.primary' }),
});
