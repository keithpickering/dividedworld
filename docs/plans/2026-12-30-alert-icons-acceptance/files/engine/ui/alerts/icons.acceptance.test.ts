/**
 * Acceptance (the alert icons plan, Task 1, spec 1 to 7): `lookOf` is the design's table (section 3) as code. An alert's look is a drawing and an
 * ink, or the mark of the card its words name. It is worked out from the rows and the public Acts they name.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Act, Alert } from '../data/api.ts';
import { lookOf, type LookContext } from './icons.ts';

const AT = '2026-12-30T09:00:00.000Z';

const row = (kind: Alert['kind'], sub: string | null = null, act: string | null = null): Alert => ({
  kind, sub, act, character: 'c1', at: AT, thread: 't1', name: 'Pipewrench', title: 'A thread', count: null,
});
const actOf = (id: string, kind: Act['kind'], payload: Record<string, unknown> = {}, targetActId: string | null = null): Act => ({
  id, character: 'c2', kind, thread: 't1', targetActId, seq: null, createdAt: AT, payload, currentPayload: payload, editedAt: null, shownEditedAt: null,
});
const play = (id: string, card: string): Act => actOf(id, 'card', { card }, 'post1');
const cardEnd = (id: string, target: string): Act => actOf(id, 'card_end', {}, target);

/* sugar, brine and pep have art; bare-sweet and bare-salty are cards of the rules that no card look draws; loose has art and is no card of the rules. */
const RULES = [['sugar', 'sweet'], ['brine', 'salty'], ['pep', 'pepperoni'], ['bare-sweet', 'sweet'], ['bare-salty', 'salty']] as const;
const DRAWN = ['sugar', 'brine', 'pep'] as const;
const GROUPS = {
  ladder: [{ key: 'members', name: 'Members', color: 'currentColor', when: { kind: 'default' } }],
  conferred: [{ key: 'dunce', name: 'Dunces', color: 'currentColor', tone: 'punishment' }, { key: 'pet', name: 'Pets', color: 'currentColor', tone: 'favor' }],
};

const context = (acts: readonly Act[] = []): LookContext => ({
  instance: { cards: RULES.map(([key, alignment]) => ({ key, name: key, alignment })), groups: GROUPS },
  ui: { cards: [...DRAWN, 'loose'].map((key) => ({ key, art: { mark: `${key}.svg` } })) },
  acts: new Map(acts.map((a) => [a.id, a])),
}) as unknown as LookContext;

const look = (rows: readonly Alert[], acts: readonly Act[] = []) => lookOf(rows, context(acts));
const drawing = (glyph: string, ink: string) => ({ ink, glyph });
const mark = (card: string, ink: string, over = false) => ({ ink, card, over });

/* The design's table, section 3, without the card marks and the three rulings whose ink an Act decides. */
const TABLE: readonly (readonly [Alert['kind'], string | null, string, string])[] = [
  ['followed', null, 'chats', 'neon'],
  ['quote', null, 'quotes', 'neon'],
  ['quote', 'reply', 'arrow-bend-up-left', 'neon'],
  ['mention', null, 'at', 'neon'],
  ['framed', null, 'user-sound', 'neon'],
  ['cardOnYours', 'drew', 'paint-brush', 'neon'],
  ['cardEnded', 'refunded', 'arrow-u-up-left', 'neon'],
  ['trapStruck', null, 'lightning', 'salty'],
  ['trapStruck', 'passed', 'arrow-arc-right', 'ready'],
  ['trapSprang', null, 'trap-card', 'ready'],
  ['ruling', 'warning', 'warning', 'salty'],
  ['ruling', 'ban', 'prohibit', 'salty'],
  ['ruling', 'fallTaken', 'shield-check', 'ready'],
  ['ruling', 'reportRefunded', 'arrow-u-up-left', 'neon'],
  ['ruling', 'appealRefunded', 'arrow-u-up-left', 'neon'],
  ['ruling', 'letterRefunded', 'arrow-u-up-left', 'neon'],
  ['ruling', 'apologyReturned', 'arrow-u-up-left', 'neon'],
  ['ruling', 'threadMoved', 'signpost', 'neon'],
  ['ruling', 'pollClosed', 'lock-simple', 'neon'],
  ['ruling', 'trophyReversed', 'trophy-slash', 'salty'],
  ['ruling', 'gearGiven', 't-shirt', 'ready'],
  ['ruling', 'letterChosen', 'user-plus', 'ready'],
  ['ruling', 'letterNotChosen', 'envelope-simple', 'neon'],
  ['ruling', 'reclaimLanded', 'user-check', 'ready'],
  ['ruling', 'reclaimDropped', 'user-minus', 'salty'],
  ['ruling', 'adopted', 'user-switch', 'neon'],
  ['ruling', 'somethingNew', 'gavel', 'neon'],
  ['ruling', null, 'gavel', 'neon'],
  ['trophy', null, 'trophy', 'ready'],
  ['beltBack', null, 'title-belt', 'ready'],
  ['beltLost', null, 'title-belt-slash', 'salty'],
  ['gift', null, 'gift', 'ready'],
  ['tradeTaken', null, 'handshake', 'ready'],
  ['tradeExpired', null, 'hourglass-medium', 'neon'],
  ['tradeClosed', null, 'lock-simple', 'neon'],
  ['settlement', '3', 'coins', 'ready'],
  ['hint', 'thunder', 'lightbulb', 'ready'],
  ['update', null, 'newspaper', 'pale'],
  ['seasonNews', 'results', 'megaphone', 'pale'],
  ['conduct', 'hide', 'eye-slash', 'pale'],
  ['conduct', 'hideUntilEdited', 'eye-slash', 'pale'],
  ['conduct', 'hideMoved', 'eye-slash', 'pale'],
  ['conduct', 'unhide', 'eye', 'pale'],
  ['conduct', 'approve', 'seal-check', 'pale'],
  ['conduct', 'somethingNew', 'shield-warning', 'pale'],
  ['conduct', null, 'shield-warning', 'pale'],
];

