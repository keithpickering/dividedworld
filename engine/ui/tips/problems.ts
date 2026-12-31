/**
 * What an instance's UI must fill exactly, checked beside `instanceProblems` (engine/rules/instance.ts), which checks its
 * rules: `onboarding.tips` has every tip key the engine knows and none it does not, each with a title and a line, and the
 * welcome letter is text; the licensing names an https source and has terms; the code of conduct has a positive whole version and sections with unique keys, each with a title and text; `copy.marketName` and `copy.tradingPostName` are each text of 1 to 20 characters; `copy.marquees`, when given, is a non-empty list of names of 1 to 20 characters; `copy.badges`, when given, is a non-empty list of pairs of two words of 12 characters between them; the front door names only cast
 * members, reactions and ranks the instance has, and cards with a `CardUi`, each play landing where it sits by its card's own `canApply`; a card's `sounds`, when it names any, are keys of the instance's `sounds.slots`; and a card's `cue`, when it has one, has words of at most six, and a gesture the engine draws (`CUE_GESTURES`). Pure, so the self-test can plant each defect; the build runs it
 * against the real instance (instances/divided-world/ui/index.test.tsx). Every `{{icon:<name>}}` the front door's note or the Strategy Guide
 * names is one of the instance's `proseIcons`; every aside the Strategy Guide names is one of its `guide.asides`, each with alt text and
 * two positive widths; and the welcome letter names no aside (a letter draws none). The application form, when given, has no
 * problem against the instance's classes (engine/rules/application.ts).
 */
import { applicationProblems } from '../../rules/application.ts';
import type { Instance } from '../../rules/types.ts';
import type { CardEffect, CardRules, CardTarget } from '../../rules/cards.ts';
import { parse } from '../../bbcode/parse.ts';
import { visibleWalk } from '../../bbcode/visible.ts';
import { MAP, type ClassMarks, type FrontDoorPost, type GuideAside, type InstanceUi } from '../types.ts';
import type { CardPlay, CardUi } from '../cards/types.ts';
import { QUADRANTS, type Quadrant } from '../../rules/types.ts';
import { ACTION_TIPS, TIP_KEYS } from './keys.ts';
import { CUE_GESTURES } from '../cards/cue-gestures.ts';
import { wordsProblems } from '../cards/lens-words.ts';
import { casterMessage, instant, playOf, surfaceMost } from '../../rules/cards.ts';
import { FACE_LINE_MOST, extraOf, faceLineOf } from '../cards/faces.ts';
import { coatsOf, paintedCount } from '../../rules/surface.ts';
import { localKey, singleEmoji } from '../../rules/emoji.ts';
import { CONDUCT_TEMPLATES, TEMPLATES } from '../../mail/conduct.ts';
import { contentOf, type Attachment } from '../../rules/anchor.ts';
import { frontDoorId } from '../front-door/ids.ts';
import { MOST_POST_PLAYS } from '../front-door/moments.ts';
import { asideNames, iconNames, parse as parseProse } from '../guide/markdown.ts';
import { absolutePictures, absoluteSrc, CHECK_ORIGIN, writtenSrc } from '../front-door/pictures.ts';

/** The longest a marquee name may be: the sign's width at 390px. */
export const MARQUEE_MAX = 20;
/** The longest the Trading Post's name may be: its menu tab's width at 390px. */
export const TRADING_NAME_MAX = 20;
/** The most characters a footer badge's two words hold between them: 80 pixels of the pixel face at 8px. */
export const BADGE_MAX = 12;
/** The most badges the footer shows: a row of them wraps (engine/ui/frame/frame.css), but a footer of a dozen is a wall. */
export const BADGES_MAX = 6;

/** A card's face line, effect, lasts and extra words held to what each screen needs (docs/plans/2026-12-17-card-info-design.md, sections 1.3 and 3). Each problem is its own string and names the card. */
function cardWordsProblems(card: CardUi, rules: CardRules | undefined, settings: Instance['settings']): string[] {
  const out: string[] = [];
  const who = `the card "${card.key}"`;
  /* `summary` is required by the type, but an instance's cards are read at run time: one that left it out is an empty face line. */
  const line: string = faceLineOf(card, settings) ?? '';
  const n = [...line].length;
  if (line.trim() === '') out.push(`${who} has an empty face line (its summary)`);
  else if (n > FACE_LINE_MOST) out.push(`${who}'s face line is ${n} characters, over the ${FACE_LINE_MOST} its plate holds`);
  if (card.effect !== undefined && card.effect(settings).trim() === '') out.push(`${who} has an empty effect`);
  if (rules === undefined) return out;
  if (rules.lasts === undefined && playOf(rules) !== 'set' && !instant(rules) && card.lasts === undefined) out.push(`${who} has no lasts in its rules and gives no lasts words`);
  if (extraOf(rules, settings) > 0 && card.extra === undefined) out.push(`${who} costs more on a very long post and gives no extra words`);
  return out;
}

