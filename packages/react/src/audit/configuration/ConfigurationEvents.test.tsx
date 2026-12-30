import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigurationEvents } from '.';
import { EVENT_KINDS } from './eventTypes';
import { INVALID_CURSOR_MESSAGE, NO_PERMISSION_MESSAGE } from './messages';
import {
  CARLA,
  CONFIGURATION_ROUTE,
  PUBLISHED,
  TEST_UPDATED,
  WORKFLOW_ID,
  event,
  localIso,
  pageResponse,
  pendingResponse,
  problem,
  renderConfigurationEvents,
  simulateApi,
  type SimulatedApi,
} from './configuration-events.test-support';

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function fetches(): URLSearchParams[] {
  return api.fetchesOf(CONFIGURATION_ROUTE);
}

function lastFetch(): URLSearchParams {
  return fetches().at(-1)!;
}

function rowOf(text: string): HTMLElement {
  return screen.getAllByText(text)[0]!.closest('tr')!;
}

describe('Auditoria › Configuração: lista', () => {
  it('mostra quando, quem, o evento em palavras e a entidade, do mais recente ao mais antigo', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED, TEST_UPDATED]));
    renderConfigurationEvents();

    expect(await screen.findByText('Versão publicada')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Configuração' })).toBeInTheDocument();
    expect(screen.getByText('2 eventos')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Eventos de configuração do tenant' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Quando',
      'Quem',
      'Evento',
      'Entidade',
      'Detalhe',
    ]);

    const published = within(rowOf('Versão publicada'));
    expect(published.getByText('10/12 15:00')).toBeInTheDocument();
    expect(published.getByText('Bruno Lima')).toBeInTheDocument();
    // Without a name, the entity shows its kind and the short id in mono.
    expect(published.getByText('7b8c9d0e')).toHaveClass('fc-mono-13');
    expect(published.getByText(/^Workflow/)).toBeInTheDocument();

    const test = within(rowOf('Teste alterado'));
    expect(test.getByText('10/12 13:55')).toBeInTheDocument();
    expect(test.getByText(/PE com 2 unidades/)).toBeInTheDocument();
    expect(test.getByText(/^Workflow/)).toBeInTheDocument();

    // The code never shows.
    expect(screen.queryByText(/workflow_version_published/)).toBeNull();
    // The first page goes without cursor.
    expect(fetches()[0]!.has('cursor')).toBe(false);
  });

  it('cada tipo do contrato tem uma palavra própria, nunca o código', () => {
    const labels = EVENT_KINDS.map((kind) => kind.label);
    expect(new Set(labels).size).toBe(EVENT_KINDS.length);
    // The list is the contract's: the types of the generated schema, so a new type there fails this test (no list written by hand).
    const schema = readFileSync(join(process.cwd(), 'src/api/generated/schema.ts'), 'utf8');
    const declared = /ConfigurationEventType: ([^;]+);/.exec(schema)?.[1];
    expect(declared, 'o tipo ConfigurationEventType no contrato gerado').toBeDefined();
    const contractTypes = [...declared!.matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
    expect(EVENT_KINDS.map((kind) => kind.type)).toEqual(contractTypes);
    for (const kind of EVENT_KINDS) expect(kind.label).not.toMatch(/_/);
  });

  it('diz "Pessoa removida" quando a pessoa saiu do tenant', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([event({ type: 'connection_created', user: null, entity: 'connection', entity_label: 'ERP' })]));
    renderConfigurationEvents();

    await screen.findByText('Conexão criada');
    const row = within(rowOf('Conexão criada'));
    expect(row.getByText('Pessoa removida')).toBeInTheDocument();
    expect(row.getByText(/ERP/)).toBeInTheDocument();
  });
});

