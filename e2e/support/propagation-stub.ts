// The dependents of an execution (epic 14) as a minimal stub (D538, D539): the list is always empty, so the panel shows no
// section (E14-11) and no simulation answers 501. F264 replaces it with the whole cycle. Each simulation that opens the panel
// registers it after its own route, which makes it answer first.
import type { Page } from '@playwright/test';
import type { Schemas } from './contract';
import { isApiCall } from './simulated-api';

const DEPENDENTS = /\/v1\/executions\/([0-9a-f-]{36})\/dependents(\?.*)?$/i;

/** The workflow of the execution is not looked up: with no item, the screen never shows it. */
const WORKFLOW = { id: '00000000-0000-4000-8000-000000000014', name: 'Origem' };

export function emptyDependents(executionId: string): Schemas['ExecutionDependentList'] {
  return {
    execution: { id: executionId, workflow: WORKFLOW, version: null },
    result_expires_at: null,
    failed_records: 0,
    removed_records: 0,
    items: [],
    next_cursor: null,
  };
}

export async function stubDependents(page: Page, shellOrigin: string): Promise<void> {
  await page.route(DEPENDENTS, async (route) => {
    const request = route.request();
    if (request.method() !== 'GET' || !isApiCall(route, shellOrigin)) return route.fallback();
    const id = DEPENDENTS.exec(request.url())?.[1] ?? '';
    await route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': request.headers().origin ?? shellOrigin,
        'access-control-allow-credentials': 'true',
        vary: 'Origin',
        'content-type': 'application/json',
      },
      body: JSON.stringify(emptyDependents(id)),
    });
  });
}
