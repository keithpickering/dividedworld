/**
 * A character's pronouns (docs/plans/2026-11-05-pronouns-design.md, as amended by 2026-11-07-pronouns-design.md): the set's
 * shape, the four presets, the check every writer of a set shares, and the words copy and staff stock lines are written
 * with. A character may have more than one set (2026-12-30-multiple-pronouns-design.md): the first stays where it was and the
 * others go under `also`. The default is an instance's (`Settings.pronouns`); the engine's own fallback is it/its.
 */
export interface PronounForms {
  readonly subject: string;     // they
  readonly object: string;      // them
  readonly determiner: string;  // their (card)
  readonly possessive: string;  // theirs
  readonly reflexive: string;   // themself
  readonly plural: boolean;     // verbs agree like "they are"
}

export interface PronounSet extends PronounForms {
  /** The other sets, in order; absent for a character with one. */
  readonly also?: readonly PronounForms[];
}

export type PronounPreset = 'it' | 'he' | 'she' | 'they';

export const PRONOUN_PRESETS: Readonly<Record<PronounPreset, PronounSet>> = Object.freeze({
  it: Object.freeze({ subject: 'it', object: 'it', determiner: 'its', possessive: 'its', reflexive: 'itself', plural: false }),
  he: Object.freeze({ subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false }),
  she: Object.freeze({ subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false }),
  they: Object.freeze({ subject: 'they', object: 'them', determiner: 'their', possessive: 'theirs', reflexive: 'themself', plural: true }),
});

/** The engine's fallback for a seed that names no pronouns; it matches every line written before pronouns existed. */
export const ENGINE_DEFAULT_PRONOUNS: PronounSet = PRONOUN_PRESETS.it;

const SET_KEYS = ['subject', 'object', 'determiner', 'possessive', 'reflexive'] as const;
export const PRONOUN_FORM_MAX = 12;
/** How many sets a character may have, the first among them. */
export const PRONOUN_SETS_MAX = 5;

/** One set's forms as they are stored, trimmed and lowercased; `also` is left behind. */
const formsOf = (set: PronounForms): PronounForms => {
  const n = (s: string) => s.trim().toLowerCase();
  return { subject: n(set.subject), object: n(set.object), determiner: n(set.determiner), possessive: n(set.possessive), reflexive: n(set.reflexive), plural: set.plural };
};

/**
 * Problems with a pronoun set, each a sentence naming the predicate that failed; none when it is a good set. A form is 1 to 12
 * code points: letters and combining marks, with an apostrophe (' or ’) or a hyphen allowed between two letters. `also` holds up
 * to four more such sets, with no `also` of their own, and no set is listed twice.
 */
export function pronounProblems(v: unknown): string[] {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return formProblems(v);
  const { also, ...first } = v as Record<string, unknown>;
  const out = formProblems(first);
  if (also === undefined) return out;
  if (!Array.isArray(also)) return [...out, 'the other sets are not a list'];
  if (also.length >= PRONOUN_SETS_MAX) return [...out, `there are ${also.length} other sets; at most ${PRONOUN_SETS_MAX - 1}`];
  for (const entry of also) for (const p of formProblems(entry)) out.push(`another set: ${p}`);
  // Only good sets are compared: a bad one has its own problem already.
  const good = [first, ...also].filter((s) => formProblems(s).length === 0).map((s) => JSON.stringify(formsOf(s as PronounForms)));
  if (new Set(good).size < good.length) out.push('the same set is listed twice');
  return out;
}

/** The problems of one set's six keys. */
function formProblems(v: unknown): string[] {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return ['the pronouns are not an object of five forms and a plural flag'];
  const o = v as Record<string, unknown>;
  const out: string[] = [];
  for (const k of Object.keys(o)) if (![...SET_KEYS, 'plural'].includes(k)) out.push(`the pronouns have "${k}", which is not a form`);
  for (const k of SET_KEYS) {
    if (!(k in o) || o[k] === undefined) { out.push(`the pronouns have no ${k}`); continue; }
    const f = o[k];
    if (typeof f !== 'string') { out.push(`the ${k} is not text`); continue; }
    const cps = [...f];
    if (cps.length === 0) { out.push(`the ${k} is empty`); continue; }
    if (cps.length > PRONOUN_FORM_MAX) out.push(`the ${k} has ${cps.length} characters; at most ${PRONOUN_FORM_MAX}`);
    const seen = new Set<string>();
    cps.forEach((c, i) => {
      const letter = (x: string | undefined) => x !== undefined && /^\p{L}$/u.test(x);
      if (/^[\p{L}\p{M}]$/u.test(c)) return;
      if (c === '-' || c === "'" || c === '’') {
        if (!(letter(cps[i + 1]) && (letter(cps[i - 1]) || (cps[i - 1] !== undefined && /^\p{M}$/u.test(cps[i - 1]!))))) {
          const msg = `the ${k} has ${c === '-' ? 'a hyphen' : 'an apostrophe'} that is not between two letters`;
          if (!seen.has(msg)) { seen.add(msg); out.push(msg); }
        }
        return;
      }
      const msg = /^\s$/u.test(c) ? `the ${k} holds a space` : `the ${k} holds a character that is not a letter (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')})`;
      if (!seen.has(msg)) { seen.add(msg); out.push(msg); }
    });
    if (cps.length && !/^\p{L}$/u.test(cps[0]!) && !out.some((p) => p.startsWith(`the ${k} `))) out.push(`the ${k} starts with a combining mark; it starts with a letter`);
  }
  if (!('plural' in o) || o.plural === undefined) out.push('the pronouns have no plural');
  else if (typeof o.plural !== 'boolean') out.push('the plural is not true or false');
  return out;
}

