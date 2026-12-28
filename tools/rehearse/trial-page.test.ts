// The judging page (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7): its own script is run here in a node:vm "page" whose only elements are those the markup has ids for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { judgingPage } from './trial-page.ts';
import { readPicks, writePicks, type Pair } from './trial.ts';

const side = { moves: ['A first move'], closing: 'A post\nof two lines' };
const pair = (id: string): Pair => ({ id, situation: 's1', boss: 'The Boss <A>', left: side, right: { moves: [], closing: null } });
const PAIRS = [pair('bcd23'), pair('fgh45'), pair('jkm67')];
const page = judgingPage(PAIRS, { s1: 'A quiet day.' });

interface Fake {
  textContent: string; value: string; hidden: boolean; selected: boolean; focused: boolean; top: number;
  attrs: Record<string, string>;
  setAttribute(name: string, v: string): void;
  addEventListener(type: string, fn: () => void): void;
  click(): void; focus(): void; select(): void; setSelectionRange(): void; scrollIntoView(): void;
  getBoundingClientRect(): { top: number };
}
type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
const memory = (map = new Map<string, string>()): Store => ({
  getItem: (k) => map.get(k) ?? null,
  setItem: (k, v) => { map.set(k, v); },
  removeItem: (k) => { map.delete(k); },
});

function open(o: { storage?: Store | 'throws'; clipboard?: 'works' | 'refuses' | 'none'; exec?: boolean; html?: string } = {}) {
  const html = o.html ?? page;
  const made = new Map<string, Fake>();
  const copied: string[] = [];
  const focused: string[] = [];
  for (const [, tag, written] of html.matchAll(/<(\w+[^>]*?\sid="([^"]*)"[^>]*)>/g)) {
    // A browser reads the attribute's entities back.
    const id = written!.replace(/&(lt|gt|amp);/g, (_, e: 'lt' | 'gt' | 'amp') => ({ lt: '<', gt: '>', amp: '&' })[e]);
    const handlers: (() => void)[] = [];
    const el: Fake = {
      textContent: '', value: '', hidden: /\shidden\b/.test(tag!), selected: false, focused: false, top: 1000, attrs: {},
      setAttribute: (name, v) => { el.attrs[name] = v; },
      addEventListener: (_type, fn) => { handlers.push(fn); },
      click: () => { for (const fn of handlers) fn(); },
      focus: () => { focused.push(id); },
      select: () => { el.selected = true; },
      setSelectionRange: () => {},
      scrollIntoView: () => {},
      getBoundingClientRect: () => ({ top: el.top }),
    };
    made.set(id, el);
  }
  const storage = o.storage ?? memory();
  const window = {};
  Object.defineProperty(window, 'localStorage', { get: () => { if (storage === 'throws') throw new Error('sandboxed'); return storage; } });
  const clipboard = o.clipboard ?? 'works';
  const navigator = clipboard === 'none' ? {} : {
    clipboard: { writeText: async (t: string) => { if (clipboard === 'refuses') throw new Error('no'); copied.push(t); } },
  };
  const document = {
    getElementById: (id: string) => made.get(id) ?? null,
    execCommand: () => { if (o.exec) copied.push(made.get('line')!.value); return o.exec ?? false; },
  };
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(html)![1]!, { window, navigator, document });
  const $ = (id: string): Fake => { const el = made.get(id); assert.ok(el, id); return el; };
  return { $, copied, focused, pick: (id: string, v: string) => $(`pick-${id}-${v}`).click() };
}
const pressed = (p: ReturnType<typeof open>, id: string) => ['left', 'right', 'tie'].map((v) => p.$(`pick-${id}-${v}`).attrs['aria-pressed']);
const settle = () => new Promise((r) => setImmediate(r));

test('each pair shows its number, its situation, the Boss, both sides and three real buttons in a named group', () => {
  for (const words of ['Pair 3 of 3', 'A quiet day.', 'The Boss &lt;A&gt;', 'A first move', 'A post\nof two lines', 'No moves.', 'No post.']) assert.ok(page.includes(words), words);
  assert.match(page, /role="group" aria-label="Your pick for pair 1"/);
  assert.match(page, /<button type="button" id="pick-bcd23-left" aria-pressed="false">One is better<\/button>/);
  assert.match(page, /name="viewport"/);
  assert.match(page, /<html lang="en">/);
  assert.match(page, /<noscript>/);
  assert.match(page, /prefers-color-scheme: dark/);
});

test('the page says nothing of how the meetings were held, and its script holds only ids', () => {
  assert.doesNotMatch(page, /opus|sonnet|haiku|\bseed|\bmodel\b|\btier\b|\bcost\b|setup|key\.json|\$\d|https?:|src=/i);
  const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1]!;
  assert.doesNotMatch(script, /quiet day|first move|The Boss/);
  const classes = [...page.matchAll(/<section class="side"/g)];
  assert.equal(classes.length, 6);
});

test('an id cannot close the script', () => {
  const html = judgingPage([pair('</script><b>')], {});
  assert.equal(html.split('</script>').length, 2);
  open({ html });
});

