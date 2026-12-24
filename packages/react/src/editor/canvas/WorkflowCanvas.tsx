import {
  Background,
  BackgroundVariant,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useReactFlowStoreApi,
  type Edge,
  type OnNodesChange,
  type OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Button, EmptyState, type MenuItem } from '../../design-system';
import {
  COLLAPSE_COMPONENT_ACTION,
  EXPAND_COMPONENT_ACTION,
  NO_VERSION_REASON,
  OPEN_COMPONENT_ACTION,
  componentLabel,
  expandedText,
  openComponent,
  setComponentCollapsed,
  useComponentNavigation,
} from '../component-instance';
import { READ_ONLY_REASON, WORKFLOW_ITEM, sameItem, useDraftEditor, type EditorItem, type WorkflowDefinition } from '../draft';
import {
  COLLAPSE_ACTION,
  EXPAND_ACTION,
  GROUP_ACTION,
  GROUP_CONTENT,
  MOVE_TO_GROUP_ACTION,
  MoveToGroupDialog,
  NOT_IN_GROUP_REASON,
  NO_TARGET_GROUP_REASON,
  TAKE_OUT_OF_GROUP_ACTION,
  UNGROUP_ACTION,
  collapsedText,
  findEntry,
  findGroup,
  findNode,
  groupLabel,
  groupNodes,
  groupReason,
  groupSizes,
  groupedText,
  isGroup,
  moveTargets,
  moveToGroup,
  movedToGroupText,
  pickedText,
  setCollapsed,
  takeOutOfGroup,
  takenOutText,
  ungroup,
  ungroupedText,
  type GroupNode,
  type Size,
} from '../groups';
import { usePanelWidths } from '../layout';
import { nodeSize, rememberSize } from '../placement';
import { isToolbarCompact, useCanvasWidth, useToolbarPlacement } from './useCanvasWidth';
import type { SourceOrigin } from '../dependencies/origin';
import { useProblemCounts } from '../problems';
import { BATCH_SOURCE_PATH, isBatchSourceCode } from '../sources/batch-source';
import { withNewSourceSetup, type NewSourceSetup, type SourceMode } from '../sources';
import { NewStateBlockDialog, type StateNode } from '../states';
import { addBlock, moveBlocks, newBlock, newSourceBlock, placeBlock, type Position } from './blocks';
import { useBlockRemoval } from './BlockRemoval';
import { useAnnouncement } from './announcement';
import { keep, useStableList, type KeptObjects } from './keptObjects';
import { INPUTS_ID, OUTPUT_ID, canvasGraph, type Block, type CanvasGraph, type NewBlockKind } from './graph';
import { BlocksIcon, FitIcon, ZoomInIcon, ZoomOutIcon } from './icons';
import {
  BLOCK_KEYS_HELP,
  BLOCK_KEYS_HELP_READ_ONLY,
  STATE_OUTSIDE_GROUPS_REASON,
  blockAddedText,
  blockLabel,
  linkLabel,
  movedText,
} from './messages';
import { NODE_TYPES, type CanvasNode } from './nodes';
import { NewSourceDialog } from './NewSourceDialog';
import { FIT_MIN_ZOOM, FIT_VIEW, MIN_ZOOM, fitViewport } from './fitView';
import { useFitOnResize } from './useFitOnResize';
import { NodeMenu, NodeMenuContext, type NodeMenuState } from './NodeMenu';
import { CanvasToolbar } from './CanvasToolbar';
import { RUN_CLEARED_TEXT, RUN_SHOWN_TEXT, withRunStatus } from './run-values/messages';
import { NodeRunMark, RunBanner, groupRuns, innerRun } from './run-values/RunValues';
import { useExternalRun } from './run-values/externalRun';
import { useRunValues } from './run-values/useRunValues';
import './canvas.css';

/** One arrow press moves the block this far; with Shift, four times as far. */
export const ARROW_STEP = 8;

const ARROWS: Readonly<Record<string, Position>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/** A node inside a group stays in the group's content area while it is dragged. */
const INSIDE_GROUP: [[number, number], [number, number]] = [
  [GROUP_CONTENT.x, GROUP_CONTENT.y],
  [Infinity, Infinity],
];

const NO_PICK: ReadonlySet<string> = new Set();

export interface WorkflowCanvasProps {
  /**
   * Enter on a block (or on a bar): its properties should take the focus. Called after the item is selected. Without it,
   * the focus goes to the first field of the editor's Propriedades panel, when there is one.
   */
  onOpenProperties?: (item: EditorItem) => void;
}

/**
 * The workflow canvas (React Flow; estilos.md §8, §11 and §15): the Calculation, Decision Table, Fonte and Estado blocks and the
 * groups (E5-19), with groups inside groups, the Entradas and Saída bars and the links derived from the analysis
 * (`symbols`, `dependencies` and the `groups` of the analysis, never drawn by hand); the floating toolbar that includes
 * blocks and groups them; the zoom and, from 1281px of module width up, the minimap.
 * Moving a node saves its `position`; Delete removes it after the confirmation that says how many blocks use its output.
 * Shift + clique, Shift + Espaço and the lasso (Shift + arrastar no fundo) pick the blocks to group; the menu of each
 * node ("Mais ações", the right click or Shift + F10) groups, ungroups and moves a block into or out of a group (never by
 * dragging, E5-19). Keyboard: Tab goes through the nodes, the arrows move, Enter opens the properties and Esc clears the
 * selection. Read-only: no toolbar, no menu, no moving and no removing. After a "Calcular", each node shows what the last
 * run gave (E5-21), with the banner "Os valores são do último cálculo" and "Limpar"; any edit clears them. The selection is the editor's
 * (`useDraftEditor`), shared with the layers and the properties. Needs the `DraftEditorProvider` and `FluxoRoot`.
 */
