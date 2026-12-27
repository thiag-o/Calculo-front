// The pair of workflows each flow of the epic 13 works on (F252): the "— origem" and the "— fechamento por nota".
// - simulated: the two workflows of the simulation (e2e/support/dependencies-simulation.ts);
// - real: the flow makes its own pair of copies of the two workflows of `prepare-local`, with the v1 published by the epic 10
//   helper (`publishFirstVersion`), because the reuse depends on what already ran in the period. The copy of the closing
//   points to the copy of the origin: the dependency and the ids of the columns of the result are the ones of the copy (the
//   id of a result column comes from the id of its workflow). The names carry " e2e " and a published copy stays.
import type { Page } from '@playwright/test';
import { callApi } from '../../epic-2/support/screens';
import { trackCreatedWorkflow } from '../../epic-5/support/created-workflows';
import { workflowId } from '../../epic-6/support/screens';
import type { Schemas } from '../../support/contract';
import { publishFirstVersion } from '../../support/published-version';
import { CLOSING_ID, CLOSING_NAME, ORIGIN_ID, ORIGIN_NAME } from '../../support/dependencies-simulation';

export interface Pair {
  originId: string;
  originName: string;
  closingId: string;
  closingName: string;
}

export const SIMULATED_PAIR: Pair = { originId: ORIGIN_ID, originName: ORIGIN_NAME, closingId: CLOSING_ID, closingName: CLOSING_NAME };

type Definition = Schemas['WorkflowDefinition'];

export interface PairOptions {
  /** The closing without its dependency, blocks and output fields, and unpublished: the flow builds it. */
  emptyClosing?: boolean;
  /** Changes the definition of the copy of the origin before it is published. */
  originChange?: (definition: Definition) => Definition;
}

async function createWorkflow(page: Page, apiOrigin: string, name: string, definition: Definition, publish: boolean): Promise<string> {
  const created = await callApi(page, apiOrigin, 'POST', '/v1/workflows', { name, kind: 'batch' } satisfies Schemas['NewWorkflow']);
  expect201(created.status, `criar ${name} (${String(created.code)})`);
  const workflow = created.body as Schemas['Workflow'];
  try {
    const body: Schemas['DraftUpdate'] = { revision: workflow.draft.revision, definition };
    const saved = await callApi(page, apiOrigin, 'PUT', `/v1/workflows/${workflow.id}/draft`, body);
    if (saved.status !== 200) throw new Error(`Não gravou o rascunho de ${name}: ${saved.status} ${String(saved.code)}.`);
    if (publish) await publishFirstVersion(page, apiOrigin, workflow.id);
  } catch (error) {
    trackCreatedWorkflow(page, apiOrigin, workflow.id);
    throw error;
  }
  if (!publish) trackCreatedWorkflow(page, apiOrigin, workflow.id);
  return workflow.id;
}

function expect201(status: number, what: string): void {
  if (status !== 201) throw new Error(`Não foi possível ${what}: ${status}.`);
}

async function draftOf(page: Page, apiOrigin: string, id: string): Promise<Definition> {
  const draft = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${id}/draft`);
  return (draft.body as Schemas['Draft']).definition;
}

async function columnsOf(page: Page, apiOrigin: string, id: string): Promise<Schemas['ResultInterface']['columns']> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${id}/versions/1/result-interface`);
  if (read.status !== 200) throw new Error(`Não leu o resultado do workflow ${id}: ${read.status} ${String(read.code)}.`);
  return (read.body as Schemas['ResultInterface']).columns;
}

/** The definition of the closing over the copy of the origin: its id and the ids of its result columns. */
function pointTo(definition: Definition, from: string, to: string, columns: ReadonlyMap<string, string>): Definition {
  let text = JSON.stringify(definition).split(from).join(to);
  for (const [before, after] of columns) text = text.split(before).join(after);
  return JSON.parse(text) as Definition;
}

/** Real mode: the copies, made by whoever the page's API session is (the Admin). `run` names them. */
export async function createRealPair(page: Page, apiOrigin: string, run: string, options: PairOptions = {}): Promise<Pair> {
  const realOrigin = await workflowId(page, apiOrigin, ORIGIN_NAME);
  const realClosing = await workflowId(page, apiOrigin, CLOSING_NAME);
  const originDefinition = await draftOf(page, apiOrigin, realOrigin);
  const originName = `${ORIGIN_NAME} e2e ${run}`;
  const closingName = `${CLOSING_NAME} e2e ${run}`;
  const originId = await createWorkflow(page, apiOrigin, originName, (options.originChange ?? ((each) => each))(originDefinition), true);

  const before = await columnsOf(page, apiOrigin, realOrigin);
  const after = await columnsOf(page, apiOrigin, originId);
  const columns = new Map(
    before.map((column) => {
      const found = after.find((each) => each.name === column.name && each.origin === column.origin);
      if (!found) throw new Error(`A cópia da origem não tem a coluna ${column.name}.`);
      return [column.variable_id, found.variable_id] as const;
    }),
  );
  const closingDraft = pointTo(await draftOf(page, apiOrigin, realClosing), realOrigin, originId, columns);
  const definition: Definition = options.emptyClosing
    ? { ...closingDraft, dependencies: [], root: { ...closingDraft.root, nodes: [], output: { fields: [] } } }
    : closingDraft;
  const closingId = await createWorkflow(page, apiOrigin, closingName, definition, !options.emptyClosing);
  return { originId, originName, closingId, closingName };
}
