import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NewerVersionStrip, UpdatedNote } from './strip';

afterEach(cleanup);

describe('faixa de versão nova, comum ao componente e à dependência', () => {
  it('é uma região com o badge, a frase, a mensagem e as ações', () => {
    render(
      <NewerVersionStrip label="Versão nova" badge="v2 disponível" text="Há uma versão nova." message="Mensagem: Teto" actions={<button>Atualizar</button>}>
        <p>rodapé</p>
      </NewerVersionStrip>,
    );

    const strip = screen.getByRole('region', { name: 'Versão nova' });
    expect(strip).toHaveTextContent('v2 disponívelHá uma versão nova.Mensagem: TetoAtualizarrodapé');
  });

  it('a confirmação diz a versão e recebe o foco', () => {
    render(<UpdatedNote version={2} />);

    expect(screen.getByRole('status')).toHaveTextContent('Atualizado para a v2.');
    expect(screen.getByRole('status')).toHaveFocus();
  });
});
