# 0102. Mostrar o texto do 422 pelo campo (`error.fields.<campo>`), não pelo `detail` genérico

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-16
- **Quem decidiu:** orquestração (tarefa F228)
- **Relacionadas:** ADR 0008 (consumo da API e `ErroApi.codigo`), ADR 0005 (tipos pelo OpenAPI); `executions/reprocessing/messages.ts`, `executions/failure-retry/messages.ts`

## Contexto

O backend (B275) devolve `422 invalid_data` com um `detail` genérico e, em `fields`, a causa por campo. No Reprocessar (`fields.result_keys`: o cálculo usa Estado) e no reenvio de falhas (`fields.files`: mais de 20 arquivos), o `detail` não diz o que a pessoa precisa fazer. A 0008 só trata o `codigo` do erro.

## Decisão

Quando o `422` traz `fields.<campo>` conhecido, a tela mostra o texto próprio desse campo (escrito em `messages.ts` da vertical), e não o `detail`. O `detail` continua como texto de reserva quando o campo não é conhecido. Já o `409` com código do contrato segue mostrando o `detail` da API. Os dados já preenchidos (por exemplo, os arquivos escolhidos) não são limpos pelo erro.

## Alternativas consideradas

- **Mostrar sempre o `detail`:** o texto é genérico no `422`, sem orientação.
- **Pedir ao backend um `detail` específico por campo:** o contrato já está publicado, e `fields` existe justamente para isso.

## Consequências

- **Bom:** a mensagem diz a ação ("Reprocesse o período inteiro", "Envie até 20 arquivos"), com botão alternativo quando cabe.
- **Ruim:** cada campo novo precisa de um texto no front; texto esquecido cai no `detail` genérico.
- **A fazer:** novas telas com `422` por campo seguem o mesmo padrão, com teste que confere que o texto genérico não aparece.
