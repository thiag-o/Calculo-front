# 0119. A posição do bloco novo mora na folha `editor/placement/`, que guarda os tamanhos medidos pelo canvas

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-24
- **Quem decidiu:** orquestração (tarefa F269)
- **Relacionadas:** ADRs 0003, 0044, 0045, 0059, 0105, 0114 (complementa 0045, 0105 e 0114); plano D424; `packages/react/src/editor/placement/`

## Contexto

O canvas e o "Inserir componente" tinham cada um a sua regra de posição do bloco novo, e a segunda cobria vizinhos num canvas cheio. A regra precisa das alturas reais, que só o canvas mede. Ela não podia ficar no canvas, porque o `component-instance` não importa o canvas (0105).

## Decisão

- A regra de posição (`freePosition`, `nodeSize`, `barPositions`) mora em `editor/placement/`. Quem põe um bloco no canvas usa essa função, sem regra própria.
- `canvas` e `component-instance` importam só por `placement/index.ts`.
- `placement` é folha: não importa `canvas` nem `component-instance`. Importa os tipos de `definition` e `draft` e o arquivo `groups/layout`, e não o `index.ts` de `groups`, que chega ao `component-instance` e fecharia um ciclo (0114).
- O canvas grava o que mediu com `rememberSize`, num `WeakMap` do módulo `placement`, com o objeto da definição como chave (o nó, ou o que a barra mostra). Sem medida, a altura é estimada.
- Esse `WeakMap` é uma exceção à 0045: não é por `QueryClient` nem por `usuário:tenant:item`. Guarda só tamanhos, e a entrada vale enquanto o objeto existir: um nó editado é um objeto novo (0044).
- A exceção vale para medida de tela derivada de um objeto. Memória do que a pessoa digitou ou recebeu continua na 0045.

## Alternativas consideradas

- **Manter a regra no canvas e entregá-la ao diálogo por prop ou contexto:** atravessa o editor só para levar uma função e os tamanhos.
- **`WeakMap` por `QueryClient` (0045):** o canvas e o diálogo precisariam passar o cliente a cada leitura, e o objeto da definição já separa uma página com dois módulos.
- **Estimar sempre a altura:** erra em blocos com muitas portas.

## Consequências

- **Bom:** uma regra só, com a altura real, sem ciclo.
- **Ruim:** há estado mutável fora do React, que não redesenha a tela quando muda; só serve para ser lido na hora da inclusão. Antes de o canvas medir, a posição usa a estimativa.
- **A fazer:** nada.
