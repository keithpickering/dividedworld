/**
 * Divided World's fighter application form (docs/plans/2026-12-05-fighter-application-design.md, sections 3 and 3.1; plan Task 2
 * and the amendment's Task 2). The sheet's text is the owner's draft, word for word from the screen brief
 * (docs/research/2026-12-05-fighter-application/mock.src.html), with the three changes the plan names. The engine owns the
 * shapes and the arithmetic (engine/rules/application.ts); the questions, weights and words are this instance's.
 *
 * The analysis lines, the dialog's words and the lede are Gabe's (instances/divided-world/voice/gabe.md). The analysis is theater about his
 * process and nothing about the game: the placement really is computed from the four answers (and, on a tie, the three scales).
 */
import type { ApplicationForm } from '../../../engine/rules/application.ts';

export const application: ApplicationForm = {
  title: 'DIVIDED WORLD',
  subtitle: 'SEASON 1 · FIGHTER APPLICATION FORM',
  sections: [
    {
      title: 'GENERAL INFORMATION',
      questions: [
        { kind: 'email', key: 'email', text: 'Desired Login Email', hint: 'Your code is sent here.' },
        { kind: 'name', key: 'name', text: 'Main Character Name' },
        { kind: 'pronouns', key: 'pronouns', text: 'Main Character Pronouns' },
        {
          kind: 'profileField',
          key: 'bio',
          field: 'bio',
          text: 'Briefly describe your main character (appearance, hobbies, species, temperament, ambitions, allergies, etc.)',
          hint: 'Shown on your main character\'s profile.',
        },
        {
          kind: 'checks',
          key: 'forums',
          text: 'Which forum(s), if any, do you originally Split from?',
          options: [
            { text: 'Mario Fan Games Galaxy', theme: 'fan-site' },
            'MFGGU',
            'Pixeltendo',
            'The End of the Universe',
            'Minus World',
          ],
          other: 'Other',
        },
      ],
    },
    {
      title: 'POSTER APTITUDE PORTION',
      questions: [
        { kind: 'scale', key: 'postingValue', text: 'How do you value the art of posting?', low: 'not at all', high: 'very highly' },
        { kind: 'scale', key: 'popularityNow', text: 'How would you rate your general popularity on forums you\'ve joined in the past?', low: 'total outcast', high: 'very well-liked' },
        { kind: 'scale', key: 'popularityWanted', text: 'What is your ideal popularity level?', low: 'total outcast', high: 'very well-liked' },
      ],
    },
    {
      title: 'CLASS PLACEMENT ANALYSIS',
      questions: [
        {
          kind: 'choice',
          key: 'disagree',
          text: 'Somebody posts an opinion you disagree with. How do you engage?',
          options: [
            { text: 'Argue respectfully for what you believe in.', weights: { technician: 2, face: 1 } },
            { text: 'Full throttle.', weights: { heel: 2, tweener: 1 } },
            { text: 'Agree to disagree.', weights: { lurker: 1, technician: 1 } },
            { text: 'Try to change the topic.', weights: { jabroni: 2, lurker: 1 } },
          ],
        },
        {
          kind: 'choice',
          key: 'debate',
          text: 'There\'s a big debate going on. You are:',
          options: [
            { text: 'Trying to calm everyone down.', weights: { face: 2, technician: 1 } },
            { text: 'Taking heat for your unpopular opinion.', weights: { heel: 2, jabroni: 1 } },
            { text: 'Staying out of it, but watching carefully.', weights: { lurker: 2, tweener: 1 } },
            { text: 'The one who started it.', weights: { tweener: 2, heel: 1 } },
          ],
        },
        {
          kind: 'choice',
          key: 'spriteSheet',
          text: 'A new user shares a sprite sheet they\'ve made, and it is very poor. Your response?',
          options: [
            { text: 'Words of encouragement to set a good example.', weights: { face: 2, technician: 1 } },
            { text: 'Bitter honesty.', weights: { heel: 2, technician: 1 } },
            { text: 'A joke! Never a bad time for a joke, right?', weights: { jabroni: 2, face: 1 } },
            { text: 'Talk about it behind their back.', weights: { lurker: 2, heel: 1 } },
          ],
        },
        {
          kind: 'choice',
          key: 'mods',
          text: 'The Mods have made a grave error in judgment. What do you do?',
          options: [
            { text: 'Lay low so they don\'t get you too.', weights: { lurker: 2, jabroni: 1 } },
            { text: 'Make a formal appeal.', weights: { technician: 2 } },
            { text: 'Use your social leverage to attempt a coup.', weights: { face: 2, tweener: 1 } },
            { text: 'Report others in hopes the error might be repeatable.', weights: { jabroni: 2, tweener: 1 } },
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
          text: 'I hereby certify that I will work within my power, in my life, duties, aspirations, and all things; to respect the art of Posting; to at first be Entertaining; to do my due diligence in holding others to this sacred and honorable responsibility; and to recklessly abandon all other goals and responsibilities I may currently hold in spite of those listed herein, whether or not my application is accepted.',
        },
      ],
    },
  ],
  placement: {
    section: 'CLASS PLACEMENT ANALYSIS',
    lines: [
      'Waking the fellas at the lab…',
      'Reading your answers. Slowly. Out loud.',
      'Asking my lawyers whether this counts as a personality test…',
      'Consulting a Personality Core. It said "Mario." Moving on…',
      'Placement complete.',
    ],
    /* The three 0 to 5 scales break a tie the questions leave (design, 3.1). */
    tiePoints: (s) => ({
      face: s['popularityWanted']!,
      heel: 5 - s['popularityWanted']!,
      technician: s['postingValue']!,
      lurker: 5 - s['postingValue']!,
      jabroni: 5 - s['popularityNow']!,
      tweener: Math.min(5, 2 * Math.abs(s['popularityNow']! - s['popularityWanted']!)),
    }),
    splitRoom: { between: ['face', 'heel'], goesTo: 'tweener' },
    dialog: {
      title: 'Your placement',
      sentence: (c) => `Your answers place you as ${c}. The fellas checked it twice. Once.`,
      keep: (c) => `Keep ${c}`,
      choose: (c) => `Choose ${c}`,
      turnLater: 'No other player can see your class unless you make it public. And it isn\'t a life sentence: your character can Turn into a different one later.',
    },
  },
  lede: 'Fill this out and I\'ll place you. I\'m told the form is mandatory, the waiver is not binding, and nothing will go horribly wrong.',
};