describe('the table: a drawing and an ink for each alert (spec 1)', () => {
  for (const [kind, sub, glyph, ink] of TABLE) {
    test(`${kind}${sub === null ? '' : ` ${sub}`} is ${glyph} in ${ink}`, () => {
      assert.deepEqual(look([row(kind, sub)]), drawing(glyph, ink));
    });
  }
});

describe('a quote with no sub, read from its Act (spec 1)', () => {
  const QUOTED = '11111111-1111-4111-8111-111111111111';
  const post = (body: string, target: string | null) => actOf('q1', 'post', { body }, target);
  const quote = [row('quote', null, 'q1')];

  test('a post that answers a post and quotes nothing is the plain reply', () => {
    assert.deepEqual(look(quote, [post('No quote here.', QUOTED)]), drawing('arrow-bend-up-left', 'neon'));
  });

  test('a post that quotes, one with no target, or an Act that is not read, is a quote', () => {
    assert.deepEqual(look(quote, [post(`[quote=${QUOTED}]words[/quote] so`, QUOTED)]), drawing('quotes', 'neon'));
    assert.deepEqual(look(quote, [post('No quote here.', null)]), drawing('quotes', 'neon'));
    assert.deepEqual(look(quote), drawing('quotes', 'neon'));
  });
});

describe('a card on yours (spec 2 to 4)', () => {
  const on = (act: string) => row('cardOnYours', null, act);

  for (const [card, ink] of [['brine', 'salty'], ['sugar', 'neon'], ['pep', 'neon']] as const) {
    test(`one play of ${card} shows its mark in ${ink}`, () => {
      assert.deepEqual(look([on('p1')], [play('p1', card)]), mark(card, ink));
    });
  }

  test('a play that is not read, or no play named, is the stack in neon', () => {
    assert.deepEqual(look([on('gone')]), drawing('cards-three', 'neon'));
    assert.deepEqual(look([row('cardOnYours')]), drawing('cards-three', 'neon'));
  });

  test('a card with no art is the stack, in the card\'s own ink', () => {
    assert.deepEqual(look([on('p1')], [play('p1', 'bare-salty')]), drawing('cards-three', 'salty'));
    assert.deepEqual(look([on('p1')], [play('p1', 'bare-sweet')]), drawing('cards-three', 'neon'));
    assert.deepEqual(look([on('p1')], [play('p1', 'unknown')]), drawing('cards-three', 'neon'));
  });

  test('a card with art that the rules do not hold is the stack in neon', () => {
    assert.deepEqual(look([on('p1')], [play('p1', 'loose')]), drawing('cards-three', 'neon'));
  });

  test('several cards are the stack, salty only where every play is read and Salty', () => {
    const acts = [play('a', 'brine'), play('b', 'bare-salty'), play('s', 'sugar')];
    assert.deepEqual(look([on('a'), on('b')], acts), drawing('cards-three', 'salty'));
    assert.deepEqual(look([on('a'), on('s')], acts), drawing('cards-three', 'neon'));
    assert.deepEqual(look([on('s'), on('a')], acts), drawing('cards-three', 'neon'));
    assert.deepEqual(look([on('a'), on('gone')], acts), drawing('cards-three', 'neon'));
    assert.deepEqual(look([on('s'), on('s')], acts), drawing('cards-three', 'neon'));
  });

  test('several drawings look as one does', () => {
    const rows = [row('cardOnYours', 'drew', 'd1'), row('cardOnYours', 'drew', 'd2')];
    assert.deepEqual(look(rows), drawing('paint-brush', 'neon'));
  });

  test('several gifts look as one does', () => {
    assert.deepEqual(look([row('gift', null, 'g1'), row('gift', null, 'g2')]), drawing('gift', 'ready'));
  });
});

