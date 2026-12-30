import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { Admin, ADMIN_TAB_PERMISSIONS, type AdminTab } from '../admin';
import { Audit, type AuditTab, type EntityFilter } from '../audit';
import { Catalog, CATALOG_PERMISSION, useDatasetVariables, type CatalogLocation, type CatalogTab } from '../catalog';
import { Button, EmptyState, Loading } from '../design-system';
import {
  ComponentNavigationProvider,
  Editor,
  RecordCanvas,
  UnitRunResult,
  UnsavedChangesNotice,
  VersionUnitRun,
  type ComponentNavigation,
  type UnitRunResultProps,
} from '../editor';
import {
  ExecutionList,
  ExecutionPanel,
  RecordDebug,
  ScheduleList,
  type RenderRecordAction,
  type RenderRecordCanvas,
  type RenderRecordTrace,
} from '../executions';
import { Home } from '../home';
import { useOpenNotificationBell } from '../notifications';
import { Reviews, REVIEWS_PATH } from '../reviews';
import { useSession } from '../session';
import { STATES_VIEW_PERMISSION, States, stateSearch, statesLocation, statesPath, type StatesLocation } from '../states';
import { NOT_OK_TEST_REASON, SaveAsTest, TestCases } from '../test-cases';
import { EXECUTIONS_VIEW_PERMISSION, Workflows, useWorkflow, type RenderVersionUnitRun, type WorkflowsLocation } from '../workflows';
import { ScreenBoundary } from './error-boundary';
import { useKeptExecutionChoices } from './executionChoices';
import { readRecordKey, recordSearch, SimulationRoute } from './executionLinks';
import { useModuleEvent, watchComponentization } from './events';
import { renderTestTraceFor } from './TestTraceView';
import { ExecutionsTabs } from './ExecutionsTabs';
import { AdminIcon, AuditIcon, CatalogIcon, ExecutionsIcon, HomeIcon, ReviewsIcon, StatesIcon, WorkflowsIcon } from './icons';

/** Sidebar sections (estilos.md §9). Screens without a section stay at the top of the menu. */
export type MenuSection = 'admin';

/**
 * Each section is a single item of the sidebar (shell) and a single tab (embedded mode); its screens switch through the
 * screen's own internal tabs (ADR 0027):
 * - `label`: name of the item and of the tab;
 * - `path`: route that opens the section's first allowed screen (the item and the tab point to it, and stay active on any
 *   screen of the section);
 * - `icon`: 16px Lucide icon of the sidebar item.
 */
export const SECTIONS: Record<MenuSection, { label: string; path: string; icon: ReactNode }> = {
  admin: { label: 'Administração', path: 'admin', icon: <AdminIcon /> },
};

/**
 * The screens `<FluxoCalculo>` can open through the `screen` prop. Each epic adds its own.
 * - `home`: Início, open to everyone;
 * - `catalog`: Catálogo (`connections.view`);
 * - `workflows`: Workflows, with the list, the Overview, the workflow executions and the editor (`workflows.view`);
 * - `executions`: Execuções, the tenant list and the panel of each one (`executions.view`);
 * - `states`: Estados, the list, the screen of each state and its cascade simulations (`states.view`);
 * - `reviews`: Revisões, the versions waiting for a decision and the decided ones (`workflows.view`);
 * - `audit`: Auditoria (`audit.view`);
 * - `admin`: Administração, on the first allowed area;
 * - `users`, `roles`, `integration` and `security`: Administração already on one area, each with its own permission.
 * Without the permission, the module opens on the first allowed screen.
 */
export type FluxoScreen = 'home' | 'catalog' | 'workflows' | 'executions' | 'states' | 'reviews' | 'audit' | MenuSection | AdminTab;

/** A module screen: internal route and sidebar item (shell) or tab (embedded). */
export interface ScreenDefinition {
  id: string;
  /** Screen name in the menu and in the tab: a noun, without a final period (estilos.md §10). */
  label: string;
  /** Path of the internal route, without the leading slash. */
  path: string;
  /** 16px Lucide icon of the sidebar item. A screen inside a section has no item of its own (the section has the icon). */
  icon?: ReactNode;
  /** Required permission (e.g. `audit.view`). Without it, the screen shows neither in the menu nor in the tabs, and the route does not open. */
  permission?: string;
  /**
   * Section the screen belongs to. The whole section is a single sidebar item (shell, in the menu footer) and a single tab
   * (embedded mode), and the screen itself navigates between its screens with internal tabs.
   */
  section?: MenuSection;
  /** The screen owns the routes below its path (`path/*`, e.g. the Catalog details); without it, only `path` itself opens. */
  nested?: boolean;
  /**
   * Route (without the leading slash) that shows the same `content` full screen, as a sibling of the layout (shell
   * sidebar or embedded tabs), e.g. the workflow editor (E4-20).
   */
  fullScreenPath?: string;
  content: ReactNode;
}

/** Route path of an Admin area. */
const adminPath = (tab: AdminTab) => `${SECTIONS.admin.path}/${tab}`;

/**
 * The `<Admin>` inside the module, the same in the shell and in embedded mode: each internal tab is a route, so the
 * sidebar, the address and the `screen` prop open the right area.
 */
function RoutedAdmin({ tab }: { tab: AdminTab }) {
  const navigate = useNavigate();
  return <Admin tab={tab} onTabChange={(other) => void navigate(`/${adminPath(other)}`)} />;
}

const CATALOG_PATH = 'catalog';
const CATALOG_TABS: readonly CatalogTab[] = ['connections', 'datasets', 'files'];

