import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { NAMES, savedDraft } from '../cases/cases.test-support';
import {
  ANALYSIS_ROUTE,
  CONFIGURATOR,
  DRAFT_ROUTE,
  DRAFT_SOURCE,
  PROPOSAL,
  WORKFLOW_ID,
  json,
  proposalRoute,
  renderAction,
  respondEditor,
  simulateApi,
} from './save-as-test.test-support';

// Monaco does not load in jsdom: the line editor is the plain text field of the formula (E4-21).
vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

function draftWithComponent(): Schemas['Draft'] {
  const draft = savedDraft(31);
  const instance: Schemas['ComponentNode'] = {
    id: 'grp_pontuacao',
    type: 'component',
    name: 'Pontuação',
    description: null,
    position: { x: 0, y: 0 },
    collapsed: false,
    ref: { workflow_id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d21', version: 1 },
    inputs: [],
    outputs: [{ field: 'fator', name: 'fator' }],
  };
  return { ...draft, definition: { ...draft.definition, root: { ...draft.definition.root, nodes: [instance] } } };
}

describe('Salvar como teste: nome do componente no autocomplete (E12-31)', () => {
  it('"grp_" mostra "Pontuação" como detalhe e o rascunho é lido uma só vez', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(proposalRoute(WORKFLOW_ID), json(PROPOSAL));
    respondEditor(api);
    api.respond(DRAFT_ROUTE, json(draftWithComponent()));
    api.respond(ANALYSIS_ROUTE, () =>
      Promise.resolve(
        json({
          problems: [],
          names: {
            ...NAMES,
            inputs: [
              ...NAMES.inputs,
              { name: 'grp_pontuacao.fator', type: 'decimal', scale: 2, cardinality: 'linear', fields: [], component_path: ['grp_pontuacao'] },
            ],
          },
        }),
      ),
    );
    const { user } = renderAction(WORKFLOW_ID, DRAFT_SOURCE);

    await user.click(await screen.findByRole('button', { name: 'Salvar como teste' }));
    const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
    const field = await within(dialog).findByRole('textbox', { name: 'Linha do teste' }, { timeout: 4000 });
    await waitFor(() => expect(api.callsTo(ANALYSIS_ROUTE).length).toBeGreaterThan(0), { timeout: 4000 });
    await user.clear(field);
    await user.paste('grp_');
    await waitFor(() => expect(api.callsTo(ANALYSIS_ROUTE).length).toBeGreaterThan(1), { timeout: 4000 });

    const option = await screen.findByRole('option', { name: /grp_pontuacao\.fator/ }, { timeout: 4000 });
    expect(option).toHaveTextContent('decimal(2) · Entrada de Pontuação');
    expect(api.callsTo(DRAFT_ROUTE)).toHaveLength(1);
  });
});
