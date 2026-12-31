/**
 * The pronoun picker (docs/plans/2026-11-05-pronouns-design.md, section 7), on New character and Edit profile: the four presets and
 * Custom… as radio cards, drawn as the class cards are (a card per choice, the chosen one lit). Custom… opens five labeled
 * one-word fields, each with the they-set for a placeholder, each with its problem under it in the words `pronounProblems` gives,
 * and a pair of radios for how verbs agree. Under it a live preview, in the character's name, reads the chosen set in a sentence
 * (not itself live: typing would have a screen reader announce it on every key). A choice (a card, the verb pair) is announced
 * once, by a hidden status line; typing in a field or the name is not. The picker holds nothing but which card is lit; the set is the
 * parent's, and the parent refuses to save while `pronounFieldProblems` finds any.
 * The board look is for a form drawn as the board's own: a row of plain radios, the board's inputs, and no preview.
 */
import { useId, useState } from 'react';
import './pronoun-board.css';
import { PRONOUN_PRESETS, normalizePronouns, pronounLabel, pronounProblems, presetOf, words, type PronounPreset, type PronounSet } from '../../rules/pronouns.ts';

export interface PronounPickerProps {
  /** The character's name, for the preview; blank reads "Your character". */
  readonly name: string;
  readonly value: PronounSet;
  readonly onChange: (set: PronounSet) => void;
  readonly look?: 'glass' | 'board';
  /** The id of a form's own label for the group, which then draws no legend: the label would show twice. */
  readonly labelledBy?: string;
}

type FormKey = 'subject' | 'object' | 'determiner' | 'possessive' | 'reflexive';

const FIELDS: readonly { readonly key: FormKey; readonly label: string }[] = [
  { key: 'subject', label: 'Subject' },
  { key: 'object', label: 'Object' },
  { key: 'determiner', label: 'Possessive adjective' },
  { key: 'possessive', label: 'Possessive' },
  { key: 'reflexive', label: 'Reflexive' },
];
const PRESET_ORDER: readonly PronounPreset[] = ['it', 'he', 'she', 'they'];
const BOARD_ORDER: readonly PronounPreset[] = ['he', 'she', 'they', 'it'];

/** The problems of a set (as it would be stored), by the field each belongs to; a field with none is absent. */
export function pronounFieldProblems(set: PronounSet): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const p of pronounProblems(normalizePronouns(set))) {
    const field = FIELDS.find((f) => p.startsWith(`the ${f.key} `) || p === `the pronouns have no ${f.key}`);
    /* The message speaks of the form as the field is labeled ("possessive adjective", not "determiner"). */
    if (field) (out[field.key] ??= []).push(p.replace(`the ${field.key}`, `the ${field.label.toLowerCase()}`).replace(`have no ${field.key}`, `have no ${field.label.toLowerCase()}`));
  }
  return out;
}

/** Whether a set may be saved. */
export const pronounsHold = (set: PronounSet): boolean => pronounProblems(normalizePronouns(set)).length === 0;

