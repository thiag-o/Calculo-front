import { useMemo } from 'react';
import { Button, Loading, Notice, Select, Text, textClasses, type SelectOption } from '../../../design-system';
import { ApiError } from '../../../api';
import { locateNode, type ComponentNode } from '../../definition';
import { useDraftEditor, type WorkflowProblem } from '../../draft';
import { ancestorsOf, updateNode } from '../../groups';
import { useFieldsState } from '../../properties/fields';
import { isUnder, problemText } from '../../properties/problemPaths';
import {
  feedsFromCalculated,
  interfaceOrder,
  linkedVariable,
  parameterVariables,
  typeLabel,
  variablesFor,
  visibleVariables,
  withLink,
  type Variable,
} from './linking';
import {
  CHOOSE_VERSION_FIRST,
  FEEDS_SOURCE_NOTE,
  INPUTS_SECTION,
  LOAD_INTERFACE_TITLE,
  NO_INPUTS_TEXT,
  RETRY_LABEL,
  VARIABLE_PLACEHOLDER,
  variableFieldLabel,
} from './messages';
import { useComponentInterface, type ComponentInterfaceInput } from './queries';

export interface ComponentInputsProps {
  node: ComponentNode;
  /** Where the instance was in the analysed definition (`root.nodes[2]`), for its problems. */
  at: string | null;
}

/**
 * **Entradas** (E12-26): one row per input of the pinned version's interface, with its name, its type ("decimal(2)", "lista")
 * and the variable of the workflow it is linked to, chosen in a combobox of the visible variables and the scalar
 * `@parameters`. The text of the problem the analysis found on the link shows in its row, and an input that feeds a Fonte
 * of the component linked to a calculated variable gets the note that says to use a read one.
 */
export function ComponentInputs({ node, at }: ComponentInputsProps) {
  const spec = useComponentInterface(node.ref.workflow_id, node.ref.version);
  return (
    <section className="fc-component-properties-part" aria-labelledby={`fc-component-inputs-${node.id}`}>
      <Text as="h3" variant="label-13" emphasis="secondary" id={`fc-component-inputs-${node.id}`} className="fc-component-properties-title">
        {INPUTS_SECTION}
      </Text>
      {node.ref.version === null ? (
        <p className={textClasses({ variant: 'label-12', emphasis: 'secondary' })}>{CHOOSE_VERSION_FIRST}</p>
      ) : spec.isPending ? (
        <Loading label="Carregando a interface do componente" rows={3} />
      ) : spec.isError ? (
        <Notice
          type="error"
          title={LOAD_INTERFACE_TITLE}
          actions={
            <Button size="small" loading={spec.isFetching} onClick={() => void spec.refetch()}>
              {RETRY_LABEL}
            </Button>
          }
        >
          {spec.error instanceof ApiError ? spec.error.message : 'Tente de novo em instantes.'}
        </Notice>
      ) : spec.data.inputs.length === 0 ? (
        <p className={textClasses({ variant: 'label-12', emphasis: 'secondary' })}>{NO_INPUTS_TEXT}</p>
      ) : (
        <InputRows node={node} at={at} inputs={spec.data.inputs} order={interfaceOrder(spec.data).inputs} />
      )}
    </section>
  );
}

interface InputRowsProps extends ComponentInputsProps {
  inputs: readonly ComponentInterfaceInput[];
  order: readonly string[];
}

function InputRows({ node, at, inputs, order }: InputRowsProps) {
  const { definition, symbols, problems, analyzedDefinition } = useDraftEditor();
  const visible = useMemo(() => visibleVariables(symbols, node.id, ancestorsOf(definition, node.id)), [symbols, node.id, definition]);
  const parameters = useMemo(() => parameterVariables(definition.parameters), [definition.parameters]);
  // The links as the analysis saw them, so the index of a problem's path finds its row (the draft may have moved on).
  const analyzedNode = locateNode(analyzedDefinition, node.id)?.node;
  const analyzed = analyzedNode?.type === 'component' ? analyzedNode.inputs.map((link) => link.name) : [];

  return (
    <ul className="fc-component-input-list" aria-label="Ligação das entradas">
      {inputs.map((input) => {
        const index = analyzed.indexOf(input.name);
        const rowProblems =
          at === null || index === -1 ? [] : problems.filter((problem) => problem.path !== null && isUnder(problem.path, `${at}.inputs[${index}]`));
        return (
          <InputRow key={input.name} node={node} input={input} order={order} visible={visible} parameters={parameters} problems={rowProblems} />
        );
      })}
    </ul>
  );
}

interface InputRowProps {
  node: ComponentNode;
  input: ComponentInterfaceInput;
  order: readonly string[];
  visible: readonly Variable[];
  parameters: readonly Variable[];
  problems: readonly WorkflowProblem[];
}

function InputRow({ node, input, order, visible, parameters, problems }: InputRowProps) {
  const { change } = useDraftEditor();
  const { readOnly, reasonId } = useFieldsState();
  const linked = linkedVariable(node, input.name);
  const choices = variablesFor(input, visible, parameters);
  // A variable that is linked but is not on offer any more (not visible here, or a parameter that was removed) stays in the list.
  const options: SelectOption[] = choices.map((variable) => ({ value: variable.value, label: variable.label }));
  if (linked !== undefined && !choices.some((variable) => variable.value === linked)) options.unshift({ value: linked, label: linked });
  const chosen = visible.find((variable) => variable.value === linked);
  const type = input.cardinality === 'multiple' ? 'lista' : typeLabel(input.type, input.scale);

  return (
    <li className="fc-component-input">
      <div className="fc-component-input-head">
        <span className={textClasses({ variant: 'mono-13', medium: true })}>{input.name}</span>
        <span className={`fc-component-input-type ${textClasses({ variant: 'mono-12', emphasis: 'tertiary' })}`}>{type}</span>
      </div>
      {input.cardinality === 'multiple' && input.fields.length > 0 ? (
        <p className={textClasses({ variant: 'label-12', emphasis: 'tertiary' })}>
          Campos: {input.fields.map((field) => `${field.name} (${typeLabel(field.type, field.scale ?? null)})`).join(', ')}
        </p>
      ) : null}
      <Select
        className="fc-component-variable"
        label={variableFieldLabel(input.name)}
        options={options}
        value={linked ?? ''}
        placeholder={VARIABLE_PLACEHOLDER}
        disabled={readOnly}
        aria-describedby={reasonId}
        error={problemText(problems)}
        tooltip={feedsFromCalculated(input, chosen) ? FEEDS_SOURCE_NOTE : undefined}
        onValueChange={(variable) =>
          change((current) => updateNode(current, node.id, (item) => (item.type === 'component' ? withLink(item, input.name, variable, order) : item)))
        }
      />
    </li>
  );
}
