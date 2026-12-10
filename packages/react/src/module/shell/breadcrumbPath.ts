// The path of the content bar (E11-25, estilos.md §1.3 and §9): what the route says, with the names already in the cache.

/** One level of the path. Without `path` it is the open page (the last one, without a link). */
export interface Crumb {
  label: string;
  path?: string;
  /** The instant the label shows ("10/12 14:00"), for a level that is a moment: drawn as `<time>`. */
  dateTime?: string;
}

/** An execution as the path needs it: its workflow and when it was created. */
export interface CrumbExecution {
  workflow_id: string;
  workflow_name: string;
  created_at: string;
}

/** What the path knows besides the route: the screens of the person and the names already read by the screens. */
export interface CrumbContext {
  /** The name of each allowed screen, by `id` (`workflows` → "Workflows"). A screen not here has no link. */
  screenLabels: ReadonlyMap<string, string>;
  workflowName: (id: string) => string | undefined;
  execution: (id: string) => CrumbExecution | undefined;
  stateName: (id: string) => string | undefined;
}

/** The ids the path reads names for, from the route; the layout looks them up in the cache before building the path. */
export interface CrumbIds {
  workflowId?: string;
  executionId?: string;
  stateId?: string;
}

const WORKFLOW_PAGES: Readonly<Record<string, string>> = {
  versions: 'Versões',
  executions: 'Execuções',
  tests: 'Testes',
  description: 'Descrição',
};

const CATALOG_TABS: Readonly<Record<string, { label: string; path: string; item: string }>> = {
  connections: { label: 'Conexões', path: '/catalog', item: 'Conexão' },
  datasets: { label: 'Datasets', path: '/catalog/datasets', item: 'Dataset' },
  files: { label: 'Arquivos', path: '/catalog/files', item: 'Arquivo' },
};

/** The Administração areas: each one is a screen of the module with the same `id` as its segment. */
const ADMIN_AREAS: ReadonlySet<string> = new Set(['users', 'roles', 'integration', 'security']);

/** `decodeURIComponent` that does not throw on a malformed address: the segment stays as typed. */
function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function segments(pathname: string): string[] {
  return pathname.split('/').filter(Boolean).map(decoded);
}

/** The ids whose names the path of this route shows. */
export function crumbIds(pathname: string): CrumbIds {
  const [root, id] = segments(pathname);
  if (!id) return {};
  if (root === 'workflows') return { workflowId: id };
  if (root === 'executions' && id !== 'schedules') return { executionId: id };
  if (root === 'states') return { stateId: id };
  return {};
}

function two(value: number): string {
  return String(value).padStart(2, '0');
}

/** "10/12 14:00": when the execution was created, in the browser time zone (estilos.md §10, dates as dd/mm). */
export function executionMoment(createdAt: string): string {
  const moment = new Date(createdAt);
  if (Number.isNaN(moment.getTime())) return 'Execução';
  return `${two(moment.getDate())}/${two(moment.getMonth() + 1)} ${two(moment.getHours())}:${two(moment.getMinutes())}`;
}

function workflowBase(context: CrumbContext, id: string): Crumb[] {
  const workflows = context.screenLabels.get('workflows');
  const name = context.workflowName(id) ?? 'Workflow';
  const crumbs: Crumb[] = [];
  if (workflows !== undefined) crumbs.push({ label: workflows, path: '/workflows' });
  crumbs.push({ label: name, path: `/workflows/${encodeURIComponent(id)}` });
  return crumbs;
}

/** The levels of a workflow page: "Workflows / Campanha de referência — versões / Versões / v2". */
function workflowCrumbs(context: CrumbContext, rest: string[]): Crumb[] {
  const [id, page, sub] = rest;
  const workflows = context.screenLabels.get('workflows') ?? 'Workflows';
  if (!id) return [{ label: workflows }];
  const crumbs = workflowBase(context, id);
  const pageLabel = page ? WORKFLOW_PAGES[page] : undefined;
  if (!page || pageLabel === undefined) return crumbs;
  const pagePath = `/workflows/${encodeURIComponent(id)}/${page}`;
  crumbs.push({ label: pageLabel, path: pagePath });
  if (page === 'versions' && sub && /^[1-9]\d*$/.test(sub)) crumbs.push({ label: `v${sub}` });
  else if (page === 'executions' && sub === 'schedules') crumbs.push({ label: 'Agendamentos' });
  return crumbs;
}

/**
 * The levels of the Execuções routes. The panel of an execution sits under its workflow, as the design shows ("Workflows /
 * Campanha de referência — versões / Execuções / 10/12 14:00"), for who sees Workflows; otherwise under the tenant Execuções.
 */
