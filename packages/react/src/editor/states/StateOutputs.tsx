import { useRef } from 'react';
import { Button, FieldMessage, Text } from '../../design-system';
import { FormulaEditor } from '../../formula';
import { READ_ONLY_REASON, useDraftEditor, type WorkflowDefinition } from '../draft';
import { variableNameCounts } from '../definition';
import {
  CommitTextField,
  DUPLICATE_VARIABLE_MESSAGE,
  NAME_PATTERN,
  NAME_RULE_MESSAGE,
  NAME_TOOLTIP,
  PathSelect,
  PlusIcon,
  SCALE_RULE_MESSAGE,
  TrashIcon,
  indexOfItem,
  itemKey,
  parseScale,
  problemsAt,
  removeItem,
  replaceItem,
  scopedName,
} from '../properties';
import { LAST_OUTPUT, OUTPUTS_FULL, OUTPUTS_HELP, OUTPUTS_MAX, VALUE_TYPES, VALUE_TYPE_LABELS } from './labels';
import type { WorkflowState } from './queries';
import { outputOfType, stateOutputNames, type DataType, type StateNode, type StateOutput } from './stateNode';

const TYPE_OPTIONS = VALUE_TYPES.map((value) => ({ value, label: VALUE_TYPE_LABELS[value] }));

/** The fields of an output whose problems show beside them. */
const OUTPUT_FIELDS = ['name', 'type', 'scale', 'expression'] as const;

/**
 * Where each output of the block was in the analysed definition (found by object, ADR 0044): `present` has the paths of the
 * outputs on screen, `shown` the paths of their fields.
 */
export function outputPaths(node: StateNode, analyzedNode: StateNode | null, at: string | null) {
  const places = node.outputs.map((output) => {
    const index = indexOfItem(analyzedNode?.outputs, output);
    return at === null || index < 0 ? null : `${at}.outputs[${index}]`;
  });
  const present = new Set<string>();
  const shown = new Set<string>();
  for (const place of places) {
    if (place === null) continue;
    present.add(place);
    for (const field of OUTPUT_FIELDS) shown.add(`${place}.${field}`);
  }
  return { places, present, shown };
}

/** The definition without the Estado blocks, so their outputs are counted once (below), whatever the shared reads count. */
function withoutStateBlocks(definition: WorkflowDefinition): WorkflowDefinition {
  type Nodes = WorkflowDefinition['root']['nodes'];
  const strip = (nodes: Nodes): Nodes =>
    nodes.filter((node) => node.type !== 'state').map((node) => (node.type === 'group' ? { ...node, nodes: strip(node.nodes) } : node));
  return { ...definition, root: { ...definition.root, nodes: strip(definition.root.nodes) } };
}

/** How many times each variable name is used in the workflow, the outputs of the Estado blocks included (E4-10). */
function nameCounts(definition: WorkflowDefinition): Map<string, number> {
  const counts = variableNameCounts(withoutStateBlocks(definition));
  for (const name of stateOutputNames(definition)) counts.set(name, (counts.get(name) ?? 0) + 1);
  return counts;
}

/** `saida_1`, `saida_2`…: the first output name free in the workflow. */
function freeOutputName(definition: WorkflowDefinition): string {
  const taken = nameCounts(definition);
  for (let number = 1; ; number++) {
    const name = `saida_${number}`;
    if (!taken.has(name)) return name;
  }
}

export interface StateOutputsProps {
  node: StateNode;
  analyzedNode: StateNode | null;
  at: string | null;
  /** The state of the block: a new output takes its type. */
  state: WorkflowState | null;
  update: (apply: (current: StateNode, definition: WorkflowDefinition) => StateNode, mergeKey?: string) => void;
}

/**
 * The outputs of the block (E9-22), from 1 to 20: the name (mono, the variable rule, warned when already used), the type,
 * the places of a decimal and the formula, where `estado_antes` and `estado_depois` are offered. Each output is known by its
 * object (ADR 0044): its problems and its undo steps follow it.
 */
