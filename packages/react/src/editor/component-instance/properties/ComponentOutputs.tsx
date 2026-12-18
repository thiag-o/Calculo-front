import { Checkbox, Loading, Notice, Button, Text, textClasses } from '../../../design-system';
import { ApiError } from '../../../api';
import { declaredVariableNames, locateNode, variableNameCounts, type ComponentNode } from '../../definition';
import { useDraftEditor } from '../../draft';
import { updateNode } from '../../groups';
import { CommitTextField, useFieldsState } from '../../properties/fields';
import { NAME_PATTERN } from '../../properties/definition';
import { DUPLICATE_VARIABLE_MESSAGE, NAME_RULE_MESSAGE, duplicateWarning } from '../../properties/labels';
import { isUnder, problemsAt } from '../../properties/problemPaths';
import { freeOutputName, interfaceOrder, typeLabel, withOutput, withOutputName } from './linking';
import {
  CHOOSE_VERSION_FIRST,
  LAST_OUTPUT_REASON,
  LOAD_INTERFACE_TITLE,
  NO_OUTPUTS_TEXT,
  OUTPUTS_SECTION,
  RETRY_LABEL,
} from './messages';
import { useComponentInterface, type ComponentInterfaceOutput } from './queries';

export interface ComponentOutputsProps {
  node: ComponentNode;
  /** Where the instance was in the analysed definition (`root.nodes[2]`), for its problems. */
  at: string | null;
}

/**
 * **Saídas** (E12-26): one box per output of the pinned version, with its type and, once checked, the name it gets in the workflow
 * (the same as the output's, until it is changed). At least one stays checked: the last one is disabled, with the reason.
 */
export function ComponentOutputs({ node, at }: ComponentOutputsProps) {
  const spec = useComponentInterface(node.ref.workflow_id, node.ref.version);
  return (
    <section className="fc-component-properties-part" aria-labelledby={`fc-component-outputs-${node.id}`}>
      <Text as="h3" variant="label-13" emphasis="secondary" id={`fc-component-outputs-${node.id}`} className="fc-component-properties-title">
        {OUTPUTS_SECTION}
      </Text>
      {node.ref.version === null ? (
        <p className={textClasses({ variant: 'label-12', emphasis: 'secondary' })}>{CHOOSE_VERSION_FIRST}</p>
      ) : spec.isPending ? (
        <Loading label="Carregando as saídas do componente" rows={2} />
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
      ) : spec.data.outputs.length === 0 ? (
        <p className={textClasses({ variant: 'label-12', emphasis: 'secondary' })}>{NO_OUTPUTS_TEXT}</p>
      ) : (
        <OutputRows node={node} at={at} outputs={spec.data.outputs} order={interfaceOrder(spec.data).outputs} />
      )}
    </section>
  );
}

interface OutputRowsProps extends ComponentOutputsProps {
  outputs: readonly ComponentInterfaceOutput[];
  order: readonly string[];
}

function OutputRows({ node, at, outputs, order }: OutputRowsProps) {
  const { change, definition, problems, analyzedDefinition } = useDraftEditor();
  const { readOnly, reasonId } = useFieldsState();
  const counts = variableNameCounts(definition);
  const used = node.outputs.filter((output) => outputs.some((candidate) => candidate.name === output.field));
  const analyzedOutputs = findOutputs(analyzedDefinition, node.id);
  return (
    <ul className="fc-component-output-list" aria-label="Saídas usadas">
      {outputs.map((output) => {
        const current = node.outputs.find((item) => item.field === output.name);
        const isLast = current !== undefined && used.length === 1;
        const index = analyzedOutputs.indexOf(output.name);
        const rowProblems = at === null || index === -1 ? [] : problems.filter((problem) => problem.path !== null && isUnder(problem.path, `${at}.outputs[${index}]`));
        const nameProblems = at === null || index === -1 ? [] : problemsAt(problems, `${at}.outputs[${index}].name`);
        return (
          <li key={output.name} className="fc-component-output">
            <div className="fc-component-output-head">
              <Checkbox
                label={output.name}
                checked={current !== undefined}
                disabled={readOnly || isLast}
                aria-describedby={readOnly ? reasonId : undefined}
                tooltip={isLast ? LAST_OUTPUT_REASON : undefined}
                onCheckedChange={(checked) =>
                  change((definitionNow) =>
                    updateNode(definitionNow, node.id, (item) => {
                      if (item.type !== 'component') return item;
                      const name = freeOutputName(output.name, new Set(declaredVariableNames(definitionNow)));
                      return withOutput(item, output.name, checked === true, name, order);
                    }),
                  )
                }
              />
              <span className={`fc-component-input-type ${textClasses({ variant: 'mono-12', emphasis: 'tertiary' })}`}>
                {typeLabel(output.type, output.scale)}
              </span>
            </div>
            {current ? (
              <CommitTextField
                label="Nome no workflow"
                scope={output.name}
                value={current.name}
                mono
                maxLength={63}
                path={at === null || index === -1 ? null : `${at}.outputs[${index}].name`}
                problems={nameProblems.length > 0 ? nameProblems : rowProblems}
                validate={(text) => (NAME_PATTERN.test(text) ? null : NAME_RULE_MESSAGE)}
                warn={duplicateWarning(counts, current.name, DUPLICATE_VARIABLE_MESSAGE)}
                onCommit={(name) =>
                  change(
                    (definitionNow) =>
                      updateNode(definitionNow, node.id, (item) => (item.type === 'component' ? withOutputName(item, output.name, name) : item)),
                    { mergeKey: `component:${node.id}.outputs.${output.name}` },
                  )
                }
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** The `field` of each output of the instance in a definition, in order (the index is the one in a problem's `path`). */
function findOutputs(definition: ReturnType<typeof useDraftEditor>['definition'], id: string): string[] {
  const found = locateNode(definition, id)?.node;
  return found?.type === 'component' ? found.outputs.map((output) => output.field) : [];
}
