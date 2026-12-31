/**
 * What an alert's icon is, from its rows and the public Acts they name: the alert icons design's table (docs/plans/2026-12-30-alert-icons-design.md,
 * section 3). The drawing says what happened and the ink how it went for the player; a card played on theirs shows its own mark.
 *
 * An icon names a card only where the words beside it can (words.ts reads the same Acts): a card that is not read, or has no art, is the stack of
 * cards, and no trap alert ever shows a mark, so it can never name a card set face down.
 */
import type { AlertKind, ConductSub, RulingSub } from '../../rules/alerts.ts';
import type { Act, Alert } from '../data/api.ts';
import type { InstanceUi } from '../types.ts';
import { plainReply, type WordsContext } from './words.ts';

/** How it went for the player: against them, their way, neither, or news and real moderation. */
export type AlertInk = 'neon' | 'salty' | 'ready' | 'pale';

export const ALERT_GLYPHS = [
  'chats', 'quotes', 'arrow-bend-up-left', 'at', 'user-sound', 'cards-three', 'paint-brush', 'arrow-u-up-left', 'lightning', 'arrow-arc-right', 'trap-card',
  'warning', 'prohibit', 'shield-check', 'flag', 'scales', 'identification-badge', 'signpost', 'lock-simple', 'trophy-slash', 't-shirt', 'user-plus', 'envelope-simple',
  'user-check', 'user-minus', 'user-switch', 'gavel', 'trophy', 'title-belt', 'title-belt-slash', 'gift', 'handshake', 'hourglass-medium', 'coins', 'lightbulb',
  'newspaper', 'megaphone', 'eye-slash', 'eye', 'seal-check', 'shield-warning', 'check-circle', 'x-circle', 'question',
] as const;
export type AlertGlyph = (typeof ALERT_GLYPHS)[number];

/** A drawing, or the mark of the card the alert's words name (`over`: an admin ended it). */
export type AlertLook =
  | { readonly ink: AlertInk; readonly glyph: AlertGlyph }
  | { readonly ink: AlertInk; readonly card: string; readonly over: boolean };

export type LookContext = Pick<WordsContext, 'instance' | 'acts'> & { readonly ui: Pick<InstanceUi, 'cards'> };

type Drawn = readonly [AlertGlyph, AlertInk];

/** The kinds whose look is the same whatever the row holds; the others are worked out below. Typed over every kind, so a new one does not compile until it has a look. */
const KINDS: Readonly<Record<Exclude<AlertKind, 'quote' | 'cardOnYours' | 'cardEnded' | 'trapStruck' | 'ruling' | 'conduct'>, Drawn>> = {
  followed: ['chats', 'neon'], mention: ['at', 'neon'], framed: ['user-sound', 'neon'], trapSprang: ['trap-card', 'ready'],
  trophy: ['trophy', 'ready'], beltBack: ['title-belt', 'ready'], beltLost: ['title-belt-slash', 'salty'], gift: ['gift', 'ready'],
  tradeTaken: ['handshake', 'ready'], tradeExpired: ['hourglass-medium', 'neon'], tradeClosed: ['lock-simple', 'neon'],
  settlement: ['coins', 'ready'], hint: ['lightbulb', 'ready'], update: ['newspaper', 'pale'], seasonNews: ['megaphone', 'pale'],
};

/** A ruling's look by its sub; the three an Act decides are in `ruledBy`. Typed over every sub, so a new one does not fall to the gavel in silence. */
const RULINGS: Readonly<Record<Exclude<RulingSub, 'reportJudged' | 'appealAnswered' | 'grouped'>, Drawn>> = {
  warning: ['warning', 'salty'], ban: ['prohibit', 'salty'], fallTaken: ['shield-check', 'ready'],
  reportRefunded: ['arrow-u-up-left', 'neon'], appealRefunded: ['arrow-u-up-left', 'neon'], letterRefunded: ['arrow-u-up-left', 'neon'], apologyReturned: ['arrow-u-up-left', 'neon'],
  threadMoved: ['signpost', 'neon'], pollClosed: ['lock-simple', 'neon'], trophyReversed: ['trophy-slash', 'salty'], gearGiven: ['t-shirt', 'ready'],
  letterChosen: ['user-plus', 'ready'], letterNotChosen: ['envelope-simple', 'neon'], reclaimLanded: ['user-check', 'ready'], reclaimDropped: ['user-minus', 'salty'],
  adopted: ['user-switch', 'neon'],
};