test('the line holds the picks as writePicks writes them, in the page\'s order, and a pick can be changed or taken back', () => {
  const p = open();
  assert.equal(p.$('line').value, '');
  p.pick('jkm67', 'tie');
  p.pick('bcd23', 'right');
  p.pick('bcd23', 'left');
  assert.equal(p.$('line').value, writePicks({ bcd23: 'left', jkm67: 'tie' }));
  assert.deepEqual(pressed(p, 'bcd23'), ['true', 'false', 'false']);
  assert.equal(p.$('count').textContent, '2 of 3 picked');
  assert.equal(p.$('left-over').textContent, '1 pair is not picked yet.');
  p.pick('bcd23', 'left');
  assert.deepEqual(pressed(p, 'bcd23'), ['false', 'false', 'false']);
  assert.equal(p.$('line').value, 'jkm67=tie');
  p.pick('bcd23', 'left');
  p.pick('fgh45', 'right');
  assert.equal(p.$('left-over').textContent, 'Every pair is picked.');
  assert.deepEqual(readPicks(p.$('line').value), { bcd23: 'left', fgh45: 'right', jkm67: 'tie' });
});

test('where storage works the picks come back, and another page\'s are never loaded', () => {
  const map = new Map<string, string>();
  const first = open({ storage: memory(map) });
  first.pick('fgh45', 'tie');
  assert.equal(map.size, 1, 'the probe is taken out again');
  const again = open({ storage: memory(map) });
  assert.deepEqual(pressed(again, 'fgh45'), ['false', 'false', 'true']);
  assert.equal(again.$('line').value, 'fgh45=tie');
  assert.equal(again.$('kept').hidden, false);
  assert.equal(again.$('lost').hidden, true);
  const other = open({ storage: memory(map), html: judgingPage([pair('fgh45'), pair('zzz99')], {}) });
  assert.equal(other.$('line').value, '');
});

test('storage that throws, forgets or refuses leaves the page working, with a warning', () => {
  const forgets: Store = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const refuses: Store = { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {} };
  for (const storage of ['throws' as const, forgets, refuses]) {
    const p = open({ storage });
    assert.equal(p.$('lost').hidden, false);
    assert.equal(p.$('kept').hidden, true);
    p.pick('bcd23', 'left');
    assert.equal(p.$('line').value, 'bcd23=left');
  }
});

test('storage that stops taking writes brings the warning up then', () => {
  let full = false;
  const map = memory();
  const p = open({ storage: { ...map, setItem: (k, v) => { if (full) throw new Error('full'); map.setItem(k, v); } } });
  assert.equal(p.$('lost').hidden, true);
  full = true;
  p.pick('bcd23', 'left');
  assert.equal(p.$('lost').hidden, false);
});

test('copy takes the clipboard, else the old command, else selects the line and says to copy it by hand', async () => {
  for (const [o, said, got] of [
    [{}, /^Copied\./, ['bcd23=left']],
    [{ clipboard: 'refuses', exec: true }, /^Copied\./, ['bcd23=left']],
    [{ clipboard: 'none', exec: true }, /^Copied\./, ['bcd23=left']],
    [{ clipboard: 'refuses' }, /by hand/, []],
  ] as const) {
    const p = open(o);
    p.pick('bcd23', 'left');
    p.$('copy').click();
    await settle();
    assert.match(p.$('said').textContent, said, JSON.stringify(o));
    assert.deepEqual(p.copied, got);
    if (!got.length || 'exec' in o) assert.equal(p.$('line').selected, true);
  }
});

test('copy with nothing picked says so', async () => {
  const p = open();
  p.$('copy').click();
  await settle();
  assert.match(p.$('said').textContent, /nothing to copy/i);
});

test('a pasted line puts its picks back, only for this page\'s pairs', () => {
  const p = open({ storage: 'throws' });
  p.pick('jkm67', 'left');
  p.$('paste').value = 'mine: “Bcd23=Left\n fgh45=tie zzz99=left __proto__=tie”';
  p.$('restore').click();
  assert.equal(p.$('line').value, 'bcd23=left fgh45=tie jkm67=left');
  assert.equal(p.$('said').textContent, 'Put back 2 picks.');
  p.$('paste').value = 'zzz99=left';
  p.$('restore').click();
  assert.match(p.$('said').textContent, /no pick for this page/);
});

test('next unpicked goes to the first unpicked pair below the one in view, then round to the top, then to the line', () => {
  const p = open();
  p.pick('fgh45', 'tie');
  p.$('pair-bcd23').top = 72;
  p.$('next').click();
  assert.equal(p.focused.at(-1), 'head-jkm67');
  p.$('pair-jkm67').top = 72;
  p.$('next').click();
  assert.equal(p.focused.at(-1), 'head-bcd23');
  p.pick('bcd23', 'tie');
  p.pick('jkm67', 'tie');
  p.$('next').click();
  assert.equal(p.focused.at(-1), 'end-head');
});
