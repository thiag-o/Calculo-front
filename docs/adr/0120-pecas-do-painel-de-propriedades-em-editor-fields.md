# 0120. As peças que os formulários do painel dividem moram em `editor/fields/`

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-26
- **Quem decidiu:** orquestração (tarefa F253)
- **Relacionadas:** ADRs 0003, 0047, 0052, 0068, 0112, 0114 (complementa 0047, 0052, 0068 e 0112); `packages/react/src/editor/fields/`, `editor/imports.test.ts`

## Contexto

As ADRs 0052 e 0068 aceitam um ciclo de módulos entre `properties/workflow` e outra sub-vertical, e mandam criar uma pasta comum quando uma terceira entrar no ciclo. `editor/dependencies` é a terceira (0112). O ciclo existia porque as três usavam peças de `properties/index.ts`, que também exporta as telas que montam as três.

## Decisão

- Criamos a sub-vertical `editor/fields/`, com `index.ts` como interface. Ela importa só `draft`, `definition` e outras verticais, nunca outro formulário.
- `editor/properties/index.ts` exporta só as telas (`CalculationProperties`, `InputsProperties`, `OutputProperties`). Só o painel e o canvas importam `properties`.
- As peças vêm de `fields`. `imports.test.ts` cobra essa regra e a falta de ciclo.
- Peças movidas, sem mudar o comportamento:
  - `PropertiesFrame`, `CommitTextField`, `PathSelect`, `RoundingModeField`, `ErrorPolicyField`, `SegmentedControl`, `useFocusOnSelection`, `useFieldsState`, `parseScale` e a folha de estilo (de `properties/fields.tsx` e `properties.css`);
  - `analyzedNodePath`, `problemsAt`, `otherProblems`, `problemText`, `isUnder`, `ofPresentItems` (`problemPaths.ts`);
  - os rótulos e mensagens de `labels.ts`;
  - `itemKey` e `indexOfItem` (`itemIdentity.ts`), que deixam de ser privados de `properties`;
  - os ícones de lista (`icons.tsx`);
  - de `properties/definition.ts` para `fields/rules.ts`: os tipos dos nós e das entradas, `NAME_PATTERN`, os limites de casas, nome e descrição, `withType`, `replaceItem`, `removeItem` e `moveItem`.

## Alternativas consideradas

- **Manter o ciclo:** três ciclos sobre o mesmo `index.ts`; qualquer constante no topo de um arquivo vira erro de ordem de carregamento.
- **Receber as seções por render prop:** as seções são parte fixa do painel do workflow.
- **Pôr as peças no `design-system`:** elas conhecem o rascunho e os problemas da análise.

## Consequências

- **Bom:** os ciclos das ADRs 0052, 0068 e 0112 deixam de existir.
- **Ruim:** mais uma pasta no editor; a ADR 0047 passa a valer sobre `fields`.
