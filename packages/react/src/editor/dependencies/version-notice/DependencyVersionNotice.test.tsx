import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../../api';
import { analysisResponse } from '../../draft/analysis.test-support';
import { READ_ONLY_REASON } from '../../draft';
import { currentDefinition } from '../../properties/properties.test-support';
import { declared, draftWith, item, renderSection, simulateApi, usage, version } from '../dependencies.test-support';

vi.mock('../../../formula', async (original) => ({ ...(await original<typeof import('../../../formula')>()), FormulaEditor: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SLOW = { timeout: 5000 };

const V2: Schemas['WorkflowVersion'] = {
  ...version(2, 'published'),
  message: 'Teto por categoria',
  published_by: { id: '5f0c2a8e-4b1d-4c3e-9a77-1d2e3f4a5b6c', name: 'Ana Souza' },
};

const newer = usage('campanha', { latest_version: 2, newer_available: true });
const draft = () => draftWith([declared('campanha')], { workflow_dependencies: [newer] });
const api = (options: Parameters<typeof simulateApi>[0] = {}) =>
  simulateApi({
    versions: [V2, version(1, 'superseded')],
    analysis: () => analysisResponse({ workflow_dependencies: [newer] }),
    ...options,
  });

const notice = () => within(item('campanha')).queryByRole('region', { name: 'Versão nova da dependência' });
const updateButton = () => within(item('campanha')).getByRole('button', { name: 'Atualizar para a v2' });

describe('Dependências: a versão nova', () => {
  it('com newer_available, mostra o badge e a faixa com a data, o autor e a mensagem da versão', async () => {
    api();
    renderSection({ draft: draft() });

    const strip = notice()!;
    expect(within(strip).getByText('v2 disponível')).toBeInTheDocument();
    expect(
      await within(strip).findByText('Há uma versão nova de Campanha de referência: v2, publicada em 09/12 por Ana Souza.', {}, SLOW),
    ).toBeInTheDocument();
    expect(within(strip).getByText('Mensagem: Teto por categoria')).toBeInTheDocument();
  });

  it('sem versão nova (newer_available falso), não há badge nem faixa', async () => {
    simulateApi();
    renderSection({ draft: draftWith([declared('campanha')]) });

    await within(item('campanha')).findByText('1 parâmetro · 2 colunas', {}, SLOW);
    expect(notice()).not.toBeInTheDocument();
    expect(within(item('campanha')).queryByText('v2 disponível')).not.toBeInTheDocument();
  });

  it('sem a lista de versões, a faixa diz só o número e mantém o botão', async () => {
    api({ failVersions: true });
    renderSection({ draft: draft() });

    await within(item('campanha')).findByText('Não foi possível ler as versões', {}, SLOW);
    expect(within(notice()!).getByText('Há uma versão nova de Campanha de referência: v2.')).toBeInTheDocument();
    expect(updateButton()).not.toHaveAttribute('aria-disabled');
  });

  it('Atualizar para a v2 grava a versão no rascunho, o aviso some na hora e o desfazer o traz de volta', async () => {
    const server = api();
    const { user } = renderSection({ draft: draft() });

    await user.click(updateButton());

    expect(currentDefinition().dependencies[0]!.version).toBe(2);
    expect(notice()).not.toBeInTheDocument();
    expect(within(item('campanha')).getByText('Atualizado para a v2.').closest('[role="status"]')).toHaveFocus();
    await waitFor(() => expect(server.saved.at(-1)?.dependencies?.[0]?.version).toBe(2), SLOW);

    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(currentDefinition().dependencies[0]!.version).toBe(1);
    expect(updateButton()).toBeInTheDocument();
    expect(within(item('campanha')).queryByText('Atualizado para a v2.')).not.toBeInTheDocument();
  });

  it('renomear o apelido não esconde o aviso, mesmo com a análise ainda no apelido antigo', async () => {
    api();
    const { user } = renderSection({ draft: draft() });

    await user.tripleClick(within(item('campanha')).getByRole('textbox', { name: 'Apelido (campanha)' }));
    await user.keyboard('origem{Enter}');

    expect(currentDefinition().dependencies[0]!.alias).toBe('origem');
    expect(within(item('origem')).getByRole('region', { name: 'Versão nova da dependência' })).toBeInTheDocument();
  });

  it('sem permissão para editar, o botão fica desabilitado com o motivo', () => {
    api();
    renderSection({ draft: draft(), readOnly: true });

    expect(updateButton()).toHaveAttribute('aria-disabled', 'true');
    expect(updateButton()).toHaveAccessibleDescription(expect.stringContaining(READ_ONLY_REASON));
  });
});
