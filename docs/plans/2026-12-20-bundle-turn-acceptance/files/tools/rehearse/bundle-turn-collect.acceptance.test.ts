// The rehearsal pairs each part of a meeting with its call by the schema the call asked (docs/plans/2026-12-20-bundle-turn-plan.md, Task 3): the bundle turn's ask is no longer one a call's last message
// can be told by, and a turn the meeting skipped has no call to find.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MEETING_PARTS, partAsk, partSchema, successorSchema } from "../../engine/system/meeting.ts";
import { meetingParts } from "./collect.ts";

type KeptCall = Parameters<typeof meetingParts>[1][number];
type Turn = "moves" | "bundle" | "successor" | "staff" | "self";

const schemaOf = (turn: Turn): Record<string, unknown> => (turn === "successor" ? successorSchema() : partSchema(turn));
/** A kept call for a turn: the schema it asked, a last message that tells nothing of the turn unless `ask` is given, and the system prompt and answer named for the turn. */
const call = (turn: Turn, at: number, over: Partial<KeptCall> & { ask?: string } = {}): KeptCall => {
  const { ask, ...rest } = over;
  return {
    at, duty: "meeting", staff: null, key: `${turn}${at}`, replayed: false, trims: [], cost: 0,
    request: { system: `SYS-${turn}`, messages: [{ role: "user", content: "earlier" }, { role: "user", content: ask ?? "The last message, which says nothing of the turn." }], schema: schemaOf(turn), meeting: 1 } as unknown as KeptCall["request"],
    value: { answered: turn },
    ...rest,
  };
};
const record = (...turns: readonly (readonly [string, string] | readonly [string, string, string])[]) => ({ parts: turns.map(([part, outcome, error]) => ({ part, outcome, ...(error ? { error } : {}) })) });

test("a part takes the call whose schema asked for it, whatever its last message says, and the calls may come in any order", () => {
  const calls = [call("self", 4000), call("moves", 1000), call("staff", 3000), call("bundle", 2000)];
  const parts = meetingParts(record(["moves", "ok"], ["bundle", "ok"], ["staff", "ok"], ["self", "ok"]), calls);
  assert.deepEqual(parts.map((p) => p.sent?.system), ["SYS-moves", "SYS-bundle", "SYS-staff", "SYS-self"]);
  assert.deepEqual(parts.map((p) => p.answer), [{ answered: "moves" }, { answered: "bundle" }, { answered: "staff" }, { answered: "self" }]);
  assert.deepEqual(parts.map((p) => p.replayed), [false, false, false, false]);
});

test("[holds] a part takes its call where the last message is also its ask", () => {
  const asks = Object.fromEntries(MEETING_PARTS.map((p) => [p.key, partAsk(p.key, { successor: true })]));
  const calls = [call("self", 4000, { ask: asks["self"]! }), call("moves", 1000, { ask: asks["moves"]! }), call("staff", 3000, { ask: asks["staff"]! }), call("bundle", 2000, { ask: asks["bundle"]! })];
  const parts = meetingParts(record(["moves", "ok"], ["bundle", "ok"], ["staff", "ok"], ["self", "ok"]), calls);
  assert.deepEqual(parts.map((p) => p.sent?.system), ["SYS-moves", "SYS-bundle", "SYS-staff", "SYS-self"]);
});

test("the last message's text plays no part: a call whose last message is another part's ask pairs by its schema", () => {
  const staffAsk = MEETING_PARTS.find((p) => p.key === "staff")!.ask;
  const bundle = call("bundle", 2000, { ask: staffAsk });
  const staff = call("staff", 3000, { ask: staffAsk });
  const parts = meetingParts(record(["bundle", "ok"], ["staff", "ok"]), [staff, bundle]);
  assert.equal(parts[0]!.sent?.system, "SYS-bundle");
  assert.equal(parts[1]!.sent?.system, "SYS-staff");
});

test("a turn for the successor alone takes the call whose schema holds the successor alone", () => {
  const parts = meetingParts(record(["moves", "ok"], ["successor", "ok"], ["staff", "ok"], ["self", "ok"]), [call("moves", 1000), call("successor", 2000), call("staff", 3000), call("self", 4000)]);
  assert.deepEqual(parts.map((p) => [p.part, p.sent?.system]), [["moves", "SYS-moves"], ["successor", "SYS-successor"], ["staff", "SYS-staff"], ["self", "SYS-self"]]);
  assert.deepEqual(parts[1]!.answer, { answered: "successor" });
});

