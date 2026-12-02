---
"@fluxo/react": minor
---

Bloco de Estado e extrato (F156 a F165, épico 9). Um estado guarda um valor entre as execuções (um orçamento que se gasta a cada registro, um teto por cliente), e o produto passa a mostrar, ajustar e simular esse valor.

- Menu e módulo: o item **Estados** vem depois de **Execuções** (com `states.view`), e é uma aba no modo incorporado. As rotas são `/states`, `/states/:id` e `/states/:id/cascades/:cascadeId`; `screen="states"` abre a lista. Sem `states.view`, o item some e a rota volta para a primeira tela.
- Interface pública: o pacote exporta `<States>` e o tipo `StatesProps`, que funcionam sozinhos como os outros componentes por tela (mesmas props do `<FluxoCalculo>`, navegação em memória, "sem acesso" sem `states.view`). Avulso, o nome do workflow e a execução de origem ficam como texto.
- Editor: a barra de ferramentas tem **Estado**, que cria o bloco sobre um estado do workflow ou sobre um estado novo; as propriedades trazem o estado, a chave, a regra de atualização (em que `estado` é o valor antes do registro) e as saídas (`estado_antes` e `estado_depois`), com **Editar estado** e **Abrir estado** (com `states.view`). O bloco vale só fora dos grupos, e usa a categoria `--fc-cat-state`.
- Prévia e Calcular: a Prévia mostra "começa em … · termina em … · N registros aplicados" por bloco de Estado, e o Calcular mostra o antes e o depois, com a nota de que o Calcular não altera o estado.
- Execuções: os status "Aguardando estado" e "Calculando" (aplicando o estado), a fase "Aplicação do estado", a seção Estado e o nó de Estado na gaveta do trace, e o painel abre a tela do estado ("Abrir estado"). Quem chegou à tela do estado pela execução volta a ela ("Voltar para a execução"), pelo editor volta ao editor ("Voltar para o editor"), e só sem origem volta à lista.
- Estados: a lista, a tela de cada estado (valor atual, valor inicial, valores por chave e extrato com filtros), **Ajustar valor** (motivo obrigatório, conferência da versão) e **Simular cascata** (andamento, passos, proposta de ajuste e registros). Papéis: o Auditor lê o valor e o extrato, sem **Ajustar valor** nem **Simular cascata**.
- O editor grava sempre `schema_version` 6 e lê rascunhos das versões 1 a 6. Sem mudança nas props do `<FluxoCalculo>`; `FluxoScreen` ganha `'states'`.
