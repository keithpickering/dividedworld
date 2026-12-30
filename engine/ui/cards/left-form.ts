/**
 * What a play form held when it was left and its play then failed (issue #2584), kept until the player opens that card on the same target again. It is a
 * draft, kept as the thread's reply draft is (composer/draft.ts) and under the same prefix: on this device alone and never sent, past a reload, for one
 * account and the mask that played, with no time limit; the account's sign-out clears it with the reply drafts (`clearDrafts`).
 *
 * A form keeps them when its play is refused, gets no answer or is caught, and what was typed after a Play that landed. Their ways out: an answer says that a play saying the same landed, the player clears them (the form's Clear, or by
 * emptying what came back), or the sign-out. Two plays of one card on one target can each leave words: the ones typed last come back first, and the others after them.
 */
import { castOnPost, cuttable, giftChoices, giftHand, withheld, type CardEffect, type CardRules, type CardTarget, type Gift } from '../../rules/cards.ts';
import type { Settings } from '../../rules/types.ts';
import type { ChosenThread } from '../characters/ThreadPicker.tsx';
import { draftKey } from '../composer/draft.ts';
import type { Id } from '../data/api.ts';
import { noConditions, type ConditionsDraft } from './SetConditions.tsx';

type Config = Readonly<Record<string, unknown>>;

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
  /** Written only by the build before presses were kept (data/unanswered.ts): ids nothing knows, so words that have any say to look first. Read and carried, never added to. */
  readonly unheard: readonly string[];
  /** An earlier play from this form, saying something else, was found to have landed: said again until these words are played. */
  readonly second?: true;
  /** When the player last changed it, on the page's own clock: of two under one key, the later is the draft. */
  readonly at?: number;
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

/** Anything not shaped as it was written is dropped. */
function formOf(v: unknown): LeftForm | null {
  if (!isObject(v)) return null;
  const thread = isObject(v.thread) && typeof v.thread.id === 'string' && typeof v.thread.title === 'string' ? { id: v.thread.id, title: v.thread.title } : null;
  const form: LeftForm = {
    message: text(v.message), reply: text(v.reply), ...(isObject(v.config) ? { config: v.config } : {}), ...(isObject(v.configAtOpen) ? { configAtOpen: v.configAtOpen } : {}), gift: giftOf(v.gift), when: whenOf(v.when), thread,
    faceDown: v.faceDown === true, unheard: Array.isArray(v.unheard) ? v.unheard.filter((p) => typeof p === 'string') : [],
    ...(v.second === true ? { second: true as const } : {}), ...(typeof v.at === 'number' ? { at: v.at } : {}),
  };
  return holds(form) ? form : null;
}

/* Every access is guarded, as the reply draft's is: a private window or a full disk keeps nothing. */
function readAt(at: string): unknown {
  try { return JSON.parse(globalThis.localStorage?.getItem(at) ?? 'null'); } catch { return null; }
}
/** Null removes it. Answers whether it was done. */
function writeAt(at: string, value: unknown): boolean {
  try {
    if (value === null) globalThis.localStorage?.removeItem(at);
    else globalThis.localStorage.setItem(at, JSON.stringify(value));
    return true;
  } catch { return false; }
}

export const readLeft = (key: string): LeftForm | null => formOf(readAt(key));

/** Writes `form` as the draft, over whatever is there; one that holds nothing is not kept. Answers whether it is. */
export function writeLeft(key: string, form: LeftForm): boolean {
  if (!holds(form)) { writeAt(key, null); return false; }
  return writeAt(key, form);
}

/* Other words that were filled in on the same card and target wait under the draft, the latest first: each is the draft again once the one over it is played or cleared. */
const underKey = (key: string) => `${key}:under`;
function readAll(key: string): readonly LeftForm[] {
  const under = readAt(underKey(key));
  return [readLeft(key), ...(Array.isArray(under) ? under.map(formOf) : [])].filter((f) => f !== null);
}
/* What waits is written first, so a disk that is full loses nothing that stood. */
function writeAll(key: string, all: readonly LeftForm[]): boolean {
  const [draft, ...under] = all;
  const waits = writeAt(underKey(key), under.length > 0 ? under : null);
  return (draft === undefined ? writeAt(key, null) : writeLeft(key, draft)) && waits;
}

/** Whether any card's form of the account keeps words, as a draft or waiting under one: what a sign-out would delete. */
export function hasLeft(account: Id): boolean {
  const prefix = draftKey(account, 'play:');
  try {
    return Object.keys(globalThis.localStorage ?? {}).some((k) => k.startsWith(prefix) && readAll(k.replace(/:under$/u, '')).length > 0);
  } catch { return false; }
}

/** Whether words that say `says` are kept under `key`, as the draft or under it. */
export const isKept = (key: string, says: string): boolean => readAll(key).some((f) => saysOf(f) === says);
/** Whether what is stored at `at` (null: anything) may be what is kept under `key`. */
export const isLeftKey = (at: string | null, key: string): boolean => at === null || at === key || at === underKey(key);

/** What says the same as `says` goes, and what waited under it is the draft. True where there was any. */
export function clearLeft(key: string, says: string): boolean {
  const all = readAll(key);
  const rest = all.filter((f) => saysOf(f) !== says);
  if (rest.length === all.length) return false;
  writeAll(key, rest);
  return true;
}

/** Keeps `form` under `key` in place of what says `was` (itself, unless its form changed it), carrying what an older build marked on that. The words typed last are the draft, and any others wait under it. */
export function keepLeft(key: string, form: LeftForm, was: string = saysOf(form)): boolean {
  if (!holds(form)) return false;
  const says = saysOf(form);
  const all = readAll(key);
  /* One alone: words changed until they say the same as others that wait are still apart from those. */
  const mine = all.find((f) => saysOf(f) === was) ?? all.find((f) => saysOf(f) === says);
  const next = { ...form, at: Math.max(form.at ?? 0, mine?.at ?? 0), unheard: [...new Set([...(mine?.unheard ?? []), ...form.unheard])] };
  return writeAll(key, [next, ...all.filter((f) => f !== mine)].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)));
}

/** The owner's own data on a play's press (data/unanswered.ts): the card, what was filled in (`saysOf`), and the words while no draft holds them. */
export interface PlayNote { readonly card: string; readonly says: string; readonly held?: LeftForm }

/** A press's note without the words, which are kept as a draft's now. */
export const letGo = (note: unknown): PlayNote => { const { held: _, ...rest } = note as PlayNote; return rest; };

/** A play saying `says` landed: what is kept that says the same is cleared, unless an unanswered press still carries those words. True where there was any. */
export const clearLanded = (key: string, says: string, unanswered: readonly { readonly note: unknown }[]): boolean =>
  !unanswered.some((k) => (k.note as PlayNote).says === says) && clearLeft(key, says);

/** A play pressed at `pressed` landed: what was typed after it, still kept under `key`, says from now on that it makes a second one. */
export function secondAfter(key: string, pressed: number): void {
  const all = readAll(key);
  const later = (f: LeftForm) => f.second !== true && (f.at ?? 0) > pressed;
  if (all.some(later)) writeAll(key, all.map((f) => (later(f) ? { ...f, second: true as const } : f)));
}

/** The words a press still holds are kept as any others. */
export function adoptHeld(key: string, press: { readonly note: unknown }): boolean {
  const { held } = press.note as PlayNote;
  return held !== undefined && keepLeft(key, held);
}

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
