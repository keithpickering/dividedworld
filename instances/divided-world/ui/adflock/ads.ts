/**
 * The instance's ads (docs/plans/2026-11-27-season-two-cards-design.md, section 5.2; docs/plans/2026-12-19-adflock-toys-design.md, section 1): what AdFlock's windows are made of.
 * An ad is data, and the engine knows none of it. This header is the reference for writing one: add it to `ADS` (or `TOY_ADS`) and look at it in Storybook
 * (`npm run storybook`, Divided World / AdFlock / All: every ad live, with its key, look, size, alert, music, toy and decoy under it).
 *
 * The fields, in the order an ad lists them:
 *   key      A stable name, for tests and keys. Unique.
 *   look     `classic`, `loud`, `chat`, `slick` or `keygen` (a black window with a monospace face and a violet bevel). The look sets the window's palette, its width
 *            (adflock.css) and the sound it arrives with unless `alert` names one.
 *   size     `'normal'` (or absent) or `'large'`. A large window is 320 px wide, whatever its look, and its toy's stage 130 px tall; the deal counts its area (deal.ts `LARGE`).
 *   title    The title bar's words, and the window's accessible name.
 *   art      An emoji, or an image path (anything with a `/`), in the 64 px art box. An ad with a `toy` draws its toy in place of its art.
 *   text     The body's words. A toy ad may leave it empty (''), and then no line is drawn.
 *   cta      The call to action's words. Every call to action opens another ad, under the load's spawn limit, unless a toy redirects it for a while (`setCta`, toys/types.ts).
 *   decoy    What the × does: `null` closes; `dodge` leaps away twice; `hydra` opens another ad until the load's spawns are spent; `nothanks` is dead, and `noThanks`' line closes.
 *   noThanks The tiny line that really closes a `nothanks` ad.
 *   alert    The sound the window arrives with: `chord`, `ding`, `chimes` or `error`. Absent, its look's (`ALERT_OF_LOOK`): classic chord, loud error, chat ding, slick chimes, keygen error.
 *   music    `mayhem` or `overdrive`: a track that plays while the window is open and in view.
 *   toy      What the window holds in place of its art:
 *              { kind: 'wiggler' }                    The Wiggler, a creature that crawls its stage.
 *              { kind: 'keygen', logo, byline, scroller, nameLabel, namePlaceholder, auraLabel, aura, log }
 *                                                     A fake key generator: its words, and the log lines it types out before it errors.
 *              { kind: 'catch', motion, sprite, hits, seconds, hit, miss, timeout, prize }
 *                                                     A catching game: `motion` is `whack` (a sprite pops from holes) or `fly` (a sprite crosses the sky); `sprite` is its emoji;
 *                                                     `hits` is how many win it and `seconds` the time to do it in (null: no limit); `hit`, `miss` and `timeout` are what it
 *                                                     shouts; `prize` is what a winner is told. `WIN_WORDS` are the winner's screen's own words.
 *
 * Which pool is dealt: `dealt(where)` gives `ADS` where the flag `adflock-toys` is dark (a deployed build), and the pool with the toys lit (`ADS` without the placeholder
 * `wigglers`, then `TOY_ADS`).
 *
 * PLACEHOLDERS. The eleven of `ADS` are the bench's (docs/research/2026-11-28-adflock/01-bench.html), written to show the mechanism and drawn with emoji, no image files. The card
 * ships when the owner's pool is in (season two design, section 5.2): the writing and the art are the owner's, so this list is theirs to keep, change or drop.
 */
import type { Where } from '../../../../engine/flags.ts';
import { dividedWorldFlags } from '../../flags.ts';

export type Look = 'classic' | 'loud' | 'chat' | 'slick' | 'keygen';
/** `dodge`: the close leaps away twice. `hydra`: the close opens another ad until the load's spawns are spent. `nothanks`: the close is dead and a tiny line of words closes it. */
export type Decoy = 'dodge' | 'hydra' | 'nothanks';

export interface Ad {
  /** A stable name for the ad, for tests and keys. */
  readonly key: string;
  readonly look: Look;
  readonly title: string;
  /** An emoji, or an image path. */
  readonly art: string;
  readonly text: string;
  /** The call to action's words. */
  readonly cta: string;
  readonly decoy: Decoy | null;
  /** The tiny line that really closes a `nothanks` ad. */
  readonly noThanks?: string;
  readonly size?: Size;
  readonly alert?: Alert;
  readonly music?: Track;
  readonly toy?: Toy;
}
export type Size = 'normal' | 'large';
export type Alert = 'chord' | 'ding' | 'chimes' | 'error';
export type Track = 'mayhem' | 'overdrive';
export type Motion = 'whack' | 'fly';
export type Toy =
  | { readonly kind: 'wiggler' }
  | { readonly kind: 'keygen'; readonly logo: string; readonly byline: string; readonly scroller: string; readonly nameLabel: string; readonly namePlaceholder: string; readonly auraLabel: string; readonly aura: string; readonly log: readonly string[] }
  | { readonly kind: 'catch'; readonly motion: Motion; readonly sprite: string; readonly hits: number; readonly seconds: number | null; readonly hit: string; readonly miss: string; readonly timeout: string; readonly prize: string };

