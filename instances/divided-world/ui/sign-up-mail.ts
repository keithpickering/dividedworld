/**
 * The sign-up email's letter (engine/mail/auth.ts `SignUpMailOverride`). Email is out of character: the
 * glass's one voice is the developer persona. Its own file so the deploy's composition root can import it
 * without the screens (supabase/functions/_shared/instance.ts), as it does the code of conduct.
 *
 * PLACEHOLDER(Task 12): the persona writes this letter. Until then it is a plain, honest note.
 */
import type { SignUpMailOverride } from '../../../engine/mail/auth.ts';

export const signUpMail: SignUpMailOverride = {
  subject: 'Your application to Divided World',
  preheader: 'Your application was received. Your code is below.',
  heading: 'Your application to Divided World',
  paragraphs: [
    'We received your application. Use the code below to finish signing up.',
    'Once you do, your account and your main fighter are made.',
  ],
  signOff: 'The Divided World team',
};
