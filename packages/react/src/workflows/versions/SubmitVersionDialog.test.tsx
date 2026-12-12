import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { workflowDraftKey } from '../queries';
import { SubmitVersionDialog } from './SubmitVersionDialog';
import { BASE, CONFIGURATOR, DIFF_V2, NOW, V2_IN_REVIEW, WORKFLOW_ID, json, renderScreen, simulateApi, testQueryClient } from './versions.test-support';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const SUBMIT_ROUTE = `POST ${BASE}/versions`;

/** A `409` of the contract (`VersionConflictProblem`), with the API text and its extension. */
function conflict(code: string, detail: string, extra: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({ type: 'about:blank', title: 'Conflito', status: 409, detail, code, ...extra }), {
    status: 409,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

function setup(queryClient = testQueryClient()) {
  const api = simulateApi(CONFIGURATOR);
  api.respond(`GET ${BASE}/draft/diff`, json({ ...DIFF_V2, from: { kind: 'version', revision: 12, version: 1 }, to: { kind: 'draft', revision: 31, version: null } }));
  const props = { onClose: vi.fn(), onSubmitted: vi.fn() };
  const view = renderScreen(<SubmitVersionDialog workflowId={WORKFLOW_ID} revision={31} {...props} />, queryClient);
  return { api, props, ...view };
}

async function dialog() {
  return screen.findByRole('dialog', { name: 'Enviar para revisão' });
}

function sendButton(scope: HTMLElement) {
  return within(scope).getByRole('button', { name: 'Enviar para revisão' });
}

async function typeMessage(user: ReturnType<typeof setup>['user'], scope: HTMLElement, text: string) {
  await user.click(within(scope).getByLabelText('Mensagem'));
  await user.paste(text);
}

describe('Enviar para revisão: o diálogo', () => {
  it('a mensagem é obrigatória, com o contador e o exemplo', async () => {
    const { api, user } = setup();
    const scope = await dialog();
    const field = within(scope).getByLabelText('Mensagem');
    expect(field).toHaveAttribute('placeholder', 'Ajusta fator da categoria A para 0,20');
    expect(field).toHaveAttribute('maxlength', '200');
    expect(field).toHaveAccessibleDescription(/0\/200 caracteres/);
    expect(sendButton(scope)).toHaveAttribute('aria-disabled', 'true');
    expect(within(scope).getByText('Escreva a mensagem da versão')).toBeVisible();
    await user.click(sendButton(scope));
    // Blank text does not count.
    await typeMessage(user, scope, '   ');
    expect(sendButton(scope)).toHaveAttribute('aria-disabled', 'true');
    expect(api.callsTo(SUBMIT_ROUTE)).toHaveLength(0);
    await user.clear(field);
    await typeMessage(user, scope, 'Ajusta multiplicador de PE para 1,25');
    expect(within(scope).getByText('36/200 caracteres')).toBeInTheDocument();
    expect(sendButton(scope)).not.toHaveAttribute('aria-disabled');
  });

  it('mostra o que muda contra a publicada', async () => {
    setup();
    const scope = await dialog();
    const changes = within(scope).getByRole('region', { name: 'O que muda' });
    expect(await within(changes).findByText('Mudou')).toBeInTheDocument();
    expect(within(changes).getByText(/Multiplicador, regra 4/)).toBeInTheDocument();
  });

  it('mostra a última rodada dos testes dessa revisão, quando o editor já rodou', async () => {
    const queryClient = testQueryClient();
    const run: Schemas['TestRun'] = {
      target: { kind: 'draft', revision: 31, version: null },
      ran_at: new Date(NOW.getTime() - 60_000).toISOString(),
      summary: { total: 5, passed: 5, failed: 0, invalid: 0 },
      results: [],
    };
    queryClient.setQueryData(['test-cases', WORKFLOW_ID, 'run', 31], run);
    setup(queryClient);
    const tests = within(await dialog()).getByRole('region', { name: 'Testes' });
    expect(within(tests).getByText(/^5 passando/)).toBeInTheDocument();
  });

  it('sem rodada, avisa que os testes rodam no envio', async () => {
    setup();
    const tests = within(await dialog()).getByRole('region', { name: 'Testes' });
    expect(within(tests).getByText('Os testes rodam de novo no envio; com algum falhando, a versão não é enviada.')).toBeInTheDocument();
  });

  it('envia {revision, message} e entrega a versão nova', async () => {
    const { api, props, user, queryClient } = setup();
    api.respond(SUBMIT_ROUTE, json(V2_IN_REVIEW, 201));
    const scope = await dialog();
    await typeMessage(user, scope, '  Ajusta multiplicador de PE para 1,25 ');
    await user.click(sendButton(scope));
    await vi.waitFor(() => expect(props.onSubmitted).toHaveBeenCalledWith(V2_IN_REVIEW));
    const [call] = api.callsTo(SUBMIT_ROUTE);
    expect(await call!.json()).toEqual({ revision: 31, message: 'Ajusta multiplicador de PE para 1,25' });
    expect(queryClient.getQueryData(['workflows', WORKFLOW_ID, 'versions', 2])).toEqual(V2_IN_REVIEW);
  });

  it('o 409 test_cases_failing mostra o texto da API e o diálogo fica', async () => {
    const { api, props, user } = setup();
    api.respond(
      SUBMIT_ROUTE,
      conflict('test_cases_failing', 'Há testes que não passam no rascunho. Corrija-os antes de enviar para revisão.', {
        test_run: { total: 5, passed: 4, failed: 1, invalid: 0, failing_test_case_ids: ['9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e01'] },
      }),
    );
    const scope = await dialog();
    await typeMessage(user, scope, 'Ajusta multiplicador de PE para 1,25');
    await user.click(sendButton(scope));
    expect(await within(scope).findByText('Há testes que não passam no rascunho. Corrija-os antes de enviar para revisão.')).toBeInTheDocument();
    expect(within(scope).getByText('Há testes falhando')).toBeInTheDocument();
    expect(props.onSubmitted).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Enviar para revisão' })).toBeInTheDocument();
  });

  it.each(['draft_conflict', 'draft_has_problems'])('o 409 %s lê o rascunho de novo, para o envio seguinte não usar a revisão velha', async (code) => {
    const { api, user, queryClient } = setup();
    queryClient.setQueryData(workflowDraftKey(WORKFLOW_ID), { revision: 31 });
    api.respond(SUBMIT_ROUTE, conflict(code, 'O rascunho mudou.'));
    const scope = await dialog();
    await typeMessage(user, scope, 'Atualiza o objetivo');
    await user.click(sendButton(scope));

    expect(await within(scope).findByText('O rascunho mudou.')).toBeInTheDocument();
    expect(queryClient.getQueryState(workflowDraftKey(WORKFLOW_ID))?.isInvalidated).toBe(true);
  });

  it('o 409 que não é do rascunho (version_open) deixa o rascunho como está', async () => {
    const { api, user, queryClient } = setup();
    queryClient.setQueryData(workflowDraftKey(WORKFLOW_ID), { revision: 31 });
    api.respond(SUBMIT_ROUTE, conflict('version_open', 'A versão 3 ainda está em revisão.', { open_version: { number: 3, status: 'in_review' } }));
    const scope = await dialog();
    await typeMessage(user, scope, 'Atualiza o objetivo');
    await user.click(sendButton(scope));

    expect(await within(scope).findByText('A versão 3 ainda está em revisão.')).toBeInTheDocument();
    expect(queryClient.getQueryState(workflowDraftKey(WORKFLOW_ID))?.isInvalidated).toBe(false);
  });

  it('o 409 version_open mostra o texto da API', async () => {
    const { api, user } = setup();
    api.respond(
      SUBMIT_ROUTE,
      conflict('version_open', 'A versão 3 ainda está em revisão (ou aprovada sem publicar). Decida-a antes de enviar outra.', {
        open_version: { number: 3, status: 'in_review' },
      }),
    );
    const scope = await dialog();
    await typeMessage(user, scope, 'Atualiza o objetivo');
    await user.click(sendButton(scope));
    expect(await within(scope).findByText('A versão 3 ainda está em revisão (ou aprovada sem publicar). Decida-a antes de enviar outra.')).toBeInTheDocument();
  });

  it('o 409 workflow_busy mostra a mensagem de workflow ocupado, e não a genérica', async () => {
    const { api, user } = setup();
    api.respond(SUBMIT_ROUTE, conflict('workflow_busy', 'texto cru do servidor'));
    const scope = await dialog();
    await typeMessage(user, scope, 'Atualiza o objetivo');
    await user.click(sendButton(scope));
    expect(await within(scope).findByText('O workflow está ocupado com outra mudança. Tente de novo em instantes.')).toBeInTheDocument();
    expect(within(scope).queryByText('texto cru do servidor')).not.toBeInTheDocument();
  });

  it('o 409 draft_has_problems mostra o texto da API e os problemas', async () => {
    const { api, user } = setup();
    api.respond(
      SUBMIT_ROUTE,
      conflict('draft_has_problems', 'Corrija os problemas do rascunho antes de enviar para revisão.', {
        problems: [{ code: 'unknown_parameter', message: '@categoria não é um parâmetro deste fluxo.', path: 'root', node_id: 'produto', start: null, end: null, suggestion: null }],
      }),
    );
    const scope = await dialog();
    await typeMessage(user, scope, 'Atualiza o objetivo');
    await user.click(sendButton(scope));
    expect(await within(scope).findByText('Corrija os problemas do rascunho antes de enviar para revisão.')).toBeInTheDocument();
    expect(within(scope).getByText('@categoria não é um parâmetro deste fluxo.')).toBeInTheDocument();
  });

  it('enquanto envia, o diálogo fica travado', async () => {
    const { api, props, user } = setup();
    api.respond(SUBMIT_ROUTE, new Promise<Response>(() => {}));
    const scope = await dialog();
    await typeMessage(user, scope, 'Atualiza o objetivo');
    await user.click(sendButton(scope));
    await vi.waitFor(() => expect(sendButton(scope)).toHaveAttribute('aria-busy', 'true'));
    expect(within(scope).getByRole('button', { name: 'Cancelar' })).toHaveAccessibleDescription('Aguarde a resposta do envio');
    await user.keyboard('{Escape}');
    expect(props.onClose).not.toHaveBeenCalled();
    await user.click(sendButton(scope));
    expect(api.callsTo(SUBMIT_ROUTE)).toHaveLength(1);
  });

  it('Cancelar fecha sem enviar', async () => {
    const { api, props, user } = setup();
    const scope = await dialog();
    await user.click(within(scope).getByRole('button', { name: 'Cancelar' }));
    expect(props.onClose).toHaveBeenCalled();
    expect(api.callsTo(SUBMIT_ROUTE)).toHaveLength(0);
  });
});
