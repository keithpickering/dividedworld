/**
 * Acceptance (the event band plan, Task 1): what a band says. `eventCard` reads a reveal or an announced Turn into the
 * card its band shows: the story, the classes, the line, the effect and the one sentence a screen reader gets.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventCard } from './event.ts';
import type { EventAct } from './event.ts';

const N = 'Mara';
const C = (key: string): string => `Class<${key}>`;
const NONE: readonly { readonly act: string; readonly at: string }[] = [];

const act = (kind: string, payload: Record<string, unknown>, id = 'act-1'): EventAct => ({ id, kind, payload });
const unmask = (payload: Record<string, unknown>) => act('unmask', payload);
const turn = (payload: Record<string, unknown>, id = 'act-1') => act('announce', { what: 'turn', ...payload }, id);
const card = (a: EventAct, turns = NONE) => eventCard(a, N, C, turns);

// ---- reveals

test('a reveal with a class and no message is an unseal with the class and no line', () => {
  assert.deepEqual(card(unmask({ class: 'ghost' })), {
    kind: 'reveal',
    story: 'unseal',
    from: null,
    to: 'ghost',
    line: '',
    effect: null,
    sentence: `${N} revealed: ${C('ghost')}`,
  });
});

test('a reveal whose message is empty reads as one with no message', () => {
  assert.deepEqual(card(unmask({ class: 'ghost', message: '' })), card(unmask({ class: 'ghost' })));
  assert.equal(card(unmask({ class: 'ghost', message: '' }))?.line, '');
  assert.equal(card(unmask({ class: 'ghost', message: '' }))?.sentence, `${N} revealed: ${C('ghost')}`);
});

test('a reveal whose message is not a string reads as one with no message', () => {
  for (const message of [42, true, null, {}, ['hi']]) {
    const got = card(unmask({ class: 'ghost', message }));
    assert.notEqual(got, null);
    assert.equal(got?.line, '');
    assert.equal(got?.sentence, `${N} revealed: ${C('ghost')}`);
  }
});

test('a reveal with a message carries it as the line and in the sentence, between curly quotes after an em dash', () => {
  assert.deepEqual(card(unmask({ class: 'ghost', message: 'Surprise!' })), {
    kind: 'reveal',
    story: 'unseal',
    from: null,
    to: 'ghost',
    line: 'Surprise!',
    effect: null,
    sentence: `${N} revealed: ${C('ghost')} — “Surprise!”`,
  });
});

test('a reveal whose class is not named is no band', () => {
  assert.equal(card(unmask({ message: 'hi' })), null);
  assert.equal(card(unmask({ class: '', message: 'hi' })), null);
  assert.equal(card(unmask({ class: 7 })), null);
  assert.equal(card(unmask({ class: null })), null);
  assert.equal(card(unmask({})), null);
  // and the same Act with a class is a band, so the null is about the class
  assert.notEqual(card(unmask({ class: 'ghost', message: 'hi' })), null);
});

test('a reveal says the same whatever its via', () => {
  const base = card(unmask({ class: 'ghost', message: 'hi' }));
  assert.notEqual(base, null);
  for (const via of ['card', 'forced', 'self', '', 7, null, {}]) {
    assert.deepEqual(card(unmask({ class: 'ghost', message: 'hi', via })), base);
  }
  assert.deepEqual(card(unmask({ class: 'ghost', via: 'x' })), card(unmask({ class: 'ghost' })));
});

test('a reveal that says ahead has no effect', () => {
  const got = card(unmask({ class: 'ghost', ahead: true }));
  assert.notEqual(got, null);
  assert.equal(got?.effect, null);
  assert.equal(got?.sentence, `${N} revealed: ${C('ghost')}`);
});

// ---- Turns: stories

test('a Turn naming what it leaves and where it goes is a cut-slam', () => {
  assert.deepEqual(card(turn({ was: 'a', class: 'b' })), {
    kind: 'turn',
    story: 'cut-slam',
    from: 'a',
    to: 'b',
    line: '',
    effect: null,
    sentence: `${N} has Turned from ${C('a')} to ${C('b')}.`,
  });
});

test('a Turn naming only what it leaves is a cut-mount', () => {
  assert.deepEqual(card(turn({ was: 'a' })), {
    kind: 'turn',
    story: 'cut-mount',
    from: 'a',
    to: null,
    line: '',
    effect: null,
    sentence: `${N} has Turned, leaving ${C('a')}.`,
  });
});

test('a Turn naming only where it goes is a slam', () => {
  assert.deepEqual(card(turn({ class: 'b' })), {
    kind: 'turn',
    story: 'slam',
    from: null,
    to: 'b',
    line: '',
    effect: null,
    sentence: `${N} has Turned to ${C('b')}.`,
  });
});

test('a Turn naming neither is a scan', () => {
  assert.deepEqual(card(turn({})), {
    kind: 'turn',
    story: 'scan',
    from: null,
    to: null,
    line: '',
    effect: null,
    sentence: `${N} has Turned.`,
  });
});

test('a Turn field that is empty or not a string is not named', () => {
  assert.equal(card(turn({ was: '', class: 'b' }))?.story, 'slam');
  assert.equal(card(turn({ was: 'a', class: '' }))?.story, 'cut-mount');
  assert.equal(card(turn({ was: 3, class: 'b' }))?.story, 'slam');
  assert.equal(card(turn({ was: 'a', class: null }))?.story, 'cut-mount');
  assert.equal(card(turn({ was: '', class: '' }))?.story, 'scan');
  assert.equal(card(turn({ was: 3, class: false }))?.story, 'scan');
});

test('a Turn is no band unless its announcement says what is a turn', () => {
  assert.equal(card(act('announce', { what: 'debut', class: 'b' })), null);
  assert.equal(card(act('announce', { class: 'b', was: 'a' })), null);
  assert.equal(card(act('announce', { what: 'Turn', class: 'b' })), null);
  assert.equal(card(act('announce', { what: 7, class: 'b' })), null);
  assert.notEqual(card(act('announce', { what: 'turn', class: 'b' })), null);
});

test('an Act of any other kind is no band', () => {
  for (const kind of ['post', 'react', 'edit', 'splat', 'unmasked', 'Announce', 'turn', '']) {
    assert.equal(card(act(kind, { what: 'turn', class: 'b', was: 'a' })), null);
  }
  assert.notEqual(card(act('announce', { what: 'turn', class: 'b', was: 'a' })), null);
});

// ---- Turns: effect

test('a Turn that is not ahead has no effect and its sentence ends with its words', () => {
  for (const ahead of [undefined, false, 'true', 1, null]) {
    const payload: Record<string, unknown> = { was: 'a', class: 'b' };
    if (ahead !== undefined) payload.ahead = ahead;
    const got = card(turn(payload));
    assert.equal(got?.effect, null);
    assert.equal(got?.sentence, `${N} has Turned from ${C('a')} to ${C('b')}.`);
  }
});

test('an ahead Turn with no entry for its Act takes effect at the next settlement', () => {
  const got = card(turn({ was: 'a', class: 'b', ahead: true }));
  assert.deepEqual(got?.effect, { state: 'ahead' });
  assert.equal(got?.sentence, `${N} has Turned from ${C('a')} to ${C('b')}. It takes effect at the next settlement.`);
});

test('an ahead Turn with an entry for its Act has taken effect, at that entry\'s time', () => {
  const got = card(turn({ was: 'a', class: 'b', ahead: true }, 'act-9'), [{ act: 'act-9', at: '2026-12-01T10:00:00Z' }]);
  assert.deepEqual(got?.effect, { state: 'landed', at: '2026-12-01T10:00:00Z' });
  assert.equal(got?.sentence, `${N} has Turned from ${C('a')} to ${C('b')}. It has taken effect.`);
});

test('an entry for another Act changes nothing', () => {
  const a = turn({ class: 'b', ahead: true }, 'act-9');
  const alone = card(a, NONE);
  const withOther = card(a, [{ act: 'act-1', at: '2026-12-01T10:00:00Z' }, { act: 'act-90', at: '2026-12-02T10:00:00Z' }]);
  assert.deepEqual(withOther, alone);
  assert.deepEqual(withOther?.effect, { state: 'ahead' });
  const landed = card(a, [{ act: 'act-1', at: 'x' }, { act: 'act-9', at: '2026-12-03T10:00:00Z' }, { act: 'act-90', at: 'y' }]);
  assert.deepEqual(landed?.effect, { state: 'landed', at: '2026-12-03T10:00:00Z' });
});

test('an entry for the Act does not give a Turn that is not ahead an effect', () => {
  const got = card(turn({ was: 'a', ahead: false }, 'act-9'), [{ act: 'act-9', at: 'x' }]);
  assert.equal(got?.effect, null);
  assert.equal(got?.sentence, `${N} has Turned, leaving ${C('a')}.`);
});

test('the effect sentence ends every Turn story the same way', () => {
  const ahead = ' It takes effect at the next settlement.';
  assert.equal(card(turn({ was: 'a', ahead: true }))?.sentence, `${N} has Turned, leaving ${C('a')}.${ahead}`);
  assert.equal(card(turn({ class: 'b', ahead: true }))?.sentence, `${N} has Turned to ${C('b')}.${ahead}`);
  assert.equal(card(turn({ ahead: true }))?.sentence, `${N} has Turned.${ahead}`);
});

// ---- invariants

test('a Turn\'s line is always empty, whatever message its payload holds', () => {
  for (const p of [{}, { was: 'a' }, { class: 'b' }, { was: 'a', class: 'b' }]) {
    const got = card(turn({ ...p, message: 'Not a reveal' }));
    assert.notEqual(got, null);
    assert.equal(got?.line, '');
    assert.equal(got?.sentence.includes('Not a reveal'), false);
  }
});

test('a reveal\'s effect is always null', () => {
  for (const extra of [{}, { ahead: true }, { ahead: false }, { message: 'hi', ahead: true }]) {
    const got = card(unmask({ class: 'ghost', ...extra }), [{ act: 'act-1', at: 'x' }]);
    assert.notEqual(got, null);
    assert.equal(got?.effect, null);
  }
});

test('className is called only with the card\'s from and to', () => {
  const stories: [EventAct, (string | null)[]][] = [
    [unmask({ class: 'ghost', message: 'hi' }), ['ghost']],
    [turn({ was: 'a', class: 'b', ahead: true }), ['a', 'b']],
    [turn({ was: 'a' }), ['a']],
    [turn({ class: 'b' }), ['b']],
    [turn({}), []],
  ];
  for (const [a, allowed] of stories) {
    const seen: string[] = [];
    const got = eventCard(a, N, (k) => { seen.push(k); return C(k); }, NONE);
    assert.notEqual(got, null);
    for (const k of seen) assert.ok(allowed.includes(k), `className was called with ${JSON.stringify(k)}`);
    assert.deepEqual([...new Set([got?.from, got?.to].filter((k): k is string => typeof k === 'string'))].sort(), [...allowed].sort());
  }
});

test('eventCard changes none of its arguments', () => {
  const deepFreeze = <T>(v: T): T => {
    if (v && typeof v === 'object') for (const x of Object.values(v)) deepFreeze(x);
    return Object.freeze(v);
  };
  const turns = deepFreeze([{ act: 'act-9', at: '2026-12-01T10:00:00Z' }]);
  const acts = [
    deepFreeze(turn({ was: 'a', class: 'b', ahead: true, message: 'x' }, 'act-9')),
    deepFreeze(unmask({ class: 'ghost', message: 'hi', via: 'card' })),
  ];
  for (const a of acts) {
    const before = JSON.stringify([a, turns]);
    assert.notEqual(eventCard(a, N, C, turns), null);
    assert.equal(JSON.stringify([a, turns]), before);
  }
});

test('equal arguments give equal results', () => {
  const make = () => turn({ was: 'a', class: 'b', ahead: true }, 'act-9');
  const turns = [{ act: 'act-9', at: 't' }];
  const one = eventCard(make(), N, C, turns);
  const two = eventCard(make(), N, C, turns);
  assert.notEqual(one, null);
  assert.deepEqual(one, two);
});

test('the name is whatever it is told, and the words use the class names it is given', () => {
  const got = eventCard(turn({ was: 'a', class: 'b' }), 'Someone Else', (k) => k.toUpperCase(), NONE);
  assert.equal(got?.sentence, 'Someone Else has Turned from A to B.');
});