describe('Auditoria › Configuração: detalhe', () => {
  it('o grupo componentizado e o workflow função criado saem em pt-BR, com o tipo em palavra', async () => {
    api.respond(
      CONFIGURATION_ROUTE,
      pageResponse([
        event({
          type: 'workflow_group_componentized',
          detail: {
            before: { group_id: 'grp_pontuacao', name: 'Pontuação' },
            after: { node_id: 'grp_pontuacao', function_workflow_id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d21', function_name: 'Pontuação da campanha', test_cases_renamed: 0 },
          },
        }),
        event({
          type: 'workflow_created',
          detail: {
            before: null,
            after: { name: 'Pontuação da campanha', kind: 'function', componentized_from: { workflow_id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d22', group_id: 'grp_pontuacao' } },
          },
        }),
        event({ type: 'workflow_created', detail: { before: null, after: { name: 'Campanha', kind: 'batch' } } }),
        event({ type: 'workflow_created', detail: { before: null, after: { name: 'Outro', kind: 'extensao' } } }),
      ]),
    );
    const { user } = renderConfigurationEvents();
    await screen.findByText('Grupo componentizado');

    await user.click(within(rowOf('Grupo componentizado')).getByRole('button', { name: /Ver detalhe/ }));
    const grouped = await screen.findByRole('dialog', { name: 'Grupo componentizado' });
    for (const label of ['Id do grupo', 'Id do bloco', 'Id da função', 'Função', 'Testes atualizados']) expect(within(grouped).getByText(label)).toBeInTheDocument();
    expect(within(grouped).queryByText(/^(group_id|node_id|function_workflow_id|function_name|test_cases_renamed)$/)).toBeNull();
    await user.keyboard('{Escape}');

    const created = screen.getAllByText('Workflow criado');
    expect(created).toHaveLength(3);
    const open = async (index: number) => {
      await user.click(within(created[index]!.closest('tr')!).getByRole('button', { name: /Ver detalhe/ }));
      return screen.findByRole('dialog', { name: 'Workflow criado' });
    };
    const func = await open(0);
    expect(within(within(func).getByText('Tipo').closest('tr')!).getByText('Função')).toBeInTheDocument();
    expect(within(func).getByText('Componentizado de')).toBeInTheDocument();
    expect(within(func).queryByText('kind')).toBeNull();
    await user.keyboard('{Escape}');
    const batch = await open(1);
    expect(within(within(batch).getByText('Tipo').closest('tr')!).getByText('Lote')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    const unknown = await open(2);
    expect(within(within(unknown).getByText('Tipo').closest('tr')!).getByText('extensao')).toBeInTheDocument();
  });

  it('abre o detalhe do teste alterado com a justificativa em destaque e o que mudou marcado', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED, TEST_UPDATED]));
    const { user } = renderConfigurationEvents();
    await screen.findByText('Teste alterado');

    await user.click(within(rowOf('Teste alterado')).getByRole('button', { name: /Ver detalhe/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Teste alterado' });
    expect(within(dialog).getByText('Justificativa')).toBeInTheDocument();
    expect(within(dialog).getByText('Cliente aprovou o multiplicador de 1,25 para PE.')).toBeInTheDocument();
    // The justification is highlighted, not repeated as a pair.
    expect(within(dialog).getAllByText('Cliente aprovou o multiplicador de 1,25 para PE.')).toHaveLength(1);

    const line = within(within(dialog).getByText('Linha do teste').closest('tr')!);
    expect(line.getByText('Alterado')).toBeInTheDocument();
    expect(line.getByText('valor_item = 300.00 => pontos = 16.50')).toBeInTheDocument();
    expect(line.getByText('valor_item = 300.00 => pontos = 18.75')).toBeInTheDocument();
    const expectedChanged = within(within(dialog).getByText('Saída esperada mudou').closest('tr')!);
    expect(expectedChanged.getByText('Novo')).toBeInTheDocument();
    expect(expectedChanged.getByText('Sim')).toBeInTheDocument();
    // What did not change has no mark.
    expect(within(within(dialog).getByText('Nome').closest('tr')!).queryByText(/Alterado|Novo|Removido/)).toBeNull();
  });

  it('desenha o JSON aninhado em mono-12 e não marca nada quando só um lado foi gravado', async () => {
    api.respond(
      CONFIGURATION_ROUTE,
      pageResponse([
        event({
          type: 'workflow_version_submitted',
          detail: { before: null, after: { number: 2, tests: { total: 5, passed: 5 } } },
        }),
      ]),
    );
    const { user } = renderConfigurationEvents();
    await user.click(await screen.findByRole('button', { name: /Ver detalhe/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Versão enviada para revisão' });
    const json = within(dialog).getByText(/"total": 5/);
    expect(json).toHaveClass('fc-mono-12');
    expect(within(dialog).queryByText(/^(Alterado|Novo|Removido)$/)).toBeNull();
    expect(within(dialog).getByText('Versão')).toBeInTheDocument();
  });

  it('o reprocessamento propagado aparece na lista, no filtro e no detalhe, sem nome de campo cru', async () => {
    api.respond(
      CONFIGURATION_ROUTE,
      pageResponse([
        event({
          type: 'execution_reprocessing_propagated',
          entity: 'execution',
          entity_label: null,
          detail: {
            before: null,
            after: {
              origin_execution_id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8e07',
              origin_workflow_id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31',
              origin_workflow_name: 'Campanha — origem',
              origin_version: 3,
              base_execution_id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c41',
              workflow_name: 'Campanha — orçamento',
              version: 2,
            },
          },
        }),
      ]),
    );
    const { user } = renderConfigurationEvents();
    await screen.findByText('Reprocessamento propagado');

    await user.click(screen.getByRole('button', { name: /Ver detalhe/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessamento propagado' });
    for (const label of ['Execução de origem', 'Id do workflow de origem', 'Workflow de origem', 'Versão da origem', 'Execução refeita', 'Workflow', 'Versão']) {
      expect(within(dialog).getByText(label)).toBeInTheDocument();
    }
    expect(within(dialog).queryByText(/^(origin_|base_execution_id|workflow_name|version$)/)).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByRole('combobox', { name: 'Evento' }));
    await user.click(await screen.findByRole('option', { name: 'Reprocessamento propagado' }));
    await waitFor(() => expect(lastFetch().getAll('type')).toEqual(['execution_reprocessing_propagated']));
  });

  it('o detalhe dos eventos da Execução usa rótulos em português, sem chaves cruas', async () => {
    api.respond(
      CONFIGURATION_ROUTE,
      pageResponse([
        event({
          type: 'execution_records_dismissed',
          detail: { before: null, after: { count: 3, justification: 'Dado de teste', error_group: { node_id: 'produto', code: 'no_match' } } },
        }),
        event({
          type: 'execution_reprocessing_confirmed',
          detail: {
            before: null,
            after: {
              origin_execution_id: '6a7b8c9d-0000-4000-8000-000000000001',
              workflow_version: 4,
              counts: { changed: 6, new: 0, equal: 42, not_in_result: 0, failed: 2 },
            },
          },
        }),
      ]),
    );
    const { user } = renderConfigurationEvents();
    const buttons = await screen.findAllByRole('button', { name: /Ver detalhe/ });

    await user.click(buttons[0]!);
    const dismissed = await screen.findByRole('dialog');
    const group = within(within(dismissed).getByText('Grupo de erro').closest('tr')!);
    expect(group.getByText('no_match')).toHaveClass('fc-mono-12');
    expect(group.getByText(/produto ·/)).toBeInTheDocument();
    expect(within(dismissed).getByText('Registros')).toBeInTheDocument();
    expect(within(dismissed).queryByText(/node_id/)).toBeNull();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(buttons[1]!);
    const confirmed = await screen.findByRole('dialog');
    for (const label of ['Execução de origem', 'Versão do workflow', 'Diferenças']) expect(within(confirmed).getByText(label)).toBeInTheDocument();
    expect(within(confirmed).getByText('6 mudam · 42 iguais · 2 falharam')).toBeInTheDocument();
    expect(within(confirmed).queryByText(/"changed"/)).toBeNull();
  });

  it('um valor de forma inesperada nesses campos cai no JSON de hoje, sem quebrar a tela', async () => {
    api.respond(
      CONFIGURATION_ROUTE,
      pageResponse([event({ type: 'execution_reprocessing_confirmed', detail: { before: null, after: { counts: { changed: 'muitos' }, error_group: [1, 2] } } })]),
    );
    const { user } = renderConfigurationEvents();
    await user.click(await screen.findByRole('button', { name: /Ver detalhe/ }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/"changed": "muitos"/)).toHaveClass('fc-mono-12');
  });

  it('com o detalhe vazio, diz que o evento não guardou detalhes', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([event()]));
    const { user } = renderConfigurationEvents();
    await user.click(await screen.findByRole('button', { name: /Ver detalhe/ }));

    expect(await screen.findByText('Este evento não guardou detalhes.')).toBeInTheDocument();
  });

  it('pelo teclado: Enter abre o detalhe, Esc fecha e o foco volta ao botão', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([TEST_UPDATED]));
    const { user } = renderConfigurationEvents();
    await screen.findByText('Teste alterado');

    const button = screen.getByRole('button', { name: /Ver detalhe/ });
    button.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Teste alterado' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button).toHaveFocus();
  });
});

describe('Auditoria › Configuração: filtros', () => {
  it('por padrão pede todos os tipos menos o salvamento do rascunho, com o type repetido', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED]));
    renderConfigurationEvents();
    await screen.findByText('Versão publicada');

    const types = fetches()[0]!.getAll('type');
    expect(types).toHaveLength(EVENT_KINDS.length - 1);
    expect(types).not.toContain('workflow_draft_saved');
    expect(types).toContain('workflow_version_published');
  });

  it('Mostrar salvamentos do rascunho: ligado, o type deixa de ser enviado; desligado, volta', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED]));
    const { user } = renderConfigurationEvents();
    await screen.findByText('Versão publicada');
    const toggle = screen.getByRole('checkbox', { name: 'Mostrar salvamentos do rascunho' });
    expect(toggle).not.toBeChecked();

    await user.click(toggle);
    await waitFor(() => expect(fetches()).toHaveLength(2));
    expect(lastFetch().has('type')).toBe(false);

    await user.click(toggle);
    await waitFor(() => expect(fetches()).toHaveLength(3));
    expect(lastFetch().getAll('type')).not.toContain('workflow_draft_saved');
  });

  it('o filtro de evento envia só o tipo escolhido; "Rascunho salvo" só aparece com os salvamentos ligados', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED]));
    const { user } = renderConfigurationEvents();
    await screen.findByText('Versão publicada');

    await user.click(screen.getByRole('combobox', { name: 'Evento' }));
    expect(screen.queryByRole('option', { name: 'Rascunho salvo' })).toBeNull();
    await user.click(await screen.findByRole('option', { name: 'Teste alterado' }));
    await waitFor(() => expect(fetches()).toHaveLength(2));
    expect(lastFetch().getAll('type')).toEqual(['workflow_test_case_updated']);

    await user.click(screen.getByRole('checkbox', { name: 'Mostrar salvamentos do rascunho' }));
    await user.click(screen.getByRole('combobox', { name: 'Evento' }));
    await user.click(await screen.findByRole('option', { name: 'Rascunho salvo' }));
    await waitFor(() => expect(lastFetch().getAll('type')).toEqual(['workflow_draft_saved']));

    // Hiding the saves while "Rascunho salvo" is chosen goes back to all events.
    await user.click(screen.getByRole('checkbox', { name: 'Mostrar salvamentos do rascunho' }));
    await waitFor(() => expect(lastFetch().getAll('type')).toHaveLength(EVENT_KINDS.length - 1));
    expect(screen.getByRole('combobox', { name: 'Evento' })).toHaveTextContent('Todos os eventos');
  });

  it('o filtro de entidade envia entity', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED]));
    const { user } = renderConfigurationEvents();
    await screen.findByText('Versão publicada');

    await user.click(screen.getByRole('combobox', { name: 'Entidade' }));
    await user.click(await screen.findByRole('option', { name: 'Conexão' }));
    await waitFor(() => expect(fetches()).toHaveLength(2));
    expect(lastFetch().getAll('entity')).toEqual(['connection']);
  });

  it('filtra pela entidade Execução e pelos tipos do reprocessamento, com os rótulos e sem o código', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED]));
    const { user } = renderConfigurationEvents();
    await screen.findByText('Versão publicada');

    await user.click(screen.getByRole('combobox', { name: 'Entidade' }));
    await user.click(await screen.findByRole('option', { name: 'Execução' }));
    await waitFor(() => expect(fetches()).toHaveLength(2));
    expect(lastFetch().getAll('entity')).toEqual(['execution']);

    await user.click(screen.getByRole('combobox', { name: 'Evento' }));
    expect(await screen.findByRole('option', { name: 'Reprocessamento confirmado' })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Registros ignorados' }));
    await waitFor(() => expect(lastFetch().getAll('type')).toEqual(['execution_records_dismissed']));
  });

  it('mostra os rótulos dos eventos da Execução, sem link e sem o código', async () => {
    const executionId = '7b8c9d0e-1111-4222-8333-444455556666';
    api.respond(
      CONFIGURATION_ROUTE,
      pageResponse([
        event({ type: 'execution_reprocessing_confirmed', entity: 'execution', entity_label: null, entity_id: executionId }),
        event({ type: 'execution_records_dismissed', entity: 'execution', entity_label: null, entity_id: executionId }),
      ]),
    );
    renderConfigurationEvents();

    await screen.findByText('Reprocessamento confirmado');
    expect(screen.getByText('Registros ignorados')).toBeInTheDocument();
    expect(screen.getAllByText(/^Execução/)).toHaveLength(2);
    expect(screen.queryByText(/execution_/)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('o período envia since no início do De e until no início do dia seguinte ao Até', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED]));
    const { user } = renderConfigurationEvents();
    await screen.findByText('Versão publicada');

    await user.type(screen.getByLabelText('De'), '2026-12-01');
    await waitFor(() => expect(lastFetch().get('since')).toBe(localIso(2026, 12, 1)));
    await user.type(screen.getByLabelText('Até'), '2026-12-10');
    await waitFor(() => expect(lastFetch().get('until')).toBe(localIso(2026, 12, 11)));
  });

  it('com o período invertido, avisa no campo e mantém o último período válido', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED]));
    const { user } = renderConfigurationEvents();
    await screen.findByText('Versão publicada');
    await user.type(screen.getByLabelText('De'), '2026-12-10');
    await waitFor(() => expect(fetches()).toHaveLength(2));
    const before = fetches().length;

    const until = screen.getByLabelText('Até');
    // The date field limits the calendar, but a typed value can still invert the period.
    await user.type(until, '2026-12-01');
    expect(await screen.findByText('A data final vem antes da inicial. Ajuste o período.')).toBeInTheDocument();
    expect(fetches().length).toBe(before);
  });

  it('o filtro vindo de fora envia entity e entity_id, e dá para removê-lo', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED]));
    const onClear = vi.fn();
    const { user } = renderConfigurationEvents(
      <ConfigurationEvents entityFilter={{ entity: 'workflow', id: WORKFLOW_ID }} onEntityFilterClear={onClear} />,
    );
    await screen.findByText('Versão publicada');

    expect(lastFetch().getAll('entity')).toEqual(['workflow']);
    expect(lastFetch().get('entity_id')).toBe(WORKFLOW_ID);
    expect(screen.getByText(/Mostrando só o histórico de Workflow/)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Entidade' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Remover filtro' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(lastFetch().has('entity_id')).toBe(false));
    expect(lastFetch().has('entity')).toBe(false);
    expect(screen.queryByText(/Mostrando só o histórico/)).toBeNull();
  });
});

