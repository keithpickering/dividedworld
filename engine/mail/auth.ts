/**
 * The two Auth emails (sign in, and the accepted application a first sign-in opens) as typed blocks. The words are plain
 * and never in character ("The fiction may lie; the log never does"). The caller supplies the code and the link; for
 * Supabase they are its own placeholders, declared as slots when the Mail is rendered. Nothing here names an instance:
 * the theme carries the name.
 */
import type { Mail, MailTheme } from './types.ts';

export interface AuthParts {
  readonly code: string;
  readonly link: string;
}

function authMail(p: AuthParts, w: { subject: string; heading: string; paragraph: string; button: string; note: string }): Mail {
  return {
    subject: w.subject,
    preheader: `Your code is ${p.code}.`,
    blocks: [
      { type: 'heading', text: w.heading },
      { type: 'paragraph', text: w.paragraph },
      { type: 'code', label: 'Your code', code: p.code },
      { type: 'button', label: w.button, href: p.link },
      { type: 'note', text: w.note },
    ],
  };
}

export function signIn(theme: MailTheme, p: AuthParts): Mail {
  return authMail(p, {
    subject: `Your ${theme.name} sign-in code`,
    heading: `Sign in to ${theme.name}`,
    paragraph: 'Type this code where you asked for it, or use the button to sign in.',
    button: 'Sign in',
    note: 'If you did not ask to sign in, you can ignore this email: nobody can sign in without the code or the link.',
  });
}

export function signUp(theme: MailTheme, p: AuthParts): Mail {
  return authMail(p, {
    subject: `Your application to ${theme.name}`,
    heading: 'Your application has been accepted',
    paragraph: 'Enter this code where you applied, or use the button, to open your account.',
    button: 'Open your account',
    note: 'The code works for one hour. If you did not apply, you can ignore this email: nothing is made without the code or the button.',
  });
}
