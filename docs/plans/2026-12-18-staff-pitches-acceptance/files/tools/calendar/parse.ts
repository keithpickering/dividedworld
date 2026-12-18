/**
 * STUB (acceptance pack, staff pitches): the calendar extraction's parsers, doing nothing yet. The build replaces this file.
 */
export interface Fact { day: string; year: number; kind: string; names: string[]; text: string; source: string }
export function cleanWikitext(_text: string): string { return ''; }
export function yearFacts(_wikitext: string, _year: number): Fact[] { return []; }
export function wikidataFacts(_json: unknown, _kind: 'business' | 'birthday'): Fact[] { return []; }
export function firstReleases(_facts: Fact[]): Fact[] { return []; }
export function longestSharedRun(_a: string, _b: string): number { return 0; }
