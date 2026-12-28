/**
 * The takes of segments 19 to 24 open on the thread that holds the posts they film: a module names its thread by its place in the snapshot
 * (`stage.view`, `thread:<n>`), and nothing else ties that number to the post ids beside it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const world = JSON.parse(readFileSync(new URL('../../instances/divided-world/ui/deck/world.json', import.meta.url), 'utf8')) as { threads: { pages: { acts: { id: string }[] }[] }[] };
const threadOf = (post: string) => world.threads.findIndex((t) => t.pages.some((p) => p.acts.some((a) => a.id === post)));

for (const id of ['19-you-were-saying', '20-heads-will-roll', '21-jimmy-wails', '22-graffiti', '23-its-curtains', '24-stick-around']) {
  test(`${id}: it opens on the thread that holds its posts`, async () => {
    const mod = await import(new URL(`./segments/${id}.mjs`, import.meta.url).href) as { stage: { view: string }; posts: string[] };
    assert.ok(mod.posts.length > 0, 'it films a post');
    for (const post of mod.posts) assert.equal(mod.stage.view, `thread:${threadOf(post)}`, `the post ${post}`);
  });
}
