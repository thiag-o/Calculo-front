import { useState } from 'react';
import { DATA_TYPE_LABELS } from '../../../catalog';
import { Button, FieldMessage, type SelectOption } from '../../../design-system';
import type { ParameterReference } from '../../../formula';
import { READ_ONLY_REASON, useDraftEditor, type WorkflowProblem } from '../../draft';
import { PathSelect, SegmentedControl, problemsAt, useFieldsState, type SegmentedOption } from '../../properties';
import {
  BOOLEAN_LITERALS,
  FILTERS_MAX,
  FILTER_OPERATORS,
  IN_VALUES_MAX,
  OPERATOR_LABELS,
  operatorsFor,
  takesRelativeDate,
  takesVariable,
  valueKindOf,
  valuesFor,
  withSourceVariableType,
  withValueKind,
  type DataType,
  type FilterOperator,
  type FilterValueKind,
  type SourceFilterOperator,
} from './filterRules';
import { PlusIcon, TrashIcon } from './icons';
import { LiteralField } from './LiteralField';
import { ParameterButton } from './ParameterButton';
import { servingReferences } from './parameterHints';
import { fieldPath, rowProblems, scopedName } from './paths';
import { RecordVariableField, type RecordVariable } from './RecordVariableField';
import { RelativeDateFields } from './RelativeDateFields';
import './filters.css';

/** A variable a filter can use: `key` is what the filter keeps (the catalog variable id, or the variable name). */
export interface FilterVariable {
  key: string;
  name: string;
  type: DataType;
  scale: number | null;
  /** A heading of the options (the columns of a result, E13-44). */
  group?: string;
}

/** A filter, whatever names its variable (`variable_id` in the Source block, `variable` in the batch source). */
export interface FilterEntry {
  /** The `key` of a `FilterVariable`. */
  variable: string;
  operator: FilterOperator;
  values: readonly string[];
}

/** A Source block filter (E8-20): also the relative date `last_days`, with its `anchor` (null in the other operators). */
export interface SourceFilterEntry {
  /** The `key` of a `FilterVariable`. */
  variable: string;
  operator: SourceFilterOperator;
  /** Literals, parameters or the name of a variable of the record; in `last_days`, the days. */
  values: readonly string[];
  /** Missing (as the API leaves it out) is the same as `null`: no anchor. */
  anchor?: string | null;
}

export type { RecordVariable };

interface CommonProps {
  /** A stable key per filter (the same while the same filter is edited, ADR 0044), aligned with `filters`. */
  keys: readonly (string | number)[];
  /** The `path` of each filter in the analysed definition (`root.nodes[2].filters[0]`), or `null`; aligned with `filters`. */
  paths: readonly (string | null)[];
  /** The field of the filter that names the variable, in the `path` of its problems: `variable_id` or `variable`. */
  variableField: string;
  /** The variables a filter can use, with the type that decides the operators. */
  variables: readonly FilterVariable[];
  problems: readonly WorkflowProblem[];
  /** Where the merge keys of the typed values start (`source:produto`): one undo step per value being typed. */
  mergeKeyPrefix: string;
  onRemove: (index: number) => void;
  /** What a variable that is no longer there is called. Default: "Variável fora do dataset". */
  missingLabel?: string;
  /** The text without any filter. Default: the one of a dataset. */
  emptyText?: string;
  /** Why no filter can be included when there is no variable. Default: the one of a dataset. */
  noVariablesReason?: string;
  /** The most filters (20 in the contract). */
  max?: number;
}

export interface FilterListProps extends CommonProps {
  filters: readonly FilterEntry[];
  onAdd: (filter: FilterEntry) => void;
  onChange: (index: number, filter: FilterEntry, mergeKey?: string) => void;
  /**
   * Where run parameters cannot be used (the query of the allowed values, E7-23): why. With it, no parameter is offered and
   * a typed `@` stays only in the field, with this message (ADR 0046).
   */
  refuseParameters?: string;
}