/**
 * Reads the Catalog location from the address: `/catalog` (the Conexões list), `/catalog/connections/:id`,
 * `/catalog/datasets` and `/catalog/datasets/:id`, `/catalog/files` and `/catalog/files/:id`.
 */
function catalogLocation(pathname: string): CatalogLocation {
  const [, , tab, id] = pathname.split('/');
  const known = CATALOG_TABS.find((candidate) => candidate === tab);
  return { tab: known ?? 'connections', id: known && id ? safeDecode(id) : null };
}

/** `decodeURIComponent` that does not throw on a malformed address (`%zz`): the id stays as typed and the API answers "not found". */
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Route path of a Catalog location (the Conexões list is the Catalog's own path). */
function catalogPath({ tab, id }: CatalogLocation): string {
  if (id) return `/${CATALOG_PATH}/${tab}/${encodeURIComponent(id)}`;
  return tab === 'connections' ? `/${CATALOG_PATH}` : `/${CATALOG_PATH}/${tab}`;
}

/** The `<Catalog>` inside the module: the tab and the open item are the route, so the sidebar and the address agree. */
function RoutedCatalog() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return <Catalog location={catalogLocation(pathname)} onLocationChange={(next) => void navigate(catalogPath(next))} />;
}

const WORKFLOWS_PATH = 'workflows';
const EDITOR_SEGMENT = 'editor';
export const WORKFLOWS_VIEW_PERMISSION = 'workflows.view';
const AUDIT_VIEW_PERMISSION = 'audit.view';

/** Route path of the workflow editor. */
export const WORKFLOW_EDITOR_PATH = `${WORKFLOWS_PATH}/:id/${EDITOR_SEGMENT}`;

const STATES_PATH = 'states';
const EXECUTIONS_SEGMENT = 'executions';
export const EXECUTIONS_PATH = 'executions';
const RECORDS_SEGMENT = 'records';
const DEBUG_SEGMENT = 'debug';
const SCHEDULES_SEGMENT = 'schedules';
const TESTS_SEGMENT = 'tests';
const VERSIONS_SEGMENT = 'versions';
const DESCRIPTION_SEGMENT = 'description';
const AUDIT_PATH = 'audit';
const CONFIGURATION_SEGMENT = 'configuration';

/**
 * Reads the Workflows location from the address: `/workflows`, `/workflows/:id`, `/workflows/:id/executions`,
 * `/workflows/:id/executions/schedules` (the Agendamentos tab), `/workflows/:id/versions`, `/workflows/:id/versions/:number`,
 * `/workflows/:id/description` and `/workflows/:id/editor`. `/workflows/:id/tests` is the module's own route (see `RoutedWorkflows`).
 */
export function workflowsLocation(pathname: string): WorkflowsLocation {
  const [, , id, segment, tab] = pathname.split('/');
  if (!id) return { view: 'list' };
  if (segment === EDITOR_SEGMENT) return { view: 'editor', id: safeDecode(id) };
  if (segment === EXECUTIONS_SEGMENT) {
    return { view: 'executions', id: safeDecode(id), tab: tab === SCHEDULES_SEGMENT ? 'schedules' : 'executions' };
  }
  if (segment === DESCRIPTION_SEGMENT) return { view: 'description', id: safeDecode(id) };
  if (segment === VERSIONS_SEGMENT) {
    // Only a whole positive number opens a version: anything else is the list (the API would answer 422 for it). A number past
    // 2^53 is not whole any more (`Number` rounds it), so it is the list too.
    const number = tab !== undefined && /^[1-9]\d*$/.test(tab) ? Number(tab) : null;
    return number === null || !Number.isSafeInteger(number) ? { view: 'versions', id: safeDecode(id) } : { view: 'version', id: safeDecode(id), number };
  }
  return { view: 'overview', id: safeDecode(id) };
}

/** Route path of a Workflows location. */
function workflowsPath(location: WorkflowsLocation): string {
  if (location.view === 'list') return `/${WORKFLOWS_PATH}`;
  const base = `/${WORKFLOWS_PATH}/${encodeURIComponent(location.id)}`;
  if (location.view === 'editor') return `${base}/${EDITOR_SEGMENT}`;
  if (location.view === 'description') return `${base}/${DESCRIPTION_SEGMENT}`;
  if (location.view === 'versions') return `${base}/${VERSIONS_SEGMENT}`;
  if (location.view === 'version') return `${base}/${VERSIONS_SEGMENT}/${String(location.number)}`;
  if (location.view === 'executions') {
    return location.tab === 'schedules' ? `${base}/${EXECUTIONS_SEGMENT}/${SCHEDULES_SEGMENT}` : `${base}/${EXECUTIONS_SEGMENT}`;
  }
  return base;
}

/** The "Calcular" of the screen of a version, drawn by the editor (workflows never imports it, ADR 0062). */
const renderVersionUnitRun: RenderVersionUnitRun = ({ workflowId, version }) => <VersionUnitRun workflowId={workflowId} version={version} />;

/** Route path of the screen of a version (the review), where Revisões, the Início and the bell take the person. */
export function versionPath(workflowId: string, number: number): string {
  return workflowsPath({ view: 'version', id: workflowId, number });
}

/** Route path of the panel of an execution. */
export function executionPath(id: string): string {
  return `/${EXECUTIONS_PATH}/${encodeURIComponent(id)}`;
}

/** Route path of the "Depurar" screen of a stored record of an execution (E11-22). */
export function debugPath(executionId: string, resultKey: string): string {
  return `${executionPath(executionId)}/${RECORDS_SEGMENT}/${encodeURIComponent(resultKey)}/${DEBUG_SEGMENT}`;
}

