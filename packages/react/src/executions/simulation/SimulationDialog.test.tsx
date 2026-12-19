import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WORKFLOW_ID,
  draftProblem,
  execution,
  json,
  parameter,
  problem,
  renderScreen,
  savedDraft,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { SimulationDialog, type ComponentSwap, type SimulationTarget } from '.';

const DRAFT = `GET /v1/workflows/${WORKFLOW_ID}/draft`;
const VERSION_DEFINITION = `GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`;
const SIMULATE = `POST /v1/workflows/${WORKFLOW_ID}/simulations`;

const PERIOD = parameter('periodo', 'period', { required: true, default: { kind: 'relative', value: 'previous_month' } });
const GOAL = parameter('meta_minima', 'decimal', { scale: 2 });

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi(['workflows.view', 'executions.view', 'simulations.run']);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function versionDefinition(parameters: Parameters<typeof savedDraft>[1] = []) {
  return json({ draft_revision: 5, definition: savedDraft(5, parameters).definition });
}

function renderDialog(target: SimulationTarget, props: { onClose?: () => void; onSimulated?: (id: string) => void; componentSwaps?: readonly ComponentSwap[] } = {}) {
  const onClose = props.onClose ?? vi.fn();
  const onSimulated = props.onSimulated ?? vi.fn();
  const view = renderScreen(
    <SimulationDialog
      workflowId={WORKFLOW_ID}
      target={target}
      onClose={onClose}
      onSimulated={(created) => onSimulated(created.id)}
    />,
  );
  return { ...view, onClose, onSimulated };
}

async function openDraft(props: Parameters<typeof renderDialog>[1] = {}) {
  const view = renderDialog({ kind: 'draft', ...(props.componentSwaps ? { componentSwaps: props.componentSwaps } : {}) }, props);
  const dialog = await screen.findByRole('dialog', { name: 'Simular' });
  return { ...view, dialog };
}

const simulateButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Simular' });

