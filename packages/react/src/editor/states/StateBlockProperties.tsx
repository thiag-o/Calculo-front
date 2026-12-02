import { useRef, useState } from 'react';
import { Button, FieldMessage, Loading, Notice, Text, textClasses } from '../../design-system';
import { FormulaEditor } from '../../formula';
import { useSession } from '../../session';
import { useDraftEditor, type WorkflowDefinition, type WorkflowProblem } from '../draft';
import {
  CommitTextField,
  NODE_NAME_MAX,
  PathSelect,
  PropertiesFrame,
  RoundingModeField,
  analyzedNodePath,
  isUnder,
  ofPresentItems,
  problemsAt,
  useFieldsState,
  useFocusOnSelection,
} from '../properties';
import {
  EDIT_STATE,
  NEW_STATE_OPTION,
  OPEN_STATE,
  STATES_ERROR,
  STATES_LOADING,
  STATE_TITLE,
  UNKNOWN_STATE_NOTE,
  UNKNOWN_STATE_OPTION,
  UPDATE_HELP,
  keyShapeText,
  stateOptionLabel,
  typeText,
} from './labels';
import { useWorkflowStates, type WorkflowState } from './queries';
import { StateDialog } from './StateDialog';
import { StateOutputs, outputPaths } from './StateOutputs';
import { findStateNode, keyCandidates, keyFor, updateStateNode, type StateNode } from './stateNode';
import './states.css';

/** The permission of the tenant's Estados screen (E9-27): "Abrir estado" needs it. */
const STATES_VIEW_PERMISSION = 'states.view';
/** The value of "Novo estado…" in the list (a state id is a UUID, so it never takes it). */
const NEW_STATE_VALUE = 'new';

export interface StateBlockPropertiesProps {
  /** The Estado block, as it is in the definition being edited. */
  node: StateNode;
  /** Opens the screen of a state (`/states/:id`). With it and `states.view`, the block has "Abrir estado". */
  onOpenState?: (stateId: string) => void;
}

/**
 * The properties of an Estado block (E9-22; design §8), in this order: the block name; the state (its name, type and
 * "Global" or "Por chave: cliente_id", with "Editar estado" and, with `states.view`, "Abrir estado"); the key, one row per
 * part linked to a linear variable of the part's type visible in the root; the update rule (where `estado` is offered);
 * the outputs (name, type, places and formula, where `estado_antes` and `estado_depois` are offered); and the rounding.
 * Each problem shows beside its field, by `path`; read-only disables everything, without "Novo estado" nor "Editar estado".
 */
