/**
 * The fighter application's form and its scorer (docs/plans/2026-12-05-fighter-application-design.md, sections 3 and 3.1, and the
 * amendment of 2026-12-08; plan Task 1). The engine owns the shapes and the arithmetic: which questions a form can ask, how the
 * placement section's answers place a class, and the checks an instance's form must pass. The questions, weights and words are the
 * instance's own and plug in here, so nothing in this file knows which instance runs it. Pure: no vendor client, no clock, no
 * randomness.
 */

/** A `checks` option: its words, and, when checking it starts the board on a theme, that theme's key (the amendment of 2026-12-08). */
export type CheckOption = string | { readonly text: string; readonly theme?: string };

export type Question =
  | { readonly kind: 'email'; readonly key: string; readonly text: string; readonly hint?: string }
  | { readonly kind: 'name'; readonly key: string; readonly text: string; readonly hint?: string }
  | { readonly kind: 'pronouns'; readonly key: string; readonly text: string }
  | { readonly kind: 'profileField'; readonly key: string; readonly field: string; readonly text: string; readonly hint?: string }
  | { readonly kind: 'checks'; readonly key: string; readonly text: string; readonly options: readonly CheckOption[]; readonly other?: string }
  | { readonly kind: 'scale'; readonly key: string; readonly text: string; readonly low: string; readonly high: string } // 0 to 5
  | { readonly kind: 'choice'; readonly key: string; readonly text: string; readonly options: readonly { readonly text: string; readonly weights: Readonly<Record<string, number>> }[] }
  | { readonly kind: 'waiver'; readonly key: string; readonly text: string };

export interface ApplicationForm {
  /** The sheet's banner. */
  readonly title: string;
  readonly subtitle: string;
  readonly sections: readonly { readonly title: string; readonly questions: readonly Question[] }[];
  readonly placement: {
    /** The title of the section whose choices place (it holds the summary row). */
    readonly section: string;
    /** The analysis's made-up steps, the last its "complete" line. */
    readonly lines: readonly string[];
    /** Points the 0 to 5 scales give each class; they count only when the questions tie. */
    readonly tiePoints: (scales: Readonly<Record<string, number>>) => Readonly<Record<string, number>>;
    /** A tie among the tied that holds both of `between` goes to `goesTo`. */
    readonly splitRoom?: { readonly between: readonly [string, string]; readonly goesTo: string };
    readonly dialog: {
      readonly title: string;
      readonly sentence: (className: string) => string;
      readonly keep: (className: string) => string;
      readonly choose: (className: string) => string;
      readonly turnLater: string;
    };
  };
  /** The glass's line above the sheet. */
  readonly lede: string;
}

/** The pattern a theme key holds to; `set_preferences` uses the same one. */
export const THEME_KEY = /^[a-z][a-z0-9-]{0,39}$/;

/** The scale answers run 0 to 5. */
const SCALE_MAX = 5;

const placementChoices = (form: ApplicationForm) =>
  form.sections.filter((s) => s.title === form.placement.section).flatMap((s) => s.questions)
    .filter((q): q is Extract<Question, { kind: 'choice' }> => q.kind === 'choice');

/**
 * The class a set of answers places, or null until every choice in the placement section is answered. `answers` is the chosen
 * option's index by question key. Points are the chosen options' weights summed; a tie that holds both of `splitRoom.between` goes
 * to `splitRoom.goesTo`; any other tie goes to the tied class with the most `tiePoints(scales)`; a tie left falls to `classOrder`.
 */
export function place(form: ApplicationForm, classOrder: readonly string[], answers: Readonly<Record<string, number>>, scales: Readonly<Record<string, number>>): string | null {
  const points = new Map<string, number>(classOrder.map((c) => [c, 0]));
  for (const q of placementChoices(form)) {
    const option = q.options[answers[q.key] ?? -1];
    if (option === undefined) return null;
    for (const [cls, n] of Object.entries(option.weights)) points.set(cls, (points.get(cls) ?? 0) + n);
  }
  const top = Math.max(...points.values());
  let tied = classOrder.filter((c) => points.get(c) === top);
  if (tied.length === 0) return null;
  if (tied.length > 1) {
    const split = form.placement.splitRoom;
    if (split !== undefined && tied.includes(split.between[0]) && tied.includes(split.between[1])) return split.goesTo;
    const extra = form.placement.tiePoints(scales);
    const best = Math.max(...tied.map((c) => extra[c] ?? 0));
    tied = tied.filter((c) => (extra[c] ?? 0) === best);
  }
  return tied[0] ?? null;
}

