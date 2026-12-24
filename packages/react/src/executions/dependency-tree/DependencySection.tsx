import { Button, Loading, Notice, Skeleton, Status, Text } from '../../design-system';
import { statusPresentation, type Execution, type ExecutionMode, type ExecutionStatus } from '../api';
import { HOW_TEXTS, treeErrorMessage, unmatchedText } from './messages';
import { useExecutionTree } from './queries';
import { treeDepth, type TreeNode } from './tree';
import './dependency-tree.css';

export interface DependencySectionProps {
  execution: Execution;
  /** Opens the panel of another execution; without it, the executions are plain text. */
  onOpenExecution?: (id: string) => void;
}

/**
 * The section **Dependências** of the panel (E13-15 to E13-17), only when the execution has origins or was triggered by
 * another one: the parent that triggered it, one line per origin and, with more than one level of dependencies, the whole
 * tree as a nested list with this execution marked. The origins come with the execution (refreshed by the panel); the tree
 * gives the name of the parent and the deeper levels.
 */
export function DependencySection({ execution, onOpenExecution }: DependencySectionProps) {
  const { dependencies, parent_execution: parent } = execution;
  const shown = dependencies.length > 0 || parent !== null;
  const tree = useExecutionTree(execution.id, shown);
  if (!shown) return null;

  const nodes = new Map(tree.data?.nodes.map((node) => [node.execution, node]));
  const parentName = parent ? nodes.get(parent.id)?.workflow.name : undefined;
  const deep = tree.data !== undefined && treeDepth(tree.data.root_id, nodes) > 1;
  // The node of the tree has no mode, which tells "Entregue" from "Sem entrega": known only for this execution and its origins.
  const modes = new Map<string, ExecutionMode>(dependencies.map((item) => [item.execution.id, item.execution.mode]));
  modes.set(execution.id, execution.mode);

  return (
    <section className="fc-execution-box" aria-label="Dependências">
      <Text as="h2" variant="heading-16">
        Dependências
      </Text>

      {parent ? (
        <Text as="p" variant="label-14">
          {'Disparada por '}
          {onOpenExecution ? (
            <button type="button" className="fc-execution-link" onClick={() => onOpenExecution(parent.id)}>
              {parentName ?? 'outra execução'}
            </button>
          ) : (
            (parentName ?? 'outra execução')
          )}
        </Text>
      ) : null}

      {dependencies.length > 0 ? (
        <ul className="fc-dependency-origins" role="list" aria-label="Origens">
          {dependencies.map((item) => (
            <li key={item.alias} className="fc-dependency-origin">
              <div className="fc-dependency-line">
                <span className="fc-execution-code">{item.alias}</span>
                {onOpenExecution ? (
                  <button
                    type="button"
                    className="fc-execution-link"
                    aria-label={`Abrir a execução de ${item.workflow.name}, origem ${item.alias}`}
                    onClick={() => onOpenExecution(item.execution.id)}
                  >
                    {item.workflow.name}
                  </button>
                ) : (
                  <span>{item.workflow.name}</span>
                )}
                <span className="fc-execution-code">{`v${item.version.toLocaleString('pt-BR')}`}</span>
                <State status={item.execution.status} mode={item.execution.mode} />
                <Text variant="label-13" emphasis="secondary">
                  {HOW_TEXTS[item.how]}
                </Text>
              </div>
              {item.unmatched_failed_records > 0 ? (
                <Notice type="warning">{unmatchedText(item.unmatched_failed_records, item.workflow.name)}</Notice>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {tree.isPending ? (
        <Loading label="Carregando a árvore de execuções">
          <Skeleton width="60%" />
        </Loading>
      ) : null}
      {tree.isError ? (
        <Notice
          type="error"
          title="Não foi possível carregar a árvore de execuções"
          actions={
            <Button size="small" loading={tree.isFetching} onClick={() => void tree.refetch()}>
              Tentar de novo
            </Button>
          }
        >
          {treeErrorMessage(tree.error)}
        </Notice>
      ) : null}
      {deep ? (
        <>
          <Text as="h3" variant="label-13" emphasis="secondary">
            Árvore de execuções
          </Text>
          <ul className="fc-dependency-tree" role="list" aria-label="Árvore de execuções">
            <Branch
              id={tree.data.root_id}
              nodes={nodes}
              modes={modes}
              currentId={execution.id}
              above={new Set()}
              onOpenExecution={onOpenExecution}
            />
          </ul>
        </>
      ) : null}
    </section>
  );
}

function State({ status, mode }: { status: ExecutionStatus; mode: ExecutionMode }) {
  const presentation = statusPresentation({ status, mode });
  return (
    <Status tone={presentation.tone} pulsing={presentation.pulsing}>
      {presentation.label}
    </Status>
  );
}

interface BranchProps {
  id: string;
  nodes: ReadonlyMap<string, TreeNode>;
  modes: ReadonlyMap<string, ExecutionMode>;
  currentId: string;
  /** The executions on the way from the root, so a repeated one never recurses forever. */
  above: ReadonlySet<string>;
  onOpenExecution?: (id: string) => void;
}

function Branch({ id, nodes, modes, currentId, above, onOpenExecution }: BranchProps) {
  const node = nodes.get(id);
  if (!node || above.has(id)) return null;
  const path = new Set(above).add(id);
  const current = id === currentId;
  const mode = modes.get(id);
  return (
    <li>
      <div className="fc-dependency-line" aria-current={current ? 'true' : undefined}>
        {onOpenExecution && !current ? (
          <button type="button" className="fc-execution-link" onClick={() => onOpenExecution(id)}>
            {node.workflow.name}
          </button>
        ) : (
          <span className={current ? 'fc-dependency-current' : undefined}>{node.workflow.name}</span>
        )}
        <span className="fc-execution-code">{node.version === null ? 'rascunho' : `v${node.version.toLocaleString('pt-BR')}`}</span>
        {mode !== undefined || node.status !== 'completed' ? <State status={node.status} mode={mode ?? 'batch'} /> : null}
        {current ? (
          <Text variant="label-13" emphasis="secondary">
            Esta execução
          </Text>
        ) : null}
      </div>
      {node.depends_on.length > 0 ? (
        <ul className="fc-dependency-tree" role="list">
          {node.depends_on.map((origin) => (
            <Branch
              key={origin}
              id={origin}
              nodes={nodes}
              modes={modes}
              currentId={currentId}
              above={path}
              onOpenExecution={onOpenExecution}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
