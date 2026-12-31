/**
 * Divided World's application form (docs/plans/2026-12-30-short-application-design.md; plan Task 2). The engine owns the
 * shapes and the arithmetic (engine/rules/application.ts); the questions, weights and words are this instance's. The form is
 * the comedy; the placement's lines are plain, and the placement is computed from the four answers.
 */
import type { ApplicationForm } from '../../../engine/rules/application.ts';

export const application: ApplicationForm = {
  title: 'DIVIDED WORLD',
  subtitle: 'SEASON 1 · FIGHTER APPLICATION FORM',
  sections: [
    {
      title: 'GENERAL INFORMATION',
      questions: [
        { kind: 'email', key: 'email', label: 'Desired Login Email', hint: 'Your code is sent here.' },
        { kind: 'name', key: 'name', label: 'Main Character Name' },
        { kind: 'pronouns', key: 'pronouns', label: 'Main Character Pronouns' },
      ],
    },
    {
      title: 'CLASS PLACEMENT ANALYSIS',
      questions: [
        {
          kind: 'choice',
          key: 'disagree',
          label: 'Somebody posts an opinion you disagree with. How do you engage?',
          options: [
            { label: 'Argue respectfully for what you believe in.', weights: { technician: 2, face: 1 } },
            { label: 'Full throttle.', weights: { heel: 2, tweener: 1 } },
            { label: 'Agree to disagree.', weights: { lurker: 1, technician: 1 } },
            { label: 'Try to change the topic.', weights: { jabroni: 2, lurker: 1 } },
          ],
        },
        {
          kind: 'choice',
          key: 'debate',
          label: 'There\'s a big debate going on. You are:',
          options: [
            { label: 'Trying to calm everyone down.', weights: { face: 2, technician: 1 } },
            { label: 'Taking heat for your unpopular opinion.', weights: { heel: 2, jabroni: 1 } },
            { label: 'Staying out of it, but watching carefully.', weights: { lurker: 2, tweener: 1 } },
            { label: 'The one who started it.', weights: { tweener: 2, heel: 1 } },
          ],
        },
        {
          kind: 'choice',
          key: 'spriteSheet',
          label: 'A new user shares a sprite sheet they\'ve made, and it is very poor. Your response?',
          options: [
            { label: 'Words of encouragement to set a good example.', weights: { face: 2, technician: 1 } },
            { label: 'Bitter honesty.', weights: { heel: 2, technician: 1 } },
            { label: 'A joke! Never a bad time for a joke, right?', weights: { jabroni: 2, face: 1 } },
            { label: 'Talk about it behind their back.', weights: { lurker: 2, heel: 1 } },
          ],
        },
        {
          kind: 'choice',
          key: 'mods',
          label: 'The Mods have made a grave error in judgment. What do you do?',
          options: [
            { label: 'Lay low so they don\'t get you too.', weights: { lurker: 2, jabroni: 1 } },
            { label: 'Make a formal appeal.', weights: { technician: 2 } },
            { label: 'Use your social leverage to attempt a coup.', weights: { face: 2, tweener: 1 } },
            { label: 'Report others in hopes the error might be repeatable.', weights: { jabroni: 2, tweener: 1 } },
          ],
        },
      ],
    },
    {
      title: 'PERSONAL AUTONOMY WAIVER',
      questions: [
        {
          kind: 'waiver',
          key: 'waiver',
          label: 'I hereby certify that I will work within my power, in my life, duties, aspirations, and all things; to respect the art of Posting; to at first be Entertaining; to do my due diligence in holding others to this sacred and honorable responsibility; and to recklessly abandon all other goals and responsibilities I may currently hold in spite of those listed herein, whether or not my application is accepted.',
        },
      ],
    },
  ],
  placement: {
    section: 'CLASS PLACEMENT ANALYSIS',
    lines: ['Reviewing your answers…', 'Comparing them with each class…', 'Determining your placement…', 'Placement complete.'],
    splitRoom: { between: ['face', 'heel'], goesTo: 'tweener' },
  },
};