/** Route pattern of the "Depurar" screen, for the module to mount it full screen like the editor. */
export const DEBUG_ROUTE_PATH = `${EXECUTIONS_PATH}/:id/${RECORDS_SEGMENT}/:resultKey/${DEBUG_SEGMENT}`;

/** The record of the "Depurar" address (`/executions/:id/records/:resultKey/debug`), or `null` when the address is not that screen. */
function debugResultKey(pathname: string): string | null {
  const [, , id, records, resultKey, debug, ...rest] = pathname.split('/');
  return id && records === RECORDS_SEGMENT && resultKey && debug === DEBUG_SEGMENT && rest.every((part) => part === '') ? safeDecode(resultKey) : null;
}

/** Route path of the Agendamentos tab of a workflow, or of the tenant when the person has no access to Workflows. */
export function schedulesPath(workflowId: string, workflowsAllowed: boolean): string {
  return workflowsAllowed ? workflowsPath({ view: 'executions', id: workflowId, tab: 'schedules' }) : `/${EXECUTIONS_PATH}/${SCHEDULES_SEGMENT}`;
}

/** Route path of the screen of a state (the Estados screen, E9-30). */
export function statePath(id: string): string {
  return statesPath({ view: 'detail', id });
}

/**
 * Address of the screen of a state, with where it opens: the cascade simulation a reprocessing started (`?cascade=`) or a changed
 * key (`?key=`), E11-24 and ADR 0097. Without a target, the screen of the state as usual.
 */
function stateAddress(id: string, target?: { cascadeId?: string; key?: Record<string, string> }) {
  return { pathname: statePath(id), search: stateSearch(target ?? {}) };
}

/**
 * The `<Workflows>` inside the module: the list, the Overview, the workflow executions and the editor are the route. The
 * editor fills the module (the router mounts it outside the sidebar and the tabs) and the module hands it over, so `workflows`
 * does not depend on `editor`. With `executions`, the screens also trigger a batch ("Executar lote") and open the panel of the
 * execution (`/executions/:id`); the standalone `<Workflows>` has no executions route and goes without. With `states`, the editor
 * also opens the screen of a state ("Abrir estado", `/states/:id`); only the module has that route. With `audit` (and `audit.view`),
 * the list of versions links to the configuration audit of the workflow (`/audit/configuration`), a route only the module has.
 * The versions, their review and the Descrição are routes of the workflow in every case; the trace of a test is the one of
 * "Calcular", drawn by the editor with the definition of the draft or of the version (`renderTestTraceFor`).
 */
export function RoutedWorkflows({
  executions = false,
  states = false,
  audit = false,
}: {
  executions?: boolean;
  states?: boolean;
  audit?: boolean;
}) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const session = useSession();
  const canViewExecutions = session.hasPermission(EXECUTIONS_VIEW_PERMISSION);
  // The screen of a state takes `states.view`: without it the editor has no way to open it.
  const canOpenStates = states && session.hasPermission(STATES_VIEW_PERMISSION);
  // The panel remembers where it was opened from, so the standalone screen can go back there.
  const openExecution = executions ? (id: string) => void navigate(executionPath(id), { state: openedFrom(pathname) }) : undefined;
  const canOpenAudit = audit && session.hasPermission(AUDIT_VIEW_PERMISSION);
  // **Abrir componente** goes where the module has the routes: the screen of the pinned version, or the editor of the function.
  const componentNavigation = useMemo<ComponentNavigation>(
    () => ({
      openVersion: (workflowId, number) => void navigate(versionPath(workflowId, number)),
      openEditor: (workflowId) => void navigate(workflowsPath({ view: 'editor', id: workflowId })),
    }),
    [navigate],
  );
  const location = workflowsLocation(pathname);
  // `/workflows/:id/tests` is the module's own screen, not the workflows' one: `workflows` does not import `test-cases`.
  const [, , testsId, segment] = pathname.split('/');
  if (executions && openExecution && testsId && segment === TESTS_SEGMENT) {
    // A simulation opens the panel of its execution, which takes `executions.view`; without it the screen stays where it is.
    const open = (id: string) => {
      if (canViewExecutions) openExecution(id);
    };
    const workflowId = safeDecode(testsId);
    return (
      <TestCases
        key={testsId}
        workflowId={workflowId}
        onOpenExecution={open}
        renderTrace={renderTestTraceFor(workflowId, { kind: 'draft' })}
        onOpenComponent={componentNavigation.openEditor}
      />
    );
  }
  const screen = (
    <Workflows
      location={location}
      onLocationChange={(next) => void navigate(workflowsPath(next))}
      onOpenExecution={openExecution}
      renderTestTrace={location.view === 'version' ? renderTestTraceFor(location.id, { kind: 'version', number: location.number }) : undefined}
      renderVersionUnitRun={renderVersionUnitRun}
      onOpenAudit={canOpenAudit ? (id) => void navigate(`/${AUDIT_PATH}/${CONFIGURATION_SEGMENT}?entity=workflow&entity_id=${encodeURIComponent(id)}`) : undefined}
      renderEditor={(props) => (
        <div className="fc-module-fill">
          {/* An error while the editor draws: the message has the same **Voltar** as the arrow of the editor's bar (`props.onBack`). */}
          <ScreenBoundary back={props.onBack}>
            <ComponentRoutes workflowId={props.workflowId} navigation={componentNavigation}>
              <Editor
                {...props}
                onOpenExecution={openExecution}
                onOpenState={canOpenStates ? (id) => void navigate(statePath(id), { state: openedFrom(pathname) }) : undefined}
                onOpenTests={executions ? () => void navigate(`/${WORKFLOWS_PATH}/${encodeURIComponent(props.workflowId)}/${TESTS_SEGMENT}`) : undefined}
                onOpenVersion={(number) => void navigate(versionPath(props.workflowId, number))}
                renderTestTrace={renderTestTraceFor(props.workflowId, { kind: 'draft' })}
              />
            </ComponentRoutes>
          </ScreenBoundary>
        </div>
      )}
      renderUnsavedNotice={(props) => <UnsavedChangesNotice {...props} />}
    />
  );
  // The workflows executions route (`/workflows/:id/executions`) is only for a workflow of batch: a função has none (D233).
  const routed = (
    <SimulationRoute openExecution={openExecution} canOpenExecution={canViewExecutions}>
      {screen}
    </SimulationRoute>
  );
  return executions && canViewExecutions && location.view === 'executions' ? <FunctionExecutionsGuard workflowId={location.id}>{routed}</FunctionExecutionsGuard> : routed;
}

