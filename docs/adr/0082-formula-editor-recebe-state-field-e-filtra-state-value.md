# 0082. `<FormulaEditor>` recebe `stateField` e filtra os nomes do Estado

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-02
- **Quem decidiu:** orquestração (tarefa F157)
- **Relacionadas:** ADRs 0041, 0065; tarefa F158

## Contexto

Os nomes do bloco de Estado (símbolos com `origin: "state_value"`) valem só em campos certos: a regra de atualização vê o valor corrente, e cada saída vê o antes e o depois. Cada símbolo traz `node_id` e `scope`. O `FormulaContext` do contrato não tem um contexto de Estado, então o campo do Estado usa `context="calculation"`. A F158 vai usar o editor nesses campos, e outras telas vão repetir o padrão.

## Decisão

- O `<FormulaEditor>` ganha `stateField?: StateFormulaField = { nodeId, scope: 'update' | 'outputs' }`, exportado por `formula/index.ts`.
- O filtro fica dentro do editor (`fieldSymbols()`): um símbolo `state_value` só é oferecido quando `node_id` e `scope` batem com o `stateField`. Sem `stateField` (Cálculo, Tabela de Decisão, filtros), nenhum `state_value` passa. Os outros símbolos passam como vieram.
- Quem chama manda todos os `symbols` da análise e só informa em que campo está (regra: `scope: 'update'`; cada saída: `scope: 'outputs'`).
- O filtro vale para o Monaco e para o campo simples. Os nomes vêm só da análise: sem o símbolo, nada é oferecido.

## Alternativas consideradas

- **Quem chama filtra os símbolos antes de passar:** a regra se repetiria em cada tela e um esquecimento vazaria nomes para o campo errado.
- **Novo valor em `context` para o Estado:** o contrato não tem; seria mudança de contrato com o backend.

## Consequências

- **Bom:** regra num lugar só; novos campos do Estado só passam `stateField`.
- **Ruim:** o editor de fórmula passa a conhecer `node_id` e `scope` dos símbolos do Estado.
- **A fazer:** a F158 passa `stateField` na regra e em cada saída do bloco de Estado.