describe('Simular sem arquivo: o rascunho', () => {
  it('mostra o alvo e a nota, envia {revision, parameters}, atualiza o cache e avisa a execução criada', async () => {
    api.respond(DRAFT, json(savedDraft(31, [PERIOD, GOAL])));
    const created = execution({ mode: 'simulation' });
    api.respond(SIMULATE, json(created, 202));
    const { user, dialog, onSimulated, queryClient } = await openDraft();

    expect(await within(dialog).findByText('Rascunho · revisão 31')).toBeInTheDocument();
    expect(dialog).toHaveAccessibleDescription('Nada é entregue e o estado não muda.');
    await user.type(within(dialog).getByRole('textbox', { name: /meta_minima/ }), '100,00');
    await user.click(simulateButton(dialog));

    await waitFor(() => expect(onSimulated).toHaveBeenCalledWith(created.id));
    const [request] = api.callsTo(SIMULATE);
    expect(JSON.parse(await request!.text())).toEqual({
      revision: 31,
      // The period keeps its relative default: the API resolves it, the form sends only what the person set.
      parameters: { meta_minima: '100.00' },
    });
    expect(queryClient.getQueryData(['executions', created.id])).toEqual(created);
  });

  it('com problemas no rascunho salvo, o Simular fica desabilitado com o motivo e nada é enviado', async () => {
    api.respond(DRAFT, json(savedDraft(31, [], [draftProblem(), draftProblem()])));
    const { user, dialog } = await openDraft();

    await within(dialog).findByText('O rascunho salvo tem 2 problemas');
    const button = simulateButton(dialog);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Resolva 2 problemas do rascunho para simular');
    await user.click(button);
    expect(api.callsTo(SIMULATE)).toHaveLength(0);
  });

  it('o 409 draft_conflict mostra o texto da API, lê o rascunho de novo e o alvo passa para a revisão nova', async () => {
    api.respond(DRAFT, json(savedDraft(31)), json(savedDraft(32)));
    api.respond(SIMULATE, problem(409, 'draft_conflict', { current_revision: 32 }));
    const { user, dialog, onSimulated } = await openDraft();
    await within(dialog).findByText('Rascunho · revisão 31');

    await user.click(simulateButton(dialog));

    expect(await within(dialog).findByText('Texto do servidor para draft_conflict.')).toBeInTheDocument();
    expect(within(dialog).getByText('O rascunho foi salvo de novo')).toBeInTheDocument();
    expect(await within(dialog).findByText('Rascunho · revisão 32')).toBeInTheDocument();
    expect(onSimulated).not.toHaveBeenCalled();
  });

  it('o 409 draft_has_problems mostra o texto da API e a nota dos problemas só uma vez', async () => {
    api.respond(DRAFT, json(savedDraft(31)), json(savedDraft(32, [], [draftProblem()])));
    api.respond(SIMULATE, problem(409, 'draft_has_problems', { problems: [draftProblem()] }));
    const { user, dialog } = await openDraft();
    await within(dialog).findByText('Rascunho · revisão 31');

    await user.click(simulateButton(dialog));

    expect(await within(dialog).findByText('Texto do servidor para draft_has_problems.')).toBeInTheDocument();
    await waitFor(() => expect(simulateButton(dialog)).toHaveAttribute('aria-disabled', 'true'));
    expect(within(dialog).getAllByText('O rascunho salvo tem 1 problema')).toHaveLength(1);
  });

  it('o 422 de um parâmetro vai para o campo, e não para a nota', async () => {
    api.respond(DRAFT, json(savedDraft(31, [GOAL])));
    api.respond(
      SIMULATE,
      problem(422, 'invalid_parameter', { fields: { meta_minima: 'O valor não é um número decimal.' } }),
    );
    const { user, dialog } = await openDraft();
    await user.type(await within(dialog).findByRole('textbox', { name: /meta_minima/ }), '1');

    await user.click(simulateButton(dialog));

    expect(await within(dialog).findByText('O valor não é um número decimal.')).toBeInTheDocument();
    expect(within(dialog).queryByText('Não foi possível simular')).not.toBeInTheDocument();
  });

  it('não foi possível ler o rascunho: a nota com "Tentar de novo" e o Simular desabilitado', async () => {
    api.respond(DRAFT, problem(500, 'internal_error'), json(savedDraft(31)));
    const { user, dialog } = await openDraft();

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Não foi possível ler o rascunho salvo');
    expect(simulateButton(dialog)).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(dialog).getByRole('button', { name: 'Tentar de novo' }));

    expect(await within(dialog).findByText('Rascunho · revisão 31')).toBeInTheDocument();
    expect(simulateButton(dialog)).not.toHaveAttribute('aria-disabled');
  });

  it('enquanto lê o rascunho, mostra o carregando e o Simular desabilitado', async () => {
    api.respond(DRAFT, new Promise<Response>(() => undefined));
    const { dialog } = await openDraft();

    expect(within(dialog).getByRole('status')).toHaveTextContent('Carregando o rascunho salvo');
    expect(simulateButton(dialog)).toHaveAttribute('aria-disabled', 'true');
  });

  it('enquanto envia, trava o diálogo: o Cancelar fica desabilitado com o motivo', async () => {
    api.respond(DRAFT, json(savedDraft(31)));
    api.respond(SIMULATE, new Promise<Response>(() => undefined));
    const { user, dialog, onClose } = await openDraft();
    await within(dialog).findByText('Rascunho · revisão 31');

    await user.click(simulateButton(dialog));

    const cancel = await within(dialog).findByRole('button', { name: 'Cancelar' });
    await waitFor(() => expect(cancel).toHaveAttribute('aria-disabled', 'true'));
    expect(cancel).toHaveAccessibleDescription('Aguarde o envio da simulação');
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('pelo teclado: o foco entra no diálogo, Tab chega ao Simular, Enter envia e Esc fecha sem enviar', async () => {
    api.respond(DRAFT, json(savedDraft(31)));
    const created = execution({ mode: 'simulation' });
    api.respond(SIMULATE, json(created, 202));
    const { user, dialog, onSimulated, onClose } = await openDraft();
    await within(dialog).findByText('Rascunho · revisão 31');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(api.callsTo(SIMULATE)).toHaveLength(0);

    simulateButton(dialog).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(onSimulated).toHaveBeenCalledWith(created.id));
  });

  it('Cancelar fecha sem enviar', async () => {
    api.respond(DRAFT, json(savedDraft(31)));
    const { user, dialog, onClose } = await openDraft();
    await within(dialog).findByText('Rascunho · revisão 31');

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    expect(onClose).toHaveBeenCalled();
    expect(api.callsTo(SIMULATE)).toHaveLength(0);
  });
});