/**
 * The address of the executions of a workflow, opened for a workflow função: it does not run alone, so the Execuções and Agendamentos
 * tabs do not show. The text says it runs as a component and the link goes to the Visão geral. For a batch workflow (and while the
 * type is unknown, or if it cannot be read) the screen is the one of the route.
 */
function FunctionExecutionsGuard({ workflowId, children }: { workflowId: string; children: ReactNode }) {
  const workflow = useWorkflow(workflowId);
  if (workflow.isPending) {
    return (
      <div className="fc-module-page">
        <Loading label="Carregando o workflow" rows={3} />
      </div>
    );
  }
  if (workflow.data?.kind !== 'function') return children;
  return (
    <div className="fc-module-page">
      <EmptyState
        title="Um workflow função não roda sozinho; ele roda como componente."
        action={
          <Link className="fc-module-link" to={workflowsPath({ view: 'overview', id: workflowId })}>
            Visão geral
          </Link>
        }
      />
    </div>
  );
}

/**
 * What the editor of a workflow needs from the module to work with components (E12-32): the way to open one (ADR 0104). The way to
 * follow a simulation is `SimulationRoute`, around the whole screen.
 */
function ComponentRoutes({ workflowId, navigation, children }: { workflowId: string; navigation: ComponentNavigation; children: ReactNode }) {
  // **Componentizar** answers with a mutation: while this editor is open, a success tells the host app (`group_componentized`).
  const queryClient = useQueryClient();
  const emit = useModuleEvent();
  useEffect(() => watchComponentization(queryClient, workflowId, emit), [queryClient, workflowId, emit]);
  return <ComponentNavigationProvider navigation={navigation}>{children}</ComponentNavigationProvider>;
}

/**
 * The trace of a stored record is the one of "Calcular", drawn by the editor with the definition the execution froze: the
 * module hands it to the panel, because `executions` never imports `editor` (ADR 0062). Outside the editor no block is selected.
 */
/** What reading the stored trace of a record takes (the trace drawer and **Salvar como teste** there). */
const TRACES_VIEW_PERMISSION = 'traces.view';

/** The canvas of "Depurar": the frozen definition of the execution, read-only, with the values of the record (the editor draws it). */
const renderRecordCanvas: RenderRecordCanvas = (props) => <RecordCanvas {...props} />;

const renderRecordTrace: RenderRecordTrace = ({ trace, definition, symbols, components }) => (
  <RecordTrace trace={trace} definition={definition} symbols={symbols} components={components} />
);

type TraceProps = Parameters<RenderRecordTrace>[0];
type TraceSymbols = NonNullable<UnitRunResultProps['symbols']>;
type MultipleNode = Extract<TraceProps['definition']['root']['nodes'][number], { type: 'source'; mode: 'multiple' }>;

/** The Múltiplo blocks of the frozen definition, in any group. */
function multipleNodes(nodes: TraceProps['definition']['root']['nodes'], found: MultipleNode[] = []): MultipleNode[] {
  for (const node of nodes) {
    if (node.type === 'source' && node.mode === 'multiple') found.push(node);
    else if (node.type === 'group') multipleNodes(node.nodes, found);
  }
  return found;
}

type TraceParts = Pick<TraceProps, 'trace' | 'definition' | 'components'>;

/**
 * The frozen definition has no types, only the id of each variable: the types of the items come from the catalog, one
 * request per dataset (cached). A variable that left the catalog, or a catalog not read yet, leaves its item as the API wrote it.
 * One level per Múltiplo block, because a hook cannot run in a loop.
 */
function ItemTypes({ trace, definition, components, nodes, symbols }: TraceParts & { nodes: readonly MultipleNode[]; symbols: TraceSymbols }) {
  const [node, ...rest] = nodes;
  if (node === undefined) return <UnitRunResult run={trace} definition={definition} symbols={symbols} components={components} hideState />;
  return <DatasetTypes trace={trace} definition={definition} components={components} node={node} rest={rest} symbols={symbols} />;
}

function DatasetTypes({ trace, definition, components, node, rest, symbols }: TraceParts & { node: MultipleNode; rest: readonly MultipleNode[]; symbols: TraceSymbols }) {
  const variables = useDatasetVariables(node.dataset_id ?? '');
  const own: TraceSymbols[number][] = [];
  for (const output of node.outputs) {
    const variable = variables.data?.find((item) => item.id === output.variable_id);
    if (variable) {
      own.push({ name: output.name, type: variable.type, scale: variable.scale, cardinality: 'multiple', list: node.list_name, origin: 'source', node_id: node.id, group_id: null, scope: null });
    }
  }
  return <ItemTypes trace={trace} definition={definition} components={components} nodes={rest} symbols={[...symbols, ...own]} />;
}

