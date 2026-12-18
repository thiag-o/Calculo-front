import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { componentNamesOf } from './componentNames';
import {
  ANALYSIS_ROUTE,
  CONFIGURATOR,
  DRAFT_ROUTE,
  LANGUAGE_ROUTE,
  LANGUAGE,
  NAMES,
  json,
  renderTestCases,
  savedDraft,
  simulateApi,
  LIST_ROUTE,
  testList,
} from './cases.test-support';

// Monaco does not load in jsdom: the line editor is the plain text field of the formula (E4-21).
vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

const POSITION = { x: 0, y: 0 };

function instance(id: string, name: string): Schemas['ComponentNode'] {
  return {
    id,
    type: 'component',
    name,
    description: null,
    position: POSITION,
    collapsed: false,
    ref: { workflow_id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d21', version: 1 },
    inputs: [],
    outputs: [{ field: 'fator', name: 'fator' }],
  };
}

/** A draft with the instance `grp_pontuacao` at the root and `bonus` inside the group `regras`. */
function draftWithComponents(): Schemas['Draft'] {
  const draft = savedDraft(31);
  const group: Schemas['GroupNode'] = {
    id: 'regras',
    type: 'group',
    name: 'Regras',
    description: null,
    position: POSITION,
    collapsed: false,
    nodes: [instance('bonus', 'Bônus')],
    outputs: [],
  };
  return {
    ...draft,
    definition: {
      ...draft.definition,
      root: { ...draft.definition.root, nodes: [instance('grp_pontuacao', 'Pontuação'), group] },
    },
  };
}

describe('Nomes dos componentes do rascunho (E12-31)', () => {
  it('mapeia o id de cada instância ao nome, na raiz e dentro de grupos', () => {
    expect(componentNamesOf(draftWithComponents().definition)).toEqual({ grp_pontuacao: 'Pontuação', bonus: 'Bônus' });
  });

  it('sem instâncias, o mapa é vazio', () => {
    expect(componentNamesOf(savedDraft(31).definition)).toEqual({});
  });

  it('o Novo teste mostra o nome do componente como detalhe do autocomplete "grp_"', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(LIST_ROUTE, testList());
    api.respond(DRAFT_ROUTE, json(draftWithComponents()));
    api.respond(LANGUAGE_ROUTE, json(LANGUAGE));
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
    const { user } = renderTestCases();

    await user.click(await within(screen.getByRole('region', { name: 'Testes do workflow' })).findByRole('button', { name: 'Novo teste' }));
    const dialog = await screen.findByRole('dialog', { name: 'Novo teste' });
    const field = await within(dialog).findByRole('textbox', { name: 'Linha do teste' }, { timeout: 4000 });
    await user.click(field);
    await waitFor(() => expect(api.callsTo(ANALYSIS_ROUTE).length).toBeGreaterThan(0), { timeout: 4000 });
    await user.paste('grp_');
    await waitFor(() => expect(api.callsTo(ANALYSIS_ROUTE).length).toBeGreaterThan(1), { timeout: 4000 });

    const option = await screen.findByRole('option', { name: /grp_pontuacao\.fator/ }, { timeout: 4000 });
    expect(option).toHaveTextContent('decimal(2) · Entrada de Pontuação');
  });
});