export function instanceUiProblems(ui: Pick<InstanceUi, 'onboarding' | 'copy' | 'frontDoor' | 'cards' | 'classLooks' | 'conduct' | 'licensing'> & Partial<Pick<InstanceUi, 'themes' | 'sounds' | 'rowOrder' | 'proseIcons' | 'guide' | 'application'>>, instance: Pick<Instance, 'reactions' | 'ranks' | 'classes' | 'cards' | 'settings'>): string[] {
  const out: string[] = [];
  if (ui.application !== undefined) out.push(...applicationProblems(ui.application, instance.classes.map((c) => c.key)));
  /* A theme's `modes` and its preview's keys are one list (tools/theme-preview.mjs reads the keys from the theme's file). */
  for (const t of ui.themes ?? []) {
    const held = [t.preview?.light ? 'light' : '', t.preview?.dark ? 'dark' : ''].filter(Boolean);
    const want = t.modes === 'both' ? ['light', 'dark'] : [t.modes];
    if (held.join() !== want.join()) out.push(`the theme "${t.key}" says it holds ${want.join(' and ')}, and its file holds ${held.join(' and ') || 'no mode'}`);
  }
  for (const key of ['roleWord', 'staffWord', 'gameWord', 'staffBoardTag', 'stickyPrefix', 'adminStaffPins', 'adminUnpin', 'adminUnpinRefused'] as const) {
    const word: unknown = ui.copy?.[key];
    if (typeof word !== 'string' || word.trim() === '') out.push(`the copy has no ${key}`);
  }
  const market: unknown = ui.copy?.marketName;
  if (typeof market !== 'string' || market.trim() === '') out.push('the copy has no marketName');
  else if (market.length > TRADING_NAME_MAX) out.push(`the marketName "${market}" is ${market.length} characters, over the ${TRADING_NAME_MAX} its menu tab holds`);
  const trading: unknown = ui.copy?.tradingPostName;
  if (typeof trading !== 'string' || trading.trim() === '') out.push('the copy has no tradingPostName');
  else if (trading.length > TRADING_NAME_MAX) out.push(`the tradingPostName "${trading}" is ${trading.length} characters, over the ${TRADING_NAME_MAX} its menu tab holds`);
  const kinds: unknown = ui.copy?.cardKinds;
  if (kinds !== undefined) {
    for (const key of ['cast', 'set', 'use']) {
      const word: unknown = (kinds as Record<string, unknown> | null)?.[key];
      if (typeof word !== 'string' || word.trim() === '') out.push(`the copy's cardKinds has no ${key}`);
    }
  }
  const marquees: unknown = ui.copy?.marquees;
  if (marquees !== undefined) {
    if (!Array.isArray(marquees) || marquees.length === 0) out.push('the copy has a marquees list with nothing in it');
    else {
      marquees.forEach((m: unknown, i) => {
        if (typeof m !== 'string' || m.trim() === '') out.push(`the marquee ${i + 1} is empty`);
        else if (m.length > MARQUEE_MAX) out.push(`the marquee "${m}" is ${m.length} characters, over the ${MARQUEE_MAX} the sign holds`);
      });
    }
  }
  const badges: unknown = ui.copy?.badges;
  if (badges !== undefined) {
    if (!Array.isArray(badges) || badges.length === 0) out.push('the copy has a badges list with nothing in it');
    else {
      if (badges.length > BADGES_MAX) out.push(`the copy has ${badges.length} badges, over the ${BADGES_MAX} a footer row holds`);
      const seen = new Map<string, number>();
      badges.forEach((b: unknown, i) => {
        const pair = Array.isArray(b) && b.length === 2 && b.every((w: unknown) => typeof w === 'string' && w.trim() !== '') ? (b as [string, string]) : null;
        if (pair === null) out.push(`the badge ${i + 1} is not a pair of words`);
        else if (seen.has(`${pair[0]} ${pair[1]}`)) out.push(`the badge ${i + 1} repeats the badge ${seen.get(`${pair[0]} ${pair[1]}`)} ("${pair[0]} ${pair[1]}")`);
        else if (`${pair[0]} ${pair[1]}`.length > BADGE_MAX) out.push(`the badge "${pair[0]} ${pair[1]}" is ${`${pair[0]} ${pair[1]}`.length} characters, over the ${BADGE_MAX} an 80 by 15 badge holds`);
        if (pair !== null && !seen.has(`${pair[0]} ${pair[1]}`)) seen.set(`${pair[0]} ${pair[1]}`, i + 1);
      });
    }
  }
  out.push(...conductProblems(ui.conduct));
  out.push(...licensingProblems(ui.licensing));
  const on = ui.onboarding;
  if (typeof on !== 'object' || on === null) return [...out, 'the instance UI has no onboarding'];
  const tips: Record<string, { title?: unknown; line?: unknown; action?: unknown } | undefined> = on.tips ?? {};
  for (const key of TIP_KEYS) {
    const tip = tips[key];
    if (tip === undefined) out.push(`the onboarding has no tip "${key}"`);
    else {
      if (typeof tip.title !== 'string' || tip.title.trim() === '') out.push(`the tip "${key}" has no title`);
      if (typeof tip.line !== 'string' || tip.line.trim() === '') out.push(`the tip "${key}" has no line`);
      if ((ACTION_TIPS as readonly string[]).includes(key) && (typeof tip.action !== 'string' || tip.action.trim() === '')) out.push(`the tip "${key}" has an action button and no action label`);
    }
  }
  for (const key of Object.keys(tips)) if (!(TIP_KEYS as readonly string[]).includes(key)) out.push(`the onboarding has a tip "${key}", which is not one of the engine's tips`);
  if (typeof on.letter !== 'string' || on.letter.trim() === '') out.push('the onboarding has no letter');
  out.push(...frontDoorProblems(ui, instance));
  out.push(...proseIconProblems(ui));
  out.push(...asideProblems(ui));
  out.push(...classLookProblems(ui.classLooks, instance));
  /* A card's `sounds` are keys of the instance's own sound slots, so a typo fails the build and not a play (docs/plans/2026-11-17-sound-preload-design.md). */
  const slotKeys = new Set((ui.sounds?.slots ?? []).map((s) => s.key));
  /* The Lens's heading for a card with no live view: a short status, never a sentence (cards/lens-words.ts). */
  for (const card of ui.cards ?? []) {
    for (const sound of card.sounds ?? []) if (!slotKeys.has(sound)) out.push(`the card "${card.key}" names the sound "${sound}", which the instance's sounds do not have`);
    out.push(...cueProblems(card));
    out.push(...drawnByProblems(card, ui.cards ?? []), ...foldsRowProblems(card), ...coversRowProblems(card), ...redrawsProblems(card, instance.cards?.find((c) => c.key === card.key)), ...drawsEffectProblems(card, instance.cards?.find((c) => c.key === card.key)));
    out.push(...cardWordsProblems(card, instance.cards?.find((c) => c.key === card.key), instance.settings));
    if (card.status === undefined) out.push(`the card "${card.key}" has no status, so its Lens heading would be a sentence`);
    else for (const words of statusWords(card.status, instance.cards?.find((c) => c.key === card.key)?.stack ?? 1)) out.push(...wordsProblems('status', words).map((p) => `the card "${card.key}": ${p}`));
  }
  out.push(...rowOrderProblems(ui));
  return out;
}

