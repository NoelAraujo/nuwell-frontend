# Instruções para agentes — nuwell-frontend

## Testes: limite de memória obrigatório

O PC já travou duas vezes durante verificações. **Nunca execute testes sem o
limitador compartilhado e não abra grupos independentes em paralelo.**

- Suíte: `npm test`.
- Arquivo(s): `npm test -- scripts/testes/sangria.test.mjs`.
- Filtro: `npm test -- --test-name-pattern='nome' scripts/testes/arquivo.test.mjs`.
- Tipos/regras: `npm run check` (já protegido).
- Harness (assistente de IA, Python): `npm run test:harness` (já protegido).
- Repro ou comando avulso: `./scripts/teste-memoria-limitada.sh node scripts/browser/exemplo.mjs`.

A entrada unificada é `scripts/testes.sh`; o limitador usa **systemd-run**,
**MemoryMax=4G**, **MemorySwapMax=0**, **OOMPolicy=kill**, heap Node de 1536 MiB,
timeout de 300 s e concorrência padrão de 2 arquivos dentro do mesmo cgroup. Um lock impede verificações
independentes simultâneas. Não remova o lock, o portão de memória ou os comentários.
Não aumente o teto de memória sem instrução do usuário. Se o teto for
atingido, reduza o escopo ou investigue o consumo. Se faltar systemd/cgroup,
registre o impedimento; **não rode o comando sem proteção**.

Todo novo `scripts/testes/*.test.mjs` (ou `scripts/grupos/*.test.mjs`) deve começar pelo import
`import '../exigir-limite-memoria.mjs';` e pelo aviso de memória dos testes existentes.
O launcher também pré-carrega esse portão antes dos módulos do teste.
Não compare PNGs com `assert.deepEqual`: use `assert.ok(a.equals(b), mensagem)`
para evitar grandes alocações no diagnóstico de falha.

Leia [docs/guias/TESTES-E-MEMORIA.md](docs/guias/TESTES-E-MEMORIA.md) e
[scripts/AGENTS.md](scripts/AGENTS.md) antes de criar ou executar verificações.

Paralelismo autorizado pelo usuário (2026-11-15): `TEST_CONCURRENCY=2 npm test -- scripts/testes/arquivo.test.mjs`. O teto **agregado de 4 GiB permanece**; prefira concorrência 1 ao combinar navegadores pesados. O lock ainda impede grupos independentes simultâneos.

## Apresentações de exemplo e edição de decks

- **Sempre use `nuwell.py`** (`vite/templates/nuwell.py` / `projetos/<nome>/nuwell.py`) para criar ou editar `deck.ndjson` — não escreva `deck.ndjson` diretamente à mão sem passar pela validação/aplicação do script Python. Ele roda offline por padrão (`--servidor URL` ou `NUWELL_URL` usa o editor); regra nova no codec precisa entrar em `src/lib/deck/esquema.ts` ou nas funções `erro_*` do script, e `scripts/testes/nuwell-offline.test.mjs` confere a paridade.
- **Layout padrão de 1 coluna:** prefira `"base": "coluna"` com `"rolagem": true` (em vez de `"stack"`) para slides em coluna única; no editor, `alturaAcompanha` (rolagem de slides) vem ativado por padrão.
- **Padrão de resolução:** descubra a resolução do monitor atual com `python3 nuwell.py monitor` (ou `python3 nuwell.py deck --monitor --base REVISAO`) para dimensionar `sw`/`sh` dos slides para a tela do usuário.

## CSS global: menus de opções e SVGs no estúdio

- **`src/styles/base.css`** aplica globalmente `button { display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--line); min-height: 32px; }`. Por isso, **todo item de menu contextual, dropdown ou lista feito com `<button>` precisa declarar explicitamente `display: flex; justify-content: flex-start; text-align: left;`** (e `span { flex: 1; text-align: left; }`), além de resetar `border: 0` e `min-height` quando necessário — usar apenas `text-align: left` **não funciona** porque `justify-content: center` continua centralizando o conteúdo do flex.
- **`src/lib/blocos/titulo/titulo.css`** aplica `.titulo-editor svg { width: 18px; height: 18px; }` a todo `<svg>` dentro do modal do estúdio (`BlockStudioDialog`). SVGs de gráficos ou ilustrações dentro do estúdio precisam definir `width`/`height` inline ou com seletor mais específico (`.titulo-editor ... svg`).

## Build obrigatório após alterações no frontend

- **Sempre rode `npm run build`** ao concluir alterações em arquivos servidos pelo frontend (`src/`, `index.html`, `public/`, `vendor/`, etc.). A aplicação costuma ser usada a partir de `dist/` (ex.: `npm run serve:local`), enquanto `npm run check` e `npm test` rodam sobre `src/` em modo dev e não atualizam `dist/`. Sem recompilar, o usuário continua vendo o bundle antigo no navegador.
