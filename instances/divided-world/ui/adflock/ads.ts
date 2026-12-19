/**
 * The instance's ads (docs/plans/2026-11-27-season-two-cards-design.md, section 5.2): what AdFlock's windows are made of. An ad is its look, its title, its art (an emoji here;
 * an image path once the owner's pool has art), its words, its call to action and its decoy, which is the ad's own writing, so the same ad always cheats the same way and a regular
 * learns it. The engine knows none of it.
 *
 * PLACEHOLDERS. These eleven are the bench's (docs/research/2026-11-28-adflock/01-bench.html), written to show the mechanism and drawn with emoji, no image files. The card ships
 * when the owner's pool is in (design, section 5.2): the writing and the art are the owner's, so this list is theirs to keep, change or drop.
 */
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

export const ALERT_OF_LOOK: Readonly<Record<Look, Alert>> = { classic: 'chord', loud: 'chord', chat: 'chord', slick: 'chord', keygen: 'chord' };
export function alertOf(_ad: Ad): Alert {
  throw new Error('alertOf is not built yet');
}
export const TOY_ADS: readonly Ad[] = [];
export const WIN_WORDS = { heading: '', claim: '', again: '' };
export function dealt(_where: 'deployed' | 'dev'): readonly Ad[] {
  throw new Error('dealt is not built yet');
}
