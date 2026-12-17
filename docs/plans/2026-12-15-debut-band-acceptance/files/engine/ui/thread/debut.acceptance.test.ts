/**
 * Acceptance (the debut band plan, Task 3): what a debut says. `debutCard(name)` is the card a character's first post draws as a
 * band, and `eventCard` and `isEvent` go on reading a reveal and an announced Turn exactly as they did: a post and a spin are
 * no event, and no Act is read into a debut card (the band for a first post is drawn from the thread's own facts, not read from an Act).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { debutCard, eventCard, isEvent } from './event.ts';
import type { EventAct } from './event.ts';

const C = (key: string): string => `Class<${key}>`;
const NONE: readonly { readonly act: string; readonly at: string }[] = [];
const act = (kind: string, payload: Record<string, unknown>, id = 'act-1'): EventAct => ({ id, kind, payload });

test('a debut card is the debut story with no classes, no line and no effect, and says the name debuts', () => {
  assert.deepEqual(debutCard('Mara'), { kind: 'debut', story: 'debut', from: null, to: null, line: '', effect: null, sentence: 'Mara debuts.' });
});

test('the sentence is the name, a space and "debuts.", whatever the name is', () => {
  for (const name of ['Mara', 'Mara Jade-Skywalker', 'X', '', '  ', '<b>Mara</b>', '“Quoted” & Sons', 'Ünïcode Name', 'a'.repeat(120)]) {
    assert.equal(debutCard(name).sentence, `${name} debuts.`);
    assert.equal(debutCard(name).kind, 'debut');
    assert.equal(debutCard(name).story, 'debut');
  }
});

test('equal names give equal cards, and different names differ in the sentence alone', () => {
  assert.deepEqual(debutCard('Mara'), debutCard('Mara'));
  const { sentence: a, ...restA } = debutCard('Mara');
  const { sentence: b, ...restB } = debutCard('Ness');
  assert.deepEqual(restA, restB);
  assert.notEqual(a, b);
});

test('making a card changes nothing: an earlier card and what eventCard reads stay as they were', () => {
  const first = debutCard('Mara');
  const kept = structuredClone(first);
  const read = eventCard(act('unmask', { class: 'ghost', message: 'Boo' }), 'Mara', C, NONE);
  debutCard('Ness');
  debutCard('');
  assert.deepEqual(first, kept);
  assert.deepEqual(eventCard(act('unmask', { class: 'ghost', message: 'Boo' }), 'Mara', C, NONE), read);
  assert.equal(eventCard(act('post', { body: 'Hi' }), 'Mara', C, NONE), null);
});

test('[holds] eventCard reads a reveal and the four Turns as it did', () => {
  assert.deepEqual(eventCard(act('unmask', { class: 'ghost', message: 'Surprise!' }), 'Mara', C, NONE), {
    kind: 'reveal', story: 'unseal', from: null, to: 'ghost', line: 'Surprise!', effect: null, sentence: 'Mara revealed: Class<ghost> — “Surprise!”',
  });
  const turn = (payload: Record<string, unknown>) => eventCard(act('announce', { what: 'turn', ...payload }), 'Mara', C, NONE);
  assert.deepEqual(turn({ was: 'a', class: 'b' }), { kind: 'turn', story: 'cut-slam', from: 'a', to: 'b', line: '', effect: null, sentence: 'Mara has Turned from Class<a> to Class<b>.' });
  assert.deepEqual(turn({ was: 'a' }), { kind: 'turn', story: 'cut-mount', from: 'a', to: null, line: '', effect: null, sentence: 'Mara has Turned, leaving Class<a>.' });
  assert.deepEqual(turn({ class: 'b' }), { kind: 'turn', story: 'slam', from: null, to: 'b', line: '', effect: null, sentence: 'Mara has Turned to Class<b>.' });
  assert.deepEqual(turn({}), { kind: 'turn', story: 'scan', from: null, to: null, line: '', effect: null, sentence: 'Mara has Turned.' });
});

test('[holds] eventCard never returns a card whose kind or story is debut, for any Act', () => {
  const acts: EventAct[] = [
    act('post', { body: 'Hello.' }), act('post', { body: '' }), act('post', {}), act('spin', { title: 'Spun' }), act('edit', { body: 'x' }), act('card', { card: 'whoops' }),
    act('unmask', {}), act('unmask', { class: '' }), act('unmask', { class: 'ghost' }), act('announce', {}), act('announce', { what: 'debut' }),
    act('announce', { what: 'debut', class: 'ghost' }), act('announce', { what: 'turn' }), act('announce', { what: 'turn', class: 'b', was: 'a', ahead: true }),
    act('post', { what: 'debut', class: 'ghost', kind: 'debut' }), act('spin', { what: 'debut' }), act('ballot', { picks: [0] }), act('tally', { what: 'debut' }),
  ];
  for (const a of acts) {
    const card = eventCard(a, 'Mara', C, NONE);
    if (card !== null) {
      assert.notEqual(card.kind, 'debut', JSON.stringify(a));
      assert.notEqual(card.story, 'debut', JSON.stringify(a));
    }
  }
  assert.equal(eventCard(act('announce', { what: 'debut', class: 'ghost' }), 'Mara', C, NONE), null);
});

test('[holds] isEvent is false for every post and every spin, whatever their payload holds', () => {
  for (const kind of ['post', 'spin']) {
    for (const payload of [{}, { body: 'Hello.' }, { title: 'T' }, { what: 'debut' }, { what: 'turn', class: 'b' }, { class: 'ghost' }, { kind: 'debut', story: 'debut' }]) {
      assert.equal(isEvent(act(kind, payload)), false, `${kind} ${JSON.stringify(payload)}`);
    }
  }
  assert.equal(isEvent(act('unmask', { class: 'ghost' })), true);
  assert.equal(isEvent(act('announce', { what: 'turn' })), true);
});
