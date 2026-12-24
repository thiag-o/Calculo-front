# 0114. O controle de origem mora em `editor/dependencies/origin/`, e `editor/` não tem ciclo entre arquivos

- **Status:** aceita, revisar no checkpoint (complementada por [0119](0119-editor-placement-folha-com-a-posicao-do-bloco-novo.md))
- **Data:** 2026-12-24
- **Quem decidiu:** orquestração (tarefa F243)
- **Relacionadas:** ADRs 0003, 0047, 0052, 0055, 0059, 0072, 0105, 0107, 0112 (complementa 0047, 0059 e 0112); plano E13-40 e E13-44; `packages/react/src/editor/literals/`; `packages/react/src/editor/imports.test.ts`

## Contexto

Os blocos Fonte passam a escolher entre um dataset e o resultado de um workflow (E13-44). O controle e o gancho das colunas (`useSourceColumns`) ficam em `editor/dependencies/origin/`, e são usados por `sources` e `canvas`. A 0112 só prevê `properties/workflow` importando `dependencies`, e a 0059 pede ADR nova para outro sentido a partir do canvas.

Desde a F242, `dependencies/parameters` importava `sources/index.ts` só por `toLiteral` e `fromLiteral`. Com o controle de origem, isso fecharia um ciclo de arquivos entre `sources` e `dependencies`. Já havia outro, anterior: `properties/index.ts` exportava o painel inteiro, que monta os formulários das outras sub-verticais, que por sua vez importam os campos de `properties/index.ts`. O `eslint-plugin-boundaries` não acusa nenhum dos dois, porque `editor` é uma vertical só.

## Decisão

- `sources` (com as suas subpastas) e `canvas` importam o controle de origem só por `editor/dependencies/origin/index.ts`.
- `dependencies/origin` é uma parte de `dependencies`: pode importar os arquivos dela (diálogo de dependência, identidade, consultas), além de `draft`, `properties/index.ts` e `catalog/index.ts`. Não importa `sources` nem `canvas`.
- Os literais da linguagem de fórmulas (`toLiteral`, `fromLiteral` e o que eles usam) moram na sub-vertical folha `editor/literals/`, que só importa `api` e `design-system`. `sources` e `dependencies` importam dela; `dependencies` deixa de importar `sources`.
- `properties/index.ts` exporta os campos e as peças, não os compositores: `PropertiesPanel` é importado pelo arquivo, só pela tela do editor (como na 0107), e `WorkflowProperties` só pelo painel.
- Não há ciclo entre arquivos em `editor/`. `editor/imports.test.ts` falha se aparecer um. Contam os imports que carregam o módulo; `import type` e `import()` ficam de fora.

## Alternativas consideradas

- **Aceitar o ciclo entre `dependencies` e `sources`, com a regra da 0052:** o erro só aparece em execução, e depende da ordem de carga.
- **Pôr o controle em `sources/`:** ele usa o diálogo, os apelidos e o resultado das versões, que são de `dependencies`; o ciclo continuaria, pelo outro lado.
- **Entregar o controle por render prop:** evitaria os imports, mas ele é parte fixa do formulário da fonte e dos dois diálogos.
- **Regra de lint para ciclos:** o projeto não tem `eslint-plugin-import` nem `madge`; o teste usa o TypeScript, que já existe.

## Consequências

- **Bom:** um só controle de origem e um só formato de colunas; a ordem de carga dos módulos do editor deixa de importar.
- **Ruim:** quem compõe o painel importa um arquivo, e não o `index.ts`. Uma exportação nova num `index.ts` pode fechar um ciclo, e o teste passa a ser o aviso.
- **A fazer:** nada.
