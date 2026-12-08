/**
 * The two Auth emails (sign in, finish signing up) as typed blocks. The words are plain and never
 * in character ("The fiction may lie; the log never does"). The caller supplies the code and the
 * link; for Supabase they are its own placeholders, declared as slots when the Mail is rendered.
 * Nothing here names an instance: the theme carries the name.
 */
import type { Block, Mail, MailTheme } from './types.ts';

export interface AuthParts {
  readonly code: string;
  readonly link: string;
}

function authMail(theme: MailTheme, p: AuthParts, w: { kind: string; heading: string; end: string; button: string; note: string }): Mail {
  return {
    subject: `Your ${theme.name} ${w.kind} code`,
    preheader: `Your code is ${p.code}.`,
    blocks: [
      { type: 'heading', text: `${w.heading} ${theme.name}` },
      { type: 'paragraph', text: `Type this code where you asked for it, or use the button: it opens ${theme.name}, where one more press ${w.end}.` },
      { type: 'code', label: 'Your code', code: p.code },
      { type: 'button', label: w.button, href: p.link },
      { type: 'note', text: w.note },
    ],
  };
}

export function signIn(theme: MailTheme, p: AuthParts): Mail {
  return authMail(theme, p, {
    kind: 'sign-in',
    heading: 'Sign in to',
    end: 'signs you in',
    button: 'Sign in',
    note: 'If you did not ask to sign in, you can ignore this email: nobody can sign in without the code or the link.',
  });
}

/**
 * An instance's letter for the sign-up email (plain, never in character): the subject, the preheader, the
 * heading, the letter's paragraphs and its sign-off. The engine keeps the code, the button, how long the
 * code lasts and the "if you didn't apply" note in a plain block of their own, after the letter.
 */
export interface SignUpMailOverride {
  readonly subject: string;
  readonly preheader: string;
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly signOff: string;
}

export function signUp(theme: MailTheme, p: AuthParts, override?: SignUpMailOverride): Mail {
  if (override === undefined) {
    return authMail(theme, p, {
      kind: 'sign-up',
      heading: 'Finish signing up for',
      end: 'finishes signing you up',
      button: 'Finish signing up',
      note: 'If you did not ask to sign up, you can ignore this email: nothing is made without the code or the link.',
    });
  }
  const blocks: Block[] = [
    { type: 'heading', text: override.heading },
    ...override.paragraphs.map((text): Block => ({ type: 'paragraph', text })),
    { type: 'paragraph', text: override.signOff },
    /* The plain block. "One hour" is Auth's otp_expiry (supabase/config.toml, 3600). */
    { type: 'facts', rows: [
      ['What it is', 'The code that finishes signing you up. Type it where you asked for it, or use the button.'],
      ['Lasts', 'One hour.'],
    ] },
    { type: 'code', label: 'Your code', code: p.code },
    { type: 'button', label: 'Finish signing up', href: p.link },
    { type: 'note', text: "If you didn't apply, you can ignore this email: nothing is made without the code or the link." },
  ];
  return { subject: override.subject, preheader: override.preheader, blocks };
}