function RecordTrace({ trace, definition, components, symbols }: TraceParts & { symbols: TraceSymbols }) {
  const nodes = useMemo(() => multipleNodes(definition.root.nodes), [definition]);
  return <ItemTypes trace={trace} definition={definition} components={components} nodes={nodes} symbols={symbols} />;
}

/**
 * The standalone `<Workflows>`: the workflow screens and, once a batch is opened, the panel of the execution, in the same
 * in-memory router (`/executions/:id` is where "Executar lote" and the list take the person).
 */
export function WorkflowsWithExecutions() {
  const { pathname } = useLocation();
  const canViewExecutions = useSession().hasPermission(EXECUTIONS_VIEW_PERMISSION);
  // The panel needs `executions.view`: without it the address does not open it and the workflow screens stay.
  return pathname.startsWith(`/${EXECUTIONS_PATH}`) && canViewExecutions ? <RoutedExecutions standalone /> : <RoutedWorkflows executions />;
}

/**
 * Where the panel was opened from: an address of the module (`state.from`, set by whoever opens the panel). In the module the
 * panel goes back to the Agendamentos tab or to the screen of the bell; the workflow screens and another panel
 * (a loop A, B, A) do not count: it goes to its own list. The standalone `<Workflows>` goes back to the workflow screens.
 */
function panelOrigin(state: unknown, standalone: boolean): string | null {
  const from = originOf(state);
  if (from === null || isPanelPath(from)) return null;
  if (standalone) return from.startsWith(`/${WORKFLOWS_PATH}`) ? from : null;
  return from.startsWith(`/${WORKFLOWS_PATH}`) ? null : from;
}

/** The address the screen was opened from (`state.from`), when it is one of the module: it starts with one `/`. */
function originOf(state: unknown): string | null {
  const from = typeof state === 'object' && state !== null ? (state as { from?: unknown }).from : undefined;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : null;
}

/** Why **Salvar como teste** cannot use a record: only a record calculated without error, with its trace kept, becomes a test. */
function saveAsTestReason(record: { status: string; trace_level: string; trace: unknown }): string | undefined {
  if (record.status !== 'ok') return NOT_OK_TEST_REASON;
  if (record.trace_level === 'minimal' || record.trace === null) return 'O trace deste registro guardou só os hashes: sem os valores, não dá para montar o teste.';
  return undefined;
}

/** The key of the navigation `state` that says **Depurar** was opened from the panel of the execution (the entry before it). */
const FROM_PANEL = 'debugFromPanel';

/** The `state` of **Depurar**: the one of the panel, with the mark that the panel is the entry before it. */
function openedDebug(state: unknown): object {
  return { ...(typeof state === 'object' && state !== null ? state : {}), [FROM_PANEL]: true };
}

function cameFromPanel(state: unknown): boolean {
  return typeof state === 'object' && state !== null && (state as Record<string, unknown>)[FROM_PANEL] === true;
}

/** The first segment of an address of the module (`/states/1/cascades/2` is `states`): what the origin is compared by. */
function firstSegment(path: string): string {
  return path.split('/')[1] ?? '';
}

/** `/executions/:id`: the panel of one execution (not the list nor the Agendamentos tab). */
function isPanelPath(path: string): boolean {
  const [, root, id] = path.split('/');
  return root === EXECUTIONS_PATH && Boolean(id) && id !== SCHEDULES_SEGMENT;
}

/**
 * The `state` that tells the screen where it was opened from. `previous` is the `state` of the screen the link is on: when that
 * is a panel, its own origin goes along (`panelFrom`), so the way back to the panel keeps the "Voltar" the panel had.
 */
export function openedFrom(pathname: string, previous?: unknown): { from: string; panelFrom?: string } {
  const panelFrom = originOf(previous);
  return isPanelPath(pathname) && panelFrom !== null ? { from: pathname, panelFrom } : { from: pathname };
}

/** The "Voltar" of the panel, by the screen it goes back to. */
function originLabel(from: string): string {
  if (from.startsWith(`/${EXECUTIONS_PATH}/${SCHEDULES_SEGMENT}`)) return 'Voltar para os agendamentos';
  // The standalone `<Executions>` has its list at the root of the in-memory router.
  if (from === '/' || from === `/${EXECUTIONS_PATH}`) return 'Voltar para execuções';
  if (firstSegment(from) === STATES_PATH) return 'Voltar para o estado';
  if (!from.startsWith(`/${WORKFLOWS_PATH}`)) return 'Voltar';
  if (from.endsWith(`/${EDITOR_SEGMENT}`)) return 'Voltar para o editor';
  if (from.endsWith(`/${TESTS_SEGMENT}`)) return 'Voltar para os testes';
  if (from.includes(`/${EXECUTIONS_SEGMENT}`)) return 'Voltar para as execuções do workflow';
  return from === `/${WORKFLOWS_PATH}` ? 'Voltar para workflows' : 'Voltar para a visão geral';
}

/** Reads the open execution from the address: `/executions` (the list) and `/executions/:id` (the panel). */
function executionId(pathname: string): string | null {
  const [, , id] = pathname.split('/');
  return id ? safeDecode(id) : null;
}

/**
 * The Execuções inside the module: the tenant list at `/executions`, the schedules at `/executions/schedules` (the two tabs,
 * E7-24) and the panel of one at `/executions/:id`, with the trace of the record drawn by the editor. The workflow of each row
 * and a new batch open the panel; the panel goes back to the list. In the standalone `<Workflows>` (`standalone`) there is no
 * tenant list nor schedules: the panel goes back to where it was opened from (the Overview, the workflow executions or the
 * editor) or, without that, to the workflow list. With `states` (only in the module, which has the route), the panel opens the
 * screen of the state an execution applied ("Abrir estado", `/states/:id`). With `catalog` (only in the module, which has the route)
 * and `connections.view`, an execution aborted by a change in the catalog offers "Abrir catálogo" (`/catalog`). With the workflow
 * routes (`workflows` in the module, or `standalone`) and `workflows.view`, **Salvar como teste** offers **Abrir componente**.
 */
