// STUB (acceptance pack, outbox kick, Task 4): the names exist and answer wrongly, so the acceptance tests fail on what they assert and
// not on a missing module. The build replaces this file with the real one.
export function toastsNow(_arrival: { readonly at: string; readonly queuedMs?: number | null }, _mark: string | null | undefined): boolean {
  throw new Error('not built');
}

export function announceAlertsSeen(_at: string): void {
  // not built: nobody hears
}

export function onAlertsSeen(_listener: (at: string) => void): () => void {
  return () => {};
}