/** The most words a cue holds: a call to action, never a sentence (the effect-cues design, section 2). */
export const CUE_WORDS_MOST = 6;

/** A card's cue (`CardUi.cue`) has words, at most `CUE_WORDS_MOST` of them, and a gesture the engine draws. */
function cueProblems(card: CardUi): string[] {
  if (card.cue === undefined) return [];
  const who = `the card "${card.key}"`;
  const words: unknown = card.cue.words;
  const spoken = typeof words === 'string' ? words.split(/\s+/u).filter((w) => w !== '') : [];
  const out: string[] = [];
  if (spoken.length === 0) out.push(`${who} has a cue with no words`);
  else if (spoken.length > CUE_WORDS_MOST) out.push(`${who}'s cue is ${spoken.length} words, over the ${CUE_WORDS_MOST} a cue holds`);
  if (!(CUE_GESTURES as readonly unknown[]).includes(card.cue.gesture)) out.push(`${who}'s cue names the gesture "${String(card.cue.gesture)}", which the engine does not draw`);
  return out;
}

/**
 * A card that is drawn by another (`CardUi.drawnBy`) hands its plays to that card's `Effect`, so it names a card that has one, draws none of its own, and the
 * card it names is not itself drawn by a third: three faults, each naming the card.
 */
function drawnByProblems(card: CardUi, cards: readonly CardUi[]): string[] {
  if (card.drawnBy === undefined) return [];
  const out: string[] = [];
  const who = `the card "${card.key}"`;
  if (card.Effect !== undefined) out.push(`${who} has both drawnBy and an Effect; a card is drawn by another or draws itself, never both`);
  const named = cards.find((c) => c.key === card.drawnBy);
  if (named === undefined) out.push(`${who} is drawnBy "${card.drawnBy}", which has no CardUi`);
  else if (named.drawnBy !== undefined) out.push(`${who} is drawnBy "${card.drawnBy}", which is itself drawn by "${named.drawnBy}"; a chain is refused`);
  else if (named.fillsRow !== undefined) out.push(`${who} is drawnBy "${card.drawnBy}", which fills the row; its effect is drawn in a layer of its own, and a lent play would not reach it`);
  else if (named.Effect === undefined) out.push(`${who} is drawnBy "${card.drawnBy}", which has no Effect to draw it`);
  return out;
}

/**
 * A card that reaches a post counts toward the post's limit of drawn effects exactly when its rules declare `drawsEffect`, and it draws exactly when it has an `Effect` or is
 * `drawnBy` a card that has one, so the rules and the screens are one list: a card that draws and does not declare is never counted; one that declares and draws nothing fills
 * a slot with nothing. A card with no rules entry, or one that reaches no post, is not held to it.
 */