function executionCrumbs(context: CrumbContext, rest: string[]): Crumb[] {
  const executions = context.screenLabels.get('executions') ?? 'Execuções';
  const [id] = rest;
  if (!id) return [{ label: executions }];
  if (id === 'schedules') return [{ label: executions, path: '/executions' }, { label: 'Agendamentos' }];
  const execution = context.execution(id);
  if (execution === undefined) return [{ label: executions, path: '/executions' }, { label: 'Execução' }];
  const moment: Crumb = { label: executionMoment(execution.created_at), dateTime: execution.created_at };
  if (!context.screenLabels.has('workflows')) return [{ label: executions, path: '/executions' }, moment];
  const workflowId = execution.workflow_id;
  return [
    { label: context.screenLabels.get('workflows')!, path: '/workflows' },
    { label: context.workflowName(workflowId) ?? execution.workflow_name, path: `/workflows/${encodeURIComponent(workflowId)}` },
    { label: executions, path: `/workflows/${encodeURIComponent(workflowId)}/executions` },
    moment,
  ];
}

function stateCrumbs(context: CrumbContext, rest: string[]): Crumb[] {
  const states = context.screenLabels.get('states') ?? 'Estados';
  const [id, segment, cascadeId] = rest;
  if (!id) return [{ label: states }];
  const name = context.stateName(id) ?? 'Estado';
  if (segment === 'cascades' && cascadeId) {
    return [
      { label: states, path: '/states' },
      { label: name, path: `/states/${encodeURIComponent(id)}` },
      { label: 'Simulação de cascata' },
    ];
  }
  return [{ label: states, path: '/states' }, { label: name }];
}

function catalogCrumbs(context: CrumbContext, rest: string[]): Crumb[] {
  const catalog = context.screenLabels.get('catalog') ?? 'Catálogo';
  const [tab, id] = rest;
  const known = tab ? CATALOG_TABS[tab] : undefined;
  if (!known) return [{ label: catalog }];
  if (!id) return tab === 'connections' ? [{ label: catalog }] : [{ label: catalog, path: '/catalog' }, { label: known.label }];
  return [{ label: catalog, path: '/catalog' }, { label: known.label, path: known.path }, { label: known.item }];
}

function auditCrumbs(context: CrumbContext, rest: string[]): Crumb[] {
  const audit = context.screenLabels.get('audit') ?? 'Auditoria';
  if (rest[0] === 'configuration') return [{ label: audit, path: '/audit' }, { label: 'Configuração' }];
  return [{ label: audit }];
}

function adminCrumbs(context: CrumbContext, rest: string[]): Crumb[] {
  const area = rest[0];
  const label = area !== undefined && ADMIN_AREAS.has(area) ? context.screenLabels.get(area) : undefined;
  if (label === undefined) return [{ label: 'Administração' }];
  return [{ label: 'Administração', path: '/admin' }, { label }];
}

/**
 * The path of a route (E11-25): each level is a link (`path`), the open page is the last one, without a link. A level whose
 * screen the person cannot open has no link either. A name not read yet by the screen shows the kind of thing ("Workflow").
 */
export function breadcrumbFor(pathname: string, context: CrumbContext): Crumb[] {
  const [root, ...rest] = segments(pathname);
  if (root === undefined) return [];
  let crumbs: Crumb[];
  if (root === 'workflows') crumbs = workflowCrumbs(context, rest);
  else if (root === 'executions') crumbs = executionCrumbs(context, rest);
  else if (root === 'states') crumbs = stateCrumbs(context, rest);
  else if (root === 'catalog') crumbs = catalogCrumbs(context, rest);
  else if (root === 'audit') crumbs = auditCrumbs(context, rest);
  else if (root === 'admin') crumbs = adminCrumbs(context, rest);
  else {
    const label = context.screenLabels.get(root);
    crumbs = label === undefined ? [] : [{ label }];
  }
  // The open page never links to itself.
  const last = crumbs[crumbs.length - 1];
  if (last?.path !== undefined) crumbs[crumbs.length - 1] = { label: last.label };
  return crumbs;
}

/**
 * The levels to show (estilos.md §15). With room (`narrow` false), or with three levels or fewer, all of them. In a narrow
 * module, the first and the last two, with the middle ones cut behind an ellipsis that lists them.
 */
export function middleCut(crumbs: readonly Crumb[], narrow: boolean): { head: Crumb[]; hidden: Crumb[]; tail: Crumb[] } {
  if (!narrow || crumbs.length <= 3) return { head: [...crumbs], hidden: [], tail: [] };
  return { head: crumbs.slice(0, 1), hidden: crumbs.slice(1, -2), tail: crumbs.slice(-2) };
}