describe('a card an admin ended (spec 5)', () => {
  for (const sub of [null, 'onYours']) {
    const ended = [row('cardEnded', sub, 'e1')];
    const name = sub ?? 'your own';

    test(`${name}: the play's card, over and pale, whatever its flavor`, () => {
      for (const card of DRAWN) assert.deepEqual(look(ended, [cardEnd('e1', 'p1'), play('p1', card)]), mark(card, 'pale', true));
    });

    test(`${name}: a lockout's end shows the card of its spring`, () => {
      const spring = actOf('s1', 'spring', { card: 'brine', did: 'lockedOut' }, 'post1');
      assert.deepEqual(look(ended, [cardEnd('e1', 's1'), spring]), mark('brine', 'pale', true));
    });

    test(`${name}: an end, a play or a spring that is not read, or a card with no art, is the stack in pale`, () => {
      const stack = drawing('cards-three', 'pale');
      assert.deepEqual(look(ended), stack);
      assert.deepEqual(look(ended, [cardEnd('e1', 'gone')]), stack);
      assert.deepEqual(look(ended, [play('p1', 'sugar')]), stack);
      assert.deepEqual(look(ended, [cardEnd('e1', 'p1'), play('p1', 'bare-salty')]), stack);
      assert.deepEqual(look(ended, [cardEnd('e1', 's1'), actOf('s1', 'spring', { card: 'bare-sweet' }, 'post1')]), stack);
    });

    test(`${name}: a card with art that the rules do not hold is the stack in pale`, () => {
      const stack = drawing('cards-three', 'pale');
      assert.deepEqual(look(ended, [cardEnd('e1', 'p1'), play('p1', 'loose')]), stack);
      assert.deepEqual(look(ended, [cardEnd('e1', 's1'), actOf('s1', 'spring', { card: 'loose' }, 'post1')]), stack);
    });
  }
});

describe('a trap never shows a card (spec 6)', () => {
  const spring = actOf('s1', 'spring', { card: 'brine', set: 'set1', by: 'p1' }, 'post1');
  const set = actOf('set1', 'set', { card: 'brine' }, 'post1');
  const cast = actOf('p1', 'card', { card: 'sugar', caught: 'set1', spring: 's1', pierce: { card: 'pep' } }, 'post1');
  const all = [spring, set, cast];

  test('struck or sprung, with every card in the Acts, each is its drawing and no card', () => {
    for (const act of ['p1', 's1', 'set1']) {
      assert.deepEqual(look([row('trapStruck', null, act)], all), drawing('lightning', 'salty'));
      assert.deepEqual(look([row('trapSprang', null, act)], all), drawing('trap-card', 'ready'));
    }
  });

  test('a card that got past one looks the same with and without the set it passed', () => {
    const passed = [row('trapStruck', 'passed', 'p1')];
    const passer = actOf('p1', 'card', { card: 'sugar', pierce: { card: 'pep' } }, 'post1');
    assert.deepEqual(look(passed, [passer]), drawing('arrow-arc-right', 'ready'));
    assert.deepEqual(look(passed, [passer, set]), drawing('arrow-arc-right', 'ready'));
  });
});

describe('a ruling whose ink its Act decides (spec 7)', () => {
  const ruled = (sub: string, payload: Record<string, unknown> | null) =>
    look([row('ruling', sub, 'm1')], payload === null ? [] : [actOf('m1', 'move', payload)]);

  test('a report judged is the flag, salty only where it backfired', () => {
    assert.deepEqual(ruled('reportJudged', { verdict: 'backfire' }), drawing('flag', 'salty'));
    assert.deepEqual(ruled('reportJudged', { verdict: 'visit' }), drawing('flag', 'neon'));
    assert.deepEqual(ruled('reportJudged', { verdict: 'dismissed' }), drawing('flag', 'neon'));
    assert.deepEqual(ruled('reportJudged', null), drawing('flag', 'neon'));
  });

  test('an appeal answered is the scales, in the ink of its verdict', () => {
    for (const [verdict, ink] of [['overturned', 'ready'], ['reduced', 'ready'], ['upheld', 'salty'], ['increased', 'salty'], ['somethingElse', 'neon']] as const) {
      assert.deepEqual(ruled('appealAnswered', { verdict }), drawing('scales', ink), verdict);
    }
    assert.deepEqual(ruled('appealAnswered', null), drawing('scales', 'neon'));
  });

  test('a group given is the badge, in the ink of the group\'s tone', () => {
    const group = (key: string) => ruled('grouped', { params: { group: key } });
    assert.deepEqual(group('dunce'), drawing('identification-badge', 'salty'));
    assert.deepEqual(group('pet'), drawing('identification-badge', 'ready'));
    assert.deepEqual(group('members'), drawing('identification-badge', 'neon'));
    assert.deepEqual(ruled('grouped', null), drawing('identification-badge', 'neon'));
  });
});
