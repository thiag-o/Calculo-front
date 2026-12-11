# 0095. Sub-vertical `executions/dismissals/`: `records` e `detail` importam o `index.ts`, ela importa só o arquivo folha `records/labels`

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-11
- **Quem decidiu:** orquestração (tarefa F193)
- **Relacionadas:** plano E11-15 e E11-21, ADRs 0003, 0063, 0064, 0075 (complementa a 0063 e a 0075)

## Contexto

A F193 cria "Ignorar com justificativa": o modal de justificativa (`DismissDialog`), a seção **Ignorados** e a mutação que grava a dispensa. Três lugares usam isso: o painel (`detail/`, botão por grupo de erro e seção), a lista de registros (`records/`, botão na barra da seleção e modal) e a própria sub-vertical. Ela, por sua vez, precisa de `recordKeyText` (que mora em `records/labels.ts`) para mostrar a chave do registro. Pela regra da 0075, o sentido seria único; aqui os dois lados se precisam.

## Decisão

- Nova sub-vertical `executions/dismissals/`, com `queries.ts` (`useDismissRecords`, `useDismissals`) e chaves sob `['executions', id, …]` (0063 e 0075). Exporta pelo `index.ts`.
- Sentidos permitidos:
  - `dismissals -> api`, `dismissals -> list/format` (formato de data) e `dismissals -> records/labels` (só esse arquivo, que é folha);
  - `detail -> dismissals` e `records -> dismissals`, sempre pelo `index.ts`.
- `dismissals` **não** importa `records/index.ts` nem nenhum outro arquivo de `records/`, e `records/labels.ts` não importa nada de `dismissals`. Assim não há ciclo entre arquivos, mesmo com as duas pastas se citando.
- Padrão para as próximas: quando duas sub-verticais de `executions` precisarem uma da outra, a que é importada pelo `index.ts` só pode importar da outra um arquivo folha, nunca o `index.ts`.
- `DismissDialog` recebe `onRefused?` opcional e a seleção (`useRecordSelection(statusOf?)`, `errorKeys?`) ganhou parâmetros opcionais, para não mudar o contrato de quem já usa (F191).

## Alternativas consideradas

- **Seguir o sentido único da 0075 (`dismissals -> records`, `records` sem importar):** a barra da seleção e o modal ficariam em `dismissals`, ou `records` receberia o botão por render prop. A segunda é mais montagem para um botão simples; a primeira joga a lista de registros para dentro de outra pasta.
- **Mover `recordKeyText` para `api/`:** mexe numa peça de outra tarefa só para esta; o arquivo `labels.ts` já é folha.
- **Pôr o modal dentro de `detail/`:** `records/` teria de importar `detail/`, que já importa `records/` (ciclo pior, de painel inteiro).

## Consequências

- **Bom:** modal, mutação e seção isolados e testáveis; um prefixo só para invalidar a execução.
- **Ruim:** as pastas `records` e `dismissals` se citam. O lint de fronteiras (ADR 0003) hoje não olha dentro de `executions/`, então a regra "só arquivo folha" depende de revisão.
- **A fazer:** se aparecer um terceiro caso, ou se `records/labels.ts` passar a importar algo, mover as peças comuns para uma pasta folha (como a 0061 fez no editor) e revisar esta ADR.