function drawsEffectProblems(card: CardUi, rules: Pick<CardRules, 'drawsEffect' | 'reaches'> | undefined): string[] {
  if (rules === undefined || !(rules.reaches === undefined || rules.reaches.includes('post'))) return [];
  const draws = card.Effect !== undefined || card.drawnBy !== undefined;
  const declares = rules.drawsEffect !== undefined;
  const who = `the card "${card.key}"`;
  if (draws && !declares) return [`${who} draws an effect and its rules do not declare drawsEffect, so the post limit would not count it`];
  if (declares && !draws) return [`${who} declares drawsEffect and draws no effect, so the post limit would count a play that draws nothing`];
  return [];
}

/**
 * A card that redraws the post's words (`CardUi.redraws`) is mounted innermost around them, so it has an `Effect` to do it, and it is no takeover, covers, fills or folds no row (each hides
 * or sets apart the words it redraws), and its rules write no tail (`CardRules.writes`), which has no place in a redrawn post.
 */
function redrawsProblems(card: CardUi, rules: Pick<CardRules, 'writes'> | undefined): string[] {
  if (card.redraws === undefined) return [];
  const out: string[] = [];
  const who = `the card "${card.key}" redraws the words and`;
  if (card.Effect === undefined) out.push(`${who} has no Effect to redraw them`);
  if (card.takeover) out.push(`${who} is a takeover, which holds the whole screen and leaves no words to redraw`);
  if (card.coversRow !== undefined) out.push(`${who} covers the row, which hides the words it redraws`);
  if (card.fillsRow !== undefined) out.push(`${who} fills the row, which draws it in a layer apart from the words`);
  if (card.foldsRow !== undefined) out.push(`${who} folds the row, which hides the words it redraws`);
  if (rules?.writes !== undefined) out.push(`${who} its rules write a tail, which a redrawn post has no place for`);
  return out;
}

/** A card that folds the row (`CardUi.foldsRow`) draws the fold where a post has no row, so it has an `Effect`, and is no takeover, which lifts the post out of the row the fold hides. */
function foldsRowProblems(card: CardUi): string[] {
  if (card.foldsRow === undefined) return [];
  const out: string[] = [];
  const who = `the card "${card.key}"`;
  if (card.Effect === undefined) out.push(`${who} folds the row and has no Effect to draw the fold where a post has no row`);
  if (card.takeover) out.push(`${who} folds the row and is a takeover, which lifts the post out of the row the fold hides`);
  return out;
}

/**
 * A card that covers the row (`CardUi.coversRow`) has the `Cover` the engine mounts over the row and an `Effect` that covers the content area where a post has no row, is no
 * takeover (which lifts the post out of the row the cover hides), and does not also fold: a post's row is hidden one way or the other.
 */
function coversRowProblems(card: CardUi): string[] {
  if (card.coversRow === undefined) return [];
  const out: string[] = [];
  const who = `the card "${card.key}"`;
  if (card.Cover === undefined) out.push(`${who} covers the row and has no Cover to draw over it`);
  if (card.Effect === undefined) out.push(`${who} covers the row and has no Effect to cover the content area where a post has no row`);
  if (card.takeover) out.push(`${who} covers the row and is a takeover, which lifts the post out of the row the cover hides`);
  if (card.foldsRow !== undefined) out.push(`${who} covers the row and also folds it; a card does one or the other`);
  return out;
}

/**
 * The row's layers nest in the order `InstanceUi.rowOrder` lists, so it names every card that covers or fills the row and nothing else, each once, and no card does both: a
 * covering or filling card left out, a key that is no card, a key of a card that neither covers nor fills, a key listed twice, a card with both flags, and `leavesRow` on a card that neither covers nor fills.
 */
export function rowOrderProblems(ui: Pick<InstanceUi, 'cards'> & Partial<Pick<InstanceUi, 'rowOrder'>>): string[] {
  const out: string[] = [];
  const cards = ui.cards ?? [];
  const order = ui.rowOrder ?? [];
  for (const card of cards) {
    const who = `the card "${card.key}"`;
    if (card.coversRow !== undefined && card.fillsRow !== undefined) out.push(`${who} both covers and fills the row; a card does one or the other`);
    if (card.leavesRow !== undefined && card.coversRow === undefined && card.fillsRow === undefined) out.push(`${who} leaves the row and neither covers nor fills it; leavesRow means nothing there`);
    if ((card.coversRow !== undefined || card.fillsRow !== undefined) && !order.includes(card.key)) out.push(`${who} covers or fills the row and is missing from rowOrder`);
  }
  const seen = new Set<string>();
  for (const key of order) {
    const card = cards.find((c) => c.key === key);
    if (seen.has(key)) { out.push(`rowOrder lists "${key}" twice`); continue; }
    seen.add(key);
    if (card === undefined) out.push(`rowOrder lists "${key}", which is no card`);
    else if (card.coversRow === undefined && card.fillsRow === undefined) out.push(`rowOrder lists "${key}", which neither covers nor fills the row`);
  }
  return out;
}