const CONDUCT: Readonly<Record<ConductSub, AlertGlyph>> = { hide: 'eye-slash', hideUntilEdited: 'eye-slash', hideMoved: 'eye-slash', unhide: 'eye', approve: 'seal-check' };

const VERDICTS: Readonly<Record<string, AlertInk>> = { overturned: 'ready', reduced: 'ready', upheld: 'salty', increased: 'salty' };

const drawing = ([glyph, ink]: Drawn): AlertLook => ({ glyph, ink });

/** A ruling whose ink the move's Act decides, or null for any other sub. An Act that is not read leaves the neon. */
function ruledBy(sub: string | null, act: Act | undefined, ctx: LookContext): AlertLook | null {
  const p = act?.payload ?? {};
  switch (sub) {
    case 'reportJudged': return { glyph: 'flag', ink: p.verdict === 'backfire' ? 'salty' : 'neon' };
    case 'appealAnswered': return { glyph: 'scales', ink: VERDICTS[String(p.verdict)] ?? 'neon' };
    case 'grouped': {
      const params = (typeof p.params === 'object' && p.params !== null ? p.params : {}) as { group?: unknown };
      const tone = ctx.instance.groups?.conferred.find((g) => g.key === params.group)?.tone;
      return { glyph: 'identification-badge', ink: tone === 'punishment' ? 'salty' : tone === 'favor' ? 'ready' : 'neon' };
    }
    default: return null;
  }
}

/** The card a play, or a lockout's spring, put down: its rules, and whether the screen has art for it. */
function cardOf(play: Act | undefined, ctx: LookContext): { readonly key: string; readonly salty: boolean; readonly drawn: string | null } {
  const rules = ctx.instance.cards.find((c) => c.key === play?.payload.card);
  const art = rules && ctx.ui.cards.find((c) => c.key === rules.key);
  return { key: rules?.key ?? '', salty: rules?.alignment === 'salty', drawn: art ? art.key : null };
}

const actOf = (id: string | null | undefined, ctx: LookContext): Act | undefined => (id == null ? undefined : ctx.acts.get(id));

/** The cards played on the player's: one shows its own mark, several (or one that cannot be told) the stack, salty only where every one is read and Salty. */
function played(rows: readonly Alert[], ctx: LookContext): AlertLook {
  const cards = rows.map((r) => cardOf(actOf(r.act, ctx), ctx));
  const ink: AlertInk = cards.every((c) => c.salty) ? 'salty' : 'neon';
  const only = cards.length === 1 ? cards[0]!.drawn : null;
  return only === null ? { glyph: 'cards-three', ink } : { card: only, over: false, ink };
}

/** A card an admin ended: the `card_end`'s target is the card's play, or a lockout's spring, and either names its card. */
function ended(row: Alert, ctx: LookContext): AlertLook {
  const { drawn } = cardOf(actOf(actOf(row.act, ctx)?.targetActId, ctx), ctx);
  return drawn === null ? { glyph: 'cards-three', ink: 'pale' } : { card: drawn, over: true, ink: 'pale' };
}

/** The look of one alert, or of the rows of a batch, newest first. */
export function lookOf(rows: readonly Alert[], ctx: LookContext): AlertLook {
  const row = rows[0]!;
  const act = actOf(row.act, ctx);
  switch (row.kind) {
    case 'quote': return { glyph: plainReply(row, act) ? 'arrow-bend-up-left' : 'quotes', ink: 'neon' };
    case 'cardOnYours': return row.sub === 'drew' ? { glyph: 'paint-brush', ink: 'neon' } : played(rows, ctx);
    case 'cardEnded': return row.sub === 'refunded' ? { glyph: 'arrow-u-up-left', ink: 'neon' } : ended(row, ctx);
    case 'trapStruck': return row.sub === 'passed' ? { glyph: 'arrow-arc-right', ink: 'ready' } : { glyph: 'lightning', ink: 'salty' };
    case 'ruling': return ruledBy(row.sub, act, ctx) ?? drawing(RULINGS[row.sub as keyof typeof RULINGS] ?? ['gavel', 'neon']);
    case 'conduct': return { glyph: CONDUCT[row.sub as ConductSub] ?? 'shield-warning', ink: 'pale' };
    default: return drawing(KINDS[row.kind]);
  }
}
