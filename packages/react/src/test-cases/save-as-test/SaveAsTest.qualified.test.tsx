import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import {
  CONFIGURATOR,
  CREATE_ROUTE,
  DRAFT_SOURCE,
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

// E12-30: the line of a record that read a value inside a component names it with the qualified name (`grp_pontuacao.fator`).
// The API builds the line; the screen shows it as it came and sends back what the person confirms.
const QUALIFIED: Schemas['TestCaseProposal'] = {
  name: 'Registro nota_id 10, item_seq 2',
  line: 'nota_id = 10; item_seq = 2; categoria = "A"; valor_item = 300.00; quantidade = 2; uf = "PE"; teto_pontos_item = 150.00; grp_pontuacao.fator = 0.05 => pontos = 16.50; elegivel = verdadeiro',
  warnings: [],
};

describe('Salvar como teste: nome qualificado', () => {
  it('mostra a linha com grp_pontuacao.fator como a API a montou e a envia sem mudar ao salvar', async () => {
    const api = simulateApi(CONFIGURATOR);
    api.respond(proposalRoute(WORKFLOW_ID), json(QUALIFIED));
    respondEditor(api);
    api.respond(CREATE_ROUTE, json({ id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e09', name: QUALIFIED.name }, 201));
    const { user } = renderAction(WORKFLOW_ID, DRAFT_SOURCE);

    await user.click(await screen.findByRole('button', { name: 'Salvar como teste' }));
    const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
    const line = await within(dialog).findByRole('textbox', { name: 'Linha do teste' });
    expect(line).toHaveValue(QUALIFIED.line);
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    await waitFor(() => expect(api.callsTo(CREATE_ROUTE)).toHaveLength(1));
    expect(await api.callsTo(CREATE_ROUTE)[0]!.clone().json()).toEqual({ name: QUALIFIED.name, line: QUALIFIED.line });
    expect(await screen.findByText(`Teste ${QUALIFIED.name} criado.`)).toBeInTheDocument();
  });
});