/** The conduct mail override: known templates only, each with words that fill only that template's slots. */
function conductMailProblems(mail: unknown): string[] {
  if (typeof mail !== 'object' || mail === null || Array.isArray(mail)) return ['the conduct mail is not an object of templates'];
  const out: string[] = [];
  for (const [key, words] of Object.entries(mail)) {
    if (!(CONDUCT_TEMPLATES as readonly string[]).includes(key)) { out.push(`the conduct mail has a template "${key}", which is not one of the engine's (${CONDUCT_TEMPLATES.join(', ')})`); continue; }
    if (typeof words !== 'object' || words === null) { out.push(`the conduct mail "${key}" is not an object of words`); continue; }
    const w = words as Record<string, unknown>;
    for (const field of Object.keys(w)) if (!['subject', 'preheader', 'heading', 'paragraphs', 'note'].includes(field)) out.push(`the conduct mail "${key}" has a field "${field}", which is not subject, preheader, heading, paragraphs or note`);
    const texts: string[] = [];
    for (const field of ['subject', 'preheader', 'heading', 'note']) {
      if (w[field] === undefined) continue;
      if (typeof w[field] !== 'string') out.push(`the conduct mail "${key}" ${field} is not text`); else texts.push(w[field] as string);
    }
    if (w.paragraphs !== undefined) {
      if (!Array.isArray(w.paragraphs) || w.paragraphs.some((p) => typeof p !== 'string')) out.push(`the conduct mail "${key}" paragraphs are not a list of text`); else texts.push(...(w.paragraphs as string[]));
    }
    const slots = TEMPLATES[key as keyof typeof TEMPLATES].slots;
    for (const text of texts) for (const m of text.matchAll(/\{(\w+)\}/g)) if (!slots.includes(m[1] ?? '')) out.push(`the conduct mail "${key}" uses the slot {${m[1]}}, which that template does not have`);
  }
  return out;
}

/** AGPL section 13 needs a source a user can reach, so a fork must name its own: an https URL, and the instance's terms in words. */
function licensingProblems(licensing: unknown): string[] {
  if (typeof licensing !== 'object' || licensing === null) return ['the instance UI has no licensing'];
  const { source, terms } = licensing as { source?: unknown; terms?: unknown };
  const out: string[] = [];
  let https = false;
  if (typeof source === 'string') {
    try { https = new URL(source.trim()).protocol === 'https:'; } catch { https = false; }
  }
  if (!https) out.push('the licensing source is not an https URL');
  if (typeof terms !== 'string' || terms.trim() === '') out.push('the licensing has no terms');
  return out;
}

/**
 * A staged draw's groups held to their post (the graffiti-everywhere plan, Task 9): each group's attachment is on the post's version, an image attachment names an image the post has
 * at the address it was drawn over, and a text attachment lies inside the post's visible text. The post is read as the page draws it (a bundled picture made absolute, `./pictures.ts`);
 * a stored draw's payload keeps `groups`, each with its `anchor`, and a payload with none has nothing to hold.
 */
function attachmentProblems(who: string, payload: Record<string, unknown>, post: { readonly version: string; readonly body: string }): string[] {
  const groups: unknown = payload.groups;
  if (!Array.isArray(groups)) return [];
  const { text, images } = contentOf(absolutePictures(post.body, CHECK_ORIGIN));
  const out: string[] = [];
  groups.forEach((g: { anchor?: Attachment } | null, n) => {
    const a = g?.anchor;
    if (a === undefined) return;
    const at = `${who} group ${n}`;
    if (a.kind === 'box') return;
    if (a.version !== post.version) out.push(`${at} is on the version "${a.version}", and the post's is "${post.version}"`);
    if (a.kind === 'image') {
      const own = images[a.n];
      if (own === undefined) out.push(`${at} is on image ${a.n}, and the post has ${images.length} image${images.length === 1 ? '' : 's'}`);
      else if (own.src !== absoluteSrc(a.src, CHECK_ORIGIN)) out.push(`${at} is on image ${a.n} as "${a.src}", and the post's image ${a.n} is "${writtenSrc(own.src)}"`);
      else if (own.nth !== a.nth) out.push(`${at} is on image ${a.n} as copy ${a.nth} of "${a.src}", and the post's image ${a.n} is copy ${own.nth}`);
    } else if (a.at + a.len > text.length) out.push(`${at} is on the words ${a.at} to ${a.at + a.len}, past the post's ${text.length} characters of visible text`);
  });
  return out;
}

