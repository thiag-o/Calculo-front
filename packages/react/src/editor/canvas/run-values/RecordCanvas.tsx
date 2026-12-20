// The canvas of the "Depurar" screen (E11-22; design §12, "Tela de debug"; estilos §8, "Debug"): the frozen definition of an
// execution in read-only, with the values of one stored record on each block (what ran, what failed, what did not run, the
// rule that matched, the state before → after). The screen lives in `executions/debug/` and gets this component by render
// prop from the module, because executions never imports the editor (ADR 0062).
import { useEffect, useMemo, useRef } from 'react';
import type { Schemas } from '../../../api';
import { allNodes } from '../../definition';
import { DraftEditorProvider, WORKFLOW_ITEM, sameItem, useDraftEditor, type Draft, type EditorItem, type WorkflowDefinition } from '../../draft';
import { setCollapsed } from '../../groups';
import type { FrozenComponents } from '../../unit-run';
import { WorkflowCanvas } from '../WorkflowCanvas';
import { ExternalRunContext, type ExternalRun } from './externalRun';
import { runViews } from './views';

export interface RecordCanvasProps {
  /** The workflow the execution ran. */
  workflowId: string;
  /** The definition the execution ran, frozen. */
  definition: WorkflowDefinition;
  /**
   * The analysis of the frozen definition (what each block reads, who produces each name, the Input of each group): the
   * ports and the links come from it. `null` when it could not be read: the blocks show without links.
   */
  analysis: Schemas['Analysis'] | null;
  /** The stored trace of the record. */
  trace: Schemas['UnitRunTrace'];
  /** The types of the values (the frozen `variable_types` and the type of each state), to show them in the Brazilian pattern. */
  symbols: readonly Schemas['Symbol'][];
  /**
   * The versions of the components the execution froze (`ExecutionDefinition.components`), by the path of the instance: they type the
   * values inside a component (E12-30). Without them those values go as the API wrote them.
   */
  components?: FrozenComponents;
  /** The block selected on the screen; `null`: none. */
  selectedNodeId: string | null;
  /** A block was selected on the canvas (a click, Enter or Espaço); `null`: the selection was cleared (Esc, the background). */
  onSelectNode: (nodeId: string | null) => void;
  /** Enter on a block: the panel of the block should take the focus. */
  onOpenNode?: () => void;
}

/** The node id of an item of the editor's selection; the bars and the workflow are no block. */
function nodeIdOf(item: EditorItem): string | null {
  return item.type === 'node' ? item.id : null;
}

function itemOf(nodeId: string | null): EditorItem {
  return nodeId === null ? WORKFLOW_ITEM : { type: 'node', id: nodeId };
}

/**
 * Every group opened: the read-only canvas cannot expand a group (that would be an edit), so whatever block the person picks,
 * the one that failed included, shows with its values. Only the copy on screen changes; the definition is never saved.
 */
function withOpenGroups(definition: WorkflowDefinition): WorkflowDefinition {
  return allNodes(definition)
    .filter((node) => node.type === 'group' && node.collapsed)
    .reduce((current, group) => setCollapsed(current, group.id, false), definition);
}

/**
 * The instance whose function holds the failure of the record: the first id of the `path` of the error. A failure with no path is
 * not inside a component.
 */
function failedInstance(trace: Schemas['UnitRunTrace']): string | null {
  return trace.error?.path?.[0] ?? null;
}

/**
 * The component that failed opens and the others stay closed (E12-30): the read-only canvas cannot expand an instance by saving it,
 * so the copy on screen says which opens first. Only the copy changes; the definition is never saved. An instance without a version
 * (nothing pinned to read) is left as it is.
 */
