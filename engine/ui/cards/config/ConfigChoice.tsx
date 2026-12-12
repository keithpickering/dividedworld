/**
 * A choice among a few options for a card's settings, as the play form's own: the glass's Choice (glass/Choice.tsx), a plain group (main's role) of
 * native radios each drawn as a tab's face, the chosen one the current tab's, so the choice is never by color alone. The radios are the controls: the arrow
 * keys move among them and Tab leaves the group, as a browser does it. `name` stays in the props so a caller's own radios of one name are unchanged: Choice names its own. `hideLegend` keeps the legend for a reader and takes it from the eye, for a form whose
 * own label already says what the choice is.
 */
import { Choice } from '../../glass/Choice.tsx';

export interface ConfigChoiceOption<V extends string> { readonly value: V; readonly label: string }

export interface ConfigChoiceProps<V extends string> {
  /** The radios' group name; unique on the page. */
  readonly name: string;
  readonly label: string;
  readonly hideLegend?: boolean;
  readonly options: readonly ConfigChoiceOption<V>[];
  readonly value: V;
  readonly onChoose: (value: V) => void;
}

export function ConfigChoice<V extends string>({ label, hideLegend, options, value, onChoose }: ConfigChoiceProps<V>) {
  return <Choice role="group" label={label} hideLegend={hideLegend === true} options={options} value={value} onChange={(v) => onChoose(v as V)} />;
}