/** The code of conduct: a positive whole version, sections with unique keys, and a title and words in each. */
function conductProblems(conduct: unknown): string[] {
  if (typeof conduct !== 'object' || conduct === null) return ['the instance UI has no conduct'];
  const { version, sections, mail } = conduct as { version?: unknown; sections?: unknown; mail?: unknown };
  const out: string[] = [];
  if (mail !== undefined) out.push(...conductMailProblems(mail));
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) out.push('the conduct version is not a positive whole number');
  if (!Array.isArray(sections) || sections.length === 0) return [...out, 'the conduct has no sections'];
  const seen = new Set<string>();
  for (const sec of sections as readonly ({ key?: unknown; title?: unknown; text?: unknown } | null)[]) {
    if (typeof sec !== 'object' || sec === null) { out.push('a conduct section is not a section'); continue; }
    const key = typeof sec.key === 'string' ? sec.key : '';
    if (key.trim() === '') out.push('a conduct section has no key');
    else if (!/^[A-Za-z][\w-]*$/u.test(key)) out.push(`the conduct section key "${key}" is not an id: a letter, then letters, digits, hyphens or underscores`);
    else if (seen.has(key)) out.push(`the conduct has two sections with the key "${key}"`);
    seen.add(key);
    if (typeof sec.title !== 'string' || sec.title.trim() === '') out.push(`the conduct section "${key}" has no title`);
    if (typeof sec.text !== 'string' || sec.text.trim() === '') out.push(`the conduct section "${key}" has no text`);
  }
  return out;
}

/**
 * Each class's look holds the class card to two facts: `description` says how it earns and `hurtsBy` what hurts it, which the card sets
 * apart in the hurt color. A class with no `hurtsBy`, or a description that still says "Hurt by" (the words not split), is named.
 */
function classLookProblems(looks: InstanceUi['classLooks'] | undefined, instance: Pick<Instance, 'classes' | 'settings'>): string[] {
  const out: string[] = [];
  const economy = instance.settings?.economy ?? {};
  const span = instance.settings?.settlementLength ?? { unit: 'day', count: 1 };
  for (const { key } of instance.classes) {
    const look = looks?.[key];
    if (look === undefined) { out.push(`the class "${key}" has no look, so its card has no earns and no hurtsBy`); continue; }
    if (typeof look.hurtsBy !== 'function') out.push(`the class "${key}" has no hurtsBy, so its card cannot set what hurts it apart`);
    else if (look.hurtsBy(economy, span).trim() === '') out.push(`the class "${key}" has a hurtsBy with no words in it`);
    if (/\bhurt by\b/iu.test(look.description(economy, span))) out.push(`the class "${key}" has a description that still says "Hurt by"; what hurts it belongs in hurtsBy`);
    out.push(...splitsProblems(key, look.marks));
  }
  return out;
}

/** A class's `splits` mark: two different quadrants of the map, side by side in one row, and in none of its other marks. */
function splitsProblems(key: string, marks: ClassMarks | undefined): string[] {
  const splits: unknown = marks?.splits;
  if (splits === undefined) return [];
  if (!Array.isArray(splits) || splits.length !== 2) return [`the class "${key}" has a splits that is not a pair of quadrants`];
  const [a, b] = splits as [Quadrant, Quadrant];
  const known = QUADRANTS as readonly string[];
  const unknown = (splits as string[]).filter((q) => !known.includes(q));
  if (unknown.length > 0) return unknown.map((q) => `the class "${key}" splits "${q}", which is not a quadrant`);
  if (a === b) return [`the class "${key}" splits ${a} with itself, and a split needs two quadrants`];
  const out: string[] = [];
  const [i, j] = [MAP.indexOf(a), MAP.indexOf(b)];
  if (Math.floor(i / 2) !== Math.floor(j / 2) || Math.abs(i - j) !== 1) out.push(`the class "${key}" splits ${a} and ${b}, which do not sit side by side in one row of the map`);
  for (const q of splits as Quadrant[]) for (const field of ['earns', 'hurts', 'calls'] as const) if (marks?.[field]?.includes(q)) out.push(`the class "${key}" splits ${q} and also ${field} it`);
  return out;
}

/** Every status a card can show: the one string, or a function's answer for 1 to the card's `stack` plays. */
function statusWords(status: NonNullable<CardUi['status']>, stack: number): string[] {
  if (typeof status === 'string') return [status];
  return Array.from({ length: stack }, (_, i) => status(Array.from({ length: i + 1 }, () => ({}) as CardPlay)));
}

/** Every `{{icon:<name>}}` in the front door's note and the Strategy Guide names one of the instance's `proseIcons`, so a typo fails the build and not the page. */
function proseIconProblems(ui: Pick<InstanceUi, 'frontDoor'> & Partial<Pick<InstanceUi, 'proseIcons' | 'guide'>>): string[] {
  const out: string[] = [];
  const has = (name: string): boolean => ui.proseIcons !== undefined && Object.hasOwn(ui.proseIcons, name);
  const prose: readonly (readonly [string, unknown])[] = [['the front door\'s note', ui.frontDoor?.note], ['the Strategy Guide', ui.guide?.markdown]];
  for (const [where, md] of prose) {
    if (typeof md !== 'string') continue;
    for (const name of iconNames(parseProse(md))) if (!has(name)) out.push(`${where} names the icon "${name}", which the instance's proseIcons do not have`);
  }
  return out;
}

