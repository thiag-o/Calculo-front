# 0105. O canvas importa `component-instance`, e o editor lê de `workflows` só os ganchos de leitura, pelo `index.ts`

- **Status:** aceita, revisar no checkpoint (complementada por [0106](0106-groups-e-menu-do-no-importam-componentize-e-resultado-no-draft.md) , [0107](0107-propriedades-da-instancia-importam-pecas-de-properties-por-arquivo.md) e [0119](0119-editor-placement-folha-com-a-posicao-do-bloco-novo.md))
- **Data:** 2026-12-18
- **Quem decidiu:** orquestração (tarefa F213)
- **Relacionadas:** ADRs 0003, 0050, 0057, 0059, 0061 (complementa 0059); plano E12-22; `editor/canvas/graph.ts`, `editor/component-instance/node/VersionContent.tsx`

## Contexto

Na F213 o nó do componente entra no grafo do canvas e, expandido, mostra a definição da versão chamada. Dois pontos não tinham ADR:

- A 0059 fixa a ordem dos sentidos do canvas (`unit-run`, `groups`, `sources/batch-source`) e diz que outras sub-verticais não entram sem ADR nova.
- O editor já lê `useVersionDefinition` e `useWorkflow` de `workflows/index.ts` em `unit-run`, `draft`, `layout` e `states`, mas nenhuma ADR registra esse sentido. A E12-22 só proíbe o editor de importar a lista e a interface de componentes (`workflows/tenant-functions/`). A ADR 0050 trata o sentido contrário (`workflows` não importa `editor`).

## Decisão

- **Canvas → `component-instance`**, só por `editor/component-instance/index.ts`. `component-instance` não importa o canvas: os tipos de portas e da visão são dela, e o `graph.ts` os estende. Sem ciclo. A ordem do canvas passa a ser `unit-run`, `groups`, `sources/batch-source`, `sources/source-block` (0061) e `component-instance`.
- **Editor → `workflows`**, só por `workflows/index.ts` e só os ganchos de leitura (`useVersionDefinition`, `useWorkflow`), com a mesma chave de cache (0038). O sentido fica fixado para todo o editor.
- **Proibido** (E12-22): o editor importar `workflows/tenant-functions/`. Lista e interface de componentes vêm por consulta na `api/` ou por render prop.
- `workflows` continua sem importar `editor` (0050).

## Alternativas consideradas

- **Receber o nó do componente no canvas por render prop (como as propriedades na 0059):** o nó é parte fixa do desenho do grafo (portas, arestas, tamanho); passar por prop só moveria o import.
- **Consulta própria da definição da versão em `component-instance/api`:** duplicaria chave e tipo de `workflows` e arriscaria dois caches para o mesmo dado.
- **Proibir todo import de `workflows` no editor:** desfaria quatro sub-verticais que já funcionam.

## Consequências

- **Bom:** regra única e verificável pelo `eslint-plugin-boundaries`; cache compartilhado; sem ciclo.
- **Ruim:** o editor depende da forma dos ganchos de `workflows`; o canvas passa a depender de mais uma sub-vertical.
- **A fazer:** conferir no checkpoint se a regra `editor -> workflows` está nas fronteiras do eslint como "só `index.ts`", e se F214/F217 precisam de consulta própria para lista e interface.
