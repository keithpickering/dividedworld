/**
 * The outcome quote's cases: (body, room) and the words each should quote, one list for two languages ("Two lists that must
 * agree are one list"). `outcomeQuote(target, body, room)` (engine/bbcode/outcome-quote.ts) gives `[quote=<target>]<words>[/quote]\n`,
 * or '' where `words` is null; engine/bbcode/outcome-quote.test.ts and engine/ui/data/fake.test.tsx hold the engine to them.
 * tools/outcome-quote-fixtures.mjs makes supabase/tests/0452-outcome-quotes-parity.sql from the same list, which holds the database's
 * `outcome_quote(target, room)` (supabase/migrations/0452_outcome_quotes.sql) to the same words, and
 * tools/check-outcome-quote-fixtures.mjs holds that file to exactly what the list makes.
 *
 * `room` is what the words, the ellipsis, the `[noparse]` covers and the spoilers' tags may take in all (the 53 characters of the markup are out already).
 * `{Q}` in a body stands for the id of another post, so a case can open with a real quote. The list is JSON after the marker line
 * below, so the generator can read it without a TypeScript loader; add a case by adding an object, then run
 * `node tools/outcome-quote-fixtures.mjs`. The two 280 cases sit on the boundary: 280 code points are quoted whole, 281 are cut (varied letters, since a long run of one letter is squashed to a few by the parser).
 */
export interface OutcomeQuoteFixture {
  readonly name: string;
  readonly body: string;
  readonly room: number;
  /** The words inside the quote, or null where the room leaves no quote at all. */
  readonly words: string | null;
}