/**
 * The Strategy Guide's asides held to the instance (an `asides` that is not a plain object holds none): every aside the guide names is one `guide.asides` holds (own keys, so `constructor` is not),
 * and every aside held, named or not, has alt text and two widths that are finite numbers above zero (one problem however many are bad).
 */
function asideProblems(ui: Partial<Pick<InstanceUi, 'guide'>> & Pick<InstanceUi, 'onboarding'>): string[] {
  const out: string[] = [];
  const held: Record<string, unknown> = typeof ui.guide?.asides === 'object' && ui.guide.asides !== null && !Array.isArray(ui.guide.asides) ? ui.guide.asides : {};
  if (typeof ui.guide?.markdown === 'string') {
    for (const name of asideNames(parseProse(ui.guide.markdown))) if (!Object.hasOwn(held, name)) out.push(`the Strategy Guide names the aside "${name}", which the instance's guide.asides do not have`);
  }
  /* A letter draws no aside (markers.tsx's Letter), and /welcome's fill has none, so an aside line in it would be drawn nowhere or in one place only. */
  const letter: unknown = ui.onboarding.letter;
  if (typeof letter === 'string') {
    for (const name of asideNames(parseProse(letter))) out.push(`the welcome letter names the aside "${name}", which a letter does not draw`);
  }
  const positive = (n: unknown): boolean => typeof n === 'number' && Number.isFinite(n) && n > 0;
  for (const name of Object.keys(held)) {
    const a = held[name] as Partial<GuideAside> | null | undefined;
    if (typeof a?.alt !== 'string' || a.alt.trim() === '') out.push(`the guide aside "${name}" has no alt text`);
    if (!positive(a?.width?.desktop) || !positive(a?.width?.phone)) out.push(`the guide aside "${name}" has a width that is not a positive number of pixels`);
  }
  return out;
}

/** The front door held to the instance: each problem names the post by its index, and a play by its index in the post. */
function frontDoorProblems(ui: Pick<InstanceUi, 'frontDoor' | 'cards'>, instance: Pick<Instance, 'reactions' | 'ranks' | 'classes' | 'cards' | 'settings'>): string[] {
  const door = ui.frontDoor;
  if (typeof door !== 'object' || door === null) return ['the instance UI has no front door'];
  const out: string[] = [];
  const keys = new Set<string>();
  for (const c of door.cast ?? []) {
    if (keys.has(c.key)) out.push(`front door cast key "${c.key}" is used twice`);
    keys.add(c.key);
    if (!Number.isInteger(c.rank) || c.rank < 0 || c.rank >= instance.ranks.length) out.push(`front door character "${c.key}" has rank ${c.rank}, which is not one of the instance's ${instance.ranks.length} ranks`);
    if (c.revealed !== undefined) {
      if (!instance.classes.some((k) => k.key === c.revealed!.class)) out.push(`front door character "${c.key}" is revealed as "${c.revealed.class}", which is not one of the instance's classes`);
      if (Number.isNaN(Date.parse(c.revealed.at))) out.push(`front door character "${c.key}" is revealed on "${c.revealed.at}", which is not a date`);
    }
  }
  const reactions = new Set(instance.reactions.map((r) => r.key));
  const retired = new Set(instance.reactions.filter((r) => r.retired === true).map((r) => r.key));
  const cards = new Set(ui.cards.map((c) => c.key));
  if (!door.posts?.length) out.push('the front door has no posts');
  /* A named play's id is its Act's: two of one name would be one play to the thread's stores (front-door/ids.ts). */
  const named = new Map<string, string>();
  (door.posts ?? []).forEach((post, i) => (post.plays ?? []).forEach((play, j) => {
    if (play.id === undefined) return;
    const first = named.get(play.id);
    if (first !== undefined) out.push(`front door post ${i} play ${j} has the id "${play.id}", which ${first} already has`);
    else named.set(play.id, `post ${i} play ${j}`);
  }));
  (door.posts ?? []).forEach((post, i) => {
    if (!keys.has(post.by)) out.push(`front door post ${i} is by "${post.by}", who is not in the cast`);
    /* A reaction a `reaction` card's play adds is counted under its `localKey` (Reactions.tsx reads the tally by `localKindsOf`'s key). */
    const local = new Set<string>();
    for (const play of post.plays ?? []) {
      if (!(instance.cards ?? []).some((c) => c.key === play.card && c.reaction === true)) continue;
      const emoji = singleEmoji(play.config.emoji);
      if (emoji !== null && QUADRANTS.includes(play.config.quadrant as Quadrant)) local.add(localKey(emoji));
    }
    for (const key of Object.keys(post.reactions ?? {})) {
      if (retired.has(key)) out.push(`front door post ${i} has a reaction "${key}", which is retired`);
      else if (!reactions.has(key) && !local.has(key)) out.push(`front door post ${i} has a reaction "${key}", which the instance does not have`);
    }
    /* Where a play lands is judged as a thread would judge it: on the post's visible text, with the plays before it on the post as its effects. */
    const seen = visibleWalk(parse(post.body));
    const target: CardTarget = { reach: 'post', act: frontDoorId(String(i)), kind: 'post', length: post.body.length, text: seen.text, links: seen.links };
    /* A stacking card's plays rise in layer in list order (the door's times follow it: front-door/moments.ts), judged against the card's play just before. */
    const lastLayer = new Map<string, number>();
    (post.plays ?? []).forEach((play) => {
      if (((instance.cards ?? []).find((c) => c.key === play.card)?.stack ?? 1) <= 1) return;
      const layer = play.layer ?? 1;
      const before = lastLayer.get(play.card);
      if (before !== undefined && layer <= before) out.push(`front door post ${i} plays "${play.card}" at layer ${layer} after layer ${before}; a later play stacks higher`);
      lastLayer.set(play.card, layer);
    });
    if ((post.plays ?? []).length > MOST_POST_PLAYS) out.push(`front door post ${i} has ${(post.plays ?? []).length} plays; a post holds at most ${MOST_POST_PLAYS.toLocaleString('en-US')}`);
    (post.plays ?? []).forEach((play, j) => {
      if (!keys.has(play.by)) out.push(`front door post ${i} has a play by "${play.by}", who is not in the cast`);
      if (!cards.has(play.card)) out.push(`front door post ${i} plays "${play.card}", which has no CardUi`);
      const rules = (instance.cards ?? []).find((c) => c.key === play.card);
      if (rules === undefined) return;
      const who = `front door post ${i} play ${j} ("${play.card}")`;
      out.push(...playRulesProblems(who, `front door post ${i} play ${j}`, play, rules, keys, instance.settings, { version: frontDoorId(String(i)), body: post.body }));
      const config = rules.validateConfig(play.config);
      if (!config.ok) return;
      const before: CardEffect[] = (post.plays ?? []).slice(0, j).map((p, k) => ({ card: p.card, act: frontDoorId(`${i}:${k}`), ...(QUADRANTS.includes(p.config.quadrant as Quadrant) ? { quadrant: p.config.quadrant as Quadrant } : {}) }));
      const lands = rules.canApply(target, before, config.value);
      if (!lands.ok) out.push(`${who} is refused where it lands: ${lands.why}`);
    });
  });
  return out;
}

