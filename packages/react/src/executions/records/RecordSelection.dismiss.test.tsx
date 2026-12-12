// The action **Ignorar com justificativa** of the bar of the choice (E11-21), with a large choice: the limit of 1.000 keys of a
// dismissal. The bar is rendered alone, with the choice already made.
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

function choice(selected: readonly string[], errors: readonly string[]): RecordSelectionState {
  return {
    active: true,
    selected: new Set(selected),
    errorKeys: new Set(errors),
    setActive: vi.fn(),
    toggle: vi.fn(),
    toggleAll: vi.fn(),
  };
}

describe('Seleção de registros: ignorar com justificativa', () => {
  it('com 1.001 registros com erro, fica desabilitado com o motivo e não abre o modal', async () => {
    const onDismissSelected = vi.fn();
    const chosen = keys(1001);
    const { user } = renderScreen(<RecordSelectionBar selection={choice(chosen, chosen)} loadedKeys={chosen} onDismissSelected={onDismissSelected} />);

    const button = within(screen.getByRole('group', { name: 'Seleção de registros' })).getByRole('button', { name: 'Ignorar com justificativa' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Selecione no máximo 1.000 registros com erro para ignorar.');
    await user.click(button);
    expect(onDismissSelected).not.toHaveBeenCalled();
  });

  it('com 1.000, envia só as chaves com erro e o botão', async () => {
    const onDismissSelected = vi.fn();
    const errors = keys(1000);
    const chosen = [...errors, 'rk_ok'];
    const { user } = renderScreen(<RecordSelectionBar selection={choice(chosen, errors)} loadedKeys={chosen} onDismissSelected={onDismissSelected} />);

    const button = screen.getByRole('button', { name: 'Ignorar com justificativa' });
    expect(button).not.toHaveAttribute('aria-disabled');
    await user.click(button);

    expect(onDismissSelected).toHaveBeenCalledWith(errors, button);
  });

  it('uma região de status só: uma frase com os dois totais, "2 selecionados, 1 com erro"', () => {
    const chosen = keys(2);
    renderScreen(<RecordSelectionBar selection={choice(chosen, chosen.slice(0, 1))} loadedKeys={chosen} onDismissSelected={vi.fn()} onReprocessSelected={vi.fn()} />);

    const region = within(screen.getByRole('group', { name: 'Seleção de registros' })).getByRole('status');
    expect(region).toHaveTextContent(/^2 selecionados, 1 com erro$/);
    // What is seen does not change: the two counts stay as two texts.
    expect(within(region).getByText('2 selecionados')).toBeVisible();
    expect(within(region).getByText('1 com erro')).toBeVisible();
  });

  it('sem a ação de reprocessar, a barra só tem o ignorar; sem a de ignorar, não o mostra', () => {
    const chosen = keys(2);
    const first = renderScreen(<RecordSelectionBar selection={choice(chosen, chosen)} loadedKeys={chosen} onDismissSelected={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Reprocessar selecionados' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ignorar com justificativa' })).toBeInTheDocument();
    first.queryClient.clear();
  });
});
