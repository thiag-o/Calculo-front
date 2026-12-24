// The links of **Reprocessar falhas** to the origins of the blocked records (E13-20), with several origins.
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { OPERATOR_PERMISSIONS, completed, renderScreen, simulateApi } from '../api/executions.test-support';
import { FailureRetryDialog } from '.';

afterEach(() => {
  vi.unstubAllGlobals();
});

function origin(alias: string, name: string, id: string, status: Schemas['ExecutionStatus']): Schemas['ExecutionDependency'] {
  return {
    alias,
    workflow: { id: `wf-${name}`, name },
    version: 1,
    execution: { id, mode: 'batch', status },
    how: 'triggered',
    unmatched_failed_records: 0,
  };
}

describe('Reprocessar falhas: as origens dos bloqueados', () => {
  it('um link por execução terminada com erros: a sem erros fica fora e a repetida aparece uma vez', async () => {
    simulateApi([...OPERATOR_PERMISSIONS, 'executions.reprocess']);
    const onOpenExecution = vi.fn();
    const execution = completed({
      status: 'completed_with_errors',
      totals: { read: 10, ok: 8, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 2 },
      dependencies: [
        origin('notas', 'Notas', 'exec-1', 'completed_with_errors'),
        origin('metas', 'Metas', 'exec-2', 'completed'),
        origin('itens', 'Notas', 'exec-1', 'completed_with_errors'),
        origin('lojas', 'Lojas', 'exec-3', 'completed_with_errors'),
      ],
    });
    const { user } = renderScreen(<FailureRetryDialog execution={execution} onClose={vi.fn()} onRetried={vi.fn()} onOpenExecution={onOpenExecution} />);

    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    const links = within(dialog).getAllByRole('button', { name: /^Abrir a execução de / });
    expect(links.map((link) => link.textContent)).toEqual(['Abrir a execução de Notas', 'Abrir a execução de Lojas']);
    await user.click(links[1]!);
    expect(onOpenExecution).toHaveBeenCalledWith('exec-3');
  });
});
