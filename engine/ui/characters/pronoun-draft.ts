/**
 * What the pronoun picker's form holds while it is being filled in (docs/plans/2026-12-30-multiple-pronouns-design.md,
 * section 5): the boxes checked, in the order they count, and the custom set's words as typed. A form may hold nothing yet,
 * or a half-typed custom set; only `setOfDraft` leaves the form.
 */
import { PRONOUN_PRESETS, allPronouns, normalizePronouns, presetOf, pronounProblems, type PronounForms, type PronounPreset, type PronounSet } from '../../rules/pronouns.ts';

export type PronounPick = PronounPreset | 'custom';

export interface PronounDraft {
  /** The boxes checked, the first one first. */
  readonly picks: readonly PronounPick[];
  /** Custom…'s words, kept while its box is unchecked. */
  readonly custom: PronounForms;
}

export type FormKey = Exclude<keyof PronounForms, 'plural'>;

export const FIELDS: readonly { readonly key: FormKey; readonly label: string }[] = [
  { key: 'subject', label: 'Subject' },
  { key: 'object', label: 'Object' },
  { key: 'determiner', label: 'Possessive adjective' },
  { key: 'possessive', label: 'Possessive' },
  { key: 'reflexive', label: 'Reflexive' },
];

export const EMPTY_DRAFT: PronounDraft = { picks: [], custom: { subject: '', object: '', determiner: '', possessive: '', reflexive: '', plural: false } };

/** Stored sets as picks: the first that is no preset is the custom one. */
export function draftOf(set: PronounSet): PronounDraft {
  const picks: PronounPick[] = [];
  let custom = EMPTY_DRAFT.custom;
  for (const forms of allPronouns(set)) {
    const preset = presetOf(forms);
    if (preset !== null) picks.push(preset);
    else if (!picks.includes('custom')) { picks.push('custom'); custom = forms; }
  }
  return { picks, custom };
}

/** The set as it would be stored; null with nothing picked, or while a picked custom set has a problem. */
export function setOfDraft({ picks, custom }: PronounDraft): PronounSet | null {
  if (picks.includes('custom') && pronounProblems(normalizePronouns(custom)).length > 0) return null;
  const [first, ...also] = picks.map((p) => (p === 'custom' ? custom : PRONOUN_PRESETS[p]));
  return first === undefined ? null : normalizePronouns({ ...first, also });
}

/** The problems of a custom set (as it would be stored), by the field each belongs to. A field with none, or still empty, is absent. */
export function pronounFieldProblems(custom: PronounForms): Record<string, string[]> {
  const set = normalizePronouns(custom);
  const out: Record<string, string[]> = {};
  for (const p of pronounProblems(set)) {
    const field = FIELDS.find((f) => set[f.key] !== '' && p.startsWith(`the ${f.key} `));
    /* The message speaks of the form as the field is labeled ("possessive adjective", not "determiner"). */
    if (field) (out[field.key] ??= []).push(p.replace(`the ${field.key}`, `the ${field.label.toLowerCase()}`));
  }
  return out;
}

/**
 * The set a sentence is written with while the form is unfinished: the first pick, and they/them with none. A blank or refused
 * word of a custom set reads as the they-set's, and a stand-in subject takes its verbs with it ("they are").
 */
export function leadOfDraft({ picks: [first], custom }: PronounDraft): PronounForms {
  if (first !== 'custom') return PRONOUN_PRESETS[first ?? 'they'];
  const typed = normalizePronouns(custom);
  const bad = pronounFieldProblems(custom);
  const they = PRONOUN_PRESETS.they;
  const usable = (k: FormKey) => typed[k] !== '' && !bad[k];
  const word = (k: FormKey) => (usable(k) ? typed[k] : they[k]);
  return { subject: word('subject'), object: word('object'), determiner: word('determiner'), possessive: word('possessive'), reflexive: word('reflexive'), plural: usable('subject') ? typed.plural : they.plural };
}
