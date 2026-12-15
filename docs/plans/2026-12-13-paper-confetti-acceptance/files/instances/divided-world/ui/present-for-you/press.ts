/** Stub for the acceptance tests (Task 4): the build replaces this file. */
export const BOX_NAME = 'A present';
export const ASK: {
  readonly title: 'OPEN IT?';
  readonly words: 'Whatever is inside lands on this post or goes to you, and everyone can see what it was.';
  readonly yes: 'Open it';
  readonly no: 'Not yet';
} = {
  title: 'OPEN IT?',
  words: 'Whatever is inside lands on this post or goes to you, and everyone can see what it was.',
  yes: 'Open it',
  no: 'Not yet',
};
export const DENY_MS = 450;
export function onlyWords(_author: string): string {
  throw new Error('not built');
}
export type Press = 'ask' | 'deny' | 'none';
export function pressOf(_state: { readonly live: boolean; readonly acts: boolean; readonly busy: boolean }): Press {
  throw new Error('not built');
}