export interface SourceFilterListProps extends CommonProps {
  filters: readonly SourceFilterEntry[];
  /** The variables of the record read and visible where the block is (the link candidates): the ones "Variável" offers. */
  recordVariables: readonly RecordVariable[];
  onAdd: (filter: SourceFilterEntry) => void;
  onChange: (index: number, filter: SourceFilterEntry, mergeKey?: string) => void;
}

/** "categoria · Texto": the variable and its type, in the options. */
export function variableOptionLabel(variable: { name: string; type: DataType }): string {
  return `${variable.name} · ${DATA_TYPE_LABELS[variable.type]}`;
}

/** A new filter: the first variable, `=` and an empty value (the analysis says it is missing until it is typed). */
export function newFilter(variables: readonly FilterVariable[]): FilterEntry | null {
  const first = variables[0];
  return first ? { variable: first.key, operator: '=', values: [''] } : null;
}

/** The filter of a list without the relative date: `last_days` never comes from it (no row offers it there). */
function withoutRelativeDate(entry: SourceFilterEntry): FilterEntry | null {
  const { operator } = entry;
  if (operator === 'last_days') return null;
  return { variable: entry.variable, operator, values: entry.values };
}

/**
 * The filters of a source (E5-18; design §6): one row per filter, with the variable, the operator the variable's type
 * takes (a text only `=`, `≠`, `EM` and the null ones) and the value: none in `É NULO`, two in `ENTRE`, a list in `EM`.
 * A value can be a run parameter of the draft (`@lojas`, `@periodo.inicio`, E6-18). Each problem shows beside its field,
 * by `path`. Used by the batch source (F63) and the query of the allowed values (E7-23), which have neither the variable of
 * the record nor the relative date (D-E8-6); the Source block uses `SourceFilterList`.
 */
export function FilterList({ filters, onAdd, onChange, refuseParameters, ...common }: FilterListProps) {
  return (
    <Filters
      {...common}
      filters={filters.map((filter) => ({ ...filter, anchor: null }))}
      recordVariables={null}
      refuseParameters={refuseParameters}
      onAdd={(entry) => {
        const plain = withoutRelativeDate(entry);
        if (plain) onAdd(plain);
      }}
      onChange={(index, entry, mergeKey) => {
        const plain = withoutRelativeDate(entry);
        if (plain) onChange(index, plain, mergeKey);
      }}
    />
  );
}

/**
 * The filters of a Source block, in the three modes (E8-20; design §7): the ones of `FilterList` and, in each row, what
 * the value is, "Valor | Variável | Data relativa": a fixed value (a literal or a parameter), a variable of the record read
 * and visible there, of the type of the filter's variable (`values` with its name), or "Nos últimos N dias antes de …"
 * (`last_days`, with the `anchor` "Hoje" or a date parameter), only for a date or a date and time.
 */
export function SourceFilterList({ recordVariables, ...props }: SourceFilterListProps) {
  return <Filters {...props} recordVariables={recordVariables} refuseParameters={undefined} />;
}

interface FiltersProps extends CommonProps {
  filters: readonly SourceFilterEntry[];
  recordVariables: readonly RecordVariable[] | null;
  refuseParameters: string | undefined;
  onAdd: (filter: SourceFilterEntry) => void;
  onChange: (index: number, filter: SourceFilterEntry, mergeKey?: string) => void;
}

