# 0083. Sub-vertical `editor/states/` para o bloco de Estado, com o painel recebendo `stateBlock` por render prop

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-02
- **Quem decidiu:** orquestração (tarefa F158)
- **Relacionadas:** design.md §8 ("Bloco de Estado"); E9-21 e E9-22 do plano; ADRs 0003, 0042, 0044, 0055, 0059, 0064, 0072, 0081 e 0082 (complementa 0059 e 0072)

## Contexto

A E9-21 põe as propriedades do bloco de Estado, o diálogo do bloco novo e o diálogo do estado novo numa sub-vertical nova do editor, `editor/states/`. O editor cria o estado pela rota do workflow, sem importar a vertical `states/`. As peças precisam da busca de dataset da fonte do lote (`DatasetSearch`), da lista de filtros da F64 (`FilterList`, só com literais) e dos campos do painel (`properties`). A 0059 e a 0072 pedem ADR nova para cada sentido novo entre sub-verticais do editor.

## Decisão

- **`editor/states/`** guarda o formulário do bloco (`StateBlockProperties`), o diálogo "Novo bloco de Estado" (`NewStateBlockDialog`), o diálogo "Novo estado" / "Editar estado" (`StateDialog`) e as consultas:
  - `GET` e `POST /v1/workflows/{id}/states`;
  - `PUT /v1/states/{id}`;
  - a chave `['workflows', id, 'states']`.
  - Depois de criar ou editar um estado, a sub-vertical invalida também o prefixo `['states']` da ADR 0081 pelo literal, sem importar `states/`.
- **Sentidos novos, só pelos `index.ts`, sem volta:**
  - `states` → `properties` (campos, frame, identidade dos itens, mensagens);
  - `states` → `sources` (`FilterList` com `refuseParameters`, como a 0072);
  - `states` → `sources/batch-source` (`DatasetSearch`);
  - `states` → `groups` (`updateNode`, `freeNodeId`, `declaredNames`);
  - `states` → `definition`.
  - Nenhuma dessas sub-verticais importa `states`.
- **O painel não importa `states`.** O `PropertiesPanel` ganha a render prop `stateBlock(node)`, como `sourceBlock` e `group` (0059). O `Editor.tsx` monta a peça na integração (F165), junto do `onOpenState`.
- **O canvas (F159) usa o diálogo por `editor/states/index.ts`.** O diálogo devolve o bloco pronto por `onCreate(block)`, e o canvas o inclui no rascunho. Fica um sentido `canvas` → `states`, sem volta.
- **Saídas e links de tela ficam com quem chama.**
  - "Abrir estado" é um callback (`onOpenState`), mostrado só com `states.view`.
  - O `properties/index.ts` passa a exportar as peças que o formulário do Estado reutiliza: `itemKey`, `indexOfItem`, `replaceItem`, `removeItem`, os textos de nome e casas, `scopedName`, `isUnder`, `ofPresentItems` e os ícones de lista.
- **Corpo do `POST` com `scale: null` nas partes da chave.** Os tipos do openapi-fetch tiram os campos cujo único tipo é `null`, mas o contrato exige o `scale` de cada parte. O corpo vai pelo `bodySerializer` da própria chamada, que devolve `scale: null`. Não usamos cast.

## Alternativas consideradas

- **Pôr o bloco de Estado dentro de `properties/`:** o painel passaria a importar `sources` e `sources/batch-source`, o que fecha ciclos com `sources` → `properties`.
- **Importar a vertical `states/` para criar o estado:** contraria a E9-21. A tela dos Estados e o editor mudariam juntos sem motivo.
- **Copiar o `DatasetSearch` e o `FilterList`:** duplicaria regra e teclado, contra a 0065 e a 0072.

## Consequências

- **Bom:**
  - o bloco de Estado muda num lugar só;
  - o painel continua sem conhecer as sub-verticais de blocos;
  - os filtros do valor inicial usam o mesmo componente da fonte e da consulta dos valores permitidos.
- **Ruim:**
  - mais dois sentidos entram no editor (`states` → `sources` e `states` → `sources/batch-source`);
  - o `Editor.tsx` cresce com mais uma render prop;
  - a contagem de nomes repetidos das saídas do Estado é feita em `states` até o `producedNames` de `editor/definition` conhecê-las (F159).
- **A fazer:**
  - a F159 liga o diálogo à barra de ferramentas;
  - a F165 passa `stateBlock` e `onOpenState` no `Editor.tsx`.
