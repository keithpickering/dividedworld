/**
 * What a play form held when it was left and its play then failed (issue #2584), kept until the player opens that card on the same target again. It is a
 * draft, kept as the thread's reply draft is (composer/draft.ts) and under the same prefix: on this device alone and never sent, past a reload, for one
 * account and the mask that played, with no time limit; the account's sign-out clears it with the reply drafts (`clearDrafts`).
 *
 * Its ways out: its play lands, the player clears it (the form's Clear, or by emptying what came back), or the sign-out. A play whose answer never came may still have landed, so its draft
 * remembers what was sent and the plays that were on the target when it was looked for (`Doubt`), and one of the mask's there since is that play (`landedSince`). Only the words that landed go
 * with it (`wentWith`): any changed since, or that another play may have carried, are put back, and the form says that play did land.
 */
import { castOnPost, cuttable, giftChoices, giftHand, withheld, type CardEffect, type CardRules, type CardTarget, type Gift } from '../../rules/cards.ts';
import type { Settings } from '../../rules/types.ts';
import type { ChosenThread } from '../characters/ThreadPicker.tsx';
import { draftKey } from '../composer/draft.ts';
import type { Id } from '../data/api.ts';
import { noConditions, type ConditionsDraft } from './SetConditions.tsx';
import type { CardPlay } from './types.ts';

type Config = Readonly<Record<string, unknown>>;

/** A play that may have landed: no answer came, or none has yet. */
export interface Doubt {
  /** The plays on the target when it was looked for and not found, or at its press. */
  readonly plays: readonly Id[];
  /** What it carried (`saysOf`); null where a play that turns up cannot be told to be it, or where its landing is known and the words were played again since. */
  readonly said: string | null;
  /** The press it came of, told from any other: an answer ends the doubt in its own play alone. */
  readonly press: string;
}

export interface LeftForm {
  readonly message: string;
  readonly reply: string;
  /** The card's own settings, only where the player set them: the ones a form opens with are no choice. */
  readonly config?: Config;
  /** What its settings were as the form first opened, before the player set any: putting them back to these leaves nothing chosen. */
  readonly configAtOpen?: Config;
  readonly gift: Gift | null;
  readonly when: ConditionsDraft;
  /** The thread a board card is written in, where the player picked it. */
  readonly thread: ChosenThread | null;
  readonly faceDown: boolean;
  /** The play of it that may have landed; null when none can have. */
  readonly doubt: Doubt | null;
}

/** One card on one target, by one mask of one account. `draftKey`'s prefix is what the sign-out clears. */
export const leftKey = (account: Id, mask: Id, card: string, target: Id): string => draftKey(account, `play:${mask}:${card}:${target}`);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
/** Nothing in it: no words, however deep. */
const blank = (v: unknown): boolean => v === undefined || v === null || v === '' || (typeof v === 'object' && Object.values(v).every(blank));

/** Whether two settings say the same, a field left empty being the same as none. */
export const sameSettings = (a: Config | undefined, b: Config | undefined): boolean => {
  const said = (c: Config | undefined) => JSON.stringify(Object.entries(c ?? {}).filter(([, v]) => !blank(v)).sort(([x], [y]) => (x < y ? -1 : 1)));
  return said(a) === said(b);
};

/** A value with its keys in one order and nothing blank in it, so two that say the same are written the same. */
const plain = (v: unknown): unknown => (Array.isArray(v) ? v.map(plain) : isObject(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => !blank(x)).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, x]) => [k, plain(x)])) : v);
/** All the player put in it, as one string: whether two forms hold the same is whether these are equal. */
export const saysOf = (f: LeftForm): string => JSON.stringify(plain({ message: f.message.trim(), reply: f.reply.trim(), config: f.config, gift: f.gift, when: f.when, thread: f.thread }));

/** Whether the player put anything in it. */
export const holds = (f: LeftForm): boolean => f.message.trim() !== '' || f.reply.trim() !== '' || !blank(f.config) || f.gift !== null || f.thread !== null
  || f.when.says.trim() !== '' || f.when.passage.trim() !== '' || f.when.mode !== 'anyone' || f.when.who.length > 0;

function doubtOf(v: unknown): Doubt | null {
  if (!isObject(v) || !Array.isArray(v.plays)) return null;
  return { plays: v.plays.filter((p): p is Id => typeof p === 'string'), said: typeof v.said === 'string' ? v.said : null, press: text(v.press) };
}

