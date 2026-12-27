// The bar of the choice of records (E11-18) with a large choice: the limit of 10.000 of a reprocessing by key. The bar is
// rendered alone, with the choice already made: a list of 10.001 rows in jsdom takes half a minute and says nothing more.
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderScreen } from '../api/executions.test-support';
import { RecordSelectionBar, type RecordSelectionState } from './RecordSelection';

afterEach(() => {
  vi.restoreAllMocks();
});

function keys(total: number): string[] {
  return Array.from({ length: total }, (_, index) => `rk_${index}`);
}

function choice(selected: readonly string[]): RecordSelectionState {
  return { active: true, selected: new Set(selected), setActive: vi.fn(), toggle: vi.fn(), toggleAll: vi.fn() };
}

describe('Seleção de registros: o limite de 10.000', () => {
  it('com 10.001 escolhidos, Reprocessar selecionados fica desabilitado com o motivo e não chama o diálogo', async () => {
    const onReprocessSelected = vi.fn();
    const chosen = keys(10_001);
    const { user } = renderScreen(<RecordSelectionBar selection={choice(chosen)} loadedKeys={chosen} onReprocessSelected={onReprocessSelected} />);

    const bar = screen.getByRole('group', { name: 'Seleção de registros' });
    expect(within(bar).getByText('10.001 selecionados')).toBeInTheDocument();
    const button = within(bar).getByRole('button', { name: 'Reprocessar selecionados' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Selecione no máximo 10.000 registros para reprocessar.');
    // The reason is on screen too, beside the button (estilos.md §14).
    expect(within(bar).getByText('Selecione no máximo 10.000 registros para reprocessar.')).toBeVisible();

    await user.click(button);
    expect(onReprocessSelected).not.toHaveBeenCalled();
  });

  it('com 10.000 escolhidos, Reprocessar selecionados envia as chaves', async () => {
    const onReprocessSelected = vi.fn();
    const chosen = keys(10_000);
    const { user } = renderScreen(<RecordSelectionBar selection={choice(chosen)} loadedKeys={chosen} onReprocessSelected={onReprocessSelected} />);

    const button = screen.getByRole('button', { name: 'Reprocessar selecionados' });
    expect(screen.getByText('10.000 selecionados')).toBeInTheDocument();
    expect(button).not.toHaveAttribute('aria-disabled');
    await user.click(button);

    expect(onReprocessSelected).toHaveBeenCalledWith(chosen, button);
  });

  it('com parte marcada, Todos os carregados fica misto e marca os carregados', async () => {
    const loaded = keys(3);
    const some = choice(['rk_1']);
    const view = renderScreen(<RecordSelectionBar selection={some} loadedKeys={loaded} onReprocessSelected={vi.fn()} />);
    const all = screen.getByRole('checkbox', { name: 'Todos os carregados' });
    expect(all).toHaveAttribute('aria-checked', 'mixed');
    await view.user.click(all);
    expect(some.toggleAll).toHaveBeenCalledWith(loaded, true);
  });

  it('sem registro carregado, Todos os carregados fica desabilitado', () => {
    renderScreen(<RecordSelectionBar selection={choice([])} loadedKeys={[]} onReprocessSelected={vi.fn()} />);
    expect(screen.getByRole('checkbox', { name: 'Todos os carregados' })).toBeDisabled();
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
  });
});

describe('Seleção de registros: o motivo de ignorar com bloqueados (D384)', () => {
  it.each([
    { chosen: 'só com erro', blocked: 0, reason: 'Selecione no máximo 1.000 registros com erro para ignorar.' },
    { chosen: 'só bloqueados', blocked: 1001, reason: 'Selecione no máximo 1.000 registros bloqueados para ignorar.' },
    {
      chosen: 'com erro e bloqueados',
      blocked: 101,
      reason: 'Selecione no máximo 1.000 registros para ignorar (1.001 registros: 900 com erro e 101 bloqueados).',
    },
  ])('1.001 escolhidos, $chosen: o botão diz o motivo', ({ blocked, reason }) => {
    const chosen = keys(1001);
    const selection: RecordSelectionState = {
      ...choice(chosen),
      errorKeys: new Set(chosen.slice(blocked)),
      blockedKeys: new Set(chosen.slice(0, blocked)),
    };
    renderScreen(<RecordSelectionBar selection={selection} loadedKeys={chosen} onDismissSelected={vi.fn()} />);

    const button = screen.getByRole('button', { name: 'Ignorar com justificativa' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(reason);
    expect(screen.getByText(reason)).toBeVisible();
  });
});