function Filters({
  filters,
  keys,
  paths,
  variableField,
  variables,
  problems,
  mergeKeyPrefix,
  onAdd,
  onChange,
  onRemove,
  max = FILTERS_MAX,
  refuseParameters,
  recordVariables,
  missingLabel = 'Variável fora do dataset',
  emptyText = 'Nenhum filtro: todas as linhas do dataset entram.',
  noVariablesReason = 'O dataset não tem variáveis para filtrar.',
}: FiltersProps) {
  const { readOnly } = useFieldsState();
  const created = newFilter(variables);
  const addReason = readOnly
    ? READ_ONLY_REASON
    : created === null
      ? noVariablesReason
      : filters.length >= max
        ? `${refuseParameters ? 'A consulta' : 'A fonte'} aceita até ${max} filtros.`
        : undefined;

  return (
    <fieldset className="fc-properties-group fc-filters">
      <legend className="fc-properties-group-title">Filtros</legend>
      {filters.length === 0 ? (
        <p className="fc-filters-empty">{emptyText}</p>
      ) : (
        <ol className="fc-filters-list" aria-label="Filtros">
          {filters.map((filter, index) => (
            <FilterRow
              key={keys[index] ?? index}
              filter={filter}
              number={index + 1}
              at={paths[index] ?? null}
              variableField={variableField}
              variables={variables}
              recordVariables={recordVariables}
              problems={problems}
              mergeKey={`${mergeKeyPrefix}.filter:${keys[index] ?? index}`}
              missingLabel={missingLabel}
              refuseParameters={refuseParameters}
              onChange={(next, mergeKey) => onChange(index, next, mergeKey)}
              onRemove={() => onRemove(index)}
            />
          ))}
        </ol>
      )}
      <Button
        size="small"
        icon={<PlusIcon size={14} />}
        className="fc-properties-add"
        disabledReason={addReason}
        onClick={() => {
          if (created) onAdd({ ...created, anchor: null });
        }}
      >
        Incluir filtro
      </Button>
    </fieldset>
  );
}

interface FilterRowProps {
  filter: SourceFilterEntry;
  number: number;
  at: string | null;
  variableField: string;
  variables: readonly FilterVariable[];
  /** The variables of the record "Variável" offers; `null` where the row has neither it nor the relative date. */
  recordVariables: readonly RecordVariable[] | null;
  problems: readonly WorkflowProblem[];
  mergeKey: string;
  missingLabel: string;
  refuseParameters: string | undefined;
  onChange: (filter: SourceFilterEntry, mergeKey?: string) => void;
  onRemove: () => void;
}

const KIND_LABELS: Readonly<Record<FilterValueKind, string>> = { value: 'Valor', variable: 'Variável', relative: 'Data relativa' };

