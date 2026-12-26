import { useId } from 'react';
import { DATA_TYPE_LABELS } from '../../../catalog';
import { Notice, Select, textClasses } from '../../../design-system';
import type { SourceColumn } from '../../dependencies/origin';
import { useDraftEditor } from '../../draft';
import { SegmentedControl } from '../../fields';
import { variableOptionLabel } from '../filters/FilterList';
import { DIRECTION_OPTIONS, MODE_LABELS, ORDER_HELP_MULTIPLE, sourceModes } from './labels';
import { NO_PAIR_MESSAGE, NO_PAIR_RESULT_MESSAGE, type LinkPair, type NewSourceChoices } from './newSource';
import type { SourceMode } from './sourceNode';
import './source-block.css';


export interface SourceModeChoiceProps {
  value: SourceMode;
  onChange: (mode: SourceMode) => void;
}

/**
 * The mode of a new Fonte block, in the "Incluir bloco Fonte" dialog: Linear | Múltiplo | Filtro, the same order as in the
 * properties (estilos §7.2; E8-18). A workflow função has no Filtro (E12-24).
 */
export function SourceModeChoice({ value, onChange }: SourceModeChoiceProps) {
  const { definition } = useDraftEditor();
  const options = sourceModes(definition.kind, value).map((mode) => ({ value: mode, label: MODE_LABELS[mode] }));
  return <SegmentedControl label="Modo" options={options} value={value} onChange={onChange} />;
}

export interface NewSourceLinkFieldsProps {
  choices: NewSourceChoices;
  /** The workflow variables that can link, each with the dataset variables of its type (`linkPairs`). */
  pairs: readonly LinkPair[];
  /** The columns of the chosen origin. */
  variables: readonly SourceColumn[];
  /** The origin is the result of a workflow. */
  fromResult?: boolean;
  onChange: (choices: NewSourceChoices) => void;
}

/**
 * What a new Filtro or Múltiplo needs besides the dataset (D49): the first link, only between variables of the same type,
 * and, in the Múltiplo, the ordering of the items. Without any pair, it says so and there is nothing to choose.
 */
export function NewSourceLinkFields({ choices, pairs, variables, fromResult = false, onChange }: NewSourceLinkFieldsProps) {
  const helpId = `fc-source-new-order-help-${useId()}`;
  if (choices.mode === 'linear') return null;
  if (pairs.length === 0) return <Notice type="warning">{fromResult ? NO_PAIR_RESULT_MESSAGE : NO_PAIR_MESSAGE}</Notice>;

  const pair = pairs.find((candidate) => candidate.symbol.name === choices.variable);
  const symbolOptions = pairs.map(({ symbol }) => ({
    value: symbol.name,
    label: symbol.type === null ? symbol.name : `${symbol.name} · ${DATA_TYPE_LABELS[symbol.type]}`,
  }));
  const columnOptions = (pair?.columns ?? []).map((variable) => ({ value: variable.id, label: variableOptionLabel(variable), group: variable.group }));

  return (
    <>
      <fieldset className="fc-properties-group fc-source-section">
        <legend className="fc-properties-group-title">Ligação</legend>
        <Select
          label="Variável do workflow"
          value={choices.variable}
          options={symbolOptions}
          className="fc-properties-mono"
          onValueChange={(variable) => {
            // The dataset variable of the same name, when it is of the type; otherwise the person chooses.
            const columns = pairs.find((candidate) => candidate.symbol.name === variable)?.columns ?? [];
            const namesake = columns.find((column) => column.name === variable) ?? (columns.length === 1 ? columns[0] : undefined);
            onChange({ ...choices, variable, column: namesake?.id ?? '' });
          }}
        />
        <Select
          label={fromResult ? 'Variável do resultado' : 'Variável do dataset'}
          value={choices.column}
          options={columnOptions}
          placeholder={pair ? 'Selecione' : 'Escolha antes a variável do workflow'}
          disabled={!pair}
          className="fc-properties-mono"
          onValueChange={(column) => onChange({ ...choices, column })}
        />
      </fieldset>
      {choices.mode === 'multiple' ? (
        <fieldset className="fc-properties-group fc-source-section" aria-describedby={helpId}>
          <legend className="fc-properties-group-title">Ordenação</legend>
          <p id={helpId} className={`fc-source-help ${textClasses({ variant: 'label-12', emphasis: 'tertiary' })}`}>
            {ORDER_HELP_MULTIPLE}
          </p>
          <div className="fc-source-order-row">
            <Select
              label="Variável"
              value={choices.orderBy}
              options={variables.map((variable) => ({ value: variable.id, label: variableOptionLabel(variable), group: variable.group }))}
              className="fc-properties-mono"
              onValueChange={(orderBy) => onChange({ ...choices, orderBy })}
            />
            <Select
              label="Direção"
              value={choices.direction}
              options={DIRECTION_OPTIONS}
              onValueChange={(direction) => onChange({ ...choices, direction: direction === 'desc' ? 'desc' : 'asc' })}
            />
          </div>
        </fieldset>
      ) : null}
    </>
  );
}
