import { act, cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { exampleDraft, renderPanel, simulateApi } from '../properties/properties.test-support';
import { analysisResponse } from './analysis.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CAMPAIGN_ID = '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const USAGE_V1: Schemas['DependencyUsage'] = { alias: 'campanha', workflow_id: CAMPAIGN_ID, workflow_name: 'Campanha de referência', version: 1, latest_version: 1, newer_available: false };
const USAGE_V1_NEWER: Schemas['DependencyUsage'] = { ...USAGE_V1, latest_version: 2, newer_available: true };

describe('workflow_dependencies da análise (D335)', () => {
  it('o editor expõe os workflow_dependencies do rascunho, à parte do dependencies das leituras dos nós', () => {
    simulateApi();
    const { editor } = renderPanel({ draft: exampleDraft({ workflow_dependencies: [USAGE_V1], dependencies: [{ node_id: 'calc_pontos', reads: ['valor_item'] }] }) });

    expect(editor().workflowDependencies).toEqual([USAGE_V1]);
    expect(editor().dependencies).toEqual([{ node_id: 'calc_pontos', reads: ['valor_item'] }]);
  });

  it('a análise de uma mudança traz os workflow_dependencies novos e o editor passa a expô-los', async () => {
    simulateApi(() => analysisResponse({ workflow_dependencies: [USAGE_V1_NEWER] }));
    const { editor } = renderPanel({ draft: exampleDraft({ workflow_dependencies: [USAGE_V1] }) });

    act(() => editor().change((current) => ({ ...current, settings: { ...current.settings, error_policy: 'null_with_warning' } })));

    await waitFor(() => expect(editor().workflowDependencies).toEqual([USAGE_V1_NEWER]), { timeout: 4000 });
    // What each node reads came with the same analysis and is not the same list.
    expect(editor().dependencies).toEqual([]);
  });
});
