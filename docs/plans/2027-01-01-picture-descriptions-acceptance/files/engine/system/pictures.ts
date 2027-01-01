/** Stub for Task 1 of docs/plans/2027-01-01-picture-descriptions-plan.md: the types, and notes that change nothing. The build replaces it. */
export interface PictureWords { readonly description: string; readonly motion: string; readonly words: string }

export function pictureNotes(body: string, _wordsFor?: (address: string) => PictureWords | null): string {
  return body;
}
