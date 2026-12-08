import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkflowDescription } from './WorkflowDescription';
import {
  DESCRIPTION_DRAFT,
  UNPUBLISHED_WORKFLOW,
  WORKFLOW_ID,
  json,
  problem,
  renderScreen,
  respondPublished,
  simulateApi,
} from './description.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Each screen waits for three requests in a row (workflow, versions, description) and then renders a long list: with the machine
// busy (the whole suite, the e2e) the 1 s default of `findBy*` ran out (F174, F178, F179: 5 occurrences). No global change (D12).
const SLOW = { timeout: 4000 };

const MARKDOWN = '# Campanha de referência — versões\n';

function stubDownload() {
  const createObjectURL = vi.fn(() => 'blob:fluxo/1');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
  const names: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download);
  });
  return { createObjectURL, names };
}

describe('Descrição do workflow', () => {
  it('mostra o objetivo e as seções na ordem da API, com o item filho recuado, o code em mono e o value como veio', async () => {
    const api = simulateApi();
    respondPublished(api);
    renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);

    const headings = await screen.findAllByRole('heading', { level: 2 }, SLOW);
    expect(headings.map((heading) => heading.textContent)).toEqual([
      'De onde vêm os registros',
      'Decisões e cálculos, em ordem',
      'Saída',
    ]);
    expect(screen.getByText('Pontos da campanha de fevereiro por item vendido.')).toBeInTheDocument();

    // The group holds its block as a child list.
    const group = screen.getByText('Pontuação').closest('li')!;
    const child = within(group).getByText('Multiplicador').closest('li')!;
    expect(child.parentElement).toHaveClass('fc-description-children');

    // `code` in mono; `value` as plain text, exactly as it came.
    const code = screen.getAllByText('nota_id')[0]!;
    expect(code.tagName).toBe('CODE');
    expect(code).toHaveClass('fc-mono-13');
    const value = within(child).getByText('1,10');
    expect(value.tagName).toBe('SPAN');
    expect(child).toHaveTextContent('Regra 4: se uf = "PE", então multiplicador = 1,10');
  });

  it('abre na versão publicada, mostra o título e o nome do workflow e a lista só com as opções certas', async () => {
    const api = simulateApi();
    respondPublished(api);
    const { user } = renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);

    await screen.findByText('Pontuação', undefined, SLOW);
    expect(api.callsTo(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/description`)).toHaveLength(1);
    expect(api.callsTo(`GET /v1/workflows/${WORKFLOW_ID}/draft/description`)).toHaveLength(0);
    const selector = screen.getByRole('combobox', { name: 'Versão' });
    expect(selector).toHaveTextContent('Versão publicada (v2)');

    await user.click(selector);
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['Versão publicada (v2)', 'Rascunho', 'v1 · Substituída']);
  });

  it('troca para o rascunho e para outra versão pelo seletor', async () => {
    const api = simulateApi();
    respondPublished(api);
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/1/description`, json({ ...DESCRIPTION_DRAFT, objective: 'Objetivo da v1.' }));
    const { user } = renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);
    await screen.findByText('Pontuação', undefined, SLOW);

    await user.click(screen.getByRole('combobox', { name: 'Versão' }));
    await user.click(screen.getByRole('option', { name: 'Rascunho' }));
    expect(await screen.findByText('Objetivo do rascunho.', undefined, SLOW)).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: 'Versão' }));
    await user.click(screen.getByRole('option', { name: 'v1 · Substituída' }));
    expect(await screen.findByText('Objetivo da v1.', undefined, SLOW)).toBeInTheDocument();
  });

  it('sem versão publicada, abre no rascunho e não oferece "Versão publicada"', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}`, json(UNPUBLISHED_WORKFLOW));
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions`, json({ items: [], next_cursor: null }));
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/draft/description`, json(DESCRIPTION_DRAFT));
    const { user } = renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);

    expect(await screen.findByText('Objetivo do rascunho.', undefined, SLOW)).toBeInTheDocument();
    const selector = screen.getByRole('combobox', { name: 'Versão' });
    expect(selector).toHaveTextContent('Rascunho');
    await user.click(selector);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Rascunho']);
  });

  it('mostra o carregando enquanto a descrição não chega', async () => {
    const api = simulateApi();
    respondPublished(api);
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/description`, new Promise<Response>(() => {}));
    renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);
    expect(await screen.findByText('Carregando a descrição', undefined, SLOW)).toBeInTheDocument();
  });

  it('mostra o vazio quando a descrição não tem seções', async () => {
    const api = simulateApi();
    respondPublished(api);
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/description`, json({ ...DESCRIPTION_DRAFT, sections: [] }));
    renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);
    expect(await screen.findByText('Nada para descrever ainda', undefined, SLOW)).toBeInTheDocument();
  });

  it('mostra o erro da descrição com "Tentar de novo", que busca de novo', async () => {
    const api = simulateApi();
    respondPublished(api);
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/description`, problem(500, 'internal_error'), json(DESCRIPTION_DRAFT));
    const { user } = renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);

    expect(await screen.findByText('Não foi possível carregar a descrição', undefined, SLOW)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Pontuação', undefined, SLOW)).toBeInTheDocument();
  });

  it('mostra o erro do workflow que não existe, sem tentar de novo', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}`, problem(404, 'not_found'));
    renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);
    expect(await screen.findByText('Workflow não encontrado', undefined, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('oferece "Voltar para a visão geral" só quando recebe onBack', async () => {
    const api = simulateApi();
    respondPublished(api);
    const onBack = vi.fn();
    const { user } = renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} onBack={onBack} />);
    await user.click(await screen.findByRole('button', { name: 'Voltar para a visão geral' }, SLOW));
    expect(onBack).toHaveBeenCalledOnce();
  });

  describe('Baixar Markdown', () => {
    it('salva o arquivo com o nome do Content-Disposition, da versão escolhida', async () => {
      const api = simulateApi();
      respondPublished(api);
      api.respond(
        `GET /v1/workflows/${WORKFLOW_ID}/versions/2/description/markdown`,
        new Response(MARKDOWN, {
          status: 200,
          headers: { 'Content-Type': 'text/markdown', 'Content-Disposition': 'attachment; filename="campanha-de-referencia-v2.md"' },
        }),
      );
      const { createObjectURL, names } = stubDownload();
      const { user } = renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);

      await screen.findByText('Pontuação', undefined, SLOW);
      await user.click(screen.getByRole('button', { name: 'Baixar Markdown' }));

      await waitFor(() => expect(names).toEqual(['campanha-de-referencia-v2.md']), SLOW);
      expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
      expect(screen.getByText('Markdown baixado: campanha-de-referencia-v2.md')).toBeInTheDocument();
    });

    it('baixa o rascunho quando ele é o escolhido, e usa o nome padrão sem o cabeçalho', async () => {
      const api = simulateApi();
      respondPublished(api);
      api.respond(
        `GET /v1/workflows/${WORKFLOW_ID}/draft/description/markdown`,
        new Response(MARKDOWN, { status: 200, headers: { 'Content-Type': 'text/markdown' } }),
      );
      const { names } = stubDownload();
      const { user } = renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);
      await screen.findByText('Pontuação', undefined, SLOW);
      await user.click(screen.getByRole('combobox', { name: 'Versão' }));
      await user.click(screen.getByRole('option', { name: 'Rascunho' }));
      await screen.findByText('Objetivo do rascunho.', undefined, SLOW);
      await user.click(screen.getByRole('button', { name: 'Baixar Markdown' }));
      await waitFor(() => expect(names).toEqual([`description-${WORKFLOW_ID}-draft.md`]), SLOW);
    });

    it('mostra o erro do download com o texto da API', async () => {
      const api = simulateApi();
      respondPublished(api);
      api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/description/markdown`, problem(404, 'version_not_found'));
      stubDownload();
      const { user } = renderScreen(<WorkflowDescription workflowId={WORKFLOW_ID} />);
      await screen.findByText('Pontuação', undefined, SLOW);
      await user.click(screen.getByRole('button', { name: 'Baixar Markdown' }));
      expect(await screen.findByText('Não foi possível baixar o Markdown', undefined, SLOW)).toBeInTheDocument();
      expect(screen.getByText('Texto do servidor para version_not_found.')).toBeInTheDocument();
    });
  });
});
