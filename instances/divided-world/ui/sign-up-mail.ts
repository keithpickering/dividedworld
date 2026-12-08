/**
 * The sign-up email's letter (engine/mail/auth.ts `SignUpMailOverride`). Email is out of character: the
 * glass's one voice is the developer persona. Its own file so the deploy's composition root can import it
 * without the screens (supabase/functions/_shared/instance.ts), as it does the code of conduct.
 *
 * The persona's letter (instances/divided-world/voice/gabe.md): a tall tale about his process, then what is true. The engine's plain block after it
 * carries what the code is for and how long it lasts.
 */
import type { SignUpMailOverride } from '../../../engine/mail/auth.ts';

export const signUpMail: SignUpMailOverride = {
  subject: 'Your application to Divided World',
  preheader: 'Congratulations. Your code is below.',
  heading: 'Your application has been accepted',
  paragraphs: [
    'Your application has been reviewed with tremendous care. I read the whole thing myself, from my yacht, and then I read it again, and the fellas at the lab say that is not how reading works.',
    'Congratulations. You are in. Use the code below and your account opens. Your main character is made from what you wrote, unless somebody grabbed the name first. If so, I\'ll ask for a new one.',
    'The waiver you checked binds you to nothing. My lawyers insisted I say that.',
  ],
  signOff: 'Have fun, Gabe',
};
