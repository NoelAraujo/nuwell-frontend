# Estatísticas e status

Página pública de números (`/stats`) e diagnóstico interno (`/status`) do
frontend novo. As duas são carregadas por **import dinâmico** em `src/App.svelte`:
o editor normal não baixa nem executa esse código.

## `/stats` — o que a página mostra

Fonte: `GET /api/stats`, contrato `nuwell-backend/src/contracts/stats.contract.js`,
espelhado em `src/lib/estatisticas/api.ts` e validado com Zod. A resposta chega
no envelope canônico `{ success, data, requestId }`.

A tela mostra os mesmos números do legado (`nuwell-frontend/src/pages/Stats.tsx`):

- **Alunos em aula** no período (`periodo.alunosEmAula`);
- **Aulas entregues** (`periodo.aulasEntregues`) com o acumulado desde o início;
- **Professores ativos** (`periodo.professoresAtivos`) com a janela anterior;
- **Slides criados** (`periodo.slidesCriados`) com o acumulado;
- **Arquivos importados** (`periodo.importacoes`) com o acumulado;
- **Aulas entregues por semana** (`semanas`, 13 semanas), em tabela com `<th>`,
  barra proporcional e o número;
- **De onde vem o material** (`formatos`), só formatos com `periodo > 0`, em
  tabela com `<th>`, barra e percentual;
- janela exibida (`janela.inicio` → `janela.fim`, `janela.dias`) e o texto de
  privacidade ("Como contamos").

Estados: carregando (`role="status"`), erro (`role="alert"`, sem inventar
números) e vazio (semanas/formatos ausentes mostram uma nota; os cartões mostram
`0`). Valores são formatados em pt-BR (`Intl.NumberFormat`), e as datas de início
de semana em UTC para não deslocar o dia.

## Rastreamento (`POST /api/stats/track`)

Porte mínimo de `nuwell-frontend/src/lib/analytics/analytics.ts` em
`src/lib/analytics/analytics.ts`. Só entram eventos que o legado disparava em
**ações de usuário** e que têm ação equivalente no frontend novo:

| Evento          | Onde dispara no novo                                                            | Dado extra                                                                              |
| --------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `import`        | `DashboardDialogs.svelte`, ao enviar a importação                               | `format` reduzido pelo nome do arquivo (`tex`, `pptx`, `md`, `ipynb`, `image`, `other`) |
| `session_open`  | `teacherSession.ts`, quando o professor obtém um token novo de sessão           | —                                                                                       |
| `student_join`  | `StudentSessionShell.svelte`, depois que o aluno entra                          | —                                                                                       |
| `invite_copied` | `LiveActivityMonitor.svelte` e `CodeActivityMonitor.svelte`, após copiar o link | —                                                                                       |

Payload exato, o mesmo contrato do backend:

```json
{ "event": "import", "format": "pptx" }
```

O campo opcional `dedupeKey` existe no contrato, mas não é enviado: nenhuma tela
nova precisa dele hoje. Não vão no payload: nome do aluno, código de sessão,
nome do deck, conteúdo de slide, texto digitado, IP ou user-agent.

Eventos do legado **não** portados por não terem ação equivalente no novo
frontend: `build`, `class_delivered`, `home_view`, `docs_view`, `donation_open`,
`student_cta_click`. O legado já não tinha chamador para `class_delivered` no
snapshot; não inventamos eventos.

### Privacidade e falha

- **Sem identificador no cliente**: nenhum cookie, `localStorage`,
  `sessionStorage` ou id de visitante é criado para métrica.
- **Sem fila/retry**: offline ou erro descarta o evento. O módulo não guarda
  nada para depois.
- **Desligado sem backend**: `track` não faz nada se `temBackend()` for falso,
  isto é, sem `VITE_BACKEND_ENABLED=true` e sem `VITE_API_URL` configurado.
- **Desligado em desenvolvimento**: `import.meta.env.DEV` desliga a coleta, salvo
  `VITE_ANALYTICS_FORCE=1`.
- **Do Not Track**: `DNT: 1`/`yes` desliga. `navigator.onLine === false` também.
- **Disjuntor de sessão**: depois de uma falha de rede ou resposta HTTP de erro,
  novas tentativas ficam desligadas até recarregar a página. Erros nunca chegam
  à UI.
- **Entrega**: `navigator.sendBeacon` quando existe; senão `fetch` com
  `keepalive`. O servidor é quem calcula hash de IP/user-agent e não os guarda.

O disparo é feito por `src/lib/analytics/registrar.ts`, que importa o módulo de
analytics dinamicamente: o bundle inicial do editor não carrega nem o cliente de
métrica.

## `/status`

Equivalente ao `Status.tsx` do legado: `src/lib/status/StatusPage.svelte` +
`src/lib/status/health.ts`, na rota `/status`, também por import dinâmico.
Valida `GET /health` com o mesmo contrato canônico, mostra o alvo e permite
repetir o teste. Com `VITE_API_URL` vazio, o alvo é a mesma origem (`/health`);
com URL configurada, usa `<base>/health`. A página é `noindex`.

## Provas

- `scripts/estatisticas.test.mjs` (puro, `fetch` simulado): sucesso com envelope
  e formatação, erro HTTP (`ApiError`), vazio (corpo vazio recusado e resumo sem
  séries), analytics (formato, DNT/offline/dev, payload anônimo, disjuntor) e
  status (sucesso/indisponível).
- `scripts/grupos/app-casos-estatisticas.mjs` (Vite + Chrome, API simulada): abre
  `/stats` e confere `1.234`, `12`, `3`, `45`, `6`, tabelas com `th`, erro sem
  números, vazio; abre `/status`, clica em "Testar API" e confere o contrato.
