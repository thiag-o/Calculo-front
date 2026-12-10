// The first version of a workflow copy (epic 10, E10-16): from epic 10 on, "Executar lote" and the schedules run only the
// published version, so a copy the e2e makes through the API is sent for review, approved and published by the Admin (who may
// approve what they sent, E10-3) before any batch. In the simulated API of the epics 6 to 9 the first clean draft of a copy is
// already its published v1 (shortcut of e2e/epic-6 and e2e/epic-7 support/simulation.ts): then nothing is sent. A published
// copy can no longer be deleted (`409 workflow_has_versions`: the versions are history), like one that was executed: it stays,
// recognizable by the " e2e " in its name.
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { callApi } from '../epic-2/support/screens';
import type { Schemas } from './contract';

/** The message of the v1 of a copy: it says where the version came from. */
export const COPY_VERSION_MESSAGE = 'Versão inicial da cópia do e2e';

/**
 * Publishes the saved draft of the workflow `id` as a new version, even when it already has a published one (the batch runs
 * only the published version, so a change made in the editor reaches it only after this): `POST …/versions` with the current
 * revision, then `…/approval` and `…/publication`, with the page's session (the Admin). Returns the number of the version.
 */
export async function publishSavedDraft(page: Page, apiOrigin: string, id: string, message = COPY_VERSION_MESSAGE): Promise<number> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${id}`);
  expect(read.status, `ler o workflow ${id}`).toBe(200);
  const workflow = read.body as Schemas['Workflow'];
  const body: Schemas['NewWorkflowVersion'] = { revision: workflow.draft.revision, message };
  const sent = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${id}/versions`, body);
  expect(sent.status, `enviar o rascunho para revisão (${String(sent.code)})`).toBe(201);
  const { number } = sent.body as Schemas['WorkflowVersion'];
  const approved = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${id}/versions/${String(number)}/approval`);
  expect(approved.status, `aprovar a v${String(number)} (${String(approved.code)})`).toBe(200);
  const published = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${id}/versions/${String(number)}/publication`);
  expect(published.status, `publicar a v${String(number)} (${String(published.code)})`).toBe(200);
  return number;
}

/**
 * Publishes the saved draft of the workflow `id` as its first version, with the page's session (the Admin): `POST …/versions`
 * with the current revision, then `…/approval` and `…/publication`. Does nothing when the workflow already has a published
 * version. Returns the number of the published version.
 */
export async function publishFirstVersion(page: Page, apiOrigin: string, id: string): Promise<number> {
  const read = await callApi(page, apiOrigin, 'GET', `/v1/workflows/${id}`);
  expect(read.status, `ler o workflow ${id}`).toBe(200);
  const workflow = read.body as Schemas['Workflow'];
  if (workflow.published_version) return workflow.published_version.number;
  const body: Schemas['NewWorkflowVersion'] = { revision: workflow.draft.revision, message: COPY_VERSION_MESSAGE };
  const sent = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${id}/versions`, body);
  expect(sent.status, `enviar a v1 da cópia para revisão (${String(sent.code)})`).toBe(201);
  const { number } = sent.body as Schemas['WorkflowVersion'];
  const approved = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${id}/versions/${String(number)}/approval`);
  expect(approved.status, `aprovar a v${String(number)} da cópia (${String(approved.code)})`).toBe(200);
  const published = await callApi(page, apiOrigin, 'POST', `/v1/workflows/${id}/versions/${String(number)}/publication`);
  expect(published.status, `publicar a v${String(number)} da cópia (${String(published.code)})`).toBe(200);
  return number;
}