function FilterRow({ filter, number, at, variableField, variables, recordVariables, problems, mergeKey, missingLabel, refuseParameters, onChange, onRemove }: FilterRowProps) {
  const { readOnly } = useFieldsState();
  // What the value was last seen or chosen as: "Variável" with no name yet (picked, or cleared) stays "Variável", since the
  // empty values alone would read as a fixed value.
  const [chosen, setChosen] = useState<FilterValueKind | null>(() => valueKindOf(filter));
  const scope = `filtro ${number}`;
  const variable = variables.find((candidate) => candidate.key === filter.variable);
  const type = variable?.type;
  const kind: FilterValueKind = recordVariables ? valueKindOf(filter, chosen) : 'value';
  // The operator of the select: the relative date has none of its own (its sentence takes the select's place).
  const listed: FilterOperator | null = filter.operator === 'last_days' ? null : filter.operator;

  const variableOptions: SelectOption[] = variables.map((candidate) => ({
    value: candidate.key,
    label: variableOptionLabel(candidate),
    group: candidate.group,
  }));
  if (!variable) variableOptions.push({ value: filter.variable, label: missingLabel });

  const allowed = type ? operatorsFor(type) : FILTER_OPERATORS;
  const operators = listed === null || allowed.includes(listed) ? allowed : [...allowed, listed];
  const operatorOptions = operators.map((operator) => ({ value: operator, label: OPERATOR_LABELS[operator] }));

  const kindOptions: SegmentedOption<FilterValueKind>[] = [
    { value: 'value', label: KIND_LABELS.value },
    { value: 'variable', label: KIND_LABELS.variable },
  ];
  if (takesRelativeDate(type) || kind === 'relative') kindOptions.push({ value: 'relative', label: KIND_LABELS.relative });

  const variablePath = fieldPath(at, variableField);
  const operatorPath = fieldPath(at, 'operator');
  const anchorPath = fieldPath(at, 'anchor');
  const valuePath = (index: number) => fieldPath(at, `values[${index}]`);
  const valuePaths = filter.values.map((_, index) => valuePath(index));

  function setValue(index: number, literal: string) {
    const values = [...filter.values];
    values[index] = literal;
    onChange({ ...filter, values }, `${mergeKey}.values[${index}]`);
  }

  /** In `ENTRE`, the start of a period picked in "De" fills "Até" with its end (D35); both stay editable. */
  function pickParameter(index: number, reference: ParameterReference) {
    if (filter.operator === 'between' && index === 0 && reference.part === 'inicio') {
      onChange({ ...filter, values: [reference.text, `@${reference.parameter.name}.fim`] });
      return;
    }
    setValue(index, reference.text);
  }

  function valueField(label: string, index: number) {
    if (kind === 'variable' && recordVariables) {
      return (
        <RecordVariableField
          label={label}
          scope={scope}
          type={type ?? 'text'}
          variables={recordVariables}
          value={filter.values[index] ?? ''}
          path={valuePath(index)}
          problems={problemsAt(problems, valuePath(index))}
          onCommit={(name) => setValue(index, name)}
        />
      );
    }
    return (
      <ValueInput
        label={label}
        scope={scope}
        type={type ?? 'text'}
        scale={variable?.scale ?? null}
        operator={listed ?? '='}
        literal={filter.values[index] ?? ''}
        path={valuePath(index)}
        problems={problemsAt(problems, valuePath(index))}
        refuseParameters={refuseParameters}
        onCommit={(literal) => setValue(index, literal)}
        onPickParameter={(reference) => pickParameter(index, reference)}
      />
    );
  }

  let values = null;
  if (kind === 'relative') {
    values = (
      <RelativeDateFields
        scope={scope}
        days={filter.values[0] ?? ''}
        anchor={filter.anchor}
        daysPath={valuePath(0)}
        anchorPath={anchorPath}
        problems={{ days: problemsAt(problems, valuePath(0)), anchor: problemsAt(problems, anchorPath) }}
        onDays={(days) => onChange({ ...filter, values: [days] }, `${mergeKey}.values[0]`)}
        onAnchor={(anchor) => onChange({ ...filter, anchor })}
      />
    );
  } else if (filter.operator === 'between') {
    values = (
      <div className="fc-properties-row">
        {valueField('De', 0)}
        {valueField('Até', 1)}
      </div>
    );
  } else if (filter.operator === 'in') {
    const only = filter.values.length <= 1;
    const full = filter.values.length >= IN_VALUES_MAX;
    values = (
      <div className="fc-filters-in">
        <ol className="fc-filters-in-list" aria-label={scopedName('Valores', scope)}>
          {filter.values.map((_, index) => (
            <li key={index} className="fc-filters-in-item">
              {valueField(`Valor ${index + 1}`, index)}
              <Button
                iconOnly
                variant="ghost"
                size="small"
                label={scopedName(`Remover valor ${index + 1}`, scope)}
                icon={<TrashIcon size={14} />}
                className="fc-filters-in-remove"
                disabledReason={readOnly ? READ_ONLY_REASON : only ? 'EM precisa de pelo menos um valor' : undefined}
                onClick={() => onChange({ ...filter, values: filter.values.filter((__, position) => position !== index) })}
              />
            </li>
          ))}
        </ol>
        <Button
          size="small"
          icon={<PlusIcon size={14} />}
          className="fc-properties-add"
          aria-label={scopedName('Incluir valor', scope)}
          disabledReason={readOnly ? READ_ONLY_REASON : full ? `EM aceita até ${IN_VALUES_MAX} valores.` : undefined}
          onClick={() => onChange({ ...filter, values: [...filter.values, ''] })}
        >
          Incluir valor
        </Button>
      </div>
    );
  } else if (filter.values.length > 0) {
    values = valueField('Valor', 0);
  }

  const loose = rowProblems(problems, at, [variablePath, operatorPath, ...(kind === 'relative' ? [anchorPath] : []), ...valuePaths]);

  return (
    <li className="fc-filters-item">
      <div role="group" aria-label={`Filtro ${number}`} className="fc-properties-item-group">
        <PathSelect
          label="Variável"
          scope={scope}
          value={filter.variable}
          options={variableOptions}
          className="fc-properties-mono"
          path={variablePath}
          problems={problemsAt(problems, variablePath)}
          onChange={(key) => {
            const next = variables.find((candidate) => candidate.key === key);
            if (!next) return;
            onChange({ variable: key, ...withSourceVariableType(filter, type, next.type) });
          }}
        />
        {recordVariables ? (
          <SegmentedControl
            label="Comparar com"
            scope={scope}
            options={kindOptions}
            value={kind}
            // The relative date has no operator select: a problem of the operator (a column that is not a date) shows here.
            path={kind === 'relative' ? operatorPath : null}
            problems={kind === 'relative' ? problemsAt(problems, operatorPath) : []}
            onChange={(next) => {
              setChosen(next);
              onChange({ variable: filter.variable, ...withValueKind(filter, next) });
            }}
          />
        ) : null}
        {listed !== null ? (
          <PathSelect
            label="Operador"
            scope={scope}
            value={listed}
            options={operatorOptions}
            path={operatorPath}
            problems={problemsAt(problems, operatorPath)}
            onChange={(operator) => {
              const picked = operators.find((candidate) => candidate === operator);
              if (!picked) return;
              // A variable of the record does not go in EM nor in the null ones: their values start over, as fixed values.
              const keepsVariable = kind === 'variable' && takesVariable(picked);
              if (kind === 'variable' && !keepsVariable) setChosen(null);
              const kept = kind === 'variable' && !keepsVariable ? [] : filter.values;
              onChange({ ...filter, operator: picked, values: valuesFor(picked, kept), anchor: null });
            }}
          />
        ) : null}
        {values}
        {loose.map((problem, index) => (
          <FieldMessage key={`${problem.code}-${index}`} type="error">
            {problem.message}
          </FieldMessage>
        ))}
        <div className="fc-properties-item-actions">
          <Button
            iconOnly
            variant="ghost"
            size="small"
            label={scopedName('Remover filtro', scope)}
            icon={<TrashIcon size={14} />}
            disabledReason={readOnly ? READ_ONLY_REASON : undefined}
            onClick={onRemove}
          />
        </div>
      </div>
    </li>
  );
}