export function RoutedExecutions({
  standalone = false,
  states = false,
  catalog = false,
  workflows = false,
}: {
  standalone?: boolean;
  states?: boolean;
  catalog?: boolean;
  workflows?: boolean;
}) {
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  const id = executionId(pathname);
  // The filters of the list are kept by the module, not by the list: it leaves the screen with the Agendamentos tab, with the panel
  // and with **Depurar** (another route, full screen: this component is mounted again when the person comes back).
  const [choices, setChoices] = useKeptExecutionChoices();
  const session = useSession();
  const canViewTraces = session.hasPermission(TRACES_VIEW_PERMISSION);
  const canOpenCatalog = catalog && session.hasPermission(CATALOG_PERMISSION);
  // The routes of a workflow, where this screen has them: the module and the standalone `<Workflows>`, with `workflows.view`.
  const canOpenWorkflows = (workflows || standalone) && session.hasPermission(WORKFLOWS_VIEW_PERMISSION);
  // **Abrir componente** of the dialog goes to the editor of the function.
  const openComponentEditor = canOpenWorkflows ? (workflowId: string) => void navigate(workflowsPath({ view: 'editor', id: workflowId })) : undefined;
  // **Salvar como teste** in the trace drawer: reading the stored trace takes `traces.view`; `<SaveAsTest>` itself asks for `test_cases.edit`.
  const renderRecordAction: RenderRecordAction | undefined = canViewTraces
    ? ({ workflowId, executionId: recordExecutionId, resultKey, record }) => (
        <SaveAsTest
          key={resultKey}
          workflowId={workflowId}
          source={{ kind: 'execution_record', execution_id: recordExecutionId, result_key: resultKey }}
          disabledReason={saveAsTestReason(record)}
          onOpenComponent={openComponentEditor}
        />
      )
    : undefined;
  const openExecution = (opened: string) => void navigate(executionPath(opened), { state: openedFrom(pathname) });
  const debugKey = debugResultKey(pathname);
  if (id !== null && debugKey !== null) {
    // "Depurar" reads the stored trace: without `traces.view` the address leads back to the panel.
    if (!canViewTraces) return <Navigate to={executionPath(id)} replace state={state} />;
    // Back in the panel, it keeps the origin it had (where it was opened from). Opened from the panel, **Voltar** goes back in the
    // history (the panel is the entry before), so it does not stack a new one and the Back of the browser does not return here.
    // The same way out is the **Voltar** of the error message, if the screen fails while it draws.
    const leaveDebug = () => void (cameFromPanel(state) ? navigate(-1) : navigate(executionPath(id), { replace: true, state }));
    return (
      <div className="fc-module-fill">
        <ScreenBoundary back={leaveDebug}>
          <RecordDebug
            executionId={id}
            resultKey={debugKey}
            renderRecordCanvas={renderRecordCanvas}
            renderRecordAction={renderRecordAction}
            onBack={leaveDebug}
            // Anterior and Próximo walk the error group: each record replaces the last one, so Voltar leaves the screen at once.
            onOpenRecord={(next) => void navigate(debugPath(id, next), { replace: true, state })}
          />
        </ScreenBoundary>
      </div>
    );
  }
  if (id === null || (!standalone && id === SCHEDULES_SEGMENT)) {
    const tab = id === null ? 'executions' : 'schedules';
    return (
      <ExecutionsTabs
        tab={tab}
        onTabChange={(next) => void navigate(next === 'schedules' ? `/${EXECUTIONS_PATH}/${SCHEDULES_SEGMENT}` : `/${EXECUTIONS_PATH}`)}
      >
        {tab === 'schedules' ? (
          <ScheduleList onOpenExecution={openExecution} />
        ) : (
          <ExecutionList onOpenExecution={openExecution} choices={choices} onChoicesChange={setChoices} />
        )}
      </ExecutionsTabs>
    );
  }
  const origin = panelOrigin(state, standalone) ?? (standalone ? `/${WORKFLOWS_PATH}` : `/${EXECUTIONS_PATH}`);
  return (
    <div className="fc-module-executions">
      <Button variant="ghost" size="small" className="fc-module-executions-back" onClick={() => void navigate(origin)}>
        {originLabel(origin)}
      </Button>
      {/* The overlapped execution opens in the same panel route, keeping where the panel was opened from. */}
      <ExecutionPanel
        key={id}
        executionId={id}
        renderRecordTrace={renderRecordTrace}
        renderRecordAction={renderRecordAction}
        // The link of a blocked record carries the record of the origin, which opens with the panel (E13-18, D377).
        openRecordKey={readRecordKey(search)}
        // The name of a dependent opens its workflow, as the link of the description does (E14-44). `<Executions>` has no route to it.
        onOpenWorkflow={canOpenWorkflows ? (workflowId) => void navigate(workflowsPath({ view: 'overview', id: workflowId })) : undefined}
        onOpenExecution={(opened, target) => void navigate({ pathname: executionPath(opened), search: recordSearch(target) }, { state })}
        onOpenState={states ? (stateId, target) => void navigate(stateAddress(stateId, target), { state: openedFrom(pathname, state) }) : undefined}
        onDebugRecord={canViewTraces ? (resultKey) => void navigate(debugPath(id, resultKey), { state: openedDebug(state) }) : undefined}
        onOpenCatalog={canOpenCatalog ? () => void navigate(catalogPath({ tab: 'connections', id: null })) : undefined}
      />
    </div>
  );
}