describe('Simular sem arquivo: a versão', () => {
  async function openVersion(props: Parameters<typeof renderDialog>[1] = {}) {
    const view = renderDialog({ kind: 'version', number: 2 }, props);
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    return { ...view, dialog };
  }

  it('mostra "Versão 2", pede os parâmetros da versão e envia {version, parameters}', async () => {
    api.respond(VERSION_DEFINITION, versionDefinition([GOAL]));
    const created = execution({ mode: 'simulation' });
    api.respond(SIMULATE, json(created, 202));
    const { user, dialog, onSimulated } = await openVersion();

    expect(await within(dialog).findByText('Versão 2')).toBeInTheDocument();
    await user.type(await within(dialog).findByRole('textbox', { name: /meta_minima/ }), '50,5');
    await user.click(simulateButton(dialog));

    await waitFor(() => expect(onSimulated).toHaveBeenCalledWith(created.id));
    const [request] = api.callsTo(SIMULATE);
    expect(JSON.parse(await request!.text())).toEqual({ version: 2, parameters: { meta_minima: '50.5' } });
    // The saved draft is never read for a version.
    expect(api.callsTo(DRAFT)).toHaveLength(0);
  });

  it('o 409 version_returned mostra o texto da API', async () => {
    api.respond(VERSION_DEFINITION, versionDefinition());
    api.respond(SIMULATE, problem(409, 'version_returned'));
    const { user, dialog, onSimulated } = await openVersion();
    await within(dialog).findByText('Versão 2');

    await user.click(simulateButton(dialog));

    expect(await within(dialog).findByText('Texto do servidor para version_returned.')).toBeInTheDocument();
    expect(within(dialog).getByText('A versão foi devolvida')).toBeInTheDocument();
    expect(onSimulated).not.toHaveBeenCalled();
  });

  it('o 404 version_not_found na leitura diz que a versão não existe', async () => {
    api.respond(VERSION_DEFINITION, problem(404, 'version_not_found'));
    const { dialog } = await openVersion();

    expect(await within(dialog).findByText('Este workflow não tem essa versão. Volte para a lista de versões.')).toBeInTheDocument();
    expect(simulateButton(dialog)).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('Simular sem arquivo: a troca de versão de um componente (E12-28)', () => {
  const SWAP = { nodeId: 'grp_pontuacao', name: 'Pontuação', from: 1, to: 2 };

  it('mostra a linha da troca e envia {revision, parameters, component_versions} sem salvar o rascunho', async () => {
    api.respond(DRAFT, json(savedDraft(31)));
    const created = execution({ mode: 'simulation' });
    api.respond(SIMULATE, json(created, 202));
    const { user, dialog, onSimulated } = await openDraft({ componentSwaps: [SWAP] });

    expect(await within(dialog).findByText('Pontuação: v1 → v2 só nesta simulação')).toBeInTheDocument();
    await user.click(simulateButton(dialog));

    await waitFor(() => expect(onSimulated).toHaveBeenCalledWith(created.id));
    const [request] = api.callsTo(SIMULATE);
    expect(JSON.parse(await request!.text())).toEqual({
      revision: 31,
      parameters: {},
      component_versions: [{ node_id: 'grp_pontuacao', version: 2 }],
    });
    // The swap is never a save: the draft is only read.
    expect(api.callsTo(`PUT /v1/workflows/${WORKFLOW_ID}/draft`)).toHaveLength(0);
  });

  it('uma instância sem versão diz "sem versão → v2"', async () => {
    api.respond(DRAFT, json(savedDraft(31)));
    const { dialog } = await openDraft({ componentSwaps: [{ ...SWAP, from: null }] });

    expect(await within(dialog).findByText('Pontuação: sem versão → v2 só nesta simulação')).toBeInTheDocument();
  });

  it('sem troca não há linha nem component_versions no corpo', async () => {
    api.respond(DRAFT, json(savedDraft(31)));
    api.respond(SIMULATE, json(execution({ mode: 'simulation' }), 202));
    const { user, dialog } = await openDraft({ componentSwaps: [] });
    await within(dialog).findByText('Rascunho · revisão 31');

    expect(within(dialog).queryByRole('list', { name: 'Versões trocadas só nesta simulação' })).not.toBeInTheDocument();
    await user.click(simulateButton(dialog));
    await waitFor(() => expect(api.callsTo(SIMULATE)).toHaveLength(1));
    expect(JSON.parse(await api.callsTo(SIMULATE)[0]!.text())).toEqual({ revision: 31, parameters: {} });
  });

  it('o 409 draft_has_problems da definição trocada mostra o texto da API e não simula', async () => {
    api.respond(DRAFT, json(savedDraft(31)));
    api.respond(SIMULATE, problem(409, 'draft_has_problems', { problems: [draftProblem('A versão 2 não foi publicada.')] }));
    const { user, dialog, onSimulated } = await openDraft({ componentSwaps: [SWAP] });
    await within(dialog).findByText('Pontuação: v1 → v2 só nesta simulação');

    await user.click(simulateButton(dialog));

    expect(await within(dialog).findByText('Texto do servidor para draft_has_problems.')).toBeInTheDocument();
    expect(onSimulated).not.toHaveBeenCalled();
  });
});
