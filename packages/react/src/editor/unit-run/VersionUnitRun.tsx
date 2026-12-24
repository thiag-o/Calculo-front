import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button, EmptyState, Loading, Notice, Skeleton, Text } from '../../design-system';
import { ParameterForm, parameterErrorsFrom, type ParameterValue } from '../../executions';
import { useDefinitionSymbols, useVersionDefinition } from '../../workflows';
import type { CompleteDefinition, DraftSymbol } from '../draft';
import { useRunParameters } from '../preview';
import { CalculatorIcon } from './icons';
import { UNIT_RUN_LABEL, invalidInputs, isRecordNotFound } from './messages';
import { MultipleInputTable } from './MultipleInputTable';
import { useVersionUnitRun, type VersionUnitRunRequest } from './queries';
import { RECORD_NOT_FOUND_MESSAGE, keyFields, readRecordKey } from './recordKey';
import { RunError } from './RunError';
import { UnitRunResult, recordStatus } from './UnitRunResult';
import { ValueField } from './ValueField';
import { readForm, typedItems, typedLinear, type FieldErrors, type TypedItem, type TypedValues } from './values';
import './unit-run.css';

export interface VersionUnitRunProps {
  workflowId: string;
  /** The number of the version the run goes to. */
  version: number;
}

/**
 * "Calcular" on a version (E10-31): the same form as the draft's "Calcular", but on the frozen definition of the version, without
 * the editor: typed inputs without a batch source, the record key with one. Nothing is saved first (a version does not change),
 * and nothing is stored; the result is the trace of that run, drawn by `UnitRunResult` with the definition of the version.
 */
export function VersionUnitRun({ workflowId, version }: VersionUnitRunProps) {
  const definition = useVersionDefinition(workflowId, version);
  const symbols = useDefinitionSymbols(workflowId, ['version', version], definition.data);
  if (definition.isPending) {
    return (
      <Loading label="Carregando a definição da versão">
        <Skeleton width="60%" />
        <Skeleton width="100%" />
      </Loading>
    );
  }
  if (!definition.data) {
    return (
      <Notice
        type="error"
        title="Não foi possível carregar a versão para calcular"
        actions={
          <Button size="small" loading={definition.isFetching} onClick={() => void definition.refetch()}>
            Tentar de novo
          </Button>
        }
      >
        Tente de novo em instantes.
      </Notice>
    );
  }
  return (
    <VersionRunForm
      key={version}
      workflowId={workflowId}
      version={version}
      definition={definition.data}
      symbols={symbols}
      reloading={definition.isFetching}
      onReload={() => definition.refetch().then((result) => result.isError)}
    />
  );
}

interface VersionRunFormProps extends VersionUnitRunProps {
  definition: CompleteDefinition;
  /** The symbols of the analysis of the definition, when it answered: the types of the catalog variables in the trace. */
  symbols: readonly DraftSymbol[] | undefined;
  /** The definition of the version is being read again: what "Recarregar" does when a run says the screen is out of date. */
  reloading: boolean;
  /** Reads the definition again, for **Recarregar rascunho**: resolves with whether that read failed (the screen keeps the definition it has). */
  onReload: () => Promise<boolean>;
}

