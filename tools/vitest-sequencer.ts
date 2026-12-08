/**
 * How `vitest run --shard i/n` deals the test files out (vitest.config.ts, `sequence.sequencer`; the `ui` job of
 * .github/workflows/build.yml, issue #1441).
 *
 * Vitest's own BaseSequencer hashes only a file's path, so the eight projects that run web/a11y.test.tsx (the story
 * sweep, the longest file by far) all hash alike and land in one shard, and the other shards get none of it. This one
 * sorts the files by project name and path, a key that is the same on every machine and in every shard's job, and
 * deals them round-robin: file number k of the sorted list goes to shard k mod n. The sweep's projects have
 * consecutive names and one file each, so its parts sort next to each other and spread across the shards, and a file
 * added later falls into the list in sorted order and lands in exactly one shard with nothing edited.
 * tools/test-vitest-shards.mjs holds both.
 */
import { BaseSequencer } from 'vitest/node';
import type { TestSpecification } from 'vitest/node';

const key = (spec: TestSpecification) => `${spec.project.name}\0${spec.moduleId}`;

export default class RoundRobinSequencer extends BaseSequencer {
  async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard!;
    return [...files]
      .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
      .filter((_, k) => k % count === index - 1);
  }
}