export function PronounPicker({ name, value, onChange, look = 'glass', labelledBy }: PronounPickerProps) {
  const board = look === 'board';
  const id = useId();
  /* Null until a card is picked or a custom field edited, so a set that arrives after the first draw still lights its card. */
  const [chosen, setCustom] = useState<boolean | null>(null);
  const custom = chosen ?? presetOf(value) === null;
  /* Any edit pins the fields open: what is typed may pass through a preset. */
  const edit = (set: PronounSet) => { setCustom(true); onChange(set); };
  const [announced, setAnnounced] = useState('');
  const problems = pronounFieldProblems(value);
  const lit = custom ? 'custom' : presetOf(value);

  /* The set as it would be stored; a half-typed or refused form reads as the they-set's. */
  const sentence = (set: PronounSet) => {
    const n = normalizePronouns(set);
    const bad = pronounFieldProblems(set);
    const t = PRONOUN_PRESETS.they;
    const pick = (k: FormKey) => (n[k] !== '' && !bad[k] ? n[k] : t[k]);
    return words({ subject: pick('subject'), object: pick('object'), determiner: pick('determiner'), possessive: pick('possessive'), reflexive: pick('reflexive'), plural: n.plural });
  };
  const shown = sentence(value);
  const who = name.trim() || 'Your character';
  /* What a choice says to a screen reader: the label and the verb that goes with it. */
  const announce = (set: PronounSet, lead: string) => {
    const w = sentence(set);
    setAnnounced(`${lead} ${w.They} ${w.is} a Face.`);
  };

  const card = (key: string, label: string, onPick: () => void) => (
    <label key={key} className={board ? 'kb-pronoun-opt' : 'kb-choice-option kb-pronoun-card'}>
      <input type="radio" name={`${id}-set`} value={key} checked={lit === key} onChange={onPick} />
      <span>{label}</span>
    </label>
  );

  return (
    <div className={board ? 'kb-pronouns kb-pronouns-board' : 'kb-pronouns'}>
      <fieldset className={board ? 'kb-pronoun-cards' : 'kb-choice kb-pronoun-cards'} aria-labelledby={labelledBy}>
        {labelledBy === undefined && <legend>Pronouns</legend>}
        {(board ? BOARD_ORDER : PRESET_ORDER).map((k) => card(k, pronounLabel(PRONOUN_PRESETS[k]), () => { setCustom(false); onChange(PRONOUN_PRESETS[k]); announce(PRONOUN_PRESETS[k], `Pronouns ${pronounLabel(PRONOUN_PRESETS[k])}.`); }))}
        {card('custom', 'Custom…', () => { edit(value); announce(value, 'Custom pronouns.'); })}
      </fieldset>
      {custom && (
        <div className="kb-pronoun-custom">
          {FIELDS.map((f) => {
            const mine = problems[f.key] ?? [];
            return (
              <div key={f.key} className="kb-pronoun-field">
                <label className={board ? 'kb-field' : 'kb-glass-field'}>
                  <span>{f.label}</span>
                  <input
                    className={board ? 'kb-input' : 'kb-glass-input'} value={value[f.key]} placeholder={PRONOUN_PRESETS.they[f.key]}
                    autoComplete="off" autoCapitalize="none" spellCheck={false}
                    aria-invalid={mine.length > 0 || undefined} aria-describedby={mine.length > 0 ? `${id}-${f.key}-problem` : undefined}
                    onChange={(e) => edit({ ...value, [f.key]: e.target.value })}
                  />
                </label>
                {mine.length > 0 && <p id={`${id}-${f.key}-problem`} className="kb-pronoun-problem">{mine.join('; ')}</p>}
              </div>
            );
          })}
          <fieldset className={board ? 'kb-pronoun-verbs' : 'kb-choice kb-pronoun-verbs'}>
            <legend>Verbs</legend>
            <label className={board ? 'kb-pronoun-opt' : 'kb-choice-option'}>
              <input type="radio" name={`${id}-verbs`} checked={value.plural} onChange={() => { edit({ ...value, plural: true }); announce({ ...value, plural: true }, 'Verbs like they are.'); }} />
              <span>Verbs like <i>they are</i></span>
            </label>
            <label className={board ? 'kb-pronoun-opt' : 'kb-choice-option'}>
              <input type="radio" name={`${id}-verbs`} checked={!value.plural} onChange={() => { edit({ ...value, plural: false }); announce({ ...value, plural: false }, 'Verbs like it is.'); }} />
              <span>Verbs like <i>it is</i></span>
            </label>
          </fieldset>
        </div>
      )}
      {!board && (
        <>
          <p className="kb-pronoun-preview kb-roster-line">
            {who} posted. {shown.They} {shown.is} a Face. The card is {shown.theirs}; {shown.they} played it on {shown.their} own post {shown.themself}.
          </p>
          <p role="status" className="kb-visually-hidden">{announced}</p>
        </>
      )}
    </div>
  );
}