/**
 * Where the screen of a state was opened from, to go back there: the panel of an execution ("Voltar para a execução") or the
 * editor of a workflow ("Voltar para o editor"). Any other origin, or none, is the list of states.
 */
export function stateOrigin(state: unknown): { path: string; label: string; state?: { from: string } } | null {
  const from = originOf(state);
  if (from === null) return null;
  if (isPanelPath(from)) {
    // Back in the panel, it still goes back to where it was opened from (the Agendamentos tab, the screen of the bell, …).
    const panelFrom = typeof state === 'object' && state !== null ? originOf({ from: (state as { panelFrom?: unknown }).panelFrom }) : null;
    return { path: from, label: 'Voltar para a execução', ...(panelFrom !== null ? { state: { from: panelFrom } } : {}) };
  }
  const [, root, id, segment] = from.split('/');
  if (root === WORKFLOWS_PATH && id && segment === EDITOR_SEGMENT) return { path: from, label: 'Voltar para o editor' };
  return null;
}

/**
 * The Estados inside the module: the list at `/states`, the screen of a state at `/states/:id` and a cascade simulation at
 * `/states/:id/cascades/:cascadeId`, all in the route. The links to a workflow and to an execution go out through the
 * callbacks, and only with the permission of the screen they open (without it the name stays text); the standalone
 * `<States>` has neither route and goes without (`links` false).
 */
export function RoutedStates({ links = true }: { links?: boolean }) {
  const { pathname, state: routeState } = useLocation();
  const navigate = useNavigate();
  const session = useSession();
  const location: StatesLocation = statesLocation(pathname);
  const canOpenWorkflows = links && session.hasPermission(WORKFLOWS_VIEW_PERMISSION);
  const canOpenExecutions = links && session.hasPermission(EXECUTIONS_VIEW_PERMISSION);
  const origin = links ? stateOrigin(routeState) : null;
  return (
    <States
      location={location}
      // Inside a state (its cascades too) the origin stays; the list has none.
      onLocationChange={(next) => void navigate(statesPath(next), next.view === 'list' ? undefined : { state: routeState })}
      origin={origin ? { label: origin.label, onBack: () => void navigate(origin.path, origin.state ? { state: origin.state } : undefined) } : undefined}
      onOpenWorkflow={canOpenWorkflows ? (id) => void navigate(workflowsPath({ view: 'overview', id })) : undefined}
      onOpenWorkflows={canOpenWorkflows ? () => void navigate(workflowsPath({ view: 'list' })) : undefined}
      onOpenExecution={canOpenExecutions ? (id) => void navigate(executionPath(id), { state: openedFrom(pathname) }) : undefined}
    />
  );
}

/** The Home inside the module: the recent workflows open their Overview and "Ver todos" opens the list. */
function RoutedHome() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const session = useSession();
  const canOpenVersions = session.hasPermission(WORKFLOWS_VIEW_PERMISSION);
  // The alerts of "Precisa de você" and the bell both take `executions.view` (E11-25).
  const canOpenExecutions = session.hasPermission(EXECUTIONS_VIEW_PERMISSION);
  const openBell = useOpenNotificationBell();
  return (
    <Home
      onOpenWorkflow={(id) => void navigate(workflowsPath({ view: 'overview', id }))}
      onOpenWorkflows={() => void navigate(workflowsPath({ view: 'list' }))}
      // "Revisar versão" and "Publicar versão" of "Precisa de você" open the screen of the version (a Workflows route).
      onOpenVersion={canOpenVersions ? (workflowId, number) => void navigate(versionPath(workflowId, number)) : undefined}
      // "Decidir", "Ver alerta", "Confirmar entrega" and "Ver execução" open the panel, which goes back to the Início.
      onOpenExecution={canOpenExecutions ? (id) => void navigate(executionPath(id), { state: openedFrom(pathname) }) : undefined}
      onOpenAlerts={canOpenExecutions ? openBell : undefined}
    />
  );
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The Auditoria inside the module: the tabs Acessos (`/audit`) and Configuração (`/audit/configuration`) are the route, and the
 * configuration list can come narrowed to a workflow (`?entity=workflow&entity_id=…`, the link of the list of versions).
 */
function RoutedAudit() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const tab: AuditTab = pathname.split('/')[2] === CONFIGURATION_SEGMENT ? 'configuration' : 'access';
  const params = new URLSearchParams(search);
  // The address is the person's to edit: an `entity_id` that is not an id is no filter (the API would answer 422).
  const entityId = params.get('entity_id');
  const workflowFilter = params.get('entity') === 'workflow' && entityId !== null && UUID_PATTERN.test(entityId) ? entityId : null;
  const entityFilter: EntityFilter | null = tab === 'configuration' && workflowFilter ? { entity: 'workflow', id: workflowFilter } : null;
  return (
    <Audit
      tab={tab}
      onTabChange={(next) => void navigate(next === 'configuration' ? `/${AUDIT_PATH}/${CONFIGURATION_SEGMENT}` : `/${AUDIT_PATH}`)}
      entityFilter={entityFilter}
      onEntityFilterClear={() => void navigate(`/${AUDIT_PATH}/${CONFIGURATION_SEGMENT}`)}
    />
  );
}

/**
 * The Revisões inside the module: the list of versions waiting for a decision at `/reviews`. A row opens the screen of the version
 * (`/workflows/:id/versions/:number`, in Workflows), where it is approved, returned or published.
 */
