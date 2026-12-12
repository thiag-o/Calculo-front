# 0098. `useNarrowModule` copiado por vertical (`home`) como dívida, exceção à regra "nunca copiar" da 0003

- **Status:** dívida paga pela F229 em 2026-12-12 (o gancho subiu para `design-system/` e as cópias saíram)
- **Data:** 2026-12-12
- **Quem decidiu:** orquestração (tarefa F200)
- **Relacionadas:** ADRs 0002, 0003, 0018, 0077, 0088; estilos.md §15; `packages/react/src/home/useNarrowModule.ts`, `packages/react/src/executions/list/useNarrowModule.ts`

## Contexto

O "Precisa de você" do Início (F197) muda abaixo de 1180 px de largura do módulo: só o item e a ação. Para medir, serve o gancho que `executions/list` já tem (`useNarrowModule`: mede o `.fc-root` com `ResizeObserver`, nunca a janela, ADR 0018). A 0003 diz que, quando uma vertical precisa de algo privado de outra, a dona expõe no `index.ts` ou o código vira vertical nova, "nunca copiar". O gancho não tem regra de negócio e a 0003 manda esse tipo de código para o `design-system`. Mas mover o gancho mexe nas telas de `executions` (lista e agendamentos) e no `design-system`, fora do que a F200 podia tocar. Já existem outras medições parecidas (`module/shell/useNarrowWidth`, `workflows/list/useCardColumns`).

## Decisão

- `home/useNarrowModule.ts` é uma **cópia** do gancho de `executions/list`, com o corte de 1180 px. É **dívida declarada**, exceção pontual à regra "nunca copiar" da 0003.
- O destino certo é `design-system/` (sem regra de negócio, como a 0069 fez com os formatadores). Quando alguém mexer nesse gancho, ou aparecer uma terceira vertical que precise dele, a tarefa move a função para o `design-system`, recebe o corte por parâmetro e apaga as cópias.
- Até lá, quem corrigir um erro num gancho corrige também o outro. O comentário do gancho aponta para esta ADR.
- Outra vertical que precise da largura do módulo **não** abre uma terceira cópia: sobe o gancho para o `design-system` na própria tarefa.

## Alternativas consideradas

- **Importar `useNarrowModule` de `executions` pelo `index.ts`:** cria dependência de `home` para `executions` só por um gancho de medida, e `executions` teria de exportar algo que não é dela.
- **Subir para o `design-system` agora:** é o certo, mas muda `executions` (lista e agendamentos) e o `design-system`, fora da posse da F200. Fica como manutenção.
- **Usar `@container` no CSS:** a linha precisa mudar o conteúdo (some o detalhe e o tempo), não só o estilo.

## Consequências

- **Bom:** a F200 não toca em `executions` nem no `design-system`; a medida segue a 0018 (módulo, não janela).
- **Ruim:** duas cópias do mesmo gancho; o corte pode divergir sem ninguém ver.
- **A fazer:** mover o gancho para `design-system/` e apagar as cópias de `home` e `executions/list` (manutenção).