export function StateBlockProperties({ node, onOpenState }: StateBlockPropertiesProps) {
  const { workflowId, definition, analyzedDefinition, problems, symbols, readOnly, change } = useDraftEditor();
  const session = useSession();
  const states = useWorkflowStates(workflowId);
  const [dialog, setDialog] = useState<'new' | 'edit' | null>(null);
  const stateField = useRef<HTMLDivElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const rule = useRef<HTMLDivElement>(null);

  const at = analyzedNodePath(analyzedDefinition, node.id);
  const analyzedNode = findStateNode(analyzedDefinition, node.id);
  const path = (field: string) => (at === null ? null : `${at}.${field}`);
  const fieldProblems = (field: string) => problemsAt(problems, path(field));

  const state = states.data?.find((item) => item.id === node.state_id) ?? null;

  function update(apply: (current: StateNode, definition: WorkflowDefinition) => StateNode, mergeKey?: string) {
    change((current) => updateStateNode(current, node.id, (item) => apply(item, current)), mergeKey ? { mergeKey } : undefined);
  }

  /** The block over another state: the key follows the parts of the new state, keeping the variables of the same parts. */
  function chooseState(chosen: WorkflowState) {
    update((current) => ({ ...current, state_id: chosen.id, key: keyFor(chosen.key, current.key) }));
  }

  useFocusOnSelection(path('update'), () => rule.current?.querySelector<HTMLElement>('textarea'));

  // The fields on screen: their problems show beside them; the rest of the block's go to the top of the panel.
  const outputs = outputPaths(node, analyzedNode, at);
  const shown = (problemPath: string) =>
    at !== null &&
    (['name', 'state_id', 'update', 'rounding_mode', 'outputs'].some((field) => problemPath === `${at}.${field}`) ||
      isUnder(problemPath, `${at}.key`) ||
      outputs.shown.has(problemPath));
  const others = ofPresentItems(
    problems.filter((problem) => (problem.path === null ? problem.node_id === node.id : at !== null && isUnder(problem.path, at) && !shown(problem.path))),
    // The block itself is on screen; of its outputs, only the ones still there (ADR 0044).
    new Set(at === null ? outputs.present : [at, ...outputs.present]),
  );

  const canOpen = onOpenState !== undefined && session.hasPermission(STATES_VIEW_PERMISSION);

  return (
    <PropertiesFrame title={STATE_TITLE} category="state" subtitle={<span className="fc-properties-id">{node.id}</span>} problems={others}>
      <CommitTextField
        label="Nome do bloco"
        scope={node.name}
        value={node.name}
        maxLength={NODE_NAME_MAX}
        path={path('name')}
        problems={fieldProblems('name')}
        validate={(text) => (text.trim() === '' ? 'Informe o nome do bloco.' : null)}
        onCommit={(name) => update((current) => ({ ...current, name }), `state:${node.id}.name`)}
      />

      <div ref={stateField} className="fc-state-block-state">
        {states.isPending ? (
          <Loading label={STATES_LOADING} rows={1} />
        ) : states.isError ? (
          <Notice
            type="error"
            actions={
              <Button size="small" loading={states.isFetching} onClick={() => void states.refetch()}>
                Tentar de novo
              </Button>
            }
          >
            {STATES_ERROR}
          </Notice>
        ) : (
          <>
            <PathSelect
              label="Estado"
              scope={node.name}
              value={node.state_id}
              options={[
                ...states.data.map((item) => ({ value: item.id, label: stateOptionLabel(item) })),
                ...(state === null ? [{ value: node.state_id, label: UNKNOWN_STATE_OPTION }] : []),
                ...(readOnly ? [] : [{ value: NEW_STATE_VALUE, label: NEW_STATE_OPTION }]),
              ]}
              path={path('state_id')}
              problems={fieldProblems('state_id')}
              onChange={(value) => {
                if (value === NEW_STATE_VALUE) return setDialog('new');
                const chosen = states.data.find((item) => item.id === value);
                if (chosen) chooseState(chosen);
              }}
            />
            {state ? (
              <Text as="p" variant="label-13" emphasis="secondary" className="fc-state-block-shape">
                {typeText(state.value_type, state.scale)} · <span className="fc-state-mono-parts">{keyShapeText(state.key)}</span>
              </Text>
            ) : (
              <Text as="p" variant="label-12" emphasis="secondary">
                {UNKNOWN_STATE_NOTE}
              </Text>
            )}
            {(state && !readOnly) || (state && canOpen) ? (
              <div className="fc-state-block-actions">
                {!readOnly ? (
                  <Button ref={editButton} size="small" aria-label={`${EDIT_STATE} (${state.name})`} onClick={() => setDialog('edit')}>
                    {EDIT_STATE}
                  </Button>
                ) : null}
                {canOpen ? (
                  <button type="button" className={`fc-state-block-link ${textClasses({ variant: 'label-13' })}`} onClick={() => onOpenState(state.id)}>
                    {OPEN_STATE}
                  </button>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </div>

      <KeyFields node={node} analyzedNode={analyzedNode} at={at} state={state} update={update} />

      <div className="fc-field" ref={rule}>
        <Text variant="label-13" emphasis="secondary" aria-hidden="true">
          Regra de atualização
        </Text>
        <FormulaEditor
          value={node.update}
          analyzedValue={analyzedNode?.update}
          problems={fieldProblems('update')}
          symbols={symbols}
          parameters={definition.parameters}
          context="calculation"
          stateField={{ nodeId: node.id, scope: 'update' }}
          readOnly={readOnly}
          aria-label={`Regra de atualização de ${node.name}`}
          onChange={(text) => update((current) => ({ ...current, update: text }), `state:${node.id}.update`)}
        />
        <Text as="p" variant="label-12" emphasis="tertiary" className="fc-state-help">
          {UPDATE_HELP}
        </Text>
      </div>

      <StateOutputs node={node} analyzedNode={analyzedNode} at={at} state={state} update={update} />

      <RoundingModeField
        value={node.rounding_mode}
        scope={node.name}
        inherited={definition.settings.rounding.mode}
        path={path('rounding_mode')}
        problems={fieldProblems('rounding_mode')}
        onChange={(mode) => update((current) => ({ ...current, rounding_mode: mode }))}
      />

      {dialog === 'new' ? (
        <StateDialog
          focusOnClose={() => stateField.current?.querySelector<HTMLElement>('[role="combobox"]')}
          onClose={() => setDialog(null)}
          onSaved={(created) => {
            setDialog(null);
            chooseState(created);
          }}
        />
      ) : null}
      {dialog === 'edit' && state ? (
        <StateDialog state={state} focusOnClose={() => editButton.current} onClose={() => setDialog(null)} onSaved={() => setDialog(null)} />
      ) : null}
    </PropertiesFrame>
  );
}

interface KeyFieldsProps {
  node: StateNode;
  analyzedNode: StateNode | null;
  at: string | null;
  state: WorkflowState | null;
  update: (apply: (current: StateNode) => StateNode, mergeKey?: string) => void;
}

/**
 * The key (E9-22): one row per part of the state, `cliente_id` ← a linear variable of the part's type, visible in the root.
 * Without the state (gone, or still loading), the parts of the block. A global state has no key, so nothing shows unless
 * the block has a key or a problem of the key.
 */
function KeyFields({ node, analyzedNode, at, state, update }: KeyFieldsProps) {
  const { problems, symbols } = useDraftEditor();
  const { reasonId } = useFieldsState();
  const parts = state ? state.key : node.key.map((link) => ({ name: link.part, type: null }));
  const keyPath = at === null ? null : `${at}.key`;
  const listProblems = problemsAt(problems, keyPath);
  const rowPaths = parts.map((part) => {
    const index = analyzedNode?.key.findIndex((link) => link.part === part.name) ?? -1;
    return at === null || index < 0 ? null : `${at}.key[${index}].variable`;
  });
  // A problem of a part that has no row (the block's key does not match the state's) shows with the list.
  const loose = keyPath === null ? [] : problems.filter((problem) => problem.path !== null && problem.path !== keyPath && isUnder(problem.path, keyPath) && !rowPaths.includes(problem.path));
  const listed: WorkflowProblem[] = [...listProblems, ...loose];
  if (parts.length === 0 && node.key.length === 0 && listed.length === 0) return null;

  return (
    <fieldset className="fc-properties-group" aria-describedby={reasonId}>
      <legend className="fc-properties-group-title">Chave</legend>
      {listed.map((problem, index) => (
        <FieldMessage key={`${problem.code}-${index}`} type="error">
          {problem.message}
        </FieldMessage>
      ))}
      {parts.length === 0 ? (
        <Text as="p" variant="label-12" emphasis="secondary">
          O estado é global: o bloco não tem chave.
        </Text>
      ) : null}
      <ol className="fc-properties-list fc-state-key">
        {parts.map((part, index) => {
          const current = node.key.find((link) => link.part === part.name)?.variable ?? '';
          const candidates = part.type === null ? [] : keyCandidates(symbols, node.id, part.type);
          const options = candidates.map((symbol) => ({ value: symbol.name, label: symbol.name }));
          if (current !== '' && !options.some((option) => option.value === current)) options.push({ value: current, label: current });
          return (
            <li key={part.name} className="fc-state-key-row">
              <span className="fc-properties-code fc-state-key-part" aria-hidden="true">
                {part.name} ←
              </span>
              <PathSelect
                label="Variável"
                scope={part.name}
                value={current}
                options={options}
                placeholder="Escolha a variável"
                className="fc-properties-mono"
                tooltip={part.type === null ? undefined : `Variáveis do tipo ${typeText(part.type, null)}, visíveis fora dos grupos`}
                path={rowPaths[index] ?? null}
                problems={problemsAt(problems, rowPaths[index] ?? null)}
                onChange={(variable) =>
                  update((current) => ({
                    ...current,
                    key: state ? keyFor(state.key, current.key, { part: part.name, variable }) : current.key.map((link) => (link.part === part.name ? { ...link, variable } : link)),
                  }))
                }
              />
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
}