export function WorkflowCanvas(props: WorkflowCanvasProps) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}

function flowId(item: EditorItem): string | null {
  if (item.type === 'node') return item.id;
  if (item.type === 'inputs') return INPUTS_ID;
  if (item.type === 'output') return OUTPUT_ID;
  return null;
}

function itemOf(id: string): EditorItem {
  if (id === INPUTS_ID) return { type: 'inputs' };
  if (id === OUTPUT_ID) return { type: 'output' };
  return { type: 'node', id };
}

function isBar(id: string): boolean {
  return id === INPUTS_ID || id === OUTPUT_ID;
}

/** Whether the rectangle (on screen) is under one of the controls that float over the canvas. */
function underControls(frame: HTMLElement | null, rect: { left: number; top: number; width: number; height: number }): boolean {
  const controls = frame?.querySelectorAll('.fc-canvas-toolbar, .fc-canvas-view, .fc-canvas-minimap, .fc-run-banner-panel') ?? [];
  return [...controls].some((control) => {
    const other = control.getBoundingClientRect();
    return rect.left < other.right && other.left < rect.left + rect.width && rect.top < other.bottom && other.top < rect.top + rect.height;
  });
}

/** The first element the keyboard reaches inside the editor's Propriedades panel. */
function focusProperties(from: HTMLElement | null) {
  const panel = from?.closest('.fc-editor')?.querySelector<HTMLElement>('.fc-editor-properties');
  const target = panel?.querySelector<HTMLElement>(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  );
  target?.focus();
}

/**
 * Why the nodes `ids` cannot go into a group: an Estado block among them only holds in the root group (E9-24, D60). The
 * analysis still says `state_outside_root` for a definition that comes from the API with one inside a group.
 */
function stateInGroupReason(definition: WorkflowDefinition, ids: readonly string[]): string | null {
  return ids.some((id) => findNode(definition, id)?.type === 'state') ? STATE_OUTSIDE_GROUPS_REASON : null;
}

/** Why Agrupar is disabled for `ids`: an Estado block among them, or the reasons of the groups. */
function groupingReason(definition: WorkflowDefinition, ids: readonly string[]): string | null {
  return stateInGroupReason(definition, ids) ?? groupReason(definition, ids);
}

type CanvasGraphInput = Parameters<typeof canvasGraph>;

/**
 * The canvas graph, keeping the same objects for what did not change since the previous one (see `canvasGraph`), so
 * the node of an untouched block keeps its identity and `memo` skips drawing it again.
 */
function useStableGraph(
  definition: CanvasGraphInput[0],
  symbols: CanvasGraphInput[1],
  dependencies: CanvasGraphInput[2],
  interfaces: CanvasGraphInput[4],
): CanvasGraph {
  const previous = useRef<CanvasGraph | null>(null);
  const graph = useMemo(
    () => canvasGraph(definition, symbols, dependencies, previous.current, interfaces),
    [definition, symbols, dependencies, interfaces],
  );
  // Remembered after the commit, so building the graph has no side effect.
  useEffect(() => {
    previous.current = graph;
  }, [graph]);
  return graph;
}

/** Where a node is drawn by React Flow: inside a group, from the group's corner (its content area starts further in). */
function flowPosition(position: Position, parent: string | null): Position {
  return parent === null ? position : { x: GROUP_CONTENT.x + position.x, y: GROUP_CONTENT.y + position.y };
}

/** Back from React Flow: the `position` of the definition. */
function definitionPosition(position: Position, parent: string | undefined): Position {
  const x = Math.round(position.x);
  const y = Math.round(position.y);
  return parent ? { x: x - GROUP_CONTENT.x, y: y - GROUP_CONTENT.y } : { x, y };
}