/** A play held to its card's rules: its config, its message, its state, and the draws on its surface, each as the card itself would take them. */
function playRulesProblems(who: string, at: string, play: NonNullable<FrontDoorPost['plays']>[number], rules: CardRules, cast: ReadonlySet<string>, settings: Instance['settings'], post: { readonly version: string; readonly body: string }): string[] {
  const out: string[] = [];
  const config = rules.validateConfig(play.config);
  if (!config.ok) out.push(`${who} has a config the card refuses: ${config.why}`);
  const said = casterMessage(play.message);
  if (!said.ok) out.push(`${who} has a message the card refuses: ${said.why}`);
  if (play.state !== undefined) {
    if (rules.validateState === undefined) out.push(`${who} has a state, and the card keeps none`);
    else {
      const state = rules.validateState(play.state);
      if (!state.ok) out.push(`${who} has a state the card refuses: ${state.why}`);
    }
  }
  const draws = play.draws ?? [];
  if (draws.length === 0) return out;
  if (rules.surface === undefined) return [...out, `${who} has draws, and the card has no surface`];
  /* A wall's draws are each their own coats, and its covered is the sum of their painted cells (ink over ink is paid for again): the sum is what the limit is held against. */
  let covered: number | null = null;
  for (const [k, d] of draws.entries()) {
    if (!cast.has(d.by)) out.push(`${at} draw ${k} is by "${d.by}", who is not in the cast`);
    const checked = rules.surface.validateDraw(d.draw);
    if (!checked.ok) out.push(`${at} draw ${k} is one the card refuses: ${checked.why}`);
    else {
      covered = (covered ?? 0) + paintedCount(coatsOf(checked.value.strokes, rules.surface.coats));
      out.push(...attachmentProblems(`${at} draw ${k}`, checked.value.payload, post));
    }
  }
  if (draws.length > rules.surface.mostLive) out.push(`${at} has ${draws.length} draws, over the ${rules.surface.mostLive} the card holds live`);
  const { limitKey } = rules.surface;
  const limit = settings.cardSettings[limitKey];
  if (typeof limit !== 'number' || !Number.isFinite(limit)) out.push(`${at} reads a limit "${limitKey}" the settings do not hold`);
  else if (covered !== null) {
    const most = surfaceMost(rules.key, limitKey, settings);
    if (covered > most) out.push(`${at} draws cover ${covered} cells, over the ${most} its surface holds`);
  }
  return out;
}