function RoutedReviews() {
  const navigate = useNavigate();
  return <Reviews onOpenVersion={(workflowId, number) => void navigate(versionPath(workflowId, number))} />;
}

/**
 * The standalone `<Reviews>`: the list and, once a version opens, its screen, in the same in-memory router. Going back from the
 * version returns to the list: the other workflow screens are not part of this one.
 */
export function ReviewsWithVersion() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const location = workflowsLocation(pathname);
  if (location.view === 'version') {
    return <Workflows location={location} onLocationChange={() => void navigate('/')} renderEditor={() => null} renderTestTrace={renderTestTraceFor(location.id, { kind: 'version', number: location.number })} renderVersionUnitRun={renderVersionUnitRun} />;
  }
  return <Reviews onOpenVersion={(workflowId, number) => void navigate(versionPath(workflowId, number))} />;
}

/** An Admin area: route with its permission, inside the Administração section (internal tab of `<Admin>`). */
function adminArea(id: AdminTab, label: string): ScreenDefinition & { id: FluxoScreen } {
  return {
    id,
    label,
    path: adminPath(id),
    permission: ADMIN_TAB_PERMISSIONS[id],
    section: 'admin',
    content: <RoutedAdmin tab={id} />,
  };
}

/**
 * The module screens, in menu order (design.md §15): Início, Catálogo, Workflows, Execuções, Estados, Revisões and Auditoria; then the Administração
 * section, with Usuários, Papéis, Integração and Segurança, each with its area's permission. The sidebar items and the
 * embedded mode tabs are the same: Início, Catálogo, Workflows, Execuções, Estados, Revisões, Auditoria and Administração.
 */
export const SCREENS: readonly (ScreenDefinition & { id: FluxoScreen })[] = [
  { id: 'home', label: 'Início', path: 'home', icon: <HomeIcon />, content: <RoutedHome /> },
  {
    id: 'catalog',
    label: 'Catálogo',
    path: CATALOG_PATH,
    icon: <CatalogIcon />,
    permission: CATALOG_PERMISSION,
    nested: true,
    content: <RoutedCatalog />,
  },
  {
    id: 'workflows',
    label: 'Workflows',
    path: WORKFLOWS_PATH,
    icon: <WorkflowsIcon />,
    permission: WORKFLOWS_VIEW_PERMISSION,
    nested: true,
    fullScreenPath: WORKFLOW_EDITOR_PATH,
    content: <RoutedWorkflows executions states audit />,
  },
  {
    id: 'executions',
    label: 'Execuções',
    path: EXECUTIONS_PATH,
    icon: <ExecutionsIcon />,
    permission: EXECUTIONS_VIEW_PERMISSION,
    nested: true,
    // "Depurar" fills the module like the editor, with neither the sidebar nor the tabs.
    fullScreenPath: DEBUG_ROUTE_PATH,
    content: <RoutedExecutions states catalog workflows />,
  },
  {
    id: 'states',
    label: 'Estados',
    path: STATES_PATH,
    icon: <StatesIcon />,
    permission: STATES_VIEW_PERMISSION,
    nested: true,
    content: <RoutedStates />,
  },
  {
    id: 'reviews',
    label: 'Revisões',
    path: REVIEWS_PATH.slice(1),
    icon: <ReviewsIcon />,
    permission: WORKFLOWS_VIEW_PERMISSION,
    content: <RoutedReviews />,
  },
  {
    id: 'audit',
    label: 'Auditoria',
    path: AUDIT_PATH,
    icon: <AuditIcon />,
    permission: AUDIT_VIEW_PERMISSION,
    nested: true,
    content: <RoutedAudit />,
  },
  adminArea('users', 'Usuários'),
  adminArea('roles', 'Papéis'),
  adminArea('integration', 'Integração'),
  adminArea('security', 'Segurança'),
];

/** The screens the user can see in the current tenant. Items without permission do not show (design.md §15). */
export function allowedScreens(
  screens: readonly ScreenDefinition[],
  hasPermission: (code: string) => boolean,
): readonly ScreenDefinition[] {
  return screens.filter((screen) => screen.permission === undefined || hasPermission(screen.permission));
}

export interface MenuGroup {
  section: MenuSection;
  label: string;
  /** Section route, which opens its first screen. */
  path: string;
  icon: ReactNode;
  screens: readonly ScreenDefinition[];
}

/**
 * Splits the sidebar screens: the ones without a section, in the order they come, and the sections that have some screen, in the order of
 * each one's first screen. A section without allowed screens disappears: no sidebar item and no tab.
 */
export function groupBySection(screens: readonly ScreenDefinition[]): {
  unsectioned: readonly ScreenDefinition[];
  sections: readonly MenuGroup[];
} {
  const unsectioned: ScreenDefinition[] = [];
  const sections = new Map<MenuSection, ScreenDefinition[]>();
  for (const screen of screens) {
    if (screen.section === undefined) {
      unsectioned.push(screen);
      continue;
    }
    const group = sections.get(screen.section);
    if (group) group.push(screen);
    else sections.set(screen.section, [screen]);
  }
  return {
    unsectioned,
    sections: Array.from(sections, ([section, items]) => ({ section, ...SECTIONS[section], screens: items })),
  };
}

/**
 * The screen the module opens on: the one with the requested `id`; if the `id` is a section's, its first screen; otherwise (or without
 * permission), the first allowed screen.
 */
export function initialScreen(screens: readonly ScreenDefinition[], id: string | undefined): ScreenDefinition | undefined {
  if (id === undefined) return screens[0];
  return screens.find((screen) => screen.id === id) ?? screens.find((screen) => screen.section === id) ?? screens[0];
}
