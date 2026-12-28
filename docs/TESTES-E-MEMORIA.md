# Testes e memória

Uma verificação sem limite já travou o computador de desenvolvimento duas vezes. Por isso **todo teste, `check` e reprodução de navegador roda sob um cgroup com teto de memória**. Não há modo desprotegido.

## Como executar

| Objetivo | Comando |
| --- | --- |
| Suíte inteira, em lotes sequenciais | `npm test` |
| Um ou mais arquivos | `npm test -- scripts/sangria.test.mjs` |
| Filtro por nome | `npm test -- --test-name-pattern='nome' scripts/arquivo.test.mjs` |
| Tipos e regras do repositório | `npm run check` |
| Script avulso / reprodução | `./scripts/teste-memoria-limitada.sh node scripts/exemplo.mjs` |
| Mais paralelismo | `TEST_CONCURRENCY=2 npm test -- scripts/arquivo.test.mjs` (padrão 2; use 1 com navegadores pesados) |

Nunca use `node --test` nem rode um script de navegador direto no host: o portão recusa.

## O que o limitador faz

`scripts/teste-memoria-limitada.sh` usa `systemd-run --user` com:

- `MemoryMax=4G` para **toda a árvore** (Node, Vite e Chrome) — ajustável por `TEST_MEMORY_MAX` só para **baixar**;
- `MemorySwapMax=0` e `OOMPolicy=kill`;
- timeout de 300 s (`TEST_TIMEOUT_SEC`) e heap Node de 1536 MiB (`TEST_NODE_HEAP_MB`);
- um **lock exclusivo por usuário**: dois grupos nunca somam dois tetos. Lock ocupado devolve o código **75** — aguarde a execução em curso.

`scripts/exigir-limite-memoria.mjs` confere o cgroup real (não só uma variável); todo `scripts/*.test.mjs` começa por `import './exigir-limite-memoria.mjs';`.

## Se faltar systemd/cgroup

O comando falha com mensagem clara. Registre o impedimento; **não** contorne. Em CI sem `systemd-run --user`, a alternativa proposta é um container com limite equivalente (ver [REQUISITOS-VERIFICACAO.md](REQUISITOS-VERIFICACAO.md)); depende de aprovação.

## Quando o teto estoura

Reduza o escopo (rode menos arquivos) ou investigue o consumo. Não aumente o teto, não remova o lock nem o portão.

## Boas práticas ao escrever testes

- Projetos de teste são **sempre temporários** (`mkdtemp` + `NUWELL_PROJECT_ROOT`), removidos em `finally`.
- Não compare PNGs com `assert.deepEqual`; use `assert.ok(a.equals(b), mensagem)`.
- Em teste com autosave debounceado, desmonte e drene antes de limpar o storage.
- Fixtures: veja [../test-fixtures/README.md](../test-fixtures/README.md).

## Suíte inteira em lotes

Num cgroup só a suíte estoura 4 GiB. Sem argumentos, `npm test` chama `scripts/testes-em-lotes.sh`,
que roda um lote por vez, um arquivo de cada vez (`TEST_CONCURRENCY=1` por padrão), cada lote no seu cgroup (mesmo lock, teto e timeout de 300 s): unidade de 30
em 30 arquivos, navegador de 4 em 4, e um por lote para `*-real`, `colaboracao-*` e cada grupo. Um
lote que falha não interrompe os demais; o resumo final lista os que falharam e sai com 1.

Com argumentos nada muda: tudo vai num cgroup só.