function giftOf(v: unknown): Gift | null {
  if (!isObject(v)) return null;
  if (v.kind === 'gear' && typeof v.gear === 'string') return { kind: 'gear', gear: v.gear };
  return v.kind === 'card' && typeof v.card === 'string' && isObject(v.config) && (v.how === 'spring' || v.how === 'give') ? { kind: 'card', card: v.card, config: v.config, how: v.how } : null;
}

function whenOf(v: unknown): ConditionsDraft {
  if (!isObject(v)) return noConditions;
  const who = Array.isArray(v.who) ? v.who.flatMap((c) => (isObject(c) && typeof c.id === 'string' && typeof c.name === 'string' ? [{ id: c.id, name: c.name }] : [])) : [];
  return { says: text(v.says), passage: text(v.passage), mode: v.mode === 'only' || v.mode === 'except' ? v.mode : 'anyone', who };
}

/** Every access is guarded, as the reply draft's is: a private window or a full disk keeps nothing. Anything not shaped as it was written is dropped. */
export function readLeft(key: string): LeftForm | null {
  try {
    const v: unknown = JSON.parse(globalThis.localStorage?.getItem(key) ?? 'null');
    if (!isObject(v)) return null;
    const thread = isObject(v.thread) && typeof v.thread.id === 'string' && typeof v.thread.title === 'string' ? { id: v.thread.id, title: v.thread.title } : null;
    const form: LeftForm = {
      message: text(v.message), reply: text(v.reply), ...(isObject(v.config) ? { config: v.config } : {}), ...(isObject(v.configAtOpen) ? { configAtOpen: v.configAtOpen } : {}), gift: giftOf(v.gift), when: whenOf(v.when), thread,
      faceDown: v.faceDown === true, doubt: doubtOf(v.doubt),
    };
    return holds(form) ? form : null;
  } catch { return null; }
}

/** Keeps it, or clears what was kept where it holds nothing. Answers whether it is kept, so nothing is said to be that is not. */
export function writeLeft(key: string, form: LeftForm): boolean {
  if (!holds(form)) { clearLeft(key); return false; }
  try {
    globalThis.localStorage.setItem(key, JSON.stringify(form));
    return true;
  } catch { return false; }
}

export function clearLeft(key: string): void {
  try { globalThis.localStorage?.removeItem(key); } catch { /* nothing kept, nothing to clear */ }
}

/** What this mask has kept here with a play in doubt, each under its key and by its card. */
function inDoubtHere(account: Id, mask: Id, target: Id): { readonly key: string; readonly card: string; readonly kept: LeftForm; readonly doubt: Doubt }[] {
  const [from, to] = [draftKey(account, `play:${mask}:`), `:${target}`];
  let keys: string[] = [];
  try { keys = Object.keys(globalThis.localStorage ?? {}); } catch { /* nothing kept */ }
  return keys.filter((key) => key.startsWith(from) && key.endsWith(to)).flatMap((key) => {
    const kept = readLeft(key);
    return kept?.doubt ? [{ key, card: key.slice(from.length, -to.length), kept, doubt: kept.doubt }] : [];
  });
}

/** Another play by this mask landed here, with words of its own: it is not one in doubt, whichever card that was, since a back names no card. `but` is a draft whose play it was. */
export function notTheOne(account: Id, mask: Id, target: Id, play: Id, but: string | null = null): void {
  for (const { key, kept, doubt } of inDoubtHere(account, mask, target)) if (key !== but) writeLeft(key, { ...kept, doubt: { ...doubt, plays: [...doubt.plays, play] } });
}

/**
 * A play goes out here that carries `said`. A draft whose own play may still turn up, and carried something else, can no longer tell that one from this, past a reload too: a play found is then not said to
 * be its own. Answers whether another card's draft is such a one, so that this play cannot be told from it either (two backs).
 */
export function anotherSent(account: Id, mask: Id, target: Id, sent: { readonly card: string; readonly said: string; readonly faceDown: boolean }, plays: readonly CardPlay[], cards: readonly CardRules[]): boolean {
  let besides = false;
  for (const { key, card, kept, doubt } of inDoubtHere(account, mask, target)) {
    const rules = cards.find((c) => c.key === card);
    const same = card === sent.card;
    if (!(same || kept.faceDown && sent.faceDown) || same && doubt.said === sent.said || rules && landedSince(kept, plays, rules, mask)) continue;
    if (!same) besides = true;
    if (doubt.said !== null) writeLeft(key, { ...kept, doubt: { ...doubt, said: null } });
  }
  return besides;
}

