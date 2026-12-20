# 0111. Completar a definição na leitura, gravar na versão atual do esquema e gerar os tipos com campos opcionais (`--default-non-nullable=false`)

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-19
- **Quem decidiu:** orquestração (tarefa F236)
- **Relacionadas:** ADRs 0003, 0005, 0025, 0044 (complementa 0005); `api/definition.ts`, `scripts/generate-api.mjs`

## Contexto

O back omite da resposta os campos opcionais que têm valor padrão: `parameters`, `root.batch_source` e as configurações `error_limit_percent`, `trace_level` e `pre_validation_alert_percent`. Uma função nova, ou vinda do Componentizar, chega sem eles; um rascunho de versão antiga também não tem as configurações. O gerador de tipos dizia que esses campos vinham sempre, então o `typecheck` não acusava nada e o editor abria em branco com o back de verdade. Além disso, o back recusa as versões 1 a 3 do esquema que tragam campos de versões depois.

## Decisão

- **Completar num lugar só, na leitura.** `completeDefinition` (em `packages/react/src/api/definition.ts`) preenche `parameters` (vazio), `root.batch_source` (`null`) e as três configurações (valores padrão do contrato). As telas recebem o tipo `CompleteDefinition` e nenhuma lê campo ausente.
- **Completar não é editar.** Não muda o `schema_version`, não marca o rascunho como alterado e não grava. O que já estava completo volta como o mesmo objeto (0044).
- **Lugar: `api/`.** `editor`, `executions`, `workflows` e `test-cases` usam a função, e `executions` não importa `editor` (0003).
- **Gravar e analisar na versão atual.** `toWrittenDefinition` completa e põe `schema_version` = 7 (`DEFINITION_SCHEMA_VERSION`). A definição mostrada guarda a versão de origem.
- **Tipos gerados com `--default-non-nullable=false`**, para o contrato inteiro. Campo opcional com valor padrão fica opcional no tipo, e o `typecheck` acusa a leitura sem proteção. Quem lê a resposta crua passa por `completeDefinition`.

## Alternativas consideradas

- **Proteger cada leitura com `??`:** toca cerca de 15 arquivos, e a próxima leitura nova repete o defeito.
- **Pedir ao back para mandar sempre os campos:** muda o contrato, e o rascunho de função sem `parameters` é regra do back.
- **Completar só no editor:** `executions`, `workflows` e `test-cases` também leem a definição e não podem importar o editor.

## Consequências

- **Bom:** um defeito antes invisível vira erro de tipo; as telas leem a definição sem checar campo ausente.
- **Ruim:** o `--default-non-nullable=false` vale para todo o contrato, e outros campos com padrão passam a pedir proteção. Os valores padrão ficam copiados do contrato em constantes; se o back os mudar, é preciso atualizar.
- **A fazer:** definição nova lida da API passa por `completeDefinition`; escrita e análise passam por `toWrittenDefinition`. Subir `DEFINITION_SCHEMA_VERSION` quando o back criar versão nova do esquema.