function withFailedComponentOpen(definition: WorkflowDefinition, trace: Schemas['UnitRunTrace']): WorkflowDefinition {
  const failed = failedInstance(trace);
  const set = (nodes: WorkflowDefinition['root']['nodes']): WorkflowDefinition['root']['nodes'] =>
    nodes.map((node) => {
      if (node.type === 'group') return { ...node, nodes: set(node.nodes) };
      if (node.type !== 'component' || node.ref.version === null) return node;
      return { ...node, collapsed: node.id !== failed };
    });
  if (allNodes(definition).every((node) => node.type !== 'component')) return definition;
  return { ...definition, root: { ...definition.root, nodes: set(definition.root.nodes) } };
}

/**
 * The frozen definition on the canvas of the editor, in read-only (no toolbar, no menu, no moving), with the values of the
 * record in place of the last "Calcular". The links come from `analysis`; without it, the blocks show alone. The selection
 * follows `selectedNodeId` and a block chosen on the canvas goes to `onSelectNode`. Needs `ApiProvider`, `QueryClientProvider`
 * (the session) and `FluxoRoot`.
 */
export function RecordCanvas({ workflowId, definition, analysis, trace, symbols, components, selectedNodeId, onSelectNode, onOpenNode }: RecordCanvasProps) {
  const shown = useMemo(() => withFailedComponentOpen(withOpenGroups(definition), trace), [definition, trace]);
  const draft = useMemo<Draft>(
    () => ({
      workflow_id: workflowId,
      revision: 0,
      definition: shown,
      // A problem of the frozen definition today (the catalog changed since) says nothing about this record: none is shown.
      problems: [],
      symbols: analysis?.symbols ?? [],
      dependencies: analysis?.dependencies ?? [],
      order: analysis?.order ?? [],
      groups: analysis?.groups ?? [],
      components: analysis?.components ?? [],
      workflow_dependencies: analysis?.workflow_dependencies ?? [],
      updated_at: '',
      updated_by: { id: '', name: '' },
    }),
    [workflowId, shown, analysis],
  );
  const external = useMemo<ExternalRun>(() => {
    // The types of the record win over the ones of the analysis (the catalog of today), as in the trace drawer.
    const types = [...(analysis?.symbols ?? []), ...symbols];
    return { views: runViews({ revision: 0, definition: shown, symbols: types, trace }, components) };
  }, [analysis, symbols, shown, trace, components]);

  return (
    <ExternalRunContext.Provider value={external}>
      {/* The analysis may come after the canvas (or after a failure): the provider takes it, and the canvas stays mounted. */}
      <DraftEditorProvider draft={draft} readOnly followAnalysis>
        <SelectionBridge selectedNodeId={selectedNodeId} onSelectNode={onSelectNode} />
        <WorkflowCanvas onOpenProperties={() => onOpenNode?.()} />
      </DraftEditorProvider>
    </ExternalRunContext.Provider>
  );
}

/**
 * Keeps the canvas selection (the editor's) and the screen's together: a change of `selectedNodeId` selects the block on
 * the canvas; a block chosen on the canvas goes to `onSelectNode`. Whichever changed last wins, so they never bounce.
 */
function SelectionBridge({ selectedNodeId, onSelectNode }: { selectedNodeId: string | null; onSelectNode: (nodeId: string | null) => void }) {
  const { selection, select } = useDraftEditor();
  const known = useRef<string | null | undefined>(undefined);
  const latest = useRef(onSelectNode);
  latest.current = onSelectNode;
  const onCanvas = nodeIdOf(selection.item);

  useEffect(() => {
    if (selectedNodeId !== known.current) {
      // The screen changed it (the first block, "Abrir bloco" in the error): the canvas follows.
      known.current = selectedNodeId;
      if (onCanvas !== selectedNodeId && !sameItem(itemOf(selectedNodeId), selection.item)) select(itemOf(selectedNodeId));
      return;
    }
    if (onCanvas !== selectedNodeId) {
      // The canvas changed it: the screen follows.
      known.current = onCanvas;
      latest.current(onCanvas);
    }
  }, [selectedNodeId, onCanvas, selection.item, select]);
  return null;
}