/** Whether the play in doubt is on the target after all: a play by the mask, of this card or a back (which names no card), that was not there then. A reply a trap caught was not posted, so its words are still to be used. */
export function landedSince(form: LeftForm, plays: readonly CardPlay[], card: CardRules, mask: Id): boolean {
  const { doubt } = form;
  return doubt !== null && plays.some((p) => p.caster === mask && (form.faceDown ? p.faceDown === true : p.card === card.key) && !doubt.plays.includes(p.id) && !(card.replies === true && p.caught !== undefined));
}

/** A doubt less the plays known to be others'. */
export const doubtLess = (doubt: Doubt | null, others: readonly Id[]): Doubt | null => {
  const more = doubt === null ? [] : others.filter((p) => !doubt.plays.includes(p));
  return doubt === null || more.length === 0 ? doubt : { ...doubt, plays: [...doubt.plays, ...more] };
};

/** Whether what it holds landed with the play in doubt: that play is there (`landedSince`), and it carried exactly this. */
export const wentWith = (form: LeftForm, plays: readonly CardPlay[], card: CardRules, mask: Id): boolean => landedSince(form, plays, card, mask) && saysOf(form) === form.doubt?.said;

/** The doubt a play leaves once it is refused or caught: the one there was before it. Where that older play is on the target by now, the words were played again since, so they are no longer its to take. */
export const doubtAfter = (form: LeftForm, plays: readonly CardPlay[], card: CardRules, mask: Id): Doubt | null => (form.doubt !== null && landedSince(form, plays, card, mask) ? { ...form.doubt, said: null } : form.doubt);

/** The doubt in a play of this form that carried `sent`, at the press named `press`. An older one still in doubt that carried something else leaves two that may turn up, and nothing says which one did. */
export const doubtIn = (form: LeftForm, sent: string, press: string, plays: readonly CardPlay[], card: CardRules, mask: Id): Doubt =>
  ({ plays: plays.map((p) => p.id), said: form.doubt === null || form.doubt.said === sent || landedSince(form, plays, card, mask) ? sent : null, press });

/** What a choice is measured against: the target and the hand as they are now. */
export interface Now {
  readonly cards: readonly CardRules[];
  readonly settings: Settings;
  readonly held: readonly { readonly card: string; readonly held: number }[];
  readonly target: CardTarget;
  /** The live plays on the target. */
  readonly effects: readonly CardEffect[];
  readonly now: Date;
}

/** A card's settings without a choice that is gone: the Gimmick it was to end (`cuts`), or a card it was to wait for that is no longer cast (`catches`). What was typed stays, and the form says what is wrong with it. */
function settingsNow(card: CardRules, config: Config, at: Now): Config {
  const without = (gone: unknown): Config => Object.fromEntries(Object.entries(config).filter(([, v]) => v !== gone));
  if (card.cuts !== undefined && !cuttable(card, at.effects, at.target, at.now, (key) => at.cards.find((c) => c.key === key)).some((e) => e.act === config.play)) return without(config.play);
  const checked = card.catches === undefined ? null : card.validateConfig(config);
  if (!checked?.ok) return config;
  const waited = card.catches!(checked.value);
  return at.cards.some((c) => c.key === waited && castOnPost(c) && !withheld(c, at.settings)) ? config : without(waited);
}

/** What was kept, less each choice that no longer fits; null where nothing is left. A gear's free copies, the thread and the characters named are read by the form once it is open. */
export function asItFits(card: CardRules, form: LeftForm, at: Now): LeftForm | null {
  const { config, gift: kept, ...rest } = form;
  let gift = kept;
  if (kept?.kind === 'card') {
    const rules = at.cards.find((c) => c.key === kept.card);
    const way = giftChoices(card, giftHand(card, at.held.flatMap((h) => at.cards.filter((c) => c.key === h.card).map((c) => ({ card: c, held: h.held })))), at.settings).find((c) => c.card.key === kept.card);
    gift = rules && way?.[kept.how] ? { ...kept, config: settingsNow(rules, kept.config, at) } : null;
  }
  const fits: LeftForm = { ...rest, gift, ...(config ? { config: settingsNow(card, config, at) } : {}) };
  return holds(fits) ? fits : null;
}
