// STUB (acceptance pack, outbox kick, Task 2): answers 500 and runs nothing, so the acceptance test fails on what it asserts and not
// on a missing module. The build replaces this file with the real handler.
export async function handle(_request: Request, _deps: unknown): Promise<Response> {
  return new Response(JSON.stringify({ error: 'not built' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
}
