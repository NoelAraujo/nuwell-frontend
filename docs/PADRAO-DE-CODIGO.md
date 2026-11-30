# Padrão de código (item 4.1)

Este item **configura** as ferramentas; aplicar formatação em massa, refatorar e remover código morto fica para a etapa 6 (o Git novo começa num único commit, então um commit de formatação feito antes sumiria dentro dele).

## Ferramentas

| | Frontend | Backend |
| --- | --- | --- |
| Tipos | `tsconfig.json` com `strict: true` + `npm run check` (svelte-check, regras de camadas/skeleton/escala/janelas) | JavaScript; contratos externos validados em runtime com schemas (zod) |
| Lint | `npm run lint` (ESLint 10, `typescript-eslint`, `eslint-plugin-svelte`) — `eslint.config.js` | `npm run lint` — `eslint.config.js` |
| Formato | `npm run format:check` (Prettier + `prettier-plugin-svelte`) — `.prettierrc.json` | `npm run format:check` (Prettier) |

ESLint cuida de erros de código; as regras de estilo que duplicam o Prettier estão desligadas (`eslint-config-prettier`). **Não rode `--write` no legado.**

## Fotografia da qualidade (2026-11-29, antes de qualquer reformatação)

| Medida | Frontend | Backend |
| --- | --- | --- |
| `svelte-check` / tipos | 0 erros | — |
| ESLint | **0 erros, 53 avisos** (era 199 erros e 52 avisos antes da etapa 6; zerado em 2026-11-29; `lint` é bloqueante no CI) | 0 erros, 59 avisos |
| Prettier `--check` | 862 arquivos fora do padrão | todos conformes |

Erros mais comuns no frontend: `svelte/require-each-key` (51), `svelte/prefer-svelte-reactivity` (24), `svelte/no-at-html-tags` (24, revisar cada um por segurança), `no-useless-assignment` (19), `no-unused-expressions` (19), `no-useless-escape` (15).

## Regra da primeira fase

- Código **novo ou alterado** não acrescenta erros de lint nem de tipos; `npm run check` e os testes do escopo passam.
- No CI da primeira fase são obrigatórios apenas os comandos que já passam (`npm run check`, grupos de teste sob o limitador). `lint` e `format:check` entram como informativos até a etapa 6.4, quando o legado for zerado.
- Rodar a verificação só nos arquivos tocados: `npx eslint <arquivos>` e `npx prettier --check <arquivos>`.

## Regras de revisão

1. Um PR/commit, um objetivo. Mudança de comportamento, refatoração e formatação em massa vão em diffs separados.
2. Entradas externas (arquivos, rede, armazenamento, conteúdo de usuário) são não confiáveis: validar com schemas de runtime; em importações, limitar tamanho/quantidade e testar ZIP traversal, arquivos malformados e referências remotas. Nunca executar texto importado no servidor.
3. Dependências numa direção só: regras de domínio e transformações puras não dependem de Svelte, Express, disco ou Railway (`npm run check:layers`). Exceções com a razão registrada.
4. Teste no nível mais simples que prove o comportamento (unitário → integração → navegador). Bug corrigido ganha teste de regressão; fixtures pequenas e sem dados pessoais; sempre pelo limitador de memória.
5. Build reproduzível: lockfile versionado, `npm ci`, revisão de dependência/licença; workflows com permissão mínima, Actions externas fixadas por SHA, sem segredos em log; deploy parte de revisão aprovada e tem health check e rollback.
6. Falhas observáveis: validar cedo, erro com contexto, sem `catch` vazio escondendo problema, logs sem tokens ou conteúdo privado, operações longas com limite/timeout.
7. Formatos e APIs são contratos públicos: mudança incompatível em `deck.ndjson`, API ou motor exige versão, plano de migração e fixtures de compatibilidade.
8. Frontend: preservar teclado/foco, nomes acessíveis, zoom e movimento reduzido; não compensar lentidão aumentando limites sem medição.

SOLID, Clean Architecture, DRY e YAGNI servem para discutir uma mudança concreta, não para impor molde nem abstração antecipada.