/** Every set of a character, the first first, each without `also`. */
export function allPronouns(set: PronounSet): readonly PronounForms[] {
  const { also, ...first } = set;
  return [first, ...(also ?? [])];
}

/**
 * The set trimmed and lowercased, for storing: a repeat is left out (the earlier one stays), and so is `also` with nothing in it.
 * It does not repair a set `pronounProblems` refuses.
 */
export function normalizePronouns(set: PronounSet): PronounSet {
  const sets = new Map(allPronouns(set).map(formsOf).map((s) => [JSON.stringify(s), s]));
  const [first, ...also] = [...sets.values()];
  return also.length ? { ...first!, also } : first!;
}

/** One set's own label: `subject/object`, or `subject/determiner` when object equals subject (it/its). */
const ownLabel = (set: PronounForms): string => (set.object === set.subject ? `${set.subject}/${set.determiner}` : `${set.subject}/${set.object}`);

/**
 * The label a player reads: one set's own, else each set's subject (she/they). Where two sets share a subject the short form would
 * say "she/she", so each is written in full.
 */
export function pronounLabel(set: PronounSet): string {
  const sets = allPronouns(set);
  const subjects = sets.map((s) => s.subject);
  return sets.length === 1 || new Set(subjects).size < sets.length ? pronounsInFull(set) : subjects.join('/');
}

/** Every set's label in full, as the model reads it: `she/her or they/them`. */
export function pronounsInFull(set: PronounSet): string {
  return allPronouns(set).map(ownLabel).join(' or ');
}

/** Which preset a set is, after normalizing; null for a custom set. */
export function presetOf(set: PronounSet): PronounPreset | null {
  const n = normalizePronouns(set);
  for (const [key, p] of Object.entries(PRONOUN_PRESETS) as [PronounPreset, PronounSet][]) {
    if (SET_KEYS.every((k) => p[k] === n[k]) && p.plural === n.plural) return key;
  }
  return null;
}

/** The fifteen keys of the words table (the amendment, section 1): the they-set's words, each capitalized too, and the verbs. */
export const PRONOUN_FORMS = [
  'they', 'They', 'them', 'Them', 'their', 'Their', 'theirs', 'Theirs', 'themself', 'Themself',
  'is', 'was', 'has', 'does', 's',
] as const;
export type PronounForm = (typeof PRONOUN_FORMS)[number];

const cap = (s: string) => { const [first = '', ...rest] = [...s]; return first.toUpperCase() + rest.join(''); };

/**
 * One shape for copy and for stock-line tokens (`{mod.they}`): the keys are the they-set's words, the values the set's own.
 * It does not repeat a/an (`withArticle`) or plurals of nouns.
 */
export function words(set: PronounSet): Readonly<Record<PronounForm, string>> {
  const base = { they: set.subject, them: set.object, their: set.determiner, theirs: set.possessive, themself: set.reflexive };
  const verbs = set.plural
    ? { is: 'are', was: 'were', has: 'have', does: 'do', s: '' }
    : { is: 'is', was: 'was', has: 'has', does: 'does', s: 's' };
  const out: Record<string, string> = { ...verbs };
  for (const [k, v] of Object.entries(base)) { out[k] = v; out[cap(k)] = cap(v); }
  return Object.freeze(out) as Readonly<Record<PronounForm, string>>;
}

/** What a persona is told about itself, after its premise (the amendment, section 2). */
export function selfPronounLine(set: PronounSet): string {
  const told = allPronouns(set).map((s) => `${ownLabel(s)} (${s.subject}, ${s.object}, ${s.determiner}, ${s.possessive}, ${s.reflexive})`);
  return `Your pronouns are ${told.join(' or ')}.${told.length > 1 ? ' Any of them is right.' : ''}`;
}

/** A character as every prompt writes it: `Gloomba (she/her)`, or `Gloomba (she/her or they/them)`. */
export function taggedName(name: string, set: PronounSet): string {
  return `${name} (${pronounsInFull(set)})`;
}

/** The set a read gave, else the fallback (a persona's own, else `Settings.pronouns`, else `ENGINE_DEFAULT_PRONOUNS`): a character with no profile row reads null. */
export function pronounsOr(read: PronounSet | null | undefined, fallback: PronounSet): PronounSet {
  return read ?? fallback;
}