describe('Auditoria › Configuração: filtro de fora e anúncios', () => {
  it('"Limpar filtros" tira também o filtro vindo de fora, no vazio e no filtro recusado', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([]), pageResponse([PUBLISHED]));
    const onClear = vi.fn();
    const { user } = renderConfigurationEvents(
      <ConfigurationEvents entityFilter={{ entity: 'workflow', id: WORKFLOW_ID }} onEntityFilterClear={onClear} />,
    );
    expect(await screen.findByText('Nenhum evento com esses filtros')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));

    expect(onClear).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Versão publicada')).toBeInTheDocument();
    expect(lastFetch().has('entity_id')).toBe(false);
    expect(screen.queryByText(/Mostrando só o histórico/)).toBeNull();
  });

  it('com o filtro de fora recusado pela API (invalid_data), "Limpar filtros" também o tira', async () => {
    api.respond(CONFIGURATION_ROUTE, problem(422, 'invalid_data', { fields: { entity_id: 'inválido' } }), pageResponse([PUBLISHED]));
    const onClear = vi.fn();
    const { user } = renderConfigurationEvents(
      <ConfigurationEvents entityFilter={{ entity: 'workflow', id: WORKFLOW_ID }} onEntityFilterClear={onClear} />,
    );

    await user.click(await screen.findByRole('button', { name: 'Limpar filtros' }));

    expect(onClear).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Versão publicada')).toBeInTheDocument();
    expect(lastFetch().has('entity_id')).toBe(false);
  });

  it('o resumo é uma região de status que anuncia o carregamento e depois a contagem', async () => {
    const pending = pendingResponse(() => pageResponse([PUBLISHED]));
    api.respond(CONFIGURATION_ROUTE, pending.promise);
    renderConfigurationEvents();

    const summary = screen.getByText('Carregando eventos');
    expect(summary).toHaveAttribute('role', 'status');
    expect(summary).toHaveAttribute('aria-live', 'polite');
    pending.release();
    await waitFor(() => expect(summary).toHaveTextContent('1 evento'));
  });
});

