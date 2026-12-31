/**
 * `lookOf` beyond the plan's acceptance tests: every kind and every known sub has a drawing chosen for it, so a new one cannot fall to the gavel or the
 * shield unnoticed, and what an Act cannot say leaves the neutral look.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ALERT_KINDS, CONDUCT_SUBS, RULING_SUBS } from '../../rules/alerts.ts';
import type { Act, Alert } from '../data/api.ts';
import { ALERT_GLYPHS, lookOf, type LookContext } from './icons.ts';

const AT = '2026-12-30T09:00:00.000Z';
const row = (kind: Alert['kind'], sub: string | null = null, act: string | null = null): Alert => ({
  kind, sub, act, character: 'c1', at: AT, thread: 't1', name: 'Pipewrench', title: 'A thread', count: null,
});
const actOf = (id: string, kind: Act['kind'], payload: Record<string, unknown> = {}, targetActId: string | null = null): Act => ({
  id, character: 'c2', kind, thread: 't1', targetActId, seq: null, createdAt: AT, payload, currentPayload: payload, editedAt: null, shownEditedAt: null,
});
const context = (acts: readonly Act[] = [], instance: Record<string, unknown> = { cards: [] }): LookContext =>
  ({ instance, ui: { cards: [] }, acts: new Map(acts.map((a) => [a.id, a])) }) as unknown as LookContext;
const glyphOf = (r: Alert, ctx = context()) => { const l = lookOf([r], ctx); return 'glyph' in l ? l.glyph : null; };

describe('every alert has a drawing chosen for it', () => {
  test('every kind draws one of the alerts\' glyphs, and none draws a notice\'s', () => {
    for (const kind of ALERT_KINDS) {
      const glyph = glyphOf(row(kind));
      assert.ok(glyph !== null && ALERT_GLYPHS.includes(glyph), kind);
      assert.ok(!['check-circle', 'x-circle', 'question'].includes(glyph), kind);
    }
  });

  test('every ruling sub draws its own answer, never the gavel kept for one nobody has named', () => {
    for (const sub of RULING_SUBS) assert.notEqual(glyphOf(row('ruling', sub)), 'gavel', sub);
    assert.equal(glyphOf(row('ruling', 'aNewOne')), 'gavel');
  });

  test('every conduct sub draws its own answer, never the shield kept for one nobody has named', () => {
    for (const sub of CONDUCT_SUBS) assert.notEqual(glyphOf(row('conduct', sub)), 'shield-warning', sub);
  });
});

describe('what an Act cannot say', () => {
  test('a quote whose post is hidden, its words withheld, is a quote', () => {
    assert.equal(glyphOf(row('quote', null, 'q1'), context([actOf('q1', 'post', {}, 'p0')])), 'quotes');
  });

  test('a group given where the instance names no groups, or the move names none, is neon', () => {
    const move = actOf('m1', 'move', {});
    assert.deepEqual(lookOf([row('ruling', 'grouped', 'm1')], context([move])), { ink: 'neon', glyph: 'identification-badge' });
    const named = actOf('m2', 'move', { params: { group: 'dunce' } });
    assert.deepEqual(lookOf([row('ruling', 'grouped', 'm2')], context([named], { cards: [], groups: { conferred: [{ key: 'dunce', tone: undefined }] } })), { ink: 'neon', glyph: 'identification-badge' });
  });
});
