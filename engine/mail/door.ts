/**
 * The email the door sends (docs/plans/2026-12-18-one-account-plan.md, Task 4): the variant-address mail, sent when
 * an address that differs from an account's only by dots, capitals or a +tag asks to sign in or up. It has no
 * slots, and carries no address, so it proves nothing about whose account it is ("A response never proves a
 * private fact"). Plain words, out of character. Rendered by the conduct mail's own renderer, which refuses any
 * fact a template has no slot for.
 */
import { renderSlotless, type ConductWords } from './conduct.ts';
import type { Mail, MailTheme } from './types.ts';

/**
 * 'variantAddress' is sent with the admins' address as its reply-to; 'variantAddressNoReply' where the instance has set none
 * (Settings.conduct.adminAddress), so it never says "reply". The two differ only in their third paragraph.
 */
export type DoorTemplate = 'variantAddress' | 'variantAddressNoReply';

const VARIANT_BEFORE = [
  'Someone asked to sign in or sign up with this address. It matches an account that already exists here: addresses that differ only by dots, capital letters or a +tag count as one address.',
  'Sign in with the address you first used.',
] as const;

const variant = (third: string): Required<ConductWords> => ({
  subject: 'About signing in here',
  preheader: 'This address matches an account that already exists.',
  heading: 'This address already has an account',
  paragraphs: [...VARIANT_BEFORE, third],
  note: 'If you did not ask, you can ignore this email.',
});

const DOOR_WORDS: Readonly<Record<DoorTemplate, Required<ConductWords>>> = {
  variantAddress: variant('If you have never made an account here, reply to this email from this address and say you are a different person. An admin can let this address have a login of its own; then ask for a code again.'),
  variantAddressNoReply: variant('If you have never made an account here, this email has no reply address yet. Ask for a code again later; once the admins have set one, the email you get will say how to ask them for a login.'),
};

/** The variant email, in the wording its template names. No slots: any fact given throws. */
export function renderDoorMail(template: DoorTemplate, facts: Readonly<Record<string, unknown>> = {}): Mail {
  const words = DOOR_WORDS[template];
  if (words === undefined) throw new Error(`no door mail template "${String(template)}"`);
  return renderSlotless(template, words, facts);
}

/** The email to an address with no account: the way to apply, or, where registration is closed, that it is. */
export function noAccountMail(theme: MailTheme, closed: boolean): Mail {
  throw new Error('not built');
}
