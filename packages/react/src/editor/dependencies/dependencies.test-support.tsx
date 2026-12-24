// Support for the tests of the Dependências section (not a test and not shipped in the package): the workflows of origin, their
// versions and results (C2), and the API simulated per route over the properties panel.
import { screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import type { Schemas } from '../../api';
import type { WorkflowDefinition } from '../draft';
import { analysisResponse } from '../draft/analysis.test-support';
import { exampleDraft, renderPanel, type RenderOptions } from '../properties/properties.test-support';

export const CAMPAIGN_ID = '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
export const SELF_ID = '3c9d1e2f-7a8b-4c5d-9e0f-1a2b3c4d5e6f';
const ANA = { id: '5f0c2a8e-4b1d-4c3e-9a77-1d2e3f4a5b6c', name: 'Ana Souza' };

export function origin(changes: Partial<Schemas['WorkflowSummary']> = {}): Schemas['WorkflowSummary'] {
  return {
    id: CAMPAIGN_ID,
    name: 'Campanha de referência',
    objective: null,
    kind: 'batch',
    updated_at: '2026-12-01T12:00:00Z',
    updated_by: ANA,
    draft: { revision: 1, updated_at: '2026-12-01T12:00:00Z', updated_by: ANA, node_count: 1, problem_count: 0 },
    published_version: { number: 1, message: 'Primeira versão', published_at: '2026-12-09T12:00:00Z', published_by: ANA },
    open_version: null,
    ...changes,
  };
}

export const SELF_ORIGIN = origin({ id: SELF_ID, name: 'Pontuação de exemplo' });

export function version(number: number, status: Schemas['WorkflowVersionStatus']): Schemas['WorkflowVersion'] {
  return { number, status, published_at: '2026-12-09T12:00:00Z' } as Schemas['WorkflowVersion'];
}

export const INTERFACE: Schemas['ResultInterface'] = {
  workflow_id: CAMPAIGN_ID,
  workflow_name: 'Campanha de referência',
  version: 1,
  parameters: [{ name: 'periodo', type: 'period', required: true, has_default: true, scale: null, list: false }],
  columns: [
    { variable_id: '10000000-0000-5000-8000-000000000001', name: 'nota_id', origin: 'key', type: 'integer', scale: null },
    { variable_id: '10000000-0000-5000-8000-000000000002', name: 'pontos', origin: 'output', type: 'decimal', scale: 2 },
  ],
};

export function declared(alias: string, changes: Partial<Schemas['WorkflowDependency']> = {}): Schemas['WorkflowDependency'] {
  return { alias, workflow_id: CAMPAIGN_ID, version: 1, parameters: [], ...changes };
}

export function usage(alias: string, changes: Partial<Schemas['DependencyUsage']> = {}): Schemas['DependencyUsage'] {
  return { alias, workflow_id: CAMPAIGN_ID, workflow_name: 'Campanha de referência', version: 1, latest_version: 1, newer_available: false, ...changes };
}

/** A draft of the version 8 with these dependencies, the analysis of them included. */
export function draftWith(dependencies: Schemas['WorkflowDependency'][], changes: Partial<Schemas['Draft']> = {}): Schemas['Draft'] {
  const draft = exampleDraft({ workflow_dependencies: dependencies.map((item) => usage(item.alias, { version: item.version })), ...changes });
  draft.definition = { ...draft.definition, schema_version: 8, dependencies };
  return draft;
}

export interface ApiOptions {
  origins?: Schemas['WorkflowSummary'][];
  versions?: Schemas['WorkflowVersion'][];
  /** Every read of the list of workflows fails (500). */
  failOrigins?: boolean;
  failVersions?: boolean;
  failInterface?: boolean;
  holdOrigins?: Promise<void>;
  analysis?: (definition: WorkflowDefinition) => Schemas['Analysis'];
}

export interface Api {
  /** The URLs read, with the query. */
  requested: string[];
  /** The definitions saved. */
  saved: WorkflowDefinition[];
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const problemResponse = (detail: string) => json({ type: 'about:blank', title: 'Erro', status: 500, code: 'internal_error', message: detail, detail }, 500);

export function simulateApi({
  origins = [origin()],
  versions = [version(2, 'published'), version(1, 'superseded')],
  failOrigins = false,
  failVersions = false,
  failInterface = false,
  holdOrigins,
  analysis = () => analysisResponse(),
}: ApiOptions = {}): Api {
  const api: Api = { requested: [], saved: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      if (request.method === 'GET') {
        api.requested.push(`${url.pathname}${url.search}`);
        if (url.pathname === '/v1/workflows') {
          await holdOrigins;
          if (failOrigins) return problemResponse('O serviço de workflows está fora do ar.');
          const name = url.searchParams.get('name')?.toLowerCase();
          return json({ items: origins.filter((item) => !name || item.name.toLowerCase().includes(name)), next_cursor: null });
        }
        if (url.pathname.endsWith('/result-interface')) {
          return failInterface ? problemResponse('O serviço de resultados está fora do ar.') : json(INTERFACE);
        }
        if (url.pathname.endsWith('/versions')) {
          return failVersions ? problemResponse('O serviço de versões está fora do ar.') : json({ items: versions, next_cursor: null });
        }
        return json({ type: 'about:blank', title: 'Erro', status: 404, code: 'not_found', detail: 'Não encontrado.' }, 404);
      }
      const body = JSON.parse(await request.clone().text()) as { definition: WorkflowDefinition };
      if (url.pathname.endsWith('/draft/analysis')) return json(analysis(body.definition));
      api.saved.push(body.definition);
      return json({ ...exampleDraft(), revision: 4, definition: body.definition, ...analysis(body.definition) });
    }),
  );
  return api;
}

export function renderSection(options: RenderOptions = {}) {
  return renderPanel(options);
}

export const section = () => screen.getByRole('group', { name: 'Dependências' });
export const item = (alias: string) => within(section()).getByRole('group', { name: `Dependência ${alias}` });
export const addButton = () => within(section()).getByRole('button', { name: /^Adicionar dependência/ });