function VersionRunForm({ workflowId, version, definition, symbols, reloading, onReload }: VersionRunFormProps) {
  const inputs = definition.root.inputs;
  const keyed = definition.root.batch_source !== undefined && definition.root.batch_source !== null;
  const fields = useMemo(() => keyFields(definition, []), [definition]);
  const parameters = definition.parameters;
  const parameterForm = useRunParameters(workflowId, parameters, { version });
  const prefix = useId();
  const fieldId = useCallback((path: string) => `${prefix}-${path}`, [prefix]);

  const [values, setValues] = useState<TypedValues>({});
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set());
  const [submitted, setSubmitted] = useState(false);
  const [request, setRequest] = useState<VersionUnitRunRequest | null>(null);
  const [runs, setRuns] = useState(0);

  // Whether the read that **Recarregar rascunho** asked for failed: it is the answer to that click, so a background read that fails
  // is not it. The mark of the click tells the answer of the last click from an older one; the form is made again for another
  // version (`key`), so the failure of one version never reaches another.
  const [reloadError, setReloadError] = useState(false);
  const reloadClicks = useRef(0);
  const reload = () => {
    reloadClicks.current += 1;
    const mark = reloadClicks.current;
    setReloadError(false);
    void onReload().then((failed) => {
      if (reloadClicks.current === mark) setReloadError(failed);
    });
  };

  const run = useVersionUnitRun(workflowId, version, request);
  const serverErrors = invalidInputs(run.error);
  const notFound = isRecordNotFound(run.error);
  const reading = useMemo(() => (keyed ? readRecordKey(fields, values) : readForm(inputs, values)), [keyed, fields, inputs, values]);
  const typing: FieldErrors = reading.ok ? {} : reading.errors;
  const errorAt = (path: string): string | null => {
    if (notFound && keyed) return RECORD_NOT_FOUND_MESSAGE;
    if (serverErrors?.[path]) return serverErrors[path] ?? null;
    return submitted || touched.has(path) ? (typing[path] ?? null) : null;
  };
  const touch = (path: string) => setTouched((current) => (current.has(path) ? current : new Set(current).add(path)));
  const showError = run.isError && parameterErrorsFrom(run.error) === null;
  const { applyError } = parameterForm;
  useEffect(() => {
    applyError(run.error);
  }, [run.error, applyError]);

  function calculate(event: FormEvent) {
    // The submit of a dialog opened from the result (a portal, but inside this form in the React tree) bubbles up to here.
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    if (run.isFetching) return;
    const parameterReading = parameterForm.read();
    if (!reading.ok || !parameterReading.ok) {
      setSubmitted(true);
      return;
    }
    setSubmitted(false);
    reloadClicks.current += 1;
    setReloadError(false);
    const base: { parameters: Record<string, ParameterValue> } = { parameters: parameterReading.parameters };
    setRuns(runs + 1);
    setRequest(keyed && 'key' in reading ? { id: runs + 1, ...base, recordKey: reading.key } : { id: runs + 1, ...base, inputs: 'inputs' in reading ? reading.inputs : {} });
  }

  return (
    <form className="fc-unit-run" aria-label={UNIT_RUN_LABEL} noValidate onSubmit={calculate}>
      <div className="fc-unit-run-form">
        <div className="fc-unit-run-head">
          <h3 className="fc-unit-run-title">{keyed ? 'Registro' : 'Valores'}</h3>
          <Button type="submit" variant="primary" size="small" loading={run.isFetching} showReason="beside">
            {UNIT_RUN_LABEL}
          </Button>
        </div>
        {keyed ? (
          <fieldset className="fc-unit-run-inputs">
            <legend className="fc-visually-hidden">Chave do registro</legend>
            {fields.map((field) => (
              <ValueField
                key={field.name}
                id={fieldId(field.name)}
                label={field.name}
                type="text"
                scale={null}
                value={typedLinear(values, field.name)}
                error={errorAt(field.name)}
                onBlur={() => touch(field.name)}
                onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))}
              />
            ))}
          </fieldset>
        ) : inputs.length === 0 ? (
          <Text as="p" variant="label-13" emphasis="secondary" className="fc-unit-run-none">
            Nenhuma entrada declarada. O cálculo usa só as fórmulas.
          </Text>
        ) : (
          <fieldset className="fc-unit-run-inputs">
            <legend className="fc-visually-hidden">Valores das entradas</legend>
            {inputs.map((input) =>
              input.cardinality === 'multiple' ? (
                <MultipleInputTable
                  key={input.name}
                  input={input}
                  items={typedItems(values, input.name)}
                  onChange={(items: TypedItem[]) => setValues((current) => ({ ...current, [input.name]: items }))}
                  fieldId={fieldId}
                  errorAt={errorAt}
                  onBlurField={touch}
                />
              ) : (
                <ValueField
                  key={input.name}
                  id={fieldId(input.name)}
                  label={input.name}
                  type={input.type}
                  scale={input.scale}
                  value={typedLinear(values, input.name)}
                  error={errorAt(input.name)}
                  onBlur={() => touch(input.name)}
                  onChange={(value) => setValues((current) => ({ ...current, [input.name]: value }))}
                />
              ),
            )}
          </fieldset>
        )}
        {parameters.length > 0 ? (
          <div className="fc-unit-run-parameters">
            <span className="fc-unit-run-subtitle" aria-hidden="true">
              Parâmetros
            </span>
            <ParameterForm {...parameterForm.formProps} disabled={run.isFetching} />
          </div>
        ) : null}
      </div>

      <div className="fc-unit-run-output">
        {run.isFetching ? (
          <Loading label="Calculando" className="fc-unit-run-loading">
            <Skeleton width={120} />
            <Skeleton width="60%" />
          </Loading>
        ) : request === null || (run.isError && !showError) ? (
          <EmptyState
            className="fc-unit-run-empty"
            icon={<CalculatorIcon />}
            title="Nenhum cálculo ainda"
            description={keyed ? 'Digite a chave do registro e clique em Calcular para ver as saídas e cada bloco.' : 'Preencha os valores e clique em Calcular para ver as saídas e cada bloco.'}
          />
        ) : showError ? (
          <RunError error={run.error} reloading={reloading} reloadError={reloadError} onReload={reload} />
        ) : run.data ? (
          <UnitRunResult run={run.data} definition={definition} symbols={symbols} />
        ) : null}
        <span className="fc-visually-hidden" role="status">
          {run.data && !run.isFetching ? `Resultado do cálculo: ${recordStatus[run.data.status].word}` : ''}
        </span>
      </div>
    </form>
  );
}