export const OUTCOME_QUOTE_FIXTURES: readonly OutcomeQuoteFixture[] = [
  {
    "name": "whole",
    "body": "Hello  [b]big\nworld[/b]",
    "room": 100,
    "words": "Hello big world"
  },
  {
    "name": "cut at a word",
    "body": "alpha beta gamma",
    "room": 9,
    "words": "alpha…"
  },
  {
    "name": "hard cut, shrunk by the ellipsis",
    "body": "abcdefghijklmnop",
    "room": 6,
    "words": "abcde…"
  },
  {
    "name": "noparse wrap",
    "body": "[noparse]see [b] now[/noparse]",
    "room": 40,
    "words": "[noparse]see [b] now[/noparse]"
  },
  {
    "name": "a [/noparse] escape",
    "body": "a [/noparse] b",
    "room": 60,
    "words": "[noparse]a [/noparse[/noparse][noparse]] b[/noparse]"
  },
  {
    "name": "astral characters",
    "body": "😀😁😂 😃😄😅",
    "room": 5,
    "words": "😀😁😂…"
  },
  {
    "name": "leading quote skipped",
    "body": "[quote={Q}]first words[/quote] my reply",
    "room": 100,
    "words": "my reply"
  },
  {
    "name": "leading quote skipped only where the rest is a verbatim run: a code block's [/quote] ends the quote early",
    "body": "[quote={Q}]a [code][/quote] x[/code]",
    "room": 100,
    "words": "[noparse]a [/quote] x[/noparse]"
  },
  {
    "name": "no room",
    "body": "some words",
    "room": 1,
    "words": null
  },
  {
    "name": "280 code points whole, 281 cut: exactly 280",
    "body": "abcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefgh",
    "room": 1000,
    "words": "abcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefgh"
  },
  {
    "name": "280 code points whole, 281 cut: 281 is cut",
    "body": "abcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghi",
    "room": 1000,
    "words": "abcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefghabcdefgh…"
  },
  {
    "name": "a mention shown as text is covered",
    "body": "[noparse]ask @[1](0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0) now[/noparse]",
    "room": 120,
    "words": "[noparse]ask @[1](0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0) now[/noparse]"
  },
  {
    "name": "an address before the @ is no mention, and is not covered",
    "body": "me@[1](0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0) now",
    "room": 120,
    "words": "me@[1](0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0) now"
  },
  {
    "name": "a block spoiler keeps its words and its title",
    "body": "Look: [spoiler=Plot]The butler did it.[/spoiler] ok",
    "room": 200,
    "words": "Look: [spoiler=Plot]The butler did it.[/spoiler] ok"
  },
  {
    "name": "an inline spoiler keeps its words",
    "body": "It was [ispoiler]the butler[/ispoiler] again",
    "room": 200,
    "words": "It was [ispoiler]the butler[/ispoiler] again"
  },
  {
    "name": "a spoiler with no title keeps none",
    "body": "[spoiler]a b[/spoiler]",
    "room": 200,
    "words": "[spoiler]a b[/spoiler]"
  },
  {
    "name": "a cut inside a spoiler closes it",
    "body": "Look: [spoiler=Plot]The butler did it.[/spoiler] ok",
    "room": 41,
    "words": "Look: [spoiler=Plot]The butler…[/spoiler]"
  },
  {
    "name": "the spoiler's tags count toward the room",
    "body": "Look: [spoiler=Plot]The butler did it.[/spoiler] ok",
    "room": 40,
    "words": "Look: [spoiler=Plot]The…[/spoiler]"
  },
  {
    "name": "a cut inside an inline spoiler closes it",
    "body": "x [ispoiler]one two three[/ispoiler]",
    "room": 32,
    "words": "x [ispoiler]one two…[/ispoiler]"
  },
  {
    "name": "where no hidden word fits, the title is words",
    "body": "Look: [spoiler=Plot]The butler did it.[/spoiler] ok",
    "room": 20,
    "words": "Look: Plot…"
  },
  {
    "name": "a spoiler after the cut is not written",
    "body": "one two three four [spoiler=T]five[/spoiler]",
    "room": 10,
    "words": "one two…"
  },
  {
    "name": "a spoiler that shows no words is not written",
    "body": "a [ispoiler] [/ispoiler] b [spoiler=T][/spoiler] c",
    "room": 200,
    "words": "a b T c"
  },
  {
    "name": "spoilers in spoilers",
    "body": "[spoiler=Out]a [spoiler=In]b c[/spoiler] d [ispoiler]e[/ispoiler][/spoiler] f",
    "room": 200,
    "words": "[spoiler=Out]a [spoiler=In]b c[/spoiler] d [ispoiler]e[/ispoiler][/spoiler] f"
  },
  {
    "name": "a tag as typed inside a spoiler and one outside",
    "body": "[noparse][b][/noparse] [ispoiler][noparse][i][/noparse] x[/ispoiler]",
    "room": 200,
    "words": "[noparse][b] [/noparse][ispoiler][noparse][i] x[/noparse][/ispoiler]"
  },
  {
    "name": "a spoiler after a leading quote",
    "body": "[quote={Q}]first words[/quote] so [spoiler=T]hid[/spoiler]",
    "room": 200,
    "words": "so [spoiler=T]hid[/spoiler]"
  },
  {
    "name": "a leading quote whose own spoiler cannot be laid on its words is dropped",
    "body": "[quote={Q}]e[ispoiler]\u0301x[/ispoiler][/quote] so [ispoiler]hid[/ispoiler]",
    "room": 200,
    "words": "so [ispoiler]hid[/ispoiler]"
  },
  {
    "name": "a spoiler after a leading quote whose closer is in code: the whole post, its spoiler kept",
    "body": "[quote={Q}]a [code][/quote] x[/code] [ispoiler]hid[/ispoiler]",
    "room": 200,
    "words": "[noparse]a [/quote] x [/noparse][ispoiler]hid[/ispoiler]"
  },
  {
    "name": "a cut among covered words with no spoiler gives up what the room lacks at once",
    "body": "[noparse]one two three four [b] five[/noparse]",
    "room": 26,
    "words": "one two…"
  },
  {
    "name": "a spoiler written in code is words",
    "body": "[code][spoiler=T]x[/spoiler][/code] y",
    "room": 200,
    "words": "[noparse][spoiler=T]x[/spoiler] y[/noparse]"
  },
  {
    "name": "a spoiler never closed ends with the post",
    "body": "a [spoiler=T]b [b]c",
    "room": 200,
    "words": "a [spoiler=T]b c[/spoiler]"
  },
  {
    "name": "a title of dots the post opens with",
    "body": "[spoiler=...]a b[/spoiler]",
    "room": 200,
    "words": "[spoiler=…]a b[/spoiler]"
  },
  {
    "name": "a post that ends on dots inside a spoiler",
    "body": "a [ispoiler]b ...[/ispoiler]",
    "room": 200,
    "words": "a [ispoiler]b[/ispoiler]"
  },
  {
    "name": "a title in double quotes keeps them",
    "body": "a [spoiler=\"\"Rosebud\"\"]sled[/spoiler] [spoiler= \"It\"]x[/spoiler] [spoiler=\"]y[/spoiler]",
    "room": 200,
    "words": "a [spoiler=\"\"Rosebud\"\"]sled[/spoiler] [spoiler=\"\"It\"\"]x[/spoiler] [spoiler=\"]y[/spoiler]"
  },
  {
    "name": "a long run of one character with a spoiler's edge in it",
    "body": "hello Wow!!!!![ispoiler]!!!!! no[/ispoiler]",
    "room": 200,
    "words": "hello Wow!!!!![ispoiler]!!! no[/ispoiler]"
  },
  {
    "name": "a long run across spoilers, one of them nothing but the run",
    "body": "a zzzzzz[ispoiler]zz[/ispoiler]z[ispoiler]zzz[/ispoiler]zz b",
    "room": 200,
    "words": "a zzzzzz[ispoiler]zz[/ispoiler] b"
  },
  {
    "name": "dots at a post's end with a spoiler's edge in them",
    "body": "hello [ispoiler]wait..[/ispoiler].",
    "room": 200,
    "words": "hello [ispoiler]wait[/ispoiler]"
  },
  {
    "name": "dots at a post's start with a spoiler's edge in them",
    "body": "..[ispoiler].. hi[/ispoiler] all",
    "room": 200,
    "words": "[ispoiler]hi[/ispoiler] all"
  },
  {
    "name": "dots at a post's start and end, all of them hidden",
    "body": "[ispoiler]..[/ispoiler]. hi ..[ispoiler]..[/ispoiler]",
    "room": 200,
    "words": "hi"
  },
  {
    "name": "a letter and its accent with a spoiler's edge between them: no quote",
    "body": "e[ispoiler]\u0301x[/ispoiler]",
    "room": 200,
    "words": null
  },
  {
    "name": "a spoiler nested to the parser's cap",
    "body": "[spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s]x[/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler]",
    "room": 2000,
    "words": "[spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s][spoiler=s]s x[/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler][/spoiler]"
  }
];