export function StateOutputs({ node, analyzedNode, at, state, update }: StateOutputsProps) {
  const { definition, problems, symbols, readOnly } = useDraftEditor();
  const list = useRef<HTMLOListElement>(null);
  const { places } = outputPaths(node, analyzedNode, at);
  const counts = nameCounts(definition);
  const listPath = at === null ? null : `${at}.outputs`;
  const listProblems = problemsAt(problems, listPath);
  const full = node.outputs.length >= OUTPUTS_MAX;
  const addReason = readOnly ? READ_ONLY_REASON : full ? OUTPUTS_FULL : undefined;

  function changeOutput(output: StateOutput, field: string, apply: (current: StateOutput, definition: WorkflowDefinition) => StateOutput, merge = false) {
    update(
      (current, latest) => ({ ...current, outputs: [...replaceItem(current.outputs, output, (item) => apply(item, latest))] }),
      merge ? `state:${node.id}.outputs.${itemKey(output)}.${field}` : undefined,
    );
  }

  function add() {
    update((current, latest) => {
      const type = state?.value_type ?? 'decimal';
      const scale = state?.scale ?? latest.settings.rounding.scale;
      return { ...current, outputs: [...current.outputs, outputOfType(freeOutputName(latest), type, scale, '')] };
    });
    // The new output comes last: its name is the first thing to change.
    requestAnimationFrame(() => list.current?.querySelector<HTMLInputElement>(':scope > li:last-child input')?.focus());
  }

  return (
    <fieldset className="fc-properties-group">
      <legend className="fc-properties-group-title">Saídas</legend>
      <Text as="p" variant="label-12" emphasis="tertiary" className="fc-state-help fc-state-outputs-help">
        {OUTPUTS_HELP}
      </Text>
      {listProblems.map((problem, index) => (
        <FieldMessage key={`${problem.code}-${index}`} type="error">
          {problem.message}
        </FieldMessage>
      ))}
      <ol ref={list} className="fc-properties-list">
        {node.outputs.map((output, index) => {
          const place = places[index] ?? null;
          const fieldPath = (field: string) => (place === null ? null : `${place}.${field}`);
          const fieldProblems = (field: string) => problemsAt(problems, fieldPath(field));
          const analyzedOutput = analyzedNode && place !== null ? analyzedNode.outputs[indexOfItem(analyzedNode.outputs, output)] : undefined;
          return (
            <li key={itemKey(output)} className="fc-properties-item">
              <div role="group" aria-label={`Saída ${output.name}`} className="fc-properties-item-group">
                <CommitTextField
                  label="Nome"
                  scope={output.name}
                  value={output.name}
                  mono
                  maxLength={63}
                  tooltip={NAME_TOOLTIP}
                  path={fieldPath('name')}
                  problems={fieldProblems('name')}
                  validate={(text) => (NAME_PATTERN.test(text) ? null : NAME_RULE_MESSAGE)}
                  warn={(text) => ((counts.get(text) ?? 0) > (text === output.name ? 1 : 0) ? DUPLICATE_VARIABLE_MESSAGE : null)}
                  onCommit={(name) => changeOutput(output, 'name', (current) => ({ ...current, name }), true)}
                />
                <div className="fc-properties-row">
                  <PathSelect
                    label="Tipo"
                    scope={output.name}
                    value={output.type}
                    options={TYPE_OPTIONS}
                    path={fieldPath('type')}
                    problems={fieldProblems('type')}
                    onChange={(value) => {
                      const type = VALUE_TYPES.find((candidate) => candidate === value);
                      if (!type) return;
                      changeOutput(output, 'type', (current, latest) =>
                        outputOfType(current.name, type as DataType, current.scale ?? state?.scale ?? latest.settings.rounding.scale, current.expression),
                      );
                    }}
                  />
                  {output.type === 'decimal' ? (
                    <CommitTextField
                      label="Casas decimais"
                      scope={output.name}
                      value={String(output.scale ?? '')}
                      inputMode="numeric"
                      maxLength={2}
                      path={fieldPath('scale')}
                      problems={fieldProblems('scale')}
                      validate={(text) => (parseScale(text) === null ? SCALE_RULE_MESSAGE : null)}
                      onCommit={(text) => changeOutput(output, 'scale', (current) => ({ ...current, scale: parseScale(text) }), true)}
                    />
                  ) : null}
                </div>
                <div className="fc-field">
                  <Text variant="label-13" emphasis="secondary" aria-hidden="true">
                    Fórmula
                  </Text>
                  <FormulaEditor
                    value={output.expression}
                    analyzedValue={analyzedOutput?.expression}
                    problems={fieldProblems('expression')}
                    symbols={symbols}
                    parameters={definition.parameters}
                    context="calculation"
                    stateField={{ nodeId: node.id, scope: 'outputs' }}
                    readOnly={readOnly}
                    aria-label={`Fórmula de ${output.name}`}
                    onChange={(expression) => changeOutput(output, 'expression', (current) => ({ ...current, expression }), true)}
                  />
                </div>
                <div className="fc-properties-item-actions">
                  <Button
                    iconOnly
                    variant="ghost"
                    size="small"
                    label={scopedName('Remover saída', output.name)}
                    icon={<TrashIcon size={14} />}
                    disabledReason={readOnly ? READ_ONLY_REASON : node.outputs.length === 1 ? LAST_OUTPUT : undefined}
                    onClick={() => update((current) => ({ ...current, outputs: removeItem(current.outputs, output) }))}
                  />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <Button size="small" className="fc-properties-add" icon={<PlusIcon size={14} />} disabledReason={addReason} onClick={add}>
        Incluir saída
      </Button>
    </fieldset>
  );
}
