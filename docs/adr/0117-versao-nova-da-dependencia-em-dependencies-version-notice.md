# 0117. A versão nova da dependência mora em `editor/dependencies/version-notice/`, que reaproveita o desenho do componente por arquivo

- **Status:** aceita, revisar no checkpoint (atualizada na F268)
- **Data:** 2026-12-24
- **Quem decidiu:** orquestração (tarefa F245)
- **Relacionadas:** ADRs 0003, 0059, 0105, 0107, 0112, 0114 (complementa 0059, 0107 e 0112); plano E13-45; `packages/react/src/editor/dependencies/version-notice/`

## Contexto

Uma fonte que usa o resultado de um workflow mostra "{apelido} · v1" e o ponto de versão nova no canvas, nas Camadas e na barra da fonte do lote. A leitura da origem e essas marcas são do assunto das dependências, e nem a 0112 nem a 0114 preveem esses consumidores. O badge e o ponto já existiam na instância de componente, em `component-instance/version-notice/`, mas presos ao `useNewerVersion` do componente.

## Decisão

- A faixa, as marcas e a leitura da origem (`resultOrigin`) da dependência ficam em `editor/dependencies/version-notice/`.
- `canvas`, `layers` e `sources/batch-source` importam só de `dependencies/version-notice/index.ts`, sem passar por `dependencies/index.ts`, como na 0114 e na 0115.
- O desenho do badge e do ponto foi extraído para `component-instance/version-notice/marks.tsx`, sem estado do componente.
- `dependencies/version-notice` importa `component-instance/version-notice/marks` e `messages` por arquivo, nunca pelo `index.ts` (o mesmo cuidado da 0107, para não fechar ciclo). `marks` e `messages` não podem importar `dependencies`.
- Vale a regra da 0114: nenhum ciclo entre arquivos em `editor/` (`editor/imports.test.ts`).

## Alternativas consideradas

- **Importar pelo `index.ts` de `component-instance`:** carregaria a sub-vertical inteira para usar dois desenhos, com risco de ciclo entre arquivos.
- **Copiar o badge, o ponto e os textos em `dependencies`:** dois desenhos do mesmo aviso, que podem divergir.
- **Mover as marcas para uma pasta folha comum ou para o `design-system`:** mais limpo, mas é refatoração da instância de componente, fora da tarefa.

## Consequências

- **Bom:** o aviso de versão nova tem o mesmo desenho para componente e dependência; a origem é calculada num lugar só.
- **Ruim:** `dependencies` depende dos nomes de dois arquivos internos de `component-instance`; renomear ou mudar `marks` e `messages` afeta as dependências.
- **A fazer:** no checkpoint, avaliar junto com a 0107 levar as peças comuns do aviso (marcas, textos, casca da faixa e a confirmação "Atualizado", hoje repetidas) para uma pasta folha.

## Atualização (F268)

Quem decidiu: orquestração (tarefa F268), pela D418. Faz parte do "A fazer" acima.

- A casca da faixa (`NewerVersionStrip`) e a confirmação "Atualizado para a vN." (`UpdatedNote`) ficam em `component-instance/version-notice/strip.tsx`, usadas pelas duas faixas, cada uma com os seus textos e ações. O DOM e as classes não mudam.
- `dependencies/version-notice` passa a importar `strip` por arquivo, além de `marks` e `messages`. `strip` também não pode importar `dependencies`.
- **Continua em aberto:** levar `marks`, `messages` e `strip` para uma pasta folha, a avaliar no checkpoint junto com a 0107.
