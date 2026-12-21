// The tone passage in every office's frame (docs/plans/2026-12-21-staff-voices-plan.md, Task 3): one paragraph that begins "Tone. ", the same in the Boss's, the Mod Bot's and the member's premise, set directly before the
// premise's last paragraph, which is still the Bits one. The words of the passage are the owner's to read in the PR; these cases hold where it sits and the few words it must carry, never its wording.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from '../index.ts';

const OFFICES = ['boss', 'mod', 'member'] as const;
const paragraphs = (premise: string): string[] => premise.split(/\n[ \t]*\n/).map((p) => p.trim()).filter((p) => p !== '');
const tones = (office: (typeof OFFICES)[number]): string[] => paragraphs(instance.system.offices[office].premise).filter((p) => p.startsWith('Tone. '));

for (const office of OFFICES) {
  test(`the ${office}'s premise holds exactly one paragraph that begins "Tone. "`, () => {
    assert.equal(tones(office).length, 1);
  });

  test(`the ${office}'s tone paragraph is the one directly before the premise's last paragraph`, () => {
    const all = paragraphs(instance.system.offices[office].premise);
    const at = all.findIndex((p) => p.startsWith('Tone. '));
    assert.ok(at >= 0, 'there is a tone paragraph');
    assert.equal(at, all.length - 2);
  });

  test(`[holds] the ${office}'s premise's last paragraph still begins "Bits. "`, () => {
    const all = paragraphs(instance.system.offices[office].premise);
    assert.ok(all[all.length - 1]!.startsWith('Bits. '));
  });

  test(`the ${office}'s tone paragraph holds adults, joke, slur, character and never-amplify`, () => {
    const [tone] = tones(office);
    assert.ok(tone !== undefined, 'there is a tone paragraph');
    for (const word of ['adults', 'joke', 'slur', 'character', 'never-amplify']) assert.ok(tone.includes(word), word);
  });
}

test('the tone paragraph is the same in all three offices', () => {
  const [boss, mod, member] = OFFICES.map((o) => tones(o)[0]);
  assert.ok(boss !== undefined, 'there is a tone paragraph');
  assert.equal(mod, boss);
  assert.equal(member, boss);
});

test('[holds] the answer rules are unchanged: a side in a real argument is never taken by the Boss or the member, the Mod\'s do not say so, and all three leave the never-amplify subjects alone', () => {
  const rules = (o: (typeof OFFICES)[number]) => instance.system.offices[o].answerRules;
  assert.ok(rules('boss').includes('Never take a side in a real argument.'));
  assert.ok(rules('member').includes('Never take a side in a real argument.'));
  assert.ok(!rules('mod').includes('Never take a side in a real argument.'));
  for (const o of OFFICES) assert.ok(rules(o).includes('leave the never-amplify subjects alone'), o);
});
