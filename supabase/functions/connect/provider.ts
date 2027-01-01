/** The adapters' one interface (docs/plans/2027-01-01-connected-accounts-plan.md, Task 3). */
export interface Provider {
  /** `input` is handleOf's answer, or null. `data` is kept for `finish`; `state` is what the provider sends back. */
  begin(o: { input: string | null; signal?: AbortSignal }): Promise<
    { url: string; state: string; data: unknown } | { refused: 'notFound' | 'noAnswer' }>;
  finish(o: { params: Readonly<Record<string, string>>; data: unknown; signal?: AbortSignal }): Promise<
    { subject: string } | { refused: 'canceled' | 'failed' | 'noAnswer' }>;
}
