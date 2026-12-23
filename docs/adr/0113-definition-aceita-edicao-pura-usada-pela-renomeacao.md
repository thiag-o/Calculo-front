# 0113. `editor/definition/` aceita edição pura da definição que segue uma referência por todo o grafo

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-23
- **Quem decidiu:** orquestração (tarefa F241)
- **Relacionadas:** ADRs 0044, 0061 (complementa 0061); `packages/react/src/editor/definition/dependencies.ts`

## Contexto

A 0061 deixa em `editor/definition/` só leituras puras; edição fica de fora. Na F241, renomear o apelido de uma dependência precisa trocar o `dependency` da fonte do lote e de todos os blocos Fonte, inclusive dentro de grupos, num desfazer só. O brief pede essa função na pasta `definition/`, junto das leituras do mesmo campo (`dependencyUsers`).

## Decisão

- `definition/` pode ter **edição pura** quando ela segue uma referência pela definição inteira, como `renameDependencyInSources`.
- A função recebe a definição e devolve outra, sem mudar a original; o que não mudou continua o mesmo objeto (0044).
- Continua folha: sem componente, hook, estado nem import de outra sub-vertical. Quem chama grava com o rascunho.
- Outras edições continuam na sub-vertical dona delas.

## Alternativas consideradas

- **Deixar a edição em `dependencies/`:** repetiria ali a descida pelos grupos e separaria quem usa o apelido de quem o troca.

## Consequências

- **Bom:** ler e trocar o `dependency` ficam juntos e testados sem tela.
- **Ruim:** a fronteira de `definition/` fica menos rígida; a revisão precisa cobrar a regra.
- **A fazer:** o comentário de `definition/index.ts` ainda diz que edições ficam na sub-vertical dona; ajustar numa próxima tarefa.
