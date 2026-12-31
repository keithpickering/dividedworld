/**
 * The pronoun picker (docs/plans/2026-12-30-multiple-pronouns-design.md, section 5), on New character, Edit profile and the
 * application: the four presets and Custom… as checkboxes, as many as a player likes, drawn as the class cards are (a card per
 * choice, a checked one lit). The first box checked is first; once two are checked a row asks which comes first, and a line
 * says what the profile will say. Custom… opens five labeled one-word fields, each with the they-set for a placeholder, each
 * with its problem under it in the words `pronounProblems` gives, and a pair of radios for how verbs agree. In the glass a
 * live preview, in the character's name, reads the first set in a sentence (not itself live: typing would have a screen reader
 * announce it on every key). A hidden status line says once what a press of a box or of the row changed elsewhere; typing in
 * a field or the name says nothing. The picker holds only that line; the draft is the parent's, and the parent refuses to save
 * while `setOfDraft` gives no set.
 * The board look is for a form drawn as the board's own: plain boxes in a row, the board's inputs, and no preview.
 */
import { useId, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { lowerFirst } from '../copy-words.ts';
import './pronoun-board.css';
import { PRONOUN_PRESETS, normalizePronouns, presetOf, pronounLabel, pronounProblems, words, type PronounPreset } from '../../rules/pronouns.ts';
import { FIELDS, leadOfDraft, pronounFieldProblems, setOfDraft, type FormKey, type PronounDraft, type PronounPick } from './pronoun-draft.ts';

export interface PronounPickerProps {
  /** The character's name, for the sentences; blank reads "Your character". */
  readonly name: string;
  readonly value: PronounDraft;
  readonly onChange: (draft: PronounDraft) => void;
  readonly look?: 'glass' | 'board';
  /** The id of a form's own label for the group, which then draws no legend: the label would show twice. */
  readonly labelledBy?: string;
}

const PRESET_ORDER: readonly PronounPreset[] = ['it', 'they', 'she', 'he'];
const PICK_ORDER: readonly PronounPick[] = [...PRESET_ORDER, 'custom'];
const NONE = 'Check at least one.';

export function PronounPicker({ name, value, onChange, look = 'glass', labelledBy }: PronounPickerProps) {
  const { ui } = useKayfa();
  const boss = lowerFirst(ui.copy.roleWord);
  const board = look === 'board';
  const id = useId();
  const [announced, setAnnounced] = useState('');
  const { picks, custom } = value;
  const problems = pronounFieldProblems(custom);
  const who = name.trim();

  /* What the profile will say, once the set holds two or more. */
  const says = (draft: PronounDraft) => {
    const set = setOfDraft(draft);
    return set?.also ? { label: pronounLabel(set), of: who || 'Your character', about: who || 'your character' } : null;
  };
  const sentence = says(value);
  const spoken = (draft: PronounDraft) => {
    const said = says(draft);
    return draft.picks.length === 0 ? NONE : said ? `${said.of}'s profile says ${said.label}. The game's own lines about ${said.about} use the first. A Mod Bot or ${boss} may use any.` : '';
  };
  /* A press of a box or of the row, and what it changed elsewhere on the form. */
  const press = (draft: PronounDraft) => { setAnnounced(spoken(draft)); onChange(draft); };
  /* What typing has since made untrue is taken back, which a screen reader does not announce. */
  if (announced !== '' && announced !== spoken(value)) setAnnounced('');

  const labelOf = (pick: PronounPick) => {
    if (pick !== 'custom') return pronounLabel(PRONOUN_PRESETS[pick]);
    const set = normalizePronouns(custom);
    return pronounProblems(set).length === 0 ? pronounLabel(set) : 'Custom…';
  };
  const option = (key: PronounPick, label: string, input: { readonly type: 'checkbox' | 'radio'; readonly name: string; readonly checked: boolean; readonly onChange: () => void }) => (
    <label key={key} className={board ? 'kb-pronoun-opt' : 'kb-choice-option kb-pronoun-card'}>
      <input {...input} />
      <span>{label}</span>
    </label>
  );
  /* A custom set typed to equal a checked preset is that preset, so the row lists it once. */
  const preset = picks.includes('custom') ? presetOf(custom) : null;
  const twin = preset !== null && picks.includes(preset) ? preset : null;
  const row = PICK_ORDER.filter((k) => picks.includes(k) && !(k === 'custom' && twin));
  const first = picks[0] === 'custom' && twin ? twin : picks[0];
  const cards = board ? 'kb-pronoun-cards' : 'kb-choice kb-pronoun-cards';
  const empty = (k: FormKey) => custom[k].trim() === '';
  const lead = words(leadOfDraft(value));

  return (
    <div className={board ? 'kb-pronouns kb-pronouns-board' : 'kb-pronouns'}>
      <fieldset className={cards} aria-labelledby={labelledBy} aria-describedby={picks.length === 0 ? `${id}-none` : undefined}>
        {labelledBy === undefined && <legend>Pronouns</legend>}
        {PICK_ORDER.map((k) => option(k, k === 'custom' ? 'Custom…' : labelOf(k), {
          type: 'checkbox', name: `${id}-set`, checked: picks.includes(k),
          onChange: () => press({ picks: picks.includes(k) ? picks.filter((p) => p !== k) : [...picks, k], custom }),
        }))}
      </fieldset>
      {picks.length === 0 && <p id={`${id}-none`} className="kb-pronoun-problem">{NONE}</p>}
      {picks.includes('custom') && (
        <div className="kb-pronoun-custom">
          {FIELDS.map((f) => {
            const mine = problems[f.key] ?? [];
            const describedBy = mine.length > 0 ? `${id}-${f.key}-problem` : empty(f.key) ? `${id}-fill` : undefined;
            return (
              <div key={f.key} className="kb-pronoun-field">
                <label className={board ? 'kb-field' : 'kb-glass-field'}>
                  <span>{f.label}</span>
                  <input
                    className={board ? 'kb-input' : 'kb-glass-input'} value={custom[f.key]} placeholder={PRONOUN_PRESETS.they[f.key]}
                    autoComplete="off" autoCapitalize="none" spellCheck={false}
                    aria-invalid={mine.length > 0 || undefined} aria-describedby={describedBy}
                    onChange={(e) => onChange({ picks, custom: { ...custom, [f.key]: e.target.value } })}
                  />
                </label>
                {mine.length > 0 && <p id={`${id}-${f.key}-problem`} className="kb-pronoun-problem">{mine.join('; ')}</p>}
              </div>
            );
          })}
          {FIELDS.some((f) => empty(f.key)) && <p id={`${id}-fill`} className="kb-pronoun-problem kb-pronoun-fill">Fill in all five words.</p>}
          <fieldset className={board ? 'kb-pronoun-verbs' : 'kb-choice kb-pronoun-verbs'}>
            <legend>Verbs</legend>
            {([[true, 'they are'], [false, 'it is']] as const).map(([plural, like]) => (
              <label key={like} className={board ? 'kb-pronoun-opt' : 'kb-choice-option'}>
                <input type="radio" name={`${id}-verbs`} checked={custom.plural === plural} onChange={() => onChange({ picks, custom: { ...custom, plural } })} />
                <span>Verbs like <i>{like}</i></span>
              </label>
            ))}
          </fieldset>
        </div>
      )}
      {row.length >= 2 && (
        <fieldset className={cards}>
          <legend>Which comes first?</legend>
          {row.map((k) => option(k, labelOf(k), {
            type: 'radio', name: `${id}-first`, checked: first === k,
            onChange: () => press({ picks: [k, ...picks.filter((p) => p !== k)], custom }),
          }))}
        </fieldset>
      )}
      {sentence && (
        <p className={board ? 'kb-pronoun-says' : 'kb-pronoun-says kb-roster-line'}>
          {sentence.of}&apos;s profile says <b>{sentence.label}</b>. The game&apos;s own lines about {sentence.about} use the first. A Mod Bot or {boss} may use any.
        </p>
      )}
      {!board && picks.length > 0 && (
        <p className="kb-pronoun-preview kb-roster-line">
          {who || 'Your character'} posted. {lead.They} {lead.is} a Face. The card is {lead.theirs}; {lead.they} played it on {lead.their} own post {lead.themself}.
        </p>
      )}
      <p role="status" className="kb-visually-hidden">{announced}</p>
    </div>
  );
}
