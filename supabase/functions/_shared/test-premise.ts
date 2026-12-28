/**
 * A test helper for the searches that show a prompt holds no private fact. The office's premise is the same words on every run and speaks of accounts itself ("accuse accounts of being
 * alts"), so a search for those words reads the prompt with the premise taken out. It asserts the premise was there first, so the removal cannot silently do nothing, and takes it out once,
 * so a second copy would still be searched. `text` may be a prompt, or a request as JSON.
 */
import assert from 'node:assert/strict';

export function withoutPremise(text: string, premise: string): string {
  const found = [premise, JSON.stringify(premise).slice(1, -1)].find((form) => text.includes(form));
  assert.ok(found, 'the office\'s premise is in the prompt');
  return text.replace(found, () => '');
}