/** The theme a form's checked boxes start the board on: the first checked option, in option order across the form, that names one; else null. `checked` is the checked option indexes by question key. */
export function formTheme(form: ApplicationForm, checked: Readonly<Record<string, readonly number[]>>): string | null {
  for (const section of form.sections) {
    for (const q of section.questions) {
      if (q.kind !== 'checks') continue;
      const on = new Set(checked[q.key] ?? []);
      for (let i = 0; i < q.options.length; i++) {
        const option = q.options[i]!;
        if (on.has(i) && typeof option !== 'string' && option.theme !== undefined) return option.theme;
      }
    }
  }
  return null;
}

/** What is wrong with a form against the instance it is for, each problem naming its predicate. `profileFields` are the keys the instance declares. */
export function applicationProblems(form: ApplicationForm, classes: readonly string[], profileFields: readonly string[]): string[] {
  const out: string[] = [];
  const known = new Set(classes);
  const questions = form.sections.flatMap((s) => s.questions);
  for (const kind of ['email', 'name'] as const) {
    const n = questions.filter((q) => q.kind === kind).length;
    if (n !== 1) out.push(`the form has ${n} ${kind} questions, and it needs exactly one`);
  }
  const keys = new Set<string>();
  for (const q of questions) {
    if (keys.has(q.key)) out.push(`the question key "${q.key}" is used more than once${q.kind === 'scale' ? ' (a scale\'s key is the tie points\' input)' : ''}`);
    keys.add(q.key);
    if (q.kind === 'profileField' && !profileFields.includes(q.field)) out.push(`the question "${q.key}" asks for the profile field "${q.field}", which the instance does not declare`);
    if (q.kind === 'checks') {
      q.options.forEach((o) => {
        if (typeof o !== 'string' && o.theme !== undefined && !THEME_KEY.test(o.theme)) out.push(`the question "${q.key}" has an option naming the theme key "${o.theme}", which is not a theme key (${THEME_KEY.source})`);
      });
    }
  }
  const section = form.sections.find((s) => s.title === form.placement.section);
  if (section === undefined) {
    out.push(`the placement names the section "${form.placement.section}", which the form does not have`);
    return out;
  }
  const choices = placementChoices(form);
  if (choices.length === 0) {
    out.push(`the placement section "${form.placement.section}" has no choice question`);
    return out;
  }
  const lacking = new Set<string>();
  for (const q of choices) {
    q.options.forEach((o, i) => {
      for (const cls of Object.keys(o.weights)) if (!known.has(cls) && !lacking.has(cls)) { lacking.add(cls); out.push(`the question "${q.key}" option ${i + 1} weighs the class "${cls}", which the instance does not have`); }
    });
  }
  const split = form.placement.splitRoom;
  if (split !== undefined) for (const cls of [...split.between, split.goesTo]) if (!known.has(cls) && !lacking.has(cls)) { lacking.add(cls); out.push(`the split room names the class "${cls}", which the instance does not have`); }
  if (choices.some((q) => q.options.length === 0)) return [...out, 'a placement choice has no options'];
  /* Walk every answer set under every setting of the scales, collecting what is placed and what the tie points name. */
  const scaleKeys = questions.filter((q) => q.kind === 'scale').map((q) => q.key);
  const scaleSets: Record<string, number>[] = [{}];
  for (const key of scaleKeys) {
    const next: Record<string, number>[] = [];
    for (const s of scaleSets) for (let v = 0; v <= SCALE_MAX; v++) next.push({ ...s, [key]: v });
    scaleSets.length = 0;
    scaleSets.push(...next);
  }
  for (const scales of scaleSets) {
    for (const cls of Object.keys(form.placement.tiePoints(scales))) if (!known.has(cls) && !lacking.has(cls)) { lacking.add(cls); out.push(`the tie points name the class "${cls}", which the instance does not have`); }
  }
  const reached = new Set<string>();
  const answers: Record<string, number> = {};
  const walk = (i: number): void => {
    if (i === choices.length) {
      for (const scales of scaleSets) {
        const placed = place(form, classes, answers, scales);
        if (placed !== null) reached.add(placed);
      }
      return;
    }
    const q = choices[i]!;
    for (let o = 0; o < q.options.length; o++) {
      answers[q.key] = o;
      walk(i + 1);
    }
  };
  walk(0);
  for (const cls of classes) if (!reached.has(cls)) out.push(`no set of answers places the class "${cls}"`);
  return out;
}
