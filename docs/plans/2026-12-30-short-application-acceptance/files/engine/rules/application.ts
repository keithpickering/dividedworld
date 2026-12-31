/**
 * The application form: its shape, the placement it makes and what is wrong with a form
 * (docs/plans/2026-12-30-short-application-plan.md, Task 2). A stub: the build replaces it.
 */
export interface Option {
  readonly label: string;
  /** Points by class key. */
  readonly weights: Readonly<Record<string, number>>;
}

export type Question =
  | { readonly kind: 'email' | 'name' | 'pronouns' | 'waiver'; readonly key: string; readonly label: string; readonly hint?: string }
  | { readonly kind: 'choice'; readonly key: string; readonly label: string; readonly options: readonly Option[] };

export interface Section {
  readonly title: string;
  readonly questions: readonly Question[];
}

export interface ApplicationForm {
  readonly title: string;
  readonly subtitle: string;
  readonly sections: readonly Section[];
  readonly placement: {
    /** The title of the section whose choice questions place a class. */
    readonly section: string;
    readonly lines: readonly string[];
    readonly splitRoom?: { readonly between: readonly [string, string]; readonly goesTo: string };
  };
}

/** `answers` holds the chosen option's index by question key. */
export function place(form: ApplicationForm, classOrder: readonly string[], answers: Readonly<Record<string, number>>): string | null {
  throw new Error('not built');
}

export function applicationProblems(form: ApplicationForm, classes: readonly string[]): string[] {
  throw new Error('not built');
}
