/** A fake database whose posts each show a picture, and whose pictures are each described: a core test reads what of that reached its model's prompt. */
import type { Db } from './rpc.ts';

const picture = (fn: string): string => `[img]https://x.example/${fn}.png[/img]`;
/** What a prompt holds where the picture in `fn`'s answer was described to it. */
export const toldOf = (fn: string): string => `describes it: seen by ${fn}.png`;

/** Every post's words an answer holds, each given a picture named for the function that answered. */
function pictured(value: unknown, fn: string, key = ''): unknown {
  if (typeof value === 'string') return key === 'body' || key === 'text' || key === 'posts' ? `${value} ${picture(fn)}` : value;
  if (Array.isArray(value)) return value.map((v) => pictured(v, fn, key));
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, pictured(v, fn, k)]));
  return value;
}

/** One day whose item quotes a post, as `staff_diary` answers. */
const DAY = {
  slot: '2026-10-01T06:00:00.000Z', stance: 'shrug', about: null, reason: 'It was a day.', feeling: null,
  items: [{ line: 'A post.', act: { kind: 'post', character: '99999999-9999-4999-8999-999999999999', name: 'Ann', staff: false, thread: null, title: null, seq: 1, at: '2026-10-01T05:00:00.000Z', text: 'mine' } }],
};

export function withPictures(db: Db): Db {
  return {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      if (fn === 'picture_words') return (args['addresses'] as string[]).map((address) => ({ address, description: `seen by ${address.split('/').at(-1)}`, motion: '', words: '' })) as T;
      const answer = await db.rpc<T>(fn, args);
      return pictured(fn === 'staff_diary' ? [DAY] : answer, fn) as T;
    },
  };
}
