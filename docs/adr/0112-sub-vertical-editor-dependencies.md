# 0112. Sub-vertical `editor/dependencies/`, com ciclo permitido com `properties/workflow` e consultas próprias

- **Status:** aceita, revisar no checkpoint (complementada por [0114](0114-controle-de-origem-em-dependencies-origin-sem-ciclo-de-arquivos.md): `sources` e `canvas` importam `dependencies/origin`, sem ciclo de arquivos com `sources`; e por [0115](0115-falta-de-resultado-em-dependencies-missing-result.md): `unit-run` e `preview` importam `dependencies/missing-result`; e por [0117](0117-versao-nova-da-dependencia-em-dependencies-version-notice.md): `canvas`, `layers` e `sources/batch-source` importam `dependencies/version-notice`); complementada por [0120](0120-pecas-do-painel-de-propriedades-em-editor-fields.md): as peças comuns foram para `editor/fields/` e o ciclo com `properties` acabou
- **Data:** 2026-12-23
- **Quem decidiu:** orquestração (tarefa F241)
- **Relacionadas:** ADRs 0003, 0038, 0047, 0052, 0068, 0105 (complementa 0047, 0052 e 0068); plano E13-40 a E13-42; `packages/react/src/editor/dependencies/`

## Contexto

A seção **Dependências** (E13-40) mora na sub-vertical nova `editor/dependencies/`. O painel do workflow (`properties/workflow`) monta a seção, e a seção usa peças de `properties/index.ts` (0047). É o mesmo ciclo das ADRs 0052 e 0068, que pedem ADR nova para outra sub-vertical entrar. A seção também precisa ler os workflows de origem, as versões e o resultado de cada versão.

## Decisão

- `properties/workflow` importa `editor/dependencies/index.ts`, e só dele.
- `dependencies` importa `properties/index.ts`, `definition` e `draft`, e lê e muda o rascunho só por `useDraftEditor()`.
- O ciclo é aceito com a regra da 0052: nenhum lado usa o import do outro no carregamento do módulo.
- As consultas ficam em `dependencies/queries.ts`, vão direto à API e não importam `workflows`, como na instância de componente (0105). As chaves ficam sob `['dependencies', …]`.

## Alternativas consideradas

- **Pôr a seção dentro de `properties/workflow/`:** apaga a fronteira de uma área que ainda vai crescer (parâmetros, origem, versão nova, falta de resultado).
- **Receber a seção por render prop:** evitaria o ciclo, mas ela é parte fixa do painel do workflow.
- **Ler pelos ganchos de `workflows/index.ts`:** a 0105 fixa para o editor só `useVersionDefinition` e `useWorkflow`; a busca de origens e o resultado da versão pediriam ganchos novos lá.

## Consequências

- **Bom:** a área de dependências fica num lugar só.
- **Ruim:** mais um ciclo de módulos com `properties`. As listas sob `['dependencies', …]` não são invalidadas pelas mutações de `workflows`.
- **A fazer:** a 0052 e a 0068 mandam criar uma pasta comum de peças do editor quando uma terceira sub-vertical entrar no ciclo; avaliar no checkpoint.
