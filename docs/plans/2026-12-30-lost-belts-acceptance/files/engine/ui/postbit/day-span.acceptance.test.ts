/**
 * A lost belt looks lost (docs/plans/2026-12-30-lost-belts-plan.md, Task 2, the table of `daySpan`).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { daySpan } from './dates.ts';

/* The reader's zone, fixed so a date at noon UTC is that day. */
process.env['TZ'] = 'UTC';

const noon = (day: string) => `${day}T12:00:00Z`;
const later = (day: string) => `${day}T14:00:00Z`;
const reading = (month: string) => Date.parse(`${month}-15T12:00:00Z`);

describe('daySpan', () => {
  const table: readonly (readonly [string, string, string, string, string])[] = [
    ['two days of this year', noon('2026-10-18'), noon('2026-10-24'), '2026-12', 'Oct 18 – Oct 24'],
    ['one day of this year, said once', noon('2026-10-18'), later('2026-10-18'), '2026-12', 'Oct 18'],
    ['one day of another year', noon('2026-10-18'), later('2026-10-18'), '2027-02', 'Oct 18, 2026'],
    ['two days of another year, the year said once', noon('2026-10-18'), noon('2026-10-24'), '2027-02', 'Oct 18 – Oct 24, 2026'],
    ['from last year into this one', noon('2026-12-28'), noon('2027-01-03'), '2027-02', 'Dec 28, 2026 – Jan 3'],
    ['two years, neither this one', noon('2026-12-28'), noon('2027-01-03'), '2028-02', 'Dec 28, 2026 – Jan 3, 2027'],
    ['the same date a year apart, read in the second', noon('2026-10-18'), noon('2027-10-18'), '2027-12', 'Oct 18, 2026 – Oct 18'],
  ];
  for (const [what, from, to, now, want] of table) {
    it(what, () => {
      assert.equal(daySpan(from, to, reading(now)), want);
    });
  }

  it('says the days of the reader\'s own zone', () => {
    process.env['TZ'] = 'America/New_York';
    try {
      assert.equal(daySpan('2026-10-18T02:00:00Z', noon('2026-10-18'), reading('2026-12')), 'Oct 17 – Oct 18');
    } finally {
      process.env['TZ'] = 'UTC';
    }
  });

  it('is empty when the first time cannot be read', () => {
    assert.equal(daySpan('no time', noon('2026-10-24'), reading('2026-12')), '');
  });

  it('is empty when the second time cannot be read', () => {
    assert.equal(daySpan(noon('2026-10-18'), 'no time', reading('2026-12')), '');
  });
});