export const ADS: readonly Ad[] = [
  { key: 'aura-finance', look: 'slick', title: 'aura.finance', art: '📈', text: 'Stake your Aura. Earn 4,000% APY*. *Annual Pretend Yield.', cta: 'Connect wallet', decoy: 'nothanks', noThanks: 'No thanks, I prefer being poor' },
  { key: 'visitor', look: 'classic', title: 'Congratulations!!!', art: '🏆', text: 'You are the 1,000,000th visitor to this post! Click to claim your FREE Steel Chair.', cta: 'CLAIM', decoy: 'dodge' },
  { key: 'mod-bot', look: 'chat', title: 'Mod Bot (1 new message)', art: '🤖', text: 'hey. saw your post. you seem cool. want to see my rulebook?', cta: 'Reply', decoy: 'hydra' },
  { key: 'ram', look: 'loud', title: 'DOWNLOAD MORE RAM', art: '💾', text: 'Your forum is running at 3% of its potential. Install 64 GB of RAM directly into your browser. Works on phones.', cta: 'DOWNLOAD', decoy: 'hydra' },
  { key: 'toast', look: 'slick', title: 'Sponsored', art: '🍞', text: 'ToastOS Pro: your toaster, now with a subscription. First slice free. Darkness levels sold separately.', cta: 'Start free trial', decoy: null },
  { key: 'warranty', look: 'classic', title: 'Warning', art: '⚠️', text: 'Your extended warranty on this post is about to expire. Act now to keep your opinions covered.', cta: 'Renew', decoy: 'nothanks', noThanks: 'let my opinions lapse' },
  { key: 'companion', look: 'slick', title: 'Your AI companion', art: '💞', text: 'Meet Bartholomew.ai: he remembers every star you ever wished on. He is not mad. He is just disappointed.', cta: 'Chat now', decoy: 'dodge' },
  { key: 'doctors', look: 'loud', title: 'Doctors HATE this card', art: '🃏', text: 'Local Jabroni lost 400 Aura with ONE weird trick. Mod Bots are FURIOUS.', cta: 'Learn the trick', decoy: null },
  { key: 'rate', look: 'classic', title: 'Rate your ad experience', art: '⭐', text: 'How would you rate this pop-up? Your feedback helps us show you more pop-ups.', cta: '★★★★★', decoy: 'hydra' },
  { key: 'wigglers', look: 'chat', title: 'Hot Caterpillars in your thread', art: '🐛', text: 'Calm, single Caterpillars want to meet YOU. Must love leaves.', cta: 'Meet them', decoy: null },
  { key: 'cookies', look: 'slick', title: 'Cookies', art: '🍪', text: 'We value your privacy. Please accept 412 cookies to continue not reading this post.', cta: 'Accept all', decoy: 'nothanks', noThanks: 'manage 412 preferences' },
];

/** The sound a window arrives with when its ad names none. */
export const ALERT_OF_LOOK: Readonly<Record<Look, Alert>> = { classic: 'chord', loud: 'error', chat: 'ding', slick: 'chimes', keygen: 'error' };
export const alertOf = (ad: Ad): Alert => ad.alert ?? ALERT_OF_LOOK[ad.look];

/** The ads that hold a toy (design, section 7), each large. They come after the placeholders in the lit pool, and `wigglers` here stands in for the placeholder of that key. */
export const TOY_ADS: readonly Ad[] = [
  { key: 'wigglers', look: 'chat', title: 'Hot Wigglers in your thread', art: '🐛', text: 'Calm, single Wigglers want to meet YOU. Must love flowers.', cta: 'Meet them', decoy: null, size: 'large', alert: 'ding', toy: { kind: 'wiggler' } },
  {
    key: 'keygen', look: 'keygen', title: 'AuraGen_v1.3_cracked.exe', art: '💾', text: '', cta: 'GENERATE', decoy: 'dodge', size: 'large', alert: 'error', music: 'mayhem',
    toy: {
      kind: 'keygen', logo: 'AURA GENERATOR', byline: 'v1.3 // cracked by MiNUS CREW // 2003',
      scroller: 'greetz to every jabroni on divided world ... no mod bots were harmed in the making of this crack ... free aura 4 all ... if u paid for this u got scammed ...',
      nameLabel: 'NAME:', namePlaceholder: 'your name', auraLabel: 'AURA:', aura: '1,000,000',
      log: ['> Patching Aura.dll... OK', '> Bypassing Mod Bots... OK', '> Injecting 1,000,000 Aura...', '> ERROR 0xDW03: Aura is not transferable'],
    },
  },
  {
    key: 'punch', look: 'loud', title: 'PUNCH THE MOD BOT & WIN!!!', art: '🤖', text: 'Hit him 5 times in 15 seconds and WIN a FREE iPod!*', cta: 'PLAY NOW', decoy: null, size: 'large', alert: 'chord',
    toy: { kind: 'catch', motion: 'whack', sprite: '🤖', hits: 5, seconds: 15, hit: 'POW!', miss: 'MISSED!', timeout: "TIME'S UP!", prize: 'You won a FREE iPod!* *iPod not included.' },
  },
  {
    key: 'duck', look: 'classic', title: 'Catch the Duck!', art: '🦆', text: 'Catch the duck 3 times and win a DATE with a CELEBRITY!!', cta: 'Enter now', decoy: 'hydra', size: 'large', alert: 'chimes',
    toy: { kind: 'catch', motion: 'fly', sprite: '🦆', hits: 3, seconds: null, hit: 'GOTCHA!', miss: '*quack*', timeout: "TIME'S UP!", prize: 'You have won a DATE with a CELEBRITY!! The celebrity will contact you.' },
  },
];

/** The words a catching game's winner's screen is made of. */
export const WIN_WORDS = { heading: 'WINNER!!', claim: 'CLAIM PRIZE', again: 'Play again' } as const;

/** The pool a load deals from: the eleven where `adflock-toys` is dark, and with it lit `ADS` less the placeholder `wigglers` and then `TOY_ADS`. */
export function dealt(where: Where): readonly Ad[] {
  return dividedWorldFlags.lit('adflock-toys', where) ? [...ADS.filter((a) => a.key !== 'wigglers'), ...TOY_ADS] : ADS;
}
