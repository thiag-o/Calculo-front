# 0103. `SegmentedChoice` copiado em `workflows/list` como dívida, exceção à regra "nunca copiar" da 0003

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-18
- **Quem decidiu:** orquestração (tarefa F211)
- **Relacionadas:** ADRs 0003, 0047, 0069, 0098; estilos.md §7.2; `packages/react/src/workflows/list/SegmentedChoice.tsx`

## Contexto

O diálogo "Novo workflow" e o filtro da lista (F211) precisam de um controle segmentado (Lote | Função). O editor já tem o `SegmentedControl`, mas ele é peça privada de `editor/properties` (a 0047 só o exporta para outras sub-verticais do editor). A 0003 proíbe `workflows` de importar o editor e o editor de importar `workflows`. A 0003 também diz que, quando uma vertical precisa de algo privado de outra, a dona expõe no `index.ts` ou o código vira vertical nova, "nunca copiar". O controle não tem regra de negócio, então o destino certo é o `design-system`. Mas a F211 não tem posse sobre o `design-system` nem sobre o editor.

## Decisão

- `workflows/list/SegmentedChoice.tsx` é uma **cópia do desenho** do `SegmentedControl` do editor (radiogroup, Tab entra na opção escolhida, setas, Home e End, visual do estilos §7.2). É **dívida declarada**, exceção pontual à regra "nunca copiar" da 0003, como a 0098.
- O destino é `design-system/`, como a 0069 fez com os formatadores. A tarefa que subir o controle recebe as opções por parâmetro, troca os dois usos e apaga as cópias.
- A subida acontece quando uma **terceira** vertical precisar do controle, ou quando alguém mexer no comportamento de um dos dois. Até lá, quem corrigir um erro num corrige o outro.
- Uma terceira vertical **não** abre uma terceira cópia: sobe o controle para o `design-system` na própria tarefa.

## Alternativas consideradas

- **Importar o `SegmentedControl` do editor:** `workflows` passaria a depender do editor, contra a 0003 (e o editor já depende de coisas de `workflows` no fluxo de criação).
- **Subir para o `design-system` agora:** é o certo, mas mexe no editor e no `design-system`, fora da posse da F211. Fica como manutenção.
- **Usar botões comuns ou `<select>`:** perde o desenho do estilos §7.2 e o teclado de radiogroup.

## Consequências

- **Bom:** a F211 não toca no editor nem no `design-system`, e as fronteiras da 0003 seguem verificadas pelo lint.
- **Ruim:** dois controles com o mesmo desenho; o comportamento pode divergir sem ninguém ver.
- **A fazer:** mover o controle para `design-system/` e apagar as cópias (manutenção, quando houver terceira vertical ou mudança num dos dois).
