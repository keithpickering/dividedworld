/**
 * The application form: its shape, the placement it makes and what is wrong with a form
 * (docs/plans/2026-12-30-short-application-design.md; plan Task 2). The engine owns the shapes and the arithmetic: which
 * questions a form can ask, how the placement section's answers place a class, and the checks an instance's form must
 * pass. The questions, weights and words are the instance's own and plug in here, so nothing in this file knows which
 * instance runs it. Pure: no vendor client, no clock, no randomness.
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

/** The questions that place a class, in the form's order; `place` and `applicationProblems` read the same ones. */
const placementChoices = (form: ApplicationForm) =>
  form.sections.filter((s) => s.title === form.placement.section).flatMap((s) => s.questions)
    .filter((q): q is Extract<Question, { kind: 'choice' }> => q.kind === 'choice');

/**
 * The class a set of answers places, or null until every choice in the placement section is answered. `answers` holds the
 * chosen option's index by question key. The most points win. A tie that holds both of `splitRoom.between` goes to
 * `splitRoom.goesTo`; any other goes to the tied given the most by the first question, then the second, and so on; one
 * that outlasts the questions goes to the first of them in `classOrder`. Only a class in `classOrder` is counted.
 */
export function place(form: ApplicationForm, classOrder: readonly string[], answers: Readonly<Record<string, number>>): string | null {
  const chosen: Option[] = [];
  for (const q of placementChoices(form)) {
    const option = q.options[answers[q.key] ?? -1];
    if (option === undefined) return null;
    chosen.push(option);
  }
  if (chosen.length === 0) return null;
  const points = (cls: string) => chosen.reduce((sum, o) => sum + (o.weights[cls] ?? 0), 0);
  const top = Math.max(...classOrder.map(points));
  let tied = classOrder.filter((c) => points(c) === top);
  const split = form.placement.splitRoom;
  if (split !== undefined && split.between.every((c) => tied.includes(c))) return split.goesTo;
  for (const option of chosen) {
    const most = Math.max(...tied.map((c) => option.weights[c] ?? 0));
    tied = tied.filter((c) => (option.weights[c] ?? 0) === most);
  }
  return tied[0] ?? null;
}

/** What is wrong with a form against the classes of the instance it is for, each problem naming its predicate. */
export function applicationProblems(form: ApplicationForm, classes: readonly string[]): string[] {
  const out: string[] = [];
  const questions = form.sections.flatMap((s) => s.questions);
  for (const kind of ['email', 'name'] as const) {
    const n = questions.filter((q) => q.kind === kind).length;
    if (n !== 1) out.push(`the form has ${n} ${kind} questions, and it needs exactly one`);
  }
  const keys = new Set<string>();
  for (const { key } of questions) {
    if (keys.has(key)) out.push(`the question key "${key}" is used more than once`);
    keys.add(key);
  }
  if (form.placement.lines.length === 0) out.push('the placement has no lines');
  if (!form.sections.some((s) => s.title === form.placement.section)) {
    return [...out, `the placement names the section "${form.placement.section}", which the form does not have`];
  }
  const choices = placementChoices(form);
  if (choices.length === 0) return [...out, `the placement section "${form.placement.section}" has no choice question`];

  const unknown = new Set<string>();
  const known = (cls: string, where: string) => {
    if (classes.includes(cls) || unknown.has(cls)) return;
    unknown.add(cls);
    out.push(`${where} the class "${cls}", which the instance does not have`);
  };
  for (const q of questions) if (q.kind === 'choice') q.options.forEach((o, i) => Object.keys(o.weights).forEach((cls) => known(cls, `the question "${q.key}" option ${i + 1} weighs`)));
  const split = form.placement.splitRoom;
  if (split !== undefined) for (const cls of [...split.between, split.goesTo]) known(cls, 'the split room names');

  /* A class is reached when some set of answers places it, found by placing every set. A question with no options has no
   * set, and two with one key cannot be answered apart, so neither form is walked. */
  const empty = choices.filter((q) => q.options.length === 0);
  if (empty.length > 0) return [...out, ...empty.map((q) => `the placement choice "${q.key}" has no options`)];
  if (new Set(choices.map((q) => q.key)).size < choices.length) return out;
  let sets: Record<string, number>[] = [{}];
  for (const q of choices) sets = sets.flatMap((a) => q.options.map((_, i) => ({ ...a, [q.key]: i })));
  const reached = new Set(sets.map((answers) => place(form, classes, answers)));
  for (const cls of classes) if (!reached.has(cls)) out.push(`no set of answers places the class "${cls}"`);
  return out;
}