test("a bundle turn does not take a call that asked for the successor alone, nor the successor part a call that asked for the bundle", () => {
  const onlyBundlePart = meetingParts(record(["bundle", "ok"]), [call("successor", 2000)]);
  assert.equal(onlyBundlePart[0]!.sent, null);
  assert.equal(onlyBundlePart[0]!.answer, null);
  const onlySuccessorPart = meetingParts(record(["successor", "ok"]), [call("bundle", 2000)]);
  assert.equal(onlySuccessorPart[0]!.sent, null);
  assert.equal(onlySuccessorPart[0]!.replayed, null);
});

test("each part takes the first call not yet taken that asked its schema", () => {
  const first = call("staff", 3000, { value: { answered: "first" } });
  const second = call("staff", 3500, { value: { answered: "second" } });
  const parts = meetingParts(record(["staff", "ok"], ["staff", "ok"]), [first, second]);
  assert.deepEqual(parts.map((p) => p.answer), [{ answered: "first" }, { answered: "second" }]);
  const lone = meetingParts(record(["staff", "ok"], ["staff", "failed", "NO-CALL"]), [first]);
  assert.deepEqual(lone[0]!.answer, { answered: "first" });
  assert.equal(lone[1]!.sent, null, "a call is taken once");
});

test("a skipped part takes no call, and shows no error", () => {
  const calls = [call("moves", 1000), call("staff", 3000), call("self", 4000)];
  const parts = meetingParts({ parts: [{ part: "moves", outcome: "ok" }, { part: "bundle", outcome: "skipped", left: 1 }, { part: "staff", outcome: "ok" }, { part: "self", outcome: "ok" }] }, calls);
  assert.deepEqual(parts.map((p) => [p.part, p.outcome]), [["moves", "ok"], ["bundle", "skipped"], ["staff", "ok"], ["self", "ok"]]);
  assert.equal(parts[1]!.sent, null);
  assert.equal(parts[1]!.answer, null);
  assert.equal(parts[1]!.replayed, null);
  assert.equal(parts[1]!.error, null);
  assert.deepEqual(parts.map((p) => p.sent?.system ?? null), ["SYS-moves", null, "SYS-staff", "SYS-self"]);
});

test("a skipped part takes no call even where a call that asked its schema exists", () => {
  const bundle = call("bundle", 2000);
  const parts = meetingParts({ parts: [{ part: "bundle", outcome: "skipped", left: 1 }] }, [bundle]);
  assert.equal(parts[0]!.sent, null);
  assert.equal(parts[0]!.replayed, null);
  const next = meetingParts({ parts: [{ part: "bundle", outcome: "skipped", left: 0 }, { part: "bundle", outcome: "ok" }] }, [bundle]);
  assert.equal(next[0]!.sent, null);
  assert.equal(next[1]!.sent?.system, "SYS-bundle", "the call is left for the part that was asked");
});

test("[holds] a part whose name is none of the turns takes no call, and keeps the record's error", () => {
  const calls = [call("moves", 1000)];
  const parts = meetingParts({ parts: [{ part: "mystery", outcome: "failed", error: "THE-RECORDS-ERROR" }, { part: "elsewhere", outcome: "ok" }] }, calls);
  assert.deepEqual(parts.map((p) => [p.part, p.outcome, p.error]), [["mystery", "failed", "THE-RECORDS-ERROR"], ["elsewhere", "ok", null]]);
  for (const p of parts) assert.deepEqual([p.sent, p.answer, p.replayed], [null, null, null]);
});

test("[holds] a part with no kept call shows its own error and the others keep theirs", () => {
  const parts = meetingParts(record(["moves", "failed", "TRANSPORT-BOOM"], ["staff", "ok"]), [call("staff", 2000, { replayed: true, ask: MEETING_PARTS.find((p) => p.key === "staff")!.ask })]);
  assert.equal(parts[0]!.error, "TRANSPORT-BOOM");
  assert.equal(parts[0]!.sent, null);
  assert.equal(parts[1]!.sent?.system, "SYS-staff");
  assert.equal(parts[1]!.replayed, true);
});

test("[holds] a record with no parts gives one unknown entry per kept call, as it did", () => {
  const a = call("moves", 1000);
  const b = call("staff", 2000, { error: { message: "NOPE", predicate: "p" }, value: undefined });
  for (const rec of [null, {}, { parts: [] }]) {
    const parts = meetingParts(rec, [a, b]);
    assert.deepEqual(parts.map((p) => [p.part, p.outcome]), [["unknown", "unknown"], ["unknown", "unknown"]]);
    assert.equal(parts[0]!.error, null);
    assert.equal(parts[1]!.error, "NOPE");
    assert.equal(parts[0]!.sent?.system, "SYS-moves");
  }
});