function Canvas({ onOpenProperties }: WorkflowCanvasProps) {
  const { definition, symbols, dependencies, groups, problems, selection, select, change, readOnly } = useDraftEditor();
  const counts = useProblemCounts();
  // A workflow função calls its root Input and Output "Entradas do componente" and "Saídas do componente" (D240).
  const isFunction = definition.kind === 'function';
  const inputsTitle = isFunction ? 'Entradas do componente' : 'Entradas';
  const outputTitle = isFunction ? 'Saídas do componente' : 'Saída';
  const flow = useReactFlow();
  const store = useReactFlowStoreApi();
  const frame = useRef<HTMLDivElement>(null);
  // Fits the whole graph in the area. The navigation limit (MIN_ZOOM) is not lowered: only while the fit runs, the zoom
  // floor goes down to FIT_MIN_ZOOM, because a wide graph in a narrow area needs less than MIN_ZOOM to show whole.
  const fitWhole = () => {
    const nodes = flow.getNodes();
    const area = frame.current?.getBoundingClientRect();
    if (nodes.length === 0 || !area || area.width === 0 || area.height === 0) return;
    const { setMinZoom } = store.optionsStore.getState();
    const view = fitViewport(flow.getNodesBounds(nodes), area);
    setMinZoom(FIT_MIN_ZOOM);
    void flow.setViewport(view).finally(() => setMinZoom(MIN_ZOOM));
  };
  const narrowPanels = usePanelWidths(frame) === 'narrow';
  // The toolbar goes by the width of the canvas itself (D277): the panels are always open beside it.
  const compact = isToolbarCompact(useCanvasWidth(frame));
  const toolbarPlacement = useToolbarPlacement(frame, compact);
  // The area may reach its final size after the first fit (panels, window): fits again until the person moves the view.
  const onMoveStart = useFitOnResize(frame, fitWhole);
  const [measured, setMeasured] = useState<ReadonlyMap<string, Size>>(() => new Map());
  const [dragged, setDragged] = useState<ReadonlyMap<string, Position>>(() => new Map());
  const [announcement, setAnnouncement] = useAnnouncement();
  const [openProperties, setOpenProperties] = useState(0);
  // The blocks picked to group (Shift + clique, Shift + Espaço, the lasso). Only the canvas has it: the editor's selection
  // stays one item.
  const [pickedIds, setPickedIds] = useState<ReadonlySet<string>>(NO_PICK);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // Read only: Expandir and Recolher of a component only change what this screen shows, so they are kept here, not in the draft.
  const [shownCollapsed, setShownCollapsed] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const navigation = useComponentNavigation();
  const [moving, setMoving] = useState<string | null>(null);
  // The Fonte dialog, open in the mode of the tool that opened it (Fonte: Linear; Fonte Múltiplo: Múltiplo).
  const [addingSource, setAddingSource] = useState<SourceMode | null>(null);
  // The toolbar button that opened a dialog (Fonte, Fonte Múltiplo, Estado): the focus goes back to it.
  const toolButton = useRef<HTMLElement | null>(null);
  // The "Estado" button asks for the state first, in "Novo bloco de Estado" (E9-24), with the center of the view then.
  const [addingState, setAddingState] = useState<Position | null>(null);
  // The selection came from the canvas itself (no need to bring the block into view).
  const selectedHere = useRef(false);
  const lasso = useRef<Set<string> | null>(null);
  const nodeCache = useRef<KeptObjects<CanvasNode>>(new Map());
  const edgeCache = useRef<KeptObjects<Edge>>(new Map());

  const graph = useStableGraph(definition, symbols, dependencies, groups);
  // The values of the last "Calcular", while the definition on screen is the one that ran (E5-21).
  const runValues = useRunValues();
  const runViews = runValues.views;
  // On the "Depurar" screen the values are of a stored record, not of the last "Calcular": the names say so.
  const ofRecord = useExternalRun() !== null;
  const runsOfGroups = useMemo(() => groupRuns(runViews), [runViews]);
  const selectedId = flowId(selection.item);
  // A picked block removed since (Ctrl Z, Delete) is no longer picked; read-only picks nothing.
  const picked = useMemo(() => {
    if (readOnly || pickedIds.size === 0) return NO_PICK;
    const present = new Set(graph.order);
    const kept = [...pickedIds].filter((id) => present.has(id));
    return kept.length === pickedIds.size ? pickedIds : new Set(kept);
  }, [pickedIds, graph.order, readOnly]);

  // The size of each group: what is inside it, measured (or the size of a block, before the canvas measures it).
  const sizes = useMemo(() => {
    const rows = new Map(graph.groups.map((view) => [view.group.id, { inputs: view.inputs.length, outputs: view.outputs.length }]));
    return groupSizes(definition.root.nodes, (group) => rows.get(group.id) ?? { inputs: 0, outputs: group.outputs.length }, (id) =>
      measured.get(id),
    );
  }, [definition, graph.groups, measured]);

  // What the placement rule sees of the measured canvas, here and from "Inserir componente".
  useEffect(() => {
    for (const node of definition.root.nodes) rememberSize(definition, node, sizes.get(node.id) ?? measured.get(node.id));
    rememberSize(definition, 'inputs', measured.get(INPUTS_ID));
    rememberSize(definition, 'output', measured.get(OUTPUT_ID));
  }, [definition, sizes, measured]);

  // The latest state, read by the handlers and the menu, so they keep their identity while it changes.
  const latest = useRef({ definition, dependencies, picked, selection: selection.item, readOnly });
  latest.current = { definition, dependencies, picked, selection: selection.item, readOnly };

  const choose = useCallback(
    (item: EditorItem) => {
      if (sameItem(item, latest.current.selection)) return;
      selectedHere.current = true;
      select(item);
    },
    [select],
  );

  const toggleCollapsed = useCallback(
    (id: string, collapsed: boolean) => {
      const group = findGroup(latest.current.definition, id);
      if (!group) return;
      change((current) => setCollapsed(current, id, collapsed));
      setAnnouncement(collapsedText(group.name || group.id, collapsed));
    },
    [change, setAnnouncement],
  );

  /** Expandir and Recolher of a component instance: `collapsed` in the draft (one undo step), or only on this screen when read only. */
  const toggleComponent = useCallback(
    (id: string, collapsed: boolean) => {
      const node = findNode(latest.current.definition, id);
      if (!node || node.type !== 'component') return;
      if (latest.current.readOnly) setShownCollapsed((current) => new Map(current).set(id, collapsed));
      else change((current) => setComponentCollapsed(current, id, collapsed));
      setAnnouncement(expandedText(node.name || id, !collapsed));
    },
    [change, setAnnouncement],
  );

  const builtNodes = useMemo<CanvasNode[]>(() => {
    const cache = nodeCache.current;
    const cached = (id: string, parts: readonly unknown[], make: () => CanvasNode) => keep(cache, id, parts, make);
    const draggable = !readOnly;
    // With a batch source the bar is the Fonte do lote: the problems of the source (by `path` or by code) count on it too.
    const batchSource = definition.root.batch_source ?? null;
    const inputsProblems =
      counts.inputs + (batchSource ? problems.filter((problem) => problem.path?.startsWith(BATCH_SOURCE_PATH) || isBatchSourceCode(problem)).length : 0);
    const outputProblems = counts.output;
    const { x: ix, y: iy } = graph.inputsPosition;
    const { x: ox, y: oy } = graph.outputPosition;
    const inputs = cached(INPUTS_ID, [graph.inputs, inputsProblems, selectedId === INPUTS_ID, measured.get(INPUTS_ID), ix, iy, batchSource, symbols], () => ({
      id: INPUTS_ID,
      type: 'inputs',
      position: { x: ix, y: iy },
      data: { rows: graph.inputs, problems: inputsProblems, batchSource, symbols, title: inputsTitle },
      selected: selectedId === INPUTS_ID,
      selectable: false,
      measured: measured.get(INPUTS_ID),
      draggable: false,
      deletable: false,
      ariaLabel: batchSource ? 'Fonte do lote' : inputsTitle,
      domAttributes: { 'aria-current': selectedId === INPUTS_ID ? 'true' : undefined },
    }));
    const blockViews = new Map(graph.blocks.map((view) => [view.block.id, view]));
    const groupViews = new Map(graph.groups.map((view) => [view.group.id, view]));
    const componentViews = new Map(graph.components.map((view) => [view.component.id, view]));
    const toggle = readOnly ? null : toggleCollapsed;
    const menu = readOnly ? undefined : NodeMenu;
    // The DOM order is the Tab order: Entradas, the nodes in the order of the tree (a group before what is inside it), Saída.
    const nodes = graph.order.map((id): CanvasNode => {
      const problems = counts.byNode.get(id) ?? 0;
      const selected = selectedId === id || picked.has(id);
      const own = selectedId === id;
      const group = groupViews.get(id);
      if (group) {
        const size = sizes.get(id);
        const position = dragged.get(id) ?? flowPosition(group.group.position, group.parent);
        const run = runsOfGroups.get(id) ?? null;
        return cached(id, [group, problems, selected, own, size, position, draggable, toggle, menu, run], () => ({
          id,
          type: 'groupBox',
          position,
          parentId: group.parent ?? undefined,
          extent: group.parent ? INSIDE_GROUP : undefined,
          hidden: group.hidden,
          width: size?.width,
          height: size?.height,
          data: { view: group, problems, onToggle: toggle, toggleReason: READ_ONLY_REASON, menu, run },
          selected,
          measured: size,
          draggable,
          deletable: false,
          ariaLabel: withRunStatus(groupLabel(group.group.name || id, group.blockCount, group.group.collapsed, problems), runViews?.nodes.get(id)?.status, ofRecord),
          domAttributes: { 'aria-current': own ? 'true' : undefined },
        }));
      }
      const instance = componentViews.get(id);
      if (instance) {
        const position = dragged.get(id) ?? flowPosition(instance.component.position, instance.parent);
        const collapsed = readOnly ? (shownCollapsed.get(id) ?? instance.component.collapsed) : instance.component.collapsed;
        const expanded = !collapsed && instance.component.ref.version !== null;
        const run = runViews?.nodes.get(id) ?? null;
        return cached(id, [instance, problems, selected, own, measured.get(id), position, draggable, collapsed, menu, runViews], () => ({
          id,
          type: 'component',
          position,
          parentId: instance.parent ?? undefined,
          extent: instance.parent ? INSIDE_GROUP : undefined,
          hidden: instance.hidden,
          data: {
            view: instance,
            problems,
            collapsed,
            onToggle: toggleComponent,
            menu,
            runStatus: run?.status,
            runMark: run ? <NodeRunMark status={run.status} /> : undefined,
            innerRun: runViews ? innerRun(runViews) : undefined,
          },
          selected,
          measured: measured.get(id),
          draggable,
          deletable: false,
          ariaLabel: withRunStatus(componentLabel(instance.component.name || id, instance.component.ref.version, expanded, problems), run?.status, ofRecord),
          domAttributes: { 'aria-current': own ? 'true' : undefined },
        }));
      }
      const view = blockViews.get(id)!;
      const position = dragged.get(id) ?? flowPosition(view.block.position, view.parent);
      const run = runViews?.nodes.get(id) ?? null;
      return cached(id, [view, problems, selected, own, measured.get(id), position, draggable, run], () => ({
        id,
        type: 'block',
        position,
        parentId: view.parent ?? undefined,
        extent: view.parent ? INSIDE_GROUP : undefined,
        hidden: view.hidden,
        data: { view, problems, run },
        selected,
        measured: measured.get(id),
        draggable,
        deletable: false,
        ariaLabel: withRunStatus(blockLabel(view.block.name, view.block, problems, view.origin?.text), run?.status, ofRecord),
        domAttributes: { 'aria-current': own ? 'true' : undefined },
      }));
    });
    const output = cached(OUTPUT_ID, [graph.output, outputProblems, selectedId === OUTPUT_ID, measured.get(OUTPUT_ID), ox, oy], () => ({
      id: OUTPUT_ID,
      type: 'output',
      position: { x: ox, y: oy },
      data: { rows: graph.output, problems: outputProblems, title: outputTitle },
      selected: selectedId === OUTPUT_ID,
      selectable: false,
      measured: measured.get(OUTPUT_ID),
      draggable: false,
      deletable: false,
      ariaLabel: outputTitle,
      domAttributes: { 'aria-current': selectedId === OUTPUT_ID ? 'true' : undefined },
    }));
    return [inputs, ...nodes, output];
  }, [
    graph,
    counts,
    definition.root.batch_source,
    inputsTitle,
    outputTitle,
    problems,
    symbols,
    selectedId,
    picked,
    measured,
    dragged,
    readOnly,
    sizes,
    toggleCollapsed,
    toggleComponent,
    shownCollapsed,
    runViews,
    runsOfGroups,
    ofRecord,
  ]);
  const nodes = useStableList(nodeCache.current, builtNodes);

  const builtEdges = useMemo<Edge[]>(() => {
    const names = new Map<string, string>([
      [INPUTS_ID, inputsTitle],
      [OUTPUT_ID, outputTitle],
    ]);
    for (const view of graph.blocks) names.set(view.block.id, view.block.name || view.block.id);
    for (const view of graph.groups) names.set(view.group.id, view.group.name || view.group.id);
    for (const view of graph.components) names.set(view.component.id, view.component.name || view.component.id);
    // The bars of a group, seen from inside it: "Input de Pontuação", "Output de Pontuação".
    const end = (id: string, handle: string) => {
      const name = names.get(id) ?? id;
      if (handle.startsWith('inner-in:')) return `Input de ${name}`;
      if (handle.startsWith('inner-out:')) return `Output de ${name}`;
      return name;
    };
    const cache = edgeCache.current;
    return graph.links.map((link) => {
      const active = selectedId !== null && (link.source === selectedId || link.target === selectedId);
      const source = end(link.source, link.sourceHandle);
      const target = end(link.target, link.targetHandle);
      return keep(cache, link.id, [link, active, source, target], () => ({
        id: link.id,
        source: link.source,
        sourceHandle: link.sourceHandle,
        target: link.target,
        targetHandle: link.targetHandle,
        className: active ? 'fc-canvas-link fc-canvas-link-active' : 'fc-canvas-link',
        selectable: false,
        focusable: false,
        deletable: false,
        interactionWidth: 0,
        zIndex: active ? 1 : 0,
        ariaLabel: linkLabel(link.name, source, target),
      }));
    });
  }, [graph.blocks, graph.groups, graph.components, graph.links, selectedId, inputsTitle, outputTitle]);
  const edges = useStableList(edgeCache.current, builtEdges);

  const nodeElement = (id: string) => frame.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`) ?? null;

  /** Shift + clique or Shift + Espaço: the node joins the blocks picked to group, or leaves them. */
  const togglePick = useCallback(
    (id: string) => {
      const current = latest.current;
      const next = new Set(current.picked);
      // The block selected before the first Shift + clique is picked too: two Shift + cliques are not needed for two.
      if (next.size === 0 && current.selection.type === 'node' && current.selection.id !== id) next.add(current.selection.id);
      if (next.has(id)) next.delete(id);
      else {
        next.add(id);
        choose(itemOf(id));
      }
      setPickedIds(next);
      setAnnouncement(pickedText(next.size));
    },
    [choose, setAnnouncement],
  );

  const onNodeClick = useCallback(
    (event: MouseEvent, node: CanvasNode) => {
      if (event.shiftKey && !readOnly && !isBar(node.id)) {
        togglePick(node.id);
        return;
      }
      if (latest.current.picked.size > 0) setPickedIds(NO_PICK);
      choose(itemOf(node.id));
    },
    [choose, togglePick, readOnly],
  );
  const onPaneClick = useCallback(() => {
    if (latest.current.picked.size > 0) setPickedIds(NO_PICK);
    choose(WORKFLOW_ITEM);
  }, [choose]);

  const removal = useBlockRemoval({
    announce: setAnnouncement,
    focusAfterRemoval: (neighbour) => (neighbour === null ? null : nodeElement(neighbour)) ?? frame.current,
    focusOnCancel: (id) => nodeElement(id) ?? frame.current,
  });
  const keysHelp = readOnly ? BLOCK_KEYS_HELP_READ_ONLY : BLOCK_KEYS_HELP;
  const ariaLabelConfig = useMemo(
    () => ({
      'node.a11yDescription.default': keysHelp,
      'node.a11yDescription.keyboardDisabled': keysHelp,
      'node.a11yDescription.ariaLiveMessage': () => '',
      'edge.a11yDescription.default': 'As ligações vêm da análise do rascunho: mostram o que cada bloco lê.',
      'minimap.ariaLabel': 'Minimapa',
      'handle.ariaLabel': 'Porta',
    }),
    [keysHelp],
  );

  // The nodes there were at the last change of the graph: one not among them was just included.
  const knownNodes = useRef<ReadonlySet<string>>(new Set(graph.order));

  // Selected somewhere else (the layers, the Problems tab) or just included: bring the block into view when it is out of
  // it. A new one also counts as out of view under the floating controls.
  useEffect(() => {
    if (selectedHere.current) {
      selectedHere.current = false;
      return;
    }
    if (selection.item.type !== 'node') return;
    const node = flow.getInternalNode(selection.item.id);
    const box = frame.current?.getBoundingClientRect();
    if (!node || !box || box.width === 0 || box.height === 0) return;
    const { x, y, zoom } = flow.getViewport();
    // A node just included is not measured yet.
    const added = !knownNodes.current.has(selection.item.id);
    const included = added ? findNode(latest.current.definition, selection.item.id) : undefined;
    const estimated = included ? nodeSize(included) : undefined;
    const width = node.measured.width ?? estimated?.width ?? 0;
    const height = node.measured.height ?? estimated?.height ?? 0;
    const { x: nodeX, y: nodeY } = node.internals.positionAbsolute;
    const left = nodeX * zoom + x;
    const top = nodeY * zoom + y;
    const inside = left >= 0 && top >= 0 && left + width * zoom <= box.width && top + height * zoom <= box.height;
    const rect = { left: box.left + left, top: box.top + top, width: width * zoom, height: height * zoom };
    if (!inside || (added && underControls(frame.current, rect))) void flow.setCenter(nodeX + width / 2, nodeY + height / 2, { zoom });
  }, [selection.item, flow]);
  // After the effect above, which compares with the nodes of before.
  useEffect(() => {
    knownNodes.current = new Set(graph.order);
  }, [graph.order]);

  // Enter opened the properties: after the selection reached the panels. Only when Enter asks (the counter changes),
  // never on a selection change alone.
  const openedProperties = useRef(0);
  useEffect(() => {
    if (openProperties === openedProperties.current) return;
    openedProperties.current = openProperties;
    if (onOpenProperties) onOpenProperties(selection.item);
    else focusProperties(frame.current);
  }, [openProperties, onOpenProperties, selection.item]);

  const onNodesChange: OnNodesChange<CanvasNode> = useCallback(
    (changes) => {
      const sizesSeen = new Map<string, Size>();
      const moves = new Map<string, Position>();
      let lassoChanged = false;
      for (const item of changes) {
        if (item.type === 'dimensions' && item.dimensions) sizesSeen.set(item.id, item.dimensions);
        else if (item.type === 'position' && item.position && item.dragging) moves.set(item.id, item.position);
        else if (item.type === 'select' && lasso.current && !isBar(item.id)) {
          // The lasso (Shift + arrastar no fundo) picks what it covers; React Flow's own selection is not the editor's.
          if (item.selected) lasso.current.add(item.id);
          else lasso.current.delete(item.id);
          lassoChanged = true;
        }
      }
      if (sizesSeen.size > 0) {
        setMeasured((current) => {
          let next: Map<string, Size> | null = null;
          for (const [id, size] of sizesSeen) {
            const known = current.get(id);
            if (known && known.width === size.width && known.height === size.height) continue;
            next ??= new Map(current);
            next.set(id, { width: size.width, height: size.height });
          }
          return next ?? current;
        });
      }
      if (moves.size > 0) setDragged((current) => new Map([...current, ...moves]));
      if (lassoChanged && lasso.current && !readOnly) setPickedIds(new Set(lasso.current));
    },
    [readOnly],
  );

  const onSelectionStart = useCallback(() => {
    lasso.current = new Set();
  }, []);
  const onSelectionEnd = useCallback(() => {
    const found = lasso.current;
    lasso.current = null;
    if (!found || readOnly) return;
    setPickedIds(new Set(found));
    setAnnouncement(pickedText(found.size));
  }, [readOnly, setAnnouncement]);

  const onNodeDragStart: OnNodeDrag<CanvasNode> = useCallback(
    (_, node) => {
      // Dragging one of the picked blocks moves them all (React Flow moves the selected ones together).
      if (!latest.current.picked.has(node.id)) choose(itemOf(node.id));
    },
    [choose],
  );

  /** A drag ended: the `position` of each node moved goes to the draft (inside a group, from its content area). */
  const saveDragged = useCallback(
    (movedNodes: readonly CanvasNode[]) => {
      const positions = new Map<string, Position>();
      for (const node of movedNodes) {
        if (node.type === 'block' || node.type === 'groupBox' || node.type === 'component') positions.set(node.id, definitionPosition(node.position, node.parentId));
      }
      change((current) => moveBlocks(current, positions));
      setDragged(new Map());
    },
    [change],
  );
  const onNodeDragStop: OnNodeDrag<CanvasNode> = useCallback((_, __, movedNodes) => saveDragged(movedNodes), [saveDragged]);
  const onSelectionDragStop = useCallback((_: unknown, movedNodes: CanvasNode[]) => saveDragged(movedNodes), [saveDragged]);

  const moveByKeyboard = (id: string, direction: Position, factor: number) => {
    const entry = findEntry(definition, id);
    if (!entry) return;
    let moved: { name: string; position: Position } | null = null;
    // From the latest definition (presses faster than the screen still add up). Presses in a row (less than 1 s apart)
    // become one undo step.
    change(
      (current) => {
        const node = findNode(current, id);
        if (!node) return current;
        const position = {
          x: node.position.x + direction.x * ARROW_STEP * factor,
          y: node.position.y + direction.y * ARROW_STEP * factor,
        };
        const next = moveBlocks(current, new Map([[id, position]]));
        moved = { name: node.name, position: findNode(next, id)?.position ?? position };
        return next;
      },
      { mergeKey: `${entry.path}.position` },
    );
    const done = moved as { name: string; position: Position } | null;
    if (done) setAnnouncement(movedText(done.name, done.position.x, done.position.y));
  };

  // The group actions: one undo step each, announced, and the selection on what was made.
  const groupThese = useCallback(
    (ids: readonly string[]) => {
      let made: GroupNode | null = null;
      change((current) => {
        if (stateInGroupReason(current, ids)) return current;
        const grouped = groupNodes(current, ids, latest.current.dependencies);
        if (!grouped) return current;
        made = grouped.group;
        return grouped.definition;
      });
      const group = made as GroupNode | null;
      if (!group) return;
      setPickedIds(NO_PICK);
      choose({ type: 'node', id: group.id });
      setAnnouncement(groupedText(group.name, group.nodes.length));
    },
    [change, choose, setAnnouncement],
  );

  const ungroupThis = useCallback(
    (id: string) => {
      const group = findGroup(latest.current.definition, id);
      if (!group) return;
      change((current) => ungroup(current, id));
      setPickedIds(NO_PICK);
      choose(WORKFLOW_ITEM);
      setAnnouncement(ungroupedText(group.name || id));
    },
    [change, choose, setAnnouncement],
  );

  const takeOut = useCallback(
    (id: string) => {
      const entry = findEntry(latest.current.definition, id);
      const holder = entry?.parent ? findGroup(latest.current.definition, entry.parent) : undefined;
      if (!entry || !holder) return;
      change((current) => takeOutOfGroup(current, id));
      setAnnouncement(takenOutText(entry.node.name || id, holder.name || holder.id));
    },
    [change, setAnnouncement],
  );

  const moveInto = (id: string, groupId: string) => {
    const node = findNode(definition, id);
    const target = findGroup(definition, groupId);
    setMoving(null);
    if (!node || !target || node.type === 'state') return;
    change((current) => moveToGroup(current, id, groupId));
    setAnnouncement(movedToGroupText(node.name || id, target.name || groupId));
  };

  /** The blocks Agrupar takes: the picked ones, or the selected node. */
  const toGroup = picked.size > 0 ? [...picked] : selection.item.type === 'node' ? [selection.item.id] : [];

  const itemsFor = useCallback(
    (id: string): MenuItem[] => {
      const current = latest.current.definition;
      const entry = findEntry(current, id);
      if (!entry) return [];
      const ids = latest.current.picked.has(id) ? [...latest.current.picked] : [id];
      const items: MenuItem[] = [];
      if (isGroup(entry.node)) {
        const { collapsed } = entry.node;
        items.push({ label: collapsed ? EXPAND_ACTION : COLLAPSE_ACTION, onSelect: () => toggleCollapsed(id, !collapsed) });
      }
      if (entry.node.type === 'component') {
        const { collapsed, ref } = entry.node;
        const expanded = !collapsed && ref.version !== null;
        items.push({
          label: expanded ? COLLAPSE_COMPONENT_ACTION : EXPAND_COMPONENT_ACTION,
          onSelect: () => toggleComponent(id, expanded),
          disabledReason: !expanded && ref.version === null ? NO_VERSION_REASON : undefined,
        });
        if (navigation) items.push({ label: OPEN_COMPONENT_ACTION, onSelect: () => openComponent(navigation, ref) });
      }
      items.push({ label: GROUP_ACTION, onSelect: () => groupThese(ids), disabledReason: groupingReason(current, ids) ?? undefined });
      if (isGroup(entry.node)) items.push({ label: UNGROUP_ACTION, onSelect: () => ungroupThis(id) });
      items.push({
        label: MOVE_TO_GROUP_ACTION,
        onSelect: () => setMoving(id),
        disabledReason: stateInGroupReason(current, [id]) ?? (moveTargets(current, id).length > 0 ? undefined : NO_TARGET_GROUP_REASON),
      });
      items.push({ label: TAKE_OUT_OF_GROUP_ACTION, onSelect: () => takeOut(id), disabledReason: entry.parent ? undefined : NOT_IN_GROUP_REASON });
      return items;
    },
    [groupThese, ungroupThis, takeOut, toggleCollapsed, toggleComponent, navigation],
  );
  const menuState = useMemo<NodeMenuState | null>(
    () => (readOnly ? null : { openId: menuFor, setOpenId: setMenuFor, itemsFor }),
    [readOnly, menuFor, itemsFor],
  );

  const onNodeContextMenu = useCallback(
    (event: MouseEvent, node: CanvasNode) => {
      if (readOnly || isBar(node.id)) return;
      event.preventDefault();
      choose(itemOf(node.id));
      setMenuFor(node.id);
    },
    [readOnly, choose],
  );

  // React Flow's own keys on a node (Enter and Space select, the arrows move what it selected, Esc) give way to the
  // editor's: the selection is the editor's and every move is a change of the draft.
  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (!target.classList.contains('react-flow__node')) return;
    const id = target.dataset.id;
    if (!id) return;
    const isNode = !isBar(id);
    const arrow = ARROWS[event.key];
    const handled = (() => {
      if (event.key === ' ' && event.shiftKey) {
        if (isNode && !readOnly) togglePick(id);
        return true;
      }
      if ((event.key === 'F10' && event.shiftKey) || event.key === 'ContextMenu') {
        if (isNode && !readOnly) {
          choose(itemOf(id));
          setMenuFor(id);
        }
        return true;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        choose(itemOf(id));
        if (event.key === 'Enter') setOpenProperties((count) => count + 1);
        return true;
      }
      if (event.key === 'Escape') {
        if (picked.size > 0) setPickedIds(NO_PICK);
        choose(WORKFLOW_ITEM);
        return true;
      }
      if (arrow) {
        if (isNode && !readOnly) {
          choose(itemOf(id));
          moveByKeyboard(id, arrow, event.shiftKey ? 4 : 1);
        }
        return true;
      }
      if (event.key === 'Delete' && isNode && !readOnly) {
        choose(itemOf(id));
        removal.ask(id);
        return true;
      }
      return false;
    })();
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  /** The center of the visible area, in the canvas coordinates: where a new block goes. */
  const viewCenter = (): Position => {
    const box = frame.current?.getBoundingClientRect();
    return flow.screenToFlowPosition({ x: (box?.left ?? 0) + (box?.width ?? 0) / 2, y: (box?.top ?? 0) + (box?.height ?? 0) / 2 });
  };

  const addAtCenter = (kind: NewBlockKind) => {
    const center = viewCenter();
    let added: Block | null = null;
    // The id, the output name and the place come from the latest definition (two includes faster than the screen
    // still get different names and places).
    change((current) => {
      const block = placeBlock(current, newBlock(current, kind, center), center);
      added = block;
      return addBlock(current, block);
    });
    const block = added as Block | null;
    if (!block) return;
    select({ type: 'node', id: block.id });
    setAnnouncement(blockAddedText(block.name));
  };

  /**
   * The state is chosen in "Novo bloco de Estado": the block the dialog made goes at the end of the root group (where it
   * is valid, E9-24), at a free place near the center the view had when the button was pressed.
   */
  const addState = (block: StateNode, center: Position) => {
    let added: StateNode | null = null;
    change((current) => {
      const placed = placeBlock(current, block, center);
      added = placed;
      return addBlock(current, placed);
    });
    setAddingState(null);
    const done = added as StateNode | null;
    if (!done) return;
    select({ type: 'node', id: done.id });
    setAnnouncement(blockAddedText(done.name));
  };

  /** The dataset is chosen in the "Fonte" dialog: the block is included over its variables, at the center of the view. */
  const addSource = (origin: SourceOrigin, variables: readonly { id: string; name: string }[], setup: NewSourceSetup) => {
    const center = viewCenter();
    let added: Block | null = null;
    change((current) => {
      const linear = newSourceBlock(current, origin, variables, center);
      // The mode chosen in the dialog, with its first link and ordering (D49).
      const chosen = linear?.type === 'source' ? withNewSourceSetup(linear, setup, variables, current) : linear;
      if (!chosen) return current;
      // Placed last: its height depends on the mode.
      const block = placeBlock(current, chosen, center);
      added = block;
      return addBlock(current, block);
    });
    setAddingSource(null);
    const block = added as Block | null;
    if (!block) return;
    select({ type: 'node', id: block.id });
    setAnnouncement(blockAddedText(block.name));
  };

  // New values of a run on the canvas are announced (not when the canvas mounts with them, as after the grid closes).
  const shownViews = useRef(runViews);
  useEffect(() => {
    if (runViews !== null && shownViews.current !== runViews) setAnnouncement(RUN_SHOWN_TEXT);
    shownViews.current = runViews;
  }, [runViews, setAnnouncement]);

  // "Limpar": the values leave the canvas, which keeps the focus (the button is gone).
  const clearRun = () => {
    runValues.clear();
    setAnnouncement(RUN_CLEARED_TEXT);
    frame.current?.focus();
  };

  const movingNode = moving === null || readOnly ? undefined : findNode(definition, moving);
  // The node went away (Ctrl Z) or the editor became read-only while the dialog was open: it closes for good.
  if (moving !== null && !movingNode) setMoving(null);
  if (menuFor !== null && (readOnly || !findNode(definition, menuFor))) setMenuFor(null);

  return (
    <NodeMenuContext.Provider value={menuState}>
      <div ref={frame} className="fc-canvas" tabIndex={-1} onKeyDownCapture={onKeyDownCapture}>
        <ReactFlow<CanvasNode, Edge>
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          onNodesChange={onNodesChange}
          onNodeClick={onNodeClick}
          onNodeContextMenu={onNodeContextMenu}
          onNodeDragStart={onNodeDragStart}
          onNodeDragStop={onNodeDragStop}
          onSelectionDragStop={onSelectionDragStop}
          onSelectionStart={onSelectionStart}
          onSelectionEnd={onSelectionEnd}
          onPaneClick={onPaneClick}
          nodesDraggable={!readOnly}
          nodesConnectable={false}
          nodesFocusable
          edgesFocusable={false}
          edgesReconnectable={false}
          // Only for the lasso (Shift + arrastar no fundo): the selection of each node is the canvas's own (`selected`).
          elementsSelectable={!readOnly}
          selectNodesOnDrag={false}
          deleteKeyCode={null}
          selectionKeyCode={readOnly ? null : 'Shift'}
          multiSelectionKeyCode={null}
          zoomActivationKeyCode={null}
          panActivationKeyCode={null}
          zoomOnDoubleClick={false}
          fitView
          fitViewOptions={FIT_VIEW}
          onMoveStart={onMoveStart}
          minZoom={MIN_ZOOM}
          maxZoom={2}
          ariaLabelConfig={ariaLabelConfig}
        >
          <Background variant={BackgroundVariant.Dots} gap={16} size={1} color="var(--fc-gray-500)" />
          <Panel position="top-right" className="fc-canvas-view">
            <div className="fc-canvas-zoom" role="group" aria-label="Zoom">
              <Button variant="ghost" size="small" iconOnly label="Diminuir zoom" icon={<ZoomOutIcon size={14} />} onClick={() => void flow.zoomOut()} />
              <Button variant="ghost" size="small" iconOnly label="Aumentar zoom" icon={<ZoomInIcon size={14} />} onClick={() => void flow.zoomIn()} />
              <Button
                variant="ghost"
                size="small"
                iconOnly
                label="Ajustar à tela"
                icon={<FitIcon size={14} />}
                onClick={fitWhole}
              />
            </div>
          </Panel>
          {narrowPanels ? null : (
            <MiniMap
              position="top-right"
              className="fc-canvas-minimap"
              ariaLabel="Minimapa"
              pannable
              zoomable
              nodeBorderRadius={2}
            />
          )}
          {graph.order.length === 0 ? (
            <Panel position="top-center" className="fc-canvas-empty">
              <EmptyState
                icon={<BlocksIcon />}
                title={readOnly ? 'Nenhum bloco neste rascunho' : 'Nenhum bloco ainda'}
                description={readOnly ? undefined : 'Inclua um Cálculo ou uma Tabela de Decisão pela barra de ferramentas.'}
              />
            </Panel>
          ) : null}
          {runViews ? (
            <Panel position="top-left" className="fc-run-banner-panel">
              <RunBanner record={runViews.record} onClear={clearRun} />
            </Panel>
          ) : null}
          {readOnly ? null : (
            <Panel position="bottom-center" className={`fc-canvas-toolbar-panel fc-canvas-toolbar-panel-${toolbarPlacement}`}>
              <CanvasToolbar
                onAdd={addAtCenter}
                onAddSource={(mode) => {
                  toolButton.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                  setAddingSource(mode);
                }}
                onAddState={() => {
                  toolButton.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                  setAddingState(viewCenter());
                }}
                compact={compact}
                onGroup={() => groupThese(toGroup)}
                groupReason={groupingReason(definition, toGroup) ?? undefined}
              />
            </Panel>
          )}
        </ReactFlow>
        <div className="fc-canvas-visually-hidden" role="status" aria-live="polite">
          {announcement}
        </div>
        {removal.dialog}
        {addingSource !== null && !readOnly ? (
          <NewSourceDialog
            initialMode={addingSource}
            onCreate={addSource}
            onClose={() => setAddingSource(null)}
            focusOnClose={() => toolButton.current ?? frame.current}
          />
        ) : null}
        {addingState !== null && !readOnly ? (
          <NewStateBlockDialog
            position={addingState}
            onCreate={(block) => addState(block, addingState)}
            onClose={() => setAddingState(null)}
            focusOnClose={() => toolButton.current ?? frame.current}
          />
        ) : null}
        {movingNode ? (
          <MoveToGroupDialog
            name={movingNode.name || movingNode.id}
            targets={moveTargets(definition, movingNode.id)}
            onMove={(groupId) => moveInto(movingNode.id, groupId)}
            onClose={() => setMoving(null)}
            focusOnClose={() => nodeElement(movingNode.id) ?? frame.current}
          />
        ) : null}
      </div>
    </NodeMenuContext.Provider>
  );
}
