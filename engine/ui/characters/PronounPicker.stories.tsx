import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { PRONOUN_PRESETS, type PronounForms } from '../../rules/pronouns.ts';
import { PronounPicker } from './PronounPicker.tsx';
import { EMPTY_DRAFT, draftOf, type PronounDraft } from './pronoun-draft.ts';

function Picker({ start, name }: { readonly start: PronounDraft; readonly name: string }) {
  const [value, setValue] = useState(start);
  return <PronounPicker name={name} value={value} onChange={setValue} />;
}

const meta: Meta<typeof Picker> = { title: 'Characters/Pronoun picker', component: Picker, parameters: { path: '/characters/new' } };
export default meta;

type Story = StoryObj<typeof Picker>;

const { she, they } = PRONOUN_PRESETS;
const XE: PronounForms = { subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself', plural: false };
const ONE = draftOf(she);
const TWO = draftOf({ ...she, also: [they] });
const CUSTOM = draftOf({ ...they, also: [XE] });
const PROBLEM: PronounDraft = { picks: ['custom'], custom: { ...XE, subject: 'abcdefghijklm', plural: true } };

export const None: Story = { args: { start: EMPTY_DRAFT, name: 'Gloomba' } };
export const One: Story = { args: { start: ONE, name: 'Gloomba' } };
export const Two: Story = { args: { start: TWO, name: 'Gloomba' } };
export const CustomBesidePreset: Story = { args: { start: CUSTOM, name: 'Gloomba' } };
export const CustomWithProblem: Story = { args: { start: PROBLEM, name: '' } };

/* The board's look, under a form's own label, as the application's sheet draws it. */
function BoardPicker({ start, name }: { readonly start: PronounDraft; readonly name: string }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <span id="story-pronouns">Main Character Pronouns</span>
      <PronounPicker look="board" labelledBy="story-pronouns" name={name} value={value} onChange={setValue} />
    </>
  );
}
type BoardStory = StoryObj<typeof BoardPicker>;
const board = (start: PronounDraft): BoardStory => ({ render: (args) => <BoardPicker {...args} />, args: { start, name: 'Gloomba' } });
export const BoardNone: BoardStory = board(EMPTY_DRAFT);
export const BoardOne: BoardStory = board(ONE);
export const BoardTwo: BoardStory = board(TWO);
export const BoardCustomBesidePreset: BoardStory = board(CUSTOM);
export const BoardCustomWithProblem: BoardStory = board(PROBLEM);