describe('Auditoria › Configuração: Carregar mais', () => {
  it('carrega a próxima página pelo cursor e esconde o botão quando acaba', async () => {
    api.respond(
      CONFIGURATION_ROUTE,
      pageResponse([PUBLISHED], 'cursor-2'),
      pageResponse([event({ type: 'connection_created', user: CARLA, entity: 'connection', entity_label: 'ERP' })]),
    );
    const { user } = renderConfigurationEvents();
    await screen.findByText('Versão publicada');
    expect(screen.getByText('Mais de 1 evento')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Carregar mais eventos' }));

    expect(await screen.findByText('Conexão criada')).toBeInTheDocument();
    expect(screen.getByText('Versão publicada')).toBeInTheDocument();
    expect(fetches()[1]!.get('cursor')).toBe('cursor-2');
    expect(screen.queryByRole('button', { name: 'Carregar mais eventos' })).toBeNull();
    expect(screen.getByText('2 eventos')).toBeInTheDocument();
  });

  it('se o carregamento falha, mantém a lista e oferece tentar de novo', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED], 'cursor-2'), problem(500, 'internal_error'), pageResponse([TEST_UPDATED]));
    const { user } = renderConfigurationEvents();
    await screen.findByText('Versão publicada');
    await user.click(screen.getByRole('button', { name: 'Carregar mais eventos' }));

    expect(await screen.findByText('Não foi possível carregar mais eventos')).toBeInTheDocument();
    expect(screen.getByText('Versão publicada')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Teste alterado')).toBeInTheDocument();
  });

  it('com o cursor inválido, oferece recarregar a lista desde o início', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED], 'velho'), problem(422, 'invalid_cursor'));
    const { user } = renderConfigurationEvents();
    await screen.findByText('Versão publicada');
    await user.click(screen.getByRole('button', { name: 'Carregar mais eventos' }));

    expect(await screen.findByText(INVALID_CURSOR_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recarregar lista' })).toBeInTheDocument();
  });
});

