---
"@fluxo/react": minor
---

Fonte Múltiplo e agregações (F141 a F149, épico 8). O bloco Fonte ganha o modo Múltiplo, que traz uma lista de itens por registro, e a fórmula passa a agregá-la.

- Editor: a barra de ferramentas tem **Fonte Múltiplo** e o diálogo de fonte nova escolhe o modo (Linear, Múltiplo ou Filtro), com a primeira ligação e, no Múltiplo, a ordenação. As propriedades do bloco mostram o nome da lista (`pontuacoes[]`), as ligações, os filtros, a ordenação, "Sem itens", o limite de itens por registro (1 a 10.000) e o "Registro atual". No canvas e nas camadas, o bloco usa a categoria `--fc-cat-multi` e os campos da lista levam `[]`; depois de um Calcular, o bloco mostra "N itens".
- Filtros do bloco Fonte: o valor pode ser fixo, uma variável do registro ou uma data relativa ("Nos últimos 30 dias antes de Hoje", ou antes de `@periodo.inicio`). A fonte do lote não ganha essas opções.
- Fórmula: `onde` e `e` são palavras-chave. Depois de `onde`, o autocomplete oferece os campos da lista, sem `[]`, e depois as variáveis e os parâmetros; os operadores vêm da API. Ex.: `EXISTE(pontuacoes[] onde campanha_id = 1)`.
- Prévia e Calcular: a Prévia conta os registros com e sem itens, a média e o máximo de itens, com a amostra dos itens; o Calcular mostra a tabela dos itens do registro (até 100) e os erros `no_items` e `item_limit_exceeded` no bloco.
- Execuções: a seção Fontes do painel mostra as contagens do Múltiplo (com a cor de aviso quando sem itens ou acima do limite passa de 0) e a gaveta do trace mostra a contagem, o hash e, no nível completo, a tabela dos itens; nos outros níveis, a nota "Os itens só ficam guardados no nível de trace completo.".
- O editor grava sempre `schema_version` 5 e lê rascunhos das versões 1 a 5. Sem mudança nas props do `<FluxoCalculo>`, do `<Workflows>` e do `<Executions>`; papéis: o Auditor vê o bloco e o trace só para leitura.
