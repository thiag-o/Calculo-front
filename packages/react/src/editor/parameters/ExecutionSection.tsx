import { useDraftEditor } from '../draft';
import { CommitTextField, PathSelect, problemsAt } from '../properties';
import { ERROR_LIMIT_PATH, PRE_VALIDATION_ALERT_PATH, TRACE_LEVEL_PATH } from './parameterProblems';
import {
  ERROR_LIMIT_NOTE,
  PERCENT_RULE_MESSAGE,
  PRE_VALIDATION_ALERT_NOTE,
  TRACE_LEVEL_NOTES,
  TRACE_LEVEL_OPTIONS,
  formatPercent,
  readPercent,
  type TraceLevel,
} from './parameterRules';
import './parameters.css';

const validatePercent = (text: string) => (readPercent(text) === null ? PERCENT_RULE_MESSAGE : null);

type Definition = ReturnType<typeof useDraftEditor>['definition'];
type RunSettings = Pick<Definition['settings'], 'error_limit_percent' | 'trace_level' | 'pre_validation_alert_percent'>;

/**
 * The Execução section of the workflow panel (E6-17, E7-23): the error limit and the alert of empty fields of the
 * pre-validation, each a percent typed in the Brazilian pattern (`2,5`), and the trace level (Mínimo, Padrão or Completo),
 * each with a line that says what it does.
 */
export function ExecutionSection() {
  const { definition, problems, change } = useDraftEditor();
  // The definition is complete (`completeDefinition`): the settings an older draft lacked are at the contract's defaults.
  const { settings } = definition;

  // A workflow função does not run by itself (E12-24): there is no limit of errors nor pre-validation of a batch.
  if (definition.kind === 'function') return null;

  function set(changed: Partial<RunSettings>, mergeKey?: string) {
    change((current) => ({ ...current, settings: { ...current.settings, ...changed } }), mergeKey ? { mergeKey } : undefined);
  }

  return (
    <fieldset className="fc-properties-group">
      <legend className="fc-properties-group-title">Execução</legend>
      <CommitTextField
        label="Limite de erro (%)"
        value={formatPercent(settings.error_limit_percent)}
        maxLength={6}
        tooltip={ERROR_LIMIT_NOTE}
        className="fc-parameters-mono"
        path={ERROR_LIMIT_PATH}
        problems={problemsAt(problems, ERROR_LIMIT_PATH)}
        validate={validatePercent}
        onCommit={(text) => set({ error_limit_percent: readPercent(text)! }, ERROR_LIMIT_PATH)}
      />
      <CommitTextField
        label="Alerta de campos vazios (%)"
        value={formatPercent(settings.pre_validation_alert_percent)}
        maxLength={6}
        tooltip={PRE_VALIDATION_ALERT_NOTE}
        className="fc-parameters-mono"
        path={PRE_VALIDATION_ALERT_PATH}
        problems={problemsAt(problems, PRE_VALIDATION_ALERT_PATH)}
        validate={validatePercent}
        onCommit={(text) => set({ pre_validation_alert_percent: readPercent(text)! }, PRE_VALIDATION_ALERT_PATH)}
      />
      <PathSelect
        label="Nível do trace"
        value={settings.trace_level}
        options={TRACE_LEVEL_OPTIONS}
        tooltip={TRACE_LEVEL_NOTES[settings.trace_level]}
        path={TRACE_LEVEL_PATH}
        problems={problemsAt(problems, TRACE_LEVEL_PATH)}
        onChange={(level) => set({ trace_level: level as TraceLevel })}
      />
    </fieldset>
  );
}