describe('Auditoria › Configuração: estados', () => {
  it('carregando: mostra o esqueleto da tabela', async () => {
    const pending = pendingResponse(() => pageResponse([PUBLISHED]));
    api.respond(CONFIGURATION_ROUTE, pending.promise);
    renderConfigurationEvents();

    expect(screen.getByRole('table', { name: 'Eventos de configuração do tenant' })).toHaveAttribute('aria-busy', 'true');
    pending.release();
    expect(await screen.findByText('Versão publicada')).toBeInTheDocument();
  });

  it('vazio sem filtro: explica o que aparece aqui', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([]));
    renderConfigurationEvents();

    expect(await screen.findByText('Nenhuma mudança de configuração ainda')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).toBeNull();
  });

  it('vazio com filtro: oferece limpar os filtros e o foco vai ao primeiro filtro', async () => {
    api.respond(CONFIGURATION_ROUTE, pageResponse([PUBLISHED]), pageResponse([]), pageResponse([PUBLISHED]));
    const { user } = renderConfigurationEvents();
    await screen.findByText('Versão publicada');
    await user.click(screen.getByRole('checkbox', { name: 'Mostrar salvamentos do rascunho' }));

    expect(await screen.findByText('Nenhum evento com esses filtros')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));

    expect(await screen.findByText('Versão publicada')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Mostrar salvamentos do rascunho' })).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: 'Evento' })).toHaveFocus();
  });

  it('erro: mostra o motivo e tenta de novo', async () => {
    api.respond(CONFIGURATION_ROUTE, problem(500, 'internal_error'), pageResponse([PUBLISHED]));
    const { user } = renderConfigurationEvents();

    expect(await screen.findByText('Não foi possível carregar os eventos de configuração')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Versão publicada')).toBeInTheDocument();
  });

  it('sem permissão: diz o motivo e não oferece tentar de novo', async () => {
    api.respond(CONFIGURATION_ROUTE, problem(403, 'no_permission'));
    renderConfigurationEvents();

    expect(await screen.findByText(NO_PERMISSION_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
  });

  it('filtro recusado pela API: oferece limpar os filtros', async () => {
    api.respond(CONFIGURATION_ROUTE, problem(422, 'invalid_event_type', { fields: { type: 'desconhecido' } }));
    renderConfigurationEvents();

    expect(await screen.findByRole('button', { name: 'Limpar filtros' })).toBeInTheDocument();
  });
});
