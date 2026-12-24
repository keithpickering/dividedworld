/**
 * The Strategy Guide's Markdown (engine/ui/guide/markdown.ts), under node's runner like the other pure `.test.ts` files in engine/.
 * Each construct the guide uses is parsed here; raw HTML is text, never markup; an unsafe link is only its words; a marker is a block
 * of its own; and a `{{setting:<path>}}` resolves against the live settings as the HUD says them (Aura as two decimals, a span as words).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { asideNames, CONDITIONS, iconNames, inlineText, MARKERS, parse, safeHref, sectionsOf, settingText, slug, type Block, type Inline } from './markdown.ts';
import type { ScreenSettings } from '../data/api.ts';

const text = (t: string): Inline => ({ t: 'text', text: t });

describe('blocks', () => {
  test('headings keep their level and their words', () => {
    assert.deepEqual(parse('## Reactions\n\n### Why'), [
      { t: 'heading', level: 2, children: [text('Reactions')] },
      { t: 'heading', level: 3, children: [text('Why')] },
    ]);
  });
  test('a backslash that ends a line inside a paragraph is a hard break', () => {
    assert.deepEqual(parse('Have fun,\\\nGabe'), [{ t: 'p', children: [text('Have fun,'), { t: 'br' }, text('Gabe')] }]);
  });
  test('a backslash that is not at the end of a line stays text', () => {
    assert.deepEqual(parse('a \\ b c\\d'), [{ t: 'p', children: [text('a \\ b c\\d')] }]);
  });
  test('a paragraph\'s last line ending in a backslash stays literal, and so does an escaped backslash before a newline', () => {
    assert.deepEqual(parse('One\nTwo\\'), [{ t: 'p', children: [text('One Two\\')] }]);
    assert.deepEqual(parse('One\\\\\nTwo'), [{ t: 'p', children: [text('One\\ Two')] }]);
  });
  test('lines with no backslash are still joined by a space', () => {
    assert.deepEqual(parse('Have fun,\nGabe'), [{ t: 'p', children: [text('Have fun, Gabe')] }]);
  });
  test('a paragraph joins its lines with a space and ends at a blank line', () => {
    assert.deepEqual(parse('One\ntwo.\n\nThree.'), [
      { t: 'p', children: [text('One two.')] },
      { t: 'p', children: [text('Three.')] },
    ]);
  });
  test('bold, italic, code and a link are inline, nested where they nest', () => {
    const [p] = parse('A **bold *and italic* word**, _soft_, `code` and [a link](/guide#classes).') as [Extract<Block, { t: 'p' }>];
    assert.deepEqual(p.children, [
      text('A '),
      { t: 'strong', children: [text('bold '), { t: 'em', children: [text('and italic')] }, text(' word')] },
      text(', '),
      { t: 'em', children: [text('soft')] },
      text(', '),
      { t: 'code', text: 'code' },
      text(' and '),
      { t: 'link', href: '/guide#classes', children: [text('a link')] },
      text('.'),
    ]);
  });
  test('bulleted and numbered lists hold one item each, a continuation line joins its item', () => {
    assert.deepEqual(parse('- one\n- two\n  more\n\n1. first\n2. second'), [
      { t: 'ul', items: [[text('one')], [text('two more')]] },
      { t: 'ol', items: [[text('first')], [text('second')]] },
    ]);
  });
  test('a table has a header row and body rows, and a cell is inline', () => {
    assert.deepEqual(parse('| Name | Cost |\n| --- | ---: |\n| **Whoops!** | {{setting:walletCap}} |\n| Dud | 1 |'), [
      {
        t: 'table',
        head: [[text('Name')], [text('Cost')]],
        rows: [
          [[{ t: 'strong', children: [text('Whoops!')] }], [{ t: 'setting', path: 'walletCap' }]],
          [[text('Dud')], [text('1')]],
        ],
      },
    ]);
  });
  test('a block quote holds blocks of its own', () => {
    assert.deepEqual(parse('> Quote **me**.\n>\n> Twice.'), [
      { t: 'quote', blocks: [{ t: 'p', children: [text('Quote '), { t: 'strong', children: [text('me')] }, text('.')] }, { t: 'p', children: [text('Twice.')] }] },
    ]);
  });
  test('a short table row is padded and a long one cut to the header\'s width', () => {
    const [t] = parse('| A | B |\n| --- | --- |\n| 1 |\n| 1 | 2 | 3 |');
    assert.ok(t?.t === 'table');
    assert.deepEqual(t.rows, [[[text('1')], []], [[text('1')], [text('2')]]]);
  });
  test('a line of asterisks is a rule, not a list', () => {
    assert.deepEqual(parse('Above\n\n* * *\n\nBelow'), [{ t: 'p', children: [text('Above')] }, { t: 'hr' }, { t: 'p', children: [text('Below')] }]);
    assert.deepEqual(parse('- - -'), [{ t: 'hr' }]);
  });
  test('a rule is a rule', () => {
    assert.deepEqual(parse('Above\n\n---\n\nBelow'), [{ t: 'p', children: [text('Above')] }, { t: 'hr' }, { t: 'p', children: [text('Below')] }]);
  });
});

describe('icons', () => {
  test('{{icon:<name>}} is an icon node, and leads a list item as it leads a paragraph', () => {
    assert.deepEqual(parse('- {{icon:mask}} You play.\n- Plain.'), [{ t: 'ul', items: [[{ t: 'icon', name: 'mask' }, text(' You play.')], [text('Plain.')]] }]);
    assert.deepEqual(parse('A {{icon:robot}} bot.'), [{ t: 'p', children: [text('A '), { t: 'icon', name: 'robot' }, text(' bot.')] }]);
  });
  test('a name is lowercase letters and digits in words joined by single hyphens, starting with a letter; any other stays text', () => {
    for (const name of ['mask', 'mask2', 'two-words', 'a-1', 'x']) assert.deepEqual(parse(`{{icon:${name}}} z`), [{ t: 'p', children: [{ t: 'icon', name }, text(' z')] }], name);
    for (const name of ['Mask', '9a', '-x', 'x-', 'a--b', 'a_b', 'Bad Name', 'a b', '']) assert.deepEqual(parse(`{{icon:${name}}} z`), [{ t: 'p', children: [text(`{{icon:${name}}} z`)] }], name);
  });
  test('an icon never closed stays text, and so does a brace run that only looks like one', () => {
    assert.deepEqual(parse('{{icon:mask x'), [{ t: 'p', children: [text('{{icon:mask x')] }]);
    assert.deepEqual(parse('{{icon:maskx'), [{ t: 'p', children: [text('{{icon:maskx')] }]);
    assert.deepEqual(parse('{{icon-abc}} z'), [{ t: 'p', children: [text('{{icon-abc}} z')] }]);
  });
  test('an icon has no words, so a heading\'s title and anchor leave it out, beside bold words or inside them', () => {
    assert.equal(inlineText([{ t: 'icon', name: 'mask' }, text(' Masks')]), ' Masks');
    assert.equal(inlineText([{ t: 'strong', children: [text('Bold'), { t: 'icon', name: 'mask' }] }, { t: 'icon', name: 'mask' }]), 'Bold');
  });
  test('iconNames lists every icon a tree names, in headings, lists, quotes, tables, emphasis, links and passages, once each', () => {
    const md = [
      '# {{icon:h}} Title', '', '{{icon:a}} x', '', '- {{icon:b}} y', '', '1. {{icon:o}} n', '', '> {{icon:c}}', '', '---', '', '<!-- kayfabb:cards -->', '',
      '| {{icon:d}} | e |', '| --- | --- |', '| {{icon:r}} | f |', '', '*{{icon:e}}* and [{{icon:l}}](/x) and {{icon:a}}', '',
      '<!-- kayfabb:if system-on -->', '**{{icon:g}}**', '<!-- kayfabb:end -->',
    ].join('\n');
    assert.deepEqual([...iconNames(parse(md))].sort(), ['a', 'b', 'c', 'd', 'e', 'g', 'h', 'l', 'o', 'r']);
  });
});

describe('no raw HTML', () => {
  test('a tag, a script and an entity are shown as the text they are', () => {
    assert.deepEqual(parse('<script>alert(1)</script> and <b>bold?</b> &amp; <img src=x onerror=alert(1)>'), [
      { t: 'p', children: [text('<script>alert(1)</script> and <b>bold?</b> &amp; <img src=x onerror=alert(1)>')] },
    ]);
    assert.deepEqual(parse('<div>\nhi\n</div>'), [{ t: 'p', children: [text('<div> hi </div>')] }]);
  });
  test('a link goes only to http, https, a path or a fragment; any other is its words alone', () => {
    const link = (href: string) => (parse(`[go](${href})`)[0] as Extract<Block, { t: 'p' }>).children;
    assert.deepEqual(link('https://dw.gripe/x'), [{ t: 'link', href: 'https://dw.gripe/x', children: [text('go')] }]);
    assert.deepEqual(link('http://example.com'), [{ t: 'link', href: 'http://example.com', children: [text('go')] }]);
    assert.deepEqual(link('/guide'), [{ t: 'link', href: '/guide', children: [text('go')] }]);
    assert.deepEqual(link('#classes'), [{ t: 'link', href: '#classes', children: [text('go')] }]);
    for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', '//evil.example/x', 'vbscript:x']) {
      assert.deepEqual(link(bad), [text('go')], bad);
    }
  });
});

describe('safeHref', () => {
  test('a backslash after the slash is a host to a browser, so it is not a path of this site', () => {
    assert.equal(safeHref('/\\evil.com'), false);
    assert.equal(safeHref('//evil.com'), false);
    assert.equal(safeHref('/guide#cards'), true);
  });
});

describe('markers and comments', () => {
  test('a marker on a line of its own is a block, whatever the spacing', () => {
    assert.deepEqual(parse('<!-- kayfabb:classes -->\n\nText\n\n<!--kayfabb:cards-->'), [
      { t: 'marker', name: 'classes' },
      { t: 'p', children: [text('Text')] },
      { t: 'marker', name: 'cards' },
    ]);
  });
  test('the engine knows the letter, the reactions, the classes and the cards', () => {
    assert.deepEqual([...MARKERS].sort(), ['cards', 'classes', 'letter', 'reactions']);
  });
  test('an ordinary comment, one line or many, is for the author and is dropped', () => {
    assert.deepEqual(parse('<!-- a note -->\n\n<!--\n  a longer\n  note\n-->\n\nText'), [{ t: 'p', children: [text('Text')] }]);
  });
  test('an unknown marker is still a marker block, so the check can name it', () => {
    assert.deepEqual(parse('<!-- kayfabb:nonsense -->'), [{ t: 'marker', name: 'nonsense' }]);
  });
  test('a {{setting:path}} is inline, in a paragraph or a list', () => {
    assert.deepEqual(parse('Up to {{setting:charactersPerPlayer}} masks.\n\n- {{setting:turnCooldown}}'), [
      { t: 'p', children: [text('Up to '), { t: 'setting', path: 'charactersPerPlayer' }, text(' masks.')] },
      { t: 'ul', items: [[{ t: 'setting', path: 'turnCooldown' }]] },
    ]);
  });
  test('a {{setting:path}} in lower case is said back as written', () => {
    const tree = parse('Up to {{setting:charactersPerPlayer}}.');
    assert.equal(inlineText((tree[0] as Extract<Block, { t: 'p' }>).children), 'Up to {{setting:charactersPerPlayer}}.');
  });
  test('a {{setting:}} whose path is no name, and a bare }} after words, are text', () => {
    assert.deepEqual(parse('{{setting:two words}}'), [{ t: 'p', children: [text('{{setting:two words}}')] }]);
    assert.deepEqual(parse('0123456789walletCap}}'), [{ t: 'p', children: [text('0123456789walletCap}}')] }]);
  });
  test('a {{Setting:path}} with a capital opens a sentence, and is said back as written', () => {
    const tree = parse('{{Setting:charactersPerPlayer}} alts.');
    assert.deepEqual(tree, [{ t: 'p', children: [{ t: 'setting', path: 'charactersPerPlayer', opens: true }, text(' alts.')] }]);
    assert.equal(inlineText((tree[0] as Extract<Block, { t: 'p' }>).children), '{{Setting:charactersPerPlayer}} alts.');
  });
});

describe('conditional passages', () => {
  const on = '<!-- kayfabb:if system-on -->';
  const off = '<!-- kayfabb:if system-off -->';
  const end = '<!-- kayfabb:end -->';
  test('the conditions are the staff on and the staff off', () => {
    assert.deepEqual([...CONDITIONS], ['system-on', 'system-off']);
  });
  test('an on passage and an off passage are when blocks holding their blocks, and the text around them is untouched', () => {
    assert.deepEqual(parse(`Before.\n\n${on}\nStaff.\n${end}\n\n${off}\nNo staff.\n${end}\n\nAfter.`), [
      { t: 'p', children: [text('Before.')] },
      { t: 'when', system: 'on', blocks: [{ t: 'p', children: [text('Staff.')] }] },
      { t: 'when', system: 'off', blocks: [{ t: 'p', children: [text('No staff.')] }] },
      { t: 'p', children: [text('After.')] },
    ]);
  });
  test('a list, a table and a third-level heading inside one are read', () => {
    const [b] = parse(`${on}\n### Staff\n\n- one\n- two\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n${end}`);
    assert.equal(b!.t, 'when');
    assert.deepEqual((b as Extract<Block, { t: 'when' }>).blocks.map((x) => x.t), ['heading', 'ul', 'table']);
  });
  test('an if with an unknown condition is a marker the check can name, and the rest of the guide is still there', () => {
    assert.deepEqual(parse(`<!-- kayfabb:if weather-fine -->\nIn.\n${end}\n\nAfter.`), [
      { t: 'marker', name: 'if weather-fine' },
      { t: 'p', children: [text('In.')] },
      { t: 'marker', name: 'end' },
      { t: 'p', children: [text('After.')] },
    ]);
  });
  test('an if inside an if is if-nested, and the outer passage is still one', () => {
    const tree = parse(`${on}\nA.\n${off}\nB.\n${end}\n${end}\n\nAfter.`);
    assert.deepEqual(tree.map((b) => b.t), ['when', 'p']);
    const inner = (tree[0] as Extract<Block, { t: 'when' }>).blocks;
    assert.deepEqual(inner.filter((b) => b.t === 'marker'), [{ t: 'marker', name: 'if-nested' }]);
  });
  test('an if never closed is if-unclosed and the guide below it is still there', () => {
    assert.deepEqual(parse(`${on}\nText.\n\nMore.`), [
      { t: 'marker', name: 'if-unclosed' },
      { t: 'p', children: [text('Text.')] },
      { t: 'p', children: [text('More.')] },
    ]);
  });
  test('an end with no if is a marker named end', () => {
    assert.deepEqual(parse(`Text.\n\n${end}\n\nMore.`), [
      { t: 'p', children: [text('Text.')] },
      { t: 'marker', name: 'end' },
      { t: 'p', children: [text('More.')] },
    ]);
  });
  test('a passage inside a quote is read too', () => {
    assert.deepEqual(parse(`> ${on}\n> Hi.\n> ${end}`), [{ t: 'quote', blocks: [{ t: 'when', system: 'on', blocks: [{ t: 'p', children: [text('Hi.')] }] }] }]);
  });
});

describe('slug', () => {
  test('an anchor is lowercase words joined by hyphens', () => {
    assert.equal(slug('Turns and reveals'), 'turns-and-reveals');
    assert.equal(slug('  The "System"! '), 'the-system');
    assert.equal(slug('Whoops! 2'), 'whoops-2');
  });
});

describe('sectionsOf', () => {
  test('each second-level heading is a section, its anchor kept unique, and a heading with no letters is "section"', () => {
    const s = sectionsOf(parse('## Cards\n\nA.\n\n### Sub\n\n## Cards\n\nB.\n\n## !!!\n'), (p) => p);
    assert.deepEqual(s.map((x) => [x.id, x.title, x.blocks.length]), [['cards', 'Cards', 2], ['cards-2', 'Cards', 1], ['section', '!!!', 0]]);
  });
});

describe('settingText', () => {
  const settings = {
    walletCap: 600, charactersPerPlayer: 6, reactionCap: 3, postsPerPage: 20, crowdPayEach: 2, crowdFloor: 2, crowdPayMost: 10,
    turnCooldown: { unit: 'day', count: 30 }, settlementLength: { unit: 'day', count: 1 }, editGrace: { unit: 'minute', count: 2 },
    registrationMode: 'invite', toastDefaults: ['quote'], systemEnabled: true, seasonLength: { unit: 'week', count: 8 },
    cardSettings: { 'whoops.clean': 95 },
    cardEconomy: { 'whoops.price': 100, 'whoops.lengthStep': 500, 'lurker.crowd': 3 },
  } as unknown as ScreenSettings;
  test('the wallet and a card\'s price are Aura, as the HUD says it: hundredths as two decimals', () => {
    assert.equal(settingText('walletCap', settings), '6.00');
    assert.equal(settingText('cardEconomy.whoops.price', settings), '1.00');
  });
  test('crowd pay\'s amount is Aura and its cap is a count', () => {
    assert.equal(settingText('crowdPayEach', settings), '0.02');
    assert.equal(settingText('crowdPayMost', settings), '10');
  });
  test('the crowd floor\'s amount is Aura', () => {
    assert.equal(settingText('crowdFloor', settings), '0.02');
  });
  test('a count is said as prose says it, zero through nine in words and 10 up in digits; a map\'s number is the plain number', () => {
    assert.equal(settingText('charactersPerPlayer', settings), 'six');
    assert.equal(settingText('reactionCap', settings), 'three');
    assert.equal(settingText('postsPerPage', settings), '20');
    assert.equal(settingText('cardEconomy.whoops.lengthStep', settings), '500');
    assert.equal(settingText('cardEconomy.lurker.crowd', settings), '3');
    assert.equal(settingText('cardSettings.whoops.clean', settings), '95');
  });
  test('a span is said as a player says it, its count as prose says a count', () => {
    assert.equal(settingText('turnCooldown', settings), '30 days');
    assert.equal(settingText('settlementLength', settings), 'one day');
    assert.equal(settingText('editGrace', settings), 'two minutes');
  });
  test('a setting that opens a sentence is spelled out whatever its size, with a capital', () => {
    assert.equal(settingText('charactersPerPlayer', settings, true), 'Six');
    assert.equal(settingText('postsPerPage', settings, true), 'Twenty');
    assert.equal(settingText('crowdPayMost', settings, true), 'Ten');
    assert.equal(settingText('turnCooldown', settings, true), 'Thirty days');
    assert.equal(settingText('settlementLength', settings, true), 'One day');
  });
  test('each of the Pound\'s two waits is a span, and a wait the instance has not is nothing', () => {
    const waits = { ...settings, poundWaits: { takeBack: { unit: 'day', count: 3 } } } as unknown as ScreenSettings;
    assert.equal(settingText('poundWaits.takeBack', waits), 'three days');
    assert.equal(settingText('poundWaits.takeBack', waits, true), 'Three days');
    for (const path of ['poundWaits', 'poundWaits.giveUp', 'poundWaits.toString']) assert.equal(settingText(path, waits), undefined);
    assert.equal(settingText('poundWaits.takeBack', settings), undefined);
  });
  test('a span setting that holds no span is nothing', () => {
    assert.equal(settingText('editGrace', { ...settings, editGrace: 5 } as unknown as ScreenSettings), undefined);
  });
  test('Aura and a map\'s number stay in digits even when they open a sentence', () => {
    assert.equal(settingText('walletCap', settings, true), '6.00');
    assert.equal(settingText('cardSettings.whoops.clean', settings, true), '95');
  });
  test('the season\'s length is a span in words, and the switch is nothing a page can say', () => {
    assert.equal(settingText('seasonLength', settings), 'eight weeks');
    assert.equal(settingText('systemEnabled', settings), undefined);
  });
  test('a path the settings do not have, or that is not a number or a span, is nothing', () => {
    for (const path of ['nope', 'cardEconomy.nope', 'registrationMode', 'toastDefaults', 'cardEconomy', 'toString', '__proto__', 'constructor.name', '']) {
      assert.equal(settingText(path, settings), undefined, path);
    }
  });
});

describe('asides', () => {
  test('an aside line does not disturb the icons, the markers or the paragraphs around it', () => {
    const tree = parse('A {{icon:mask}} one.\n<!-- kayfabb:aside pic -->\nB two.\n\n<!-- kayfabb:classes -->');
    assert.deepEqual(tree.map((b) => b.t), ['p', 'aside', 'p', 'marker']);
    assert.deepEqual([...iconNames(tree)], ['mask']);
    assert.deepEqual([...asideNames(tree)], ['pic']);
  });
  test('an aside with a digit or hyphens in its name is read; one with a capital, an underscore, a leading hyphen or a digit-first-then-nothing is not', () => {
    assert.deepEqual(parse('<!-- kayfabb:aside a1-b2-c3 -->'), [{ t: 'aside', name: 'a1-b2-c3' }]);
    assert.deepEqual(parse('<!-- kayfabb:aside -a -->'), [{ t: 'marker', name: 'aside -a' }]);
    assert.deepEqual(parse('<!-- kayfabb:aside a- -->'), [{ t: 'marker', name: 'aside a-' }]);
    assert.deepEqual(parse('<!-- kayfabb:aside 1a -->'), [{ t: 'marker', name: 'aside 1a' }]);
  });
  test('a guide with CRLF line endings reads an aside line as an aside block', () => {
    const tree = parse('## One\r\n\r\n<!-- kayfabb:aside pic -->\r\n\r\nWords.\r\n');
    assert.deepEqual(tree.map((b) => b.t), ['heading', 'aside', 'p']);
    assert.deepEqual([...asideNames(tree)], ['pic']);
  });
  test('an aside line straight after a heading line is a heading, then the aside, then the paragraph', () => {
    assert.deepEqual(parse('## One\n<!-- kayfabb:aside x -->\nWords.').map((b) => b.t), ['heading', 'aside', 'p']);
  });
  test('a malformed aside is never named by asideNames', () => {
    assert.deepEqual([...asideNames(parse('<!-- kayfabb:aside Bad_Name -->\n\n<!-- kayfabb:aside -->'))], []);
  });
  test('an aside inside a quote is found by asideNames too', () => {
    assert.deepEqual([...asideNames(parse('> <!-- kayfabb:aside q -->'))], ['q']);
  });
});
