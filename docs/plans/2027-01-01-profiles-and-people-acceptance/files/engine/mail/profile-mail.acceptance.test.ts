// Acceptance for Task 3 of docs/plans/2027-01-01-profiles-and-people-plan.md, case 13: the four emails about a profile and the reporter's new
// words, through `renderMail` (boundary engine/mail/conduct.ts and engine/mail/types.ts).
//
// Not decided by the Spec, so not asserted: the preheader of profileNudge, profileSuspended and profileBanned; the heading of
// profileSuspended and profileBanned; the last note; the facts' labels and order; any button; and what an empty `part` draws. The template
// names are asked for through a wider signature, so that the file type-checks before they exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMail } from './conduct.ts';
import type { Mail } from './types.ts';

const render = renderMail as (template: string, facts: Readonly<Record<string, unknown>>) => Mail;

const facts: Readonly<Record<string, string>> = {
  profile: 'https://example.test/c/7',
  name: 'Spritey',
  section: 'No hate.',
  note: 'Please rephrase it.',
  conduct: 'https://example.test/conduct',
  part: 'Signature',
};
const UNTIL = 'December 1, 2026';
const APPEAL = 'If you think an admin got this wrong, reply to this email and a person will read it.';

/** Words with whitespace collapsed and straight apostrophes. */
const plain = (s: string) => s.replace(/\s+/gu, ' ').replace(/’/gu, "'").trim();
const texts = (m: Mail, type: 'heading' | 'paragraph') => m.blocks.flatMap((b) => (b.type === type ? [plain(b.text)] : []));

/** The mail, drawn from all its slots; and that a slot missing, or one more, is refused. */
function drawn(template: string, slots: Readonly<Record<string, string>>): Mail {
  assert.doesNotThrow(() => render(template, slots), `${template} does not render from its slots`);
  for (const slot of Object.keys(slots)) {
    const { [slot]: _gone, ...rest } = slots;
    assert.throws(() => render(template, rest), `${template} rendered without ${slot}`);
  }
  assert.throws(() => render(template, { ...slots, reporter: 'x' }), `${template} rendered with a further slot`);
  const mail = render(template, slots);
  const values = mail.blocks.flatMap((b) => (b.type === 'facts' ? b.rows.map(([, v]) => v) : []));
  assert.ok(values.includes('Signature'), `${template}: the part is not among its facts: ${values.join(' | ')}`);
  return mail;
}

test('13. profileTakenDown says its words', () => {
  const m = drawn('profileTakenDown', facts);
  assert.equal(plain(m.subject), "Something was taken off Spritey's profile");
  assert.equal(plain(m.preheader), 'You can write something new in its place now.');
  assert.deepEqual(texts(m, 'heading'), ['Something was taken off your profile']);
  assert.deepEqual(texts(m, 'paragraph'), [
    "An admin took part of Spritey's profile down because it broke the code of conduct. The rest of the profile is as you left it, and you can write something new in its place now.",
    `What was taken down, which rule and the admin's note are below. Nothing was deleted, and an admin can bring it back. ${APPEAL}`,
  ]);
});

test('13. profileNudge says its words', () => {
  const m = drawn('profileNudge', facts);
  assert.equal(plain(m.subject), "A note from an admin about Spritey's profile");
  assert.deepEqual(texts(m, 'heading'), ['A note about your profile']);
  assert.deepEqual(texts(m, 'paragraph'), [
    "An admin read Spritey's profile and has a note for you. Nothing has been done to the profile or to your account.",
    `The part of the code of conduct the note is about and the note itself are below. ${APPEAL}`,
  ]);
});

test('13. profileSuspended says its words and names its date', () => {
  const m = drawn('profileSuspended', { ...facts, until: UNTIL });
  assert.equal(plain(m.subject), `Your account is suspended until ${UNTIL}`);
  assert.deepEqual(texts(m, 'paragraph'), [
    `An admin suspended your account until ${UNTIL} because of what Spritey's profile said, which broke the code of conduct. Until then you can't sign in to post or play. Your characters stay where they are, and anything of theirs already in play carries on.`,
    'When the date passes, you can sign in again with nothing else to do. To appeal, reply to this email and a person will read it.',
  ]);
});

test('13. profileBanned says its words', () => {
  const m = drawn('profileBanned', facts);
  assert.equal(plain(m.subject), 'Your account has been banned');
  assert.deepEqual(texts(m, 'paragraph'), [
    "An admin permanently banned your account because of what Spritey's profile said, which broke the code of conduct. You can't sign in.",
    'A ban stays until an admin lifts it. To appeal, reply to this email and a person will read it.',
  ]);
});

test('13. reportRead says what you reported, and never post', () => {
  const m = render('reportRead', {});
  const everything = [m.subject, m.preheader, JSON.stringify(m.blocks)].join('\n');
  assert.match(plain(everything), /read what you reported/u);
  assert.doesNotMatch(everything, /\bposts?\b/iu);
});
