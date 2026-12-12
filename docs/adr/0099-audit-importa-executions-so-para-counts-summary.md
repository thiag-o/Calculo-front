# 0099. `audit` importa `executions` só para `countsSummary`

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-12
- **Quem decidiu:** orquestração (tarefa F200)
- **Relacionadas:** ADRs 0003, 0063, 0076, 0092; `packages/react/src/audit/configuration/detail.ts`, `packages/react/src/executions/diff/labels.ts`

## Contexto

O detalhe de um evento de configuração na Auditoria mostra o resumo das contagens de uma entrega (mudam, iguais, novos, falharam e fora do resultado). O texto desse resumo já existe em `executions/diff/labels.ts` (`countsSummary`), exportado pelo `executions/index.ts` para a tela de diferenças. Até a F200 a vertical `audit` não importava nenhuma outra vertical, só `api` e `design-system`. A F200 passou a usar a mesma função, para o texto não divergir entre as duas telas.

## Decisão

- `audit` importa `countsSummary` de `executions`, **só pelo `index.ts`** (ADR 0003). A fronteira do eslint já permite, e esta ADR registra a dependência nova.
- Sentido único: `audit → executions`. `executions` não importa `audit`.
- `audit` importa só essa função. Outra necessidade de `audit` em `executions` pede nova ADR ou um complemento a esta.

## Alternativas consideradas

- **Copiar o texto em `audit`:** a 0003 proíbe copiar, e os dois resumos passariam a divergir.
- **Mover `countsSummary` para o `design-system`:** o texto fala de entrega e diferença, que é regra de negócio de `executions`. A 0003 manda isso para uma vertical, não para o `design-system`.
- **A Auditoria receber o texto pronto por render prop ou callback do `module/`:** pesado demais para uma função pura de uma linha.

## Consequências

- **Bom:** um texto só para o resumo, nas duas telas; sem cópia.
- **Ruim:** `audit` deixa de ser folha: mudar a assinatura de `countsSummary` quebra a Auditoria, e quem usa a Auditoria avulsa carrega o `executions/index.ts`.
- **A fazer:** nada. Se `audit` ganhar mais imports de `executions`, rever o desenho (vertical comum de entrega).
