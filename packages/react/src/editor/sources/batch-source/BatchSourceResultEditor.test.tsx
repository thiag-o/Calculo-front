import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../../api';
// The layout React Flow needs in jsdom (sets up the browser features as a side effect).
import '../../canvas/canvas.test-support';
import { Editor } from '../..';
import { analysisOf } from '../../draft/analysis.test-support';
import { ANALYSIS_ROUTE, DRAFT_ROUTE, EDITOR_PERMISSIONS, json, renderScreen, simulateApi } from '../../draft/editor.test-support';
import { DRAFT as CAMPAIGN } from '../../preview/preview.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SLOW = { timeout: 4000 };

const DRAFT: Schemas['Draft'] = {
  ...CAMPAIGN,
  definition: {
    ...CAMPAIGN.definition,
    schema_version: 8,
    dependencies: [{ alias: 'campanha', workflow_id: '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', version: null, parameters: [] }],
    root: {
      ...CAMPAIGN.definition.root,
      batch_source: { dataset_id: null, dependency: 'campanha', key: [], filters: [], order_by: [], outputs: [] },
    },
  },
};

const WORKFLOW_A = '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const GONE = '10000000-0000-5000-8000-000000000009';

/** The dependency with a version, and a filter on a column the result no longer has. */
const REMOVED: Schemas['Draft'] = {
  ...DRAFT,
  definition: {
    ...DRAFT.definition,
    dependencies: [{ alias: 'campanha', workflow_id: WORKFLOW_A, version: 1, parameters: [] }],
    root: {
      ...DRAFT.definition.root,
      batch_source: {
        dataset_id: null,
        dependency: 'campanha',
        key: [],
        filters: [{ variable: 'bonus', operator: '=', values: ['1'] }],
        order_by: [],
        outputs: [{ variable_id: GONE, name: 'bonus' }],
      },
    },
  },
};

describe('textos dos filtros da fonte do lote sobre um resultado', () => {
  it('sem filtro, fala do resultado e não do dataset', async () => {
    const api = simulateApi(EDITOR_PERMISSIONS);
    api.respond(DRAFT_ROUTE, json(DRAFT));
    api.respond(ANALYSIS_ROUTE, json(analysisOf(DRAFT, { problems: [] })));
    api.respond('GET /v1/datasets', json({ items: [] }));
    renderScreen(<Editor workflowId={DRAFT.workflow_id} onBack={vi.fn()} />);
    const editor = await screen.findByRole('region', { name: /^Editor de/ }, SLOW);

    fireEvent.click(await screen.findByRole('group', { name: 'Fonte do lote' }, SLOW));

    expect(await within(editor).findByText('Nenhum filtro: todas as linhas do resultado entram.', undefined, SLOW)).toBeInTheDocument();
    // Without a version there is no column to filter: the reason speaks of the result too.
    const add = within(editor).getByRole('button', { name: 'Incluir filtro' });
    expect(add).toHaveAccessibleDescription(expect.stringContaining('O resultado não tem colunas para filtrar.'));
  });

  it('o filtro sobre uma coluna que sumiu do resultado diz "coluna removida"', async () => {
    const api = simulateApi(EDITOR_PERMISSIONS);
    api.respond(DRAFT_ROUTE, json(REMOVED));
    api.respond(ANALYSIS_ROUTE, json(analysisOf(REMOVED, { problems: [] })));
    api.respond('GET /v1/datasets', json({ items: [] }));
    api.respond(
      `GET /v1/workflows/${WORKFLOW_A}/versions/1/result-interface`,
      json({
        workflow_id: WORKFLOW_A,
        workflow_name: 'Campanha de referência',
        version: 1,
        parameters: [],
        columns: [{ variable_id: '10000000-0000-5000-8000-000000000001', name: 'nota_id', origin: 'key', type: 'integer', scale: null }],
      }),
    );
    renderScreen(<Editor workflowId={REMOVED.workflow_id} onBack={vi.fn()} />);
    const editor = await screen.findByRole('region', { name: /^Editor de/ }, SLOW);

    fireEvent.click(await screen.findByRole('group', { name: 'Fonte do lote' }, SLOW));

    const variable = await within(editor).findByRole('combobox', { name: 'Variável (filtro 1)' }, SLOW);
    expect(variable).toHaveTextContent('coluna removida');
  });
});
