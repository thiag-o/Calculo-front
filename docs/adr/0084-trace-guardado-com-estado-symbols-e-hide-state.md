# 0084. Trace guardado com Estado: `symbols` na render prop, `hideState` no `UnitRunResult` e tipo do valor lido da definição congelada

- **Status:** aceita, revisar no checkpoint (a regra do tipo do valor é complementada por [0085](0085-tipo-do-valor-do-estado-lido-do-proprio-estado-em-executions.md))
- **Data:** 2026-12-02
- **Quem decidiu:** orquestração (tarefa F161), com D58 da sessão global
- **Relacionadas:** ADRs 0062, 0066, 0081; plano E9 (F161, F165)

## Contexto

A gaveta do trace de uma execução (0066) usa o `UnitRunResult` do editor, ligado pelo `module/` por render prop, porque `executions` não importa o editor (0062). Com estados (épico 9), o trace guardado passa a ter o nó de Estado, e a F161 mostra uma seção Estado própria na gaveta, com versão e "não aplicado". O `UnitRunResult` também desenha o Estado, com a nota "O Calcular não altera o estado.", que não cabe num trace guardado. O contrato não traz o tipo do valor do estado em `state_application` nem no trace, e `executions` não importa `states` (0081).

## Decisão

- **`RecordTraceRenderProps.symbols`** (complemento da 0066): além de `trace`, `record` e `definition`, a render prop recebe `symbols` (símbolos `state_value`, compatíveis com `UnitRunResultProps['symbols']`). O `module/screens.tsx` soma a eles os do Múltiplo (F155) e os repassa ao `UnitRunResult`, para o valor do Estado sair no padrão brasileiro.
- **`hideState` no `UnitRunResult`** (`editor/unit-run/`): prop opcional que esconde a linha do Estado e a nota do Calcular. O Calcular não a passa e segue igual; o `module/` a passa no trace guardado. Assim o Estado aparece uma vez só, na seção da gaveta de `executions`.
- **Tipo do valor do estado em `executions`**: vem da saída do bloco que é exatamente `estado_depois` na definição congelada; sem definição, da forma do valor (número sem zero à esquerda, data ISO, booleano; o resto é texto). Fica em `executions/api/state.ts` (`stateScalarText(value, type?)`). `executions` não importa `states`.
- **`onOpenState?: (stateId) => void` no `ExecutionPanel`** (já pedido pela 0081): o `module/` liga na F165.

## Alternativas consideradas

- **`executions` importar `states` para ler o tipo:** quebra a 0081 e cria ciclo com o "Abrir estado".
- **Pedir ao backend o tipo em `state_application`:** mudaria o contrato; hoje a definição congelada já o dá.
- **Só pela forma do valor:** um estado de texto como "1.5" sairia formatado como número; vale só como reserva.
- **Deixar a linha do Estado e a nota do `UnitRunResult` na gaveta:** o Estado apareceria duas vezes e com uma nota falsa para um trace guardado.

## Consequências

- **Bom:** `executions` segue sem importar `states` nem o editor; o Estado aparece uma vez na gaveta; o Calcular não muda.
- **Ruim:** a render prop e o `UnitRunResult` ganham props que só o trace guardado usa; sem definição, o tipo é adivinhado pela forma.
- **A fazer:** F165 liga `onOpenState` no `module/`.
