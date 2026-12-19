import '@testing-library/jest-dom/vitest';
import '../form/jsdom.test-support';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Button } from '../form';
import { ScreenError } from '.';

afterEach(cleanup);

describe('Erro de tela', () => {
  it('é um alerta que recebe o foco ao aparecer, com o título, o texto e a ação', () => {
    render(
      <ScreenError title="Não foi possível mostrar esta tela." actions={<Button size="small">Tentar de novo</Button>}>
        Tente de novo.
      </ScreenError>,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveClass('fc-notice', 'fc-notice-error');
    expect(alert).toHaveTextContent('Não foi possível mostrar esta tela.');
    expect(alert).toHaveTextContent('Tente de novo.');
    expect(alert).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('sem ação, mostra só a mensagem', () => {
    render(<ScreenError title="Falhou">Texto</ScreenError>);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