interface ValueInputProps {
  label: string;
  scope: string;
  type: DataType;
  scale: number | null;
  operator: FilterOperator;
  literal: string;
  path: string | null;
  problems: readonly WorkflowProblem[];
  refuseParameters: string | undefined;
  onCommit: (literal: string) => void;
  onPickParameter: (reference: ParameterReference) => void;
}

const BOOLEAN_OPTIONS: readonly SelectOption[] = [
  { value: BOOLEAN_LITERALS.true, label: 'Verdadeiro' },
  { value: BOOLEAN_LITERALS.false, label: 'Falso' },
];

/**
 * A boolean is chosen (Verdadeiro or Falso), with "Usar parâmetro" beside it; the other types are typed. A boolean holding a
 * parameter is typed too, and emptying it brings the select back.
 */
function ValueInput({ label, scope, type, scale, operator, literal, path, problems, refuseParameters, onCommit, onPickParameter }: ValueInputProps) {
  const { definition } = useDraftEditor();
  const lower = literal.toLowerCase();
  if (type === 'boolean' && (literal === '' || lower === BOOLEAN_LITERALS.true || lower === BOOLEAN_LITERALS.false)) {
    return (
      <div className="fc-filters-value-row">
        <PathSelect
          label={label}
          scope={scope}
          value={lower}
          options={BOOLEAN_OPTIONS}
          path={path}
          problems={problems}
          onChange={onCommit}
        />
        {refuseParameters ? null : (
          <ParameterButton
            fieldLabel={label}
            scope={scope}
            references={servingReferences(definition.parameters, type, operator)}
            hasParameters={definition.parameters.length > 0}
            onPick={onPickParameter}
          />
        )}
      </div>
    );
  }
  return (
    <LiteralField
      label={label}
      scope={scope}
      type={type}
      scale={scale}
      operator={operator}
      literal={literal}
      path={path}
      problems={problems}
      refuseParameters={refuseParameters}
      onCommit={onCommit}
      onPickParameter={onPickParameter}
    />
  );
}
