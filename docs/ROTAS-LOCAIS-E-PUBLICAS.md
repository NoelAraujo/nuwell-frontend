# Rotas locais e públicas — inventário e decisão (itens 5.1/5.2)

Análise somente-leitura do worktree do frontend (`06a0676`) e do backend em
`../nuwell-backend`. Decisão de referência: `docs/ADR-001-site-oficial-estatico.md`
(o site oficial é estático; projetos no navegador; backend só com atividades ao
vivo e autenticação do professor). O plano pede, no item 5.1, que nenhuma rota
local entre no site público por acidente e que o backend seja auditado rota por
rota; no 5.2, base URL, CORS, cabeçalhos, uploads, WebSocket, persistência,
retenção, backup e limites.

Legenda de veredito usada nas tabelas:

- **só local**: depende de disco, seletor do SO, Chrome headless, rede do
  servidor ou caminho absoluto; não pode existir no site estático.
- **substituir no cliente**: o efeito é necessário, mas quem executa passa a ser
  o navegador (IndexedDB/OPFS, Web Worker, `showDirectoryPicker`, impressão).
- **pode ir ao site**: é conteúdo estático/asset público e não precisa de
  processo Node.
- **necessária**: backend deve continuar exposto (atividades ao vivo/auth).
- **legado de importação**: atende o frontend antigo/pipeline de ingestão; sai
  depois do corte do legado (5.6).
- **remover**: não tem consumidor legítimo no produto novo nem no legado.

> O snapshot atual já tem a camada de projetos no navegador
> (`src/lib/projetos/bancoNavegador.ts:1-30`, IndexedDB `nuwell-workspace-db`) e
> o seletor de pasta do navegador (`src/lib/projetos/pastaLocal.svelte.ts:1-12`).
> Ou seja, a substituição de várias rotas locais já existe; o que falta é o corte
> de modo e a retirada da dependência do serviço local no build público.

## A. Frontend local/dev — rotas HTTP e WebSocket

Todas as rotas desta seção são montadas por `vite/projetos.ts` →
`criarServico` (`vite/projetos.ts:467-475`, `vite/servico.ts:58-513`) e/ou pelo
servidor de produção local `scripts/servir.mts` (que reusa o mesmo serviço,
`scripts/servir.mts:94-97`). Elas escutam em `127.0.0.1`
(`vite.config.ts:97-98`, `scripts/servir.mts:96`) e **não têm autenticação**.
A única checagem de origem é a do upgrade WebSocket: host do `Origin` precisa
ser igual ao `Host` (`vite/servico.ts:226-236`). Isso não é autenticação; é
mitigação de CSRF/DNS rebinding.

### A.1 Rotas do serviço local

| Método | Caminho | O que lê/escreve | Autenticação e validações | Veredito |
|---|---|---|---|---|
| POST | `/api/pdf` (`vite/servico.ts:286`, `vite/pdf.ts:25-71`) | corpo JSON com HTML (até 48 MB), abre Chrome/Playwright headless, devolve PDF; bloqueia toda navegação/rede da página, CSP própria, um render por vez, timeout de 45 s | nenhuma; `content-type` JSON, `content-length` ≤ 48 MB, `html` string; Chrome com sandbox e JS desligado | **só local**; no site, imprimir/exportar no cliente (`window.print` + CSS de impressão) ou worker de PDF no backend |
| GET | `/api/modelos3d/catalogo` (`vite/catalogos3d.ts:41`) | busca `https://grab3d.com/api/v1/models.json`, cache de 15 min | nenhuma; destino validado por `urlGrab3d` | **só local**; no cliente, buscar direto no Grab3D (se CORS permitir) ou servir um catálogo estático |
| GET | `/api/modelos3d/arquivo?id=&variante=` (`vite/catalogos3d.ts:42-58`) | proxy de arquivo `.glb`/miniatura do Grab3D; só destinos do índice, redirect manual, timeout 30 s | nenhuma; `id` `[a-z0-9-]`, variante `full` ou `light` | **só local**; mesma decisão acima |
| GET | `/api/workspace` (`vite/servico.ts:288-291`) | snapshot do catálogo de pastas/projetos/apresentações, com caminhos absolutos | nenhuma; leitura | **só local**; o modelo já existe no IndexedDB (`src/lib/projetos/bancoNavegador.ts:1-30`, classe `BancoNavegador` a partir de `:258`) |
| POST | `/api/workspace` (`vite/servico.ts:292-301`) | comandos de workspace: criar/renomear/mover/excluir projeto e apresentação, adicionar pasta, definir pasta padrão | nenhuma; allowlist de ações (`vite/workspace.ts:24-36`), caminho absoluto e `safe()` (`vite/workspace.ts:296-300`), confinamento `inside()` (`:50-53`) | **só local**; usar o mesmo contrato no backend de IndexedDB |
| POST | `/api/workspace/pasta/escolher` (`vite/servico.ts:302-308`) | executa `zenity`, `kdialog`, `osascript` ou `powershell.exe` para abrir o seletor do SO (`vite/workspace.ts:83-112`) | nenhuma; devolve `caminho` ou 501 | **só local**; substituir por `showDirectoryPicker()` (`pastaLocal.svelte.ts:117`) |
| GET | `/api/deck.schema.json` (`vite/servico.ts:309-311`) | devolve `ESQUEMA_REGISTROS` | nenhuma | **pode ir ao site** como arquivo estático (ou ser embutido no cliente) |
| POST | `/api/deck/validar` (`vite/servico.ts:312-320`) | valida NDJSON em memória; não grava | nenhuma; `texto` string ≤ 8 MB | **substituir no cliente**: `abrir()` de `src/lib/deck/ndjson.ts` roda no navegador |
| GET | `/api/projetos/:nome/contexto` (`vite/servico.ts:321-358`) | lê `deck.ndjson`, devolve resumo/revisão e seleção de slide/bloco | nenhuma; `nomeValido`, 404/422 | **só local**; ferramenta de agente. No site, o cliente já tem o deck; contexto de agente só faz sentido no serviço local |
| GET | `/api/status` (`vite/servico.ts:359-366`) | devolve `{servico:'nuwell', pasta, pastaPadrao}` | nenhuma; vaza caminho absoluto | **só local**; `src/main.ts:59` usa como sonda. No build público, trocar por flag de build (`import.meta.env`) em vez de `fetch` |
| GET/PUT | `/api/projetos-config` (`vite/servico.ts:367-379`) | lê/define a pasta absoluta de projetos; `mkdir` | nenhuma; `pasta` string; `isAbsolute/resolve` (`projetos.ts:85-95`) | **só local**; no navegador, pasta é o IndexedDB/`showDirectoryPicker` |
| POST | `/api/importar/beamer` (`vite/servico.ts:380-382`) | recebe arquivos base64, descompacta ZIP, roda conversores Beamer/Markdown/PPTX/ODP/Jupyter/Reveal/Org/código/imagem; mantém rascunho em memória por 15 min (máx. 8) | nenhuma; `LIMITE_IMPORTACAO` 240 MB, 500 arquivos, `caminhoSeguro()` contra `..`/absoluto/`C:` (`vite/importacao.ts:35-46`), limite do ZIP descompactado (`:85-96`) | **substituir no cliente**: conversores são TS puro (`src/lib/importacao/`), executar em Web Worker e gravar no IndexedDB. **Hoje o site bloqueia tudo que não é `.ndjson/.json`** (`DashboardDialogs.svelte:82-83,446-451`) |
| POST/DELETE | `/api/importar/beamer/:token` (`vite/servico.ts:383-397`) | grava a importação em `projetos/<nome>`/substitui projeto; `DELETE` cancela o rascunho | nenhuma; `nomeValido`, colisão de nome, gravação atômica | **só local**; a gravação passa a ser IndexedDB/OPFS no cliente |
| GET/POST/PATCH | `/api/projetos/:nome/monitor` (`vite/servico.ts:398-426`) | estado do Modo Fonte ao Vivo; ativa/atualiza monitor, pausa, recompila | nenhuma; `nomeValido`; corpo opcional | **só local**; ler/escrever `origem/` exige disco. No site, só com `showDirectoryPicker` explícito (fora do escopo padrão) |
| POST | `/api/projetos/:nome/monitor/converter` (`vite/servico.ts:424-426`) | converte fonte viva em projeto editável, grava vínculo | nenhuma; `nomeValido` | **só local** |
| GET | `/api/projetos/:nome/assets` (`vite/servico.ts:427-449`) | lista os nomes de `imagens/` e `modelos/` para o autocomplete e a árvore do painel Markdown | nenhuma; `nomeValido`, `readdir` dentro da pasta do projeto, `assetValido` filtra extensões | **só local**; no navegador, `bancoNavegador.listarAssets()` lê o IndexedDB |
| GET | `/api/projetos/:nome/origem` (`vite/servico.ts:450-455`) | lista arquivos de `origem/` | nenhuma; `nomeValido` | **só local**; `origem/` é pasta do projeto em disco |
| GET | `/api/projetos/:nome/origem/:caminho` (`vite/servico.ts:456-465`) | lê texto ou binário (`?raw=1`) de `origem/` | nenhuma; confinamento por `realpath`, rejeita `..`, absoluto, symlink para fora e NUL (`vite/monitorFonte.ts:220-283`); texto ≤ 5 MB, binário com MIME allowlist | **só local** |
| PUT | `/api/projetos/:nome/origem/:caminho` (`vite/servico.ts:466-487`) | grava texto em `origem/` com revisão otimista | nenhuma; caminho seguro, formato editável, ≤ 5 MB, revisão 409 (`vite/monitorFonte.ts:922-960`) | **só local** |
| PUT | `/api/projetos/:nome` (`vite/servico.ts:488-495`) | bloqueia escrita direta no deck quando o projeto está em Modo Fonte ao Vivo; senão cai no CRUD de projetos | nenhuma; `nomeValido`; 409 | **só local** |
| GET | `/api/projetos` (`vite/projetos.ts:339-346`) | lista projetos da pasta, com caminho absoluto | nenhuma; só `nomeValido` na listagem | **só local**; IndexedDB |
| GET | `/api/projetos/:nome` (`vite/projetos.ts:363-366`) | lê `deck.ndjson` + revisão SHA-256 | nenhuma; `nomeValido` | **só local**; IndexedDB |
| PUT | `/api/projetos/:nome` (`vite/projetos.ts:368-383`) | grava deck com revisão otimista, arquivo `.tmp` + rename | nenhuma; `nomeValido`, deck válido, ≤ 8 MB (`TAMANHO_MAXIMO`), 409 | **só local**; IndexedDB com revisão |
| DELETE | `/api/projetos/:nome` (`vite/projetos.ts:348-351`) | apaga a pasta inteira do projeto | nenhuma; `nomeValido` | **só local** |
| POST | `/api/projetos/:nome/renomear` (`vite/projetos.ts:353-361`) | renomeia a pasta e reescreve referências de imagem no deck | nenhuma; `nomeValido` origem/destino, colisão 409 | **só local** |
| GET | `/api/projetos/:nome/modelos/:arquivo` (`vite/projetos.ts:385-393`) | serve `.glb` de `modelos/` | nenhuma; `nomeValido` + `assetValido` | **só local**; IndexedDB/Blob URL |
| GET | `/api/projetos/:nome/imagens/:arquivo` (`vite/projetos.ts:395-406`) | serve imagem de `imagens/`; CSP sandbox para SVG | nenhuma; `nomeValido`, `arquivoValido`, `tipoDaImagem` | **só local**; IndexedDB/Blob URL |
| PUT | `/api/projetos/:nome/(imagens\|modelos)/:arquivo` (`vite/projetos.ts:408-412`) | upload em fluxo para o disco, sem teto de produto no comentário (`vite/projetos.ts:195-196`) | nenhuma; nome/asset/tipo/MIME; rename atômico | **só local**; `Blob` no IndexedDB |
| POST | `/api/projetos/:nome/imagens-url` (`vite/projetos.ts:414-428`) | **baixa uma URL http(s) pelo servidor**, até 20 MB, timeout 20 s, extensão pelos bytes | nenhuma; exige `content-type: application/json` (força preflight), `base`/`url`, `nomeValido`; **não bloqueia IP privado/localhost** (`baixarImagem`, `:294-316`) | **só local** e **SSRF**: no site, baixar no navegador (CORS) ou remover a rota |
| WebSocket | `/api/sincronizar` (`vite/servico.ts:226-239`) | inscrição por projeto; snapshot, patches, transações `set/unset/...`, presença, escrita no deck | nenhuma autenticação; `nomeValido`, `Origin` host = `Host`, `maxPayload` 8 MB (`:68`), revisão otimista, IDs de operação idempotentes (`:172-210`) | **só local**; no site, trocar por `BroadcastChannel`/storage events entre abas (sem servidor) |
| evento HMR | `deck:mudou` (`vite/projetos.ts:480-499`) | avisa a página quando o arquivo muda por fora | próprio Vite, só dev | **só local/dev** |
| proxy | `/api` e `/socket.io` (`vite.config.ts:78-82`) | encaminha para `NUWELL_BACKEND_PROXY` no dev/preview; WS com `ws:true` | — | infraestrutura de desenvolvimento; no público, decidir proxy same-origin ou `VITE_API_URL` + CORS |

### A.2 Módulos sem rota HTTP (mas com superfície de arquivo/SO)

| Arquivo | Superfície | Veredito |
|---|---|---|
| `vite/arquivos-agente.ts:24-75` | grava `AGENTS.md`, `SKILL.md`, `nuwell.py`, `deck.schema.json` em cada projeto; preserva arquivos personalizados; escreve no disco | **só local** (pacote de edição por agente) |
| `vite/instrucoes-agente.ts:1-91` | gera o texto de `AGENTS.md` por projeto; sem I/O | **só local** (contrato de agente) |
| `vite/monitorFonte.ts` | observa `origem/`, compila/reconverte fonte, usa os conversores de importação; sem rota própria | **só local** |
| `vite/workspace.ts` | catálogo `.nuwell/workspace.json`, `mkdir`, `rename`, `cp`, `rm`, spawn de seletor do SO | **só local** |
| `vite/importacao.ts` | unzip, conversores, escrita de `imagens/`, `origem/`, `importacao.json`, `deck.ndjson` | **só local** hoje; conversores podem ir ao cliente |
| `vite/projetos.ts:52-260` | núcleo de projetos: `readFile`, `writeFile`, `rename`, `rm`, `mkdir`, revisão SHA-256 | **só local**; o núcleo do navegador é `src/lib/projetos/bancoNavegador.ts` |
| `vite/brotli.ts:51-69` | build grava `<arquivo>.br` ao lado de JS/CSS/HTML/SVG/JSON/TXT/XML/fontes ≥ 1 KB, só se menor | **pode ir ao site** (artefato de build) |
| `vite/brotli.ts:76-91` | resolve `.br` para uma URL, com barra final → `index.html` e confinamento na pasta | **pode ir ao site** (regra do servidor estático) |

### A.3 Servidor estático local (`scripts/servir.mts`)

| Superfície | Comportamento atual | Veredito |
|---|---|---|
| `GET /` sem `?projeto/?tela/?code` | serve `homepage/index.html` (`scripts/servir.mts:30-37`) | **pode ir ao site** (mesma regra) |
| `GET /homepage`, `/homepage/` | serve `homepage/index.html` (`:36-37`) | **pode ir ao site** |
| `GET /projetos`, `/editor`, `/join`, `/join/*` | serve `index.html` (`:38-46`) | **pode ir ao site** (SPA fallback) |
| `GET` de arquivo existente em `dist` | `resolve(dist, '.'+pathname)`, exige `startsWith(dist+sep)` (`:47-52`) | **pode ir ao site** (com a mesma checagem) |
| Cabeçalhos | só `content-type`, `nosniff` e CSP para SVG (`:60-66`); **sem COOP/COEP/CORP, sem cache, sem `.br`** | **não serve para o site público**; ver seção C |
| Escuta | `127.0.0.1` (`:96`) | **só local** |

## B. Backend — rotas, eventos, autenticação e persistência

Montagem: `src/app.js:130-153`; CORS em `:86-99`; `express.json({limit:'10mb'})`
em `:101`; rate limit global em `:108-116` (1000/15 min, exceto GET de
`/api/code-activity/*` e `/api/live-activity/*`); envelope canônico em `:118`;
erros em `src/middleware/errorHandler.js:1-94`. `GET /health` fica fora de
`/api` (`app.js:125`). O Socket.IO é montado em `src/index.js:37` e
`src/services/websocket.js:1-135`.

### B.1 Autenticação, saúde, métricas e mock

| Método | Caminho | Quem chama no frontend novo | Auth | Limites | Persistência/dados | Veredito |
|---|---|---|---|---|---|---|
| POST | `/api/auth` (`src/routes/auth.js:24-33`) | `src/lib/backend/authApi.ts:24` (professor e aluno) | nenhuma (emite token) | 20/min por IP; schema `sessionId` 3–64, `scope` ≤64, `professorName` ≤120, `ownerSecret` 16–256 | Redis `session:<id>` (4 h), `session:<id>:owner` hash (4 h), `session:<id>:tokens`, `sessions:expires`; `professorName` é dado pessoal | **necessária** |
| POST | `/api/auth/revoke-token` (`:35-39`) | **não localizado** no frontend novo; `sessionStore.clearSession()` (`:109-115`) só limpa a memória, não chama a rota | **nenhuma**; qualquer um que conheça o `jti` revoga | valida `tokenId` | `trl:<jti>` 4 h | **necessária se o logout for revogar; hoje é aberta**; exigir token do dono/sessão |
| POST | `/api/auth/validate-token` (`:45`) | não localizado no frontend novo | valida o próprio Bearer; não exige token válido | — | consulta TRL | **necessária** (ou remover se ninguém usar) |
| GET | `/api/protected` (`:50`) | nenhum | `authenticateToken` | — | devolve `req.user` | **remover** (rota de teste) |
| GET | `/health` (`src/routes/health.js:7`) | Railway (`railway.json` healthcheck) e página `/status` (`src/lib/status/health.ts`) | nenhuma | — | uptime/memória/Redis | **necessária** (infra e diagnóstico) |
| POST | `/api/stats/track` (`src/routes/stats.js:33-38`) | `src/lib/analytics/registrar.ts` → `analytics.ts` (eventos de ação do usuário; ver [ESTATISTICAS.md](ESTATISTICAS.md)) | nenhuma | 120/min | contadores diários 400 d; `stats:seen:*` 90 d; IP/UA viram hash e não são guardados (`src/services/statsService.js:1-60`) | **necessária** (alimenta `/stats`) |
| GET | `/api/stats` (`:40`) | página `/stats` (`src/lib/estatisticas/api.ts`) | nenhuma | — | agregados | **necessária** |
| GET | `/api/mock/graphs` (`src/routes/mock.js:6`) | nenhum | nenhuma | global | dados falsos | **remover** |
| GET | `/api/mock/student-stream` (`src/routes/mockStream.js:10`) | nenhum | nenhuma | global; SSE mantém conexão aberta | dados falsos | **remover** |

### B.2 Atividades ao vivo (`/api/live-activity`)

| Método | Caminho | Quem chama | Auth | Limites | Persistência/dados | Veredito |
|---|---|---|---|---|---|---|
| POST | `/start` (`src/routes/liveActivity.js:48-55`) | `liveActivityApi.ts:75` | token de professor; `requireRole('teacher')` e `assertTokenSession` (`LiveActivityController.js:91-99`) | 120/min + 20/min; schema da atividade | Redis `live-activity:session:<id>:active` e `:activity:<id>` 4 h; prompt HTML | **necessária** |
| GET | `/:sessionId/progress` (`:56`) | `liveActivityApi.ts:92` | token obrigatório e da mesma sessão; aluno recebe versão limpa (`LiveActivityController.js:130-147`) | isento do global; sem limite específico | lê Redis; `students`/`responses` | **necessária** |
| POST | `/:sessionId/progress` (`:58-67`) | `liveActivityApi.ts:101` | token de aluno; `requireRole('student')`, sessão; **porém** aceita `studentId` do corpo e só usa o JWT como fallback (`LiveActivityController.js:154-161`), permitindo escrever no registro de outro aluno da mesma sessão | 120/min; schema | hash `...:students` 4 h; resposta aberta (texto até 20.000) e nome do aluno | **necessária**, mas forçar `studentId = user.jti` |
| POST | `/:sessionId/end` (`:69-74`) | `liveActivityApi.ts:117` | token de professor + sessão | 120/min | atualiza atividade 4 h | **necessária** |
| POST | `/:sessionId/open-response-image` (`:76-81`) | `liveActivityApi.ts:152` | token de aluno + sessão; MIME png/jpeg/webp/gif; **aceita `studentId` do corpo** (`LiveActivityController.js:300-305`) | 20/min; multer 10 MB, 1 arquivo | Redis `...:image:<uuid>` 4 h, imagem em base64; **dado pessoal** | **necessária**, forçar `studentId = user.jti` e definir retenção |
| GET | `/:sessionId/open-response/:activityId/image/:contentKey` (`:83-86`) | `<img>` do monitor do professor | **nenhuma** (`LiveActivityController.js:267-292`) | sem limite específico | Redis; devolve imagem do aluno | **necessária, mas exigir token/sessão ou URL assinada**; hoje é pública para quem tiver o UUID |
| GET | `/:sessionId/open-response/:activityId/prompt-html` (`:88-91`) | monitor | token da sessão (qualquer papel) | sem limite específico | Redis `...:prompt-html` 4 h; `text/html` | **necessária**; revisar sanitização/`Content-Type` |
| POST | `/:sessionId/student/rename` (`:93`) | `liveActivityApi.ts:174` | token de aluno + sessão; **aceita `studentId` do corpo** (`LiveActivityController.js:316-318`) | 120/min; nome ≤64; máx. 10 trocas | Redis `session:<id>:student:<id>:name` 4 h e `rename-count` 4 h; **nome escolhido é dado pessoal** | **necessária**, forçar `studentId = user.jti`; fluxo em `STUDENT_NAME_FLOW.md` |

### B.3 Atividade de código (`/api/code-activity`)

O frontend novo envia token (`codeActivityApi.ts:40-107`,
`StudentSessionShell.svelte:380-448`), mas **o backend não exige** em nenhuma
rota. `CodeActivityController` resolve o usuário de forma opcional
(`src/controllers/CodeActivityController.js:56-120`) e não chama `requireRole`
nem `assertTokenSession`; `start` usa `user?.sessionId || body.sessionId`. É a
falha de autorização mais séria do inventário.

| Método | Caminho | Quem chama | Auth efetiva | Limites | Persistência/dados | Veredito |
|---|---|---|---|---|---|---|
| POST | `/start` (`src/routes/codeActivity.js:29-34`) | `codeActivityApi.ts:40` | **nenhuma** (token opcional) | global; schema por modo | Redis `code-activity:session:<id>:active`/`:activity:<id>` 4 h | **necessária**, com `requireRole('teacher')` + sessão |
| GET | `/:sessionId/progress` (`:35`) | `codeActivityApi.ts:56` | **nenhuma**; sem token devolve todos os alunos | isento do global | lê Redis; nome/progresso dos alunos | **necessária**, com token + sessão; aluno vê só o próprio |
| POST | `/:sessionId/progress` (`:37-45`) | `codeActivityApi.ts:105` | **nenhuma**; `studentId`/`studentName` vêm do corpo | global; schema | grava progresso/nome 4 h | **necessária**, com `requireRole('student')` + sessão + `studentId` do JWT |
| POST | `/:sessionId/end` (`:47-51`) | `codeActivityApi.ts:70` | **nenhuma** | global | encerra atividade | **necessária**, com professor + sessão |
| POST | `/:sessionId/session` (`:53-59`) | `codeActivityApi.ts:85` | **nenhuma** | 30/min | emite `session:lifecycle` para a sala | **necessária**, com professor + sessão |

### B.4 Assets, upload e importação legada

| Método | Caminho | Quem chama no frontend novo | Auth | Limites | Persistência/dados | Veredito |
|---|---|---|---|---|---|---|
| GET | `/api/assets/model/imgly/:filename` (`src/routes/assets.js:21-26`) | indireto: `model-cdn.js:26` usa `/api/assets/model/` | nenhuma | cota 2 GB/72 h (`checkBandwidthQuota.js:1-49`); filename sem `..`/`/` | baixa modelo do Google Drive/CDN para cache local; registra bytes no Redis | **necessária como fallback** do extrator de curvas; melhor mover para CDN/asset estático e manter só se o dono quiser o fallback |
| GET | `/api/assets/model/:filename` (`:27-31`) | idem | nenhuma | idem | idem | idem |
| GET | `/api/assets/image-missing.svg` (`:33`) | não localizado | nenhuma | — | SVG fixo | **pode ir ao site** ou **remover** |
| GET | `/api/assets/:assetId` (`:35`) | nenhum (legado builder) | nenhuma | — | registry do builder | **legado de importação** |
| POST | `/api/upload` (`src/routes/upload.js:31-38`) | nenhum no frontend novo | **nenhuma** | multer 10 MB, 1 arquivo; global | `/tmp/nuwell-uploads` (`STORAGE_TYPE=local`) ou S3; TTL Redis 4 h | **legado de importação**; **remover** do site público |
| GET | `/api/file/:id` (`:41-47`) | nenhum | **nenhuma** | — | devolve qualquer arquivo efêmero pelo id | **legado**; **remover** |
| GET | `/api/lesson/:lessonId` (`src/routes/lesson.js:21`) | nenhum (legado React) | nenhuma | global | lê `LESSONS_BASE_PATH` (default `./aula-exemplo`), parse markdown, TikZ/Mermaid via Kroki | **legado de importação**; remover depois de 5.6 |
| GET | `/api/lesson/:lessonId/asset/:filename` (`:26-31`) | nenhum | nenhuma | valida `lessonId` `[A-Za-z0-9-_]` e filename `[A-Za-z0-9-_.]`; repo confina o caminho | lê disco | **legado de importação** |

### B.5 Presentation builder (`/api/presentation-builder`)

Todas as rotas são **públicas, sem autenticação** e sem rate limit específico
(além do global). O consumidor é apenas o frontend legado
(`docs/PARIDADE-PARSERS-FRONTEND-BACKEND.md`, seção (a)); o frontend novo não
chama nenhuma delas.

| Método | Caminho | O que faz | Limites | Persistência | Veredito |
|---|---|---|---|---|---|
| POST | `/batches` (`src/routes/presentationBuilder.js:38-42`) | cria lote | global | Redis `presentation-builder:batch:<id>` 4 h | **legado de importação** |
| GET | `/batches/:batchId` (`:44-48`) | lê lote | global | Redis 4 h | **legado** |
| POST | `/batches/:batchId/files` (`:50-55`) | anexa arquivos | multer 25 MB × 50 arquivos | Storage local/S3 + Redis 4 h | **legado**, caro e público; remover do site |
| GET | `/batches/:batchId/files/:fileId` (`:57-61`) | serve bytes | global | Storage 4 h | **legado** |
| POST | `/batches/:batchId/parse` (`:63-67`) | executa parsers, ImageMagick e Kroki | global | progresso em memória/Redis | **legado**, caro; remover |
| GET | `/batches/:batchId/progress` (`:69-73`) | progresso | global | memória | **legado** |
| DELETE | `/batches/:batchId/files/:fileId` (`:75-79`) | remove arquivo | global | Storage/Redis | **legado** |
| PATCH | `/batches/:batchId/files/order` (`:81-86`) | reordena | global | Redis | **legado** |
| DELETE | `/batches/:batchId` (`:88-92`) | apaga lote | global | Redis/Storage | **legado** |
| POST | `/build` (`:94-98`) | parse + montagem final | global | idem | **legado** |

### B.6 Socket.IO (`/socket.io`)

Montagem: `src/index.js:37`, `src/services/websocket.js:34-135`. Handshake
obrigatório com `auth.token` JWT; valida assinatura, TRL e lista de abuso
(`src/services/websocket/socketAuthMiddleware.js:1-72`). Salas:
`session:<sessionId>` e `session:<sessionId>:teacher`
(`presenceManager.js:20-36`). CORS do Socket.IO: `config.CORS_ORIGIN || "*"`,
`credentials: true` (`websocket.js:41-44`) — se a variável estiver vazia, o
padrão é wildcard, impróprio para produção com credenciais.

| Direção | Evento | Papel | Limite | Dados | Veredito |
|---|---|---|---|---|---|
| cliente → servidor | `student:answer` (`socketEventRouter.js:95-149`) | aluno | 20/10 s + teto de 2000 ops/min por sessão; resposta ≤16 KB | resposta aberta; grava lista `session:<id>:answers` (500 itens, 4 h) e transmite ao professor | **necessária** |
| cliente → servidor | `student:leave` (`:151-169`) | aluno | — | revoga o token do aluno | **necessária** |
| cliente → servidor | `teacher:next-slide` (`:172-195`) | professor | 5/s | `slideIndex` | **necessária** |
| cliente → servidor | `teacher:broadcast` (`:197-219`) | professor | 10/min | mensagem/tipo | **necessária** |
| cliente → servidor | `teacher:update-professor-name` (`:221-260`) | professor | 5/min; nome ≤64 | grava `professorName` em `session:<id>` 4 h | **necessária**; nome é dado pessoal |
| servidor → cliente | `update` (`activityBroadcaster` + `socketEventRouter.js:131-140`) | ambos | teto de 200 emits/s por sala (`websocket.js:11-12,52-57`) | envelopes `code-activity:*`, `quiz/poll/pool/open-response:*`, `session:lifecycle`, `student:answer` | **necessária** |
| servidor → cliente | `student:slide-updated`, `broadcast`, `professor:name-updated` | ambos | idem | slide, mensagem, nome | **necessária** |

### B.7 Persistência, retenção e dados pessoais

| Chave/armazenamento | TTL/retenção | Conteúdo | Observação |
|---|---|---|---|
| `session:<id>` / `:owner` / `:tokens` | 4 h | papel, escopo, `professorName`, hash do segredo de posse | `professorName` é dado pessoal; `ownerSecret` só é devolvido na criação |
| `sessions:expires` + worker `session-purge` | varredura horária | índice de sessões | `src/services/sessionWorker.js:1-107` |
| `trl:<jti>` | 4 h | revogação | `tokenService.js:44-56` |
| `presence:session:<id>` | 4 h | sockets/roles conectados | `presenceManager.js:1-45` |
| `live-activity:*` / `code-activity:*` (`active`, `activity`, `students`) | 4 h | atividade, progresso, **nome do aluno**, respostas | TTL em `redisActivityRepository.js:1-140` e `BaseInteractiveActivityService.js:5` |
| `...:image:<uuid>` | 4 h | imagem de resposta aberta em base64 | **dado pessoal**; acesso sem auth |
| `...:prompt-html` | 4 h | HTML do enunciado | conteúdo do deck |
| `session:<id>:answers` | 4 h | respostas abertas (até 500) | **dado pessoal** |
| `session:<id>:student:<id>:name` / `rename-count` | 4 h | nome escolhido e contador | **dado pessoal** |
| `presentation-builder:batch:<id>` | 4 h | lote e arquivos | legado |
| `storage:file:<key>:ttl` + `/tmp/nuwell-uploads` ou S3 | 4 h | uploads efêmeros | `localUploadCleanup.js:1-5`; `StorageFactory` local/S3 (`env.js:14`) |
| `stats:c:*`, `stats:f:*` | 400 dias | contadores anônimos | sem IP/UA persistidos |
| `stats:t:*` | sem TTL | total acumulado | só número |
| `stats:u:*` / `stats:salt:*` | 400 dias / fim da janela de 90 dias | HyperLogLog e sal | IP/UA só entram no hash da requisição |
| `stats:seen:*` | 90 dias | deduplicação por `dedupeKey` | pode receber `sessionId` como chave |
| `session-ops:<id>` | 60 s | teto de operações por sessão | `socketEventRouter.js:15-22` |

Backup: o frontend novo tem exportação/importação de workspace
(`src/lib/workspace/backupNavegador.ts:1-76`) e o pacote `.nuwell.zip`
(`src/lib/projetos/pacoteNuwell.ts:119-260`). O backend **não guarda projetos**;
não há backup server-side de decks. Uploads e atividades expiram em 4 h; a
retenção de métricas é de 400 dias. O `STORAGE_TYPE` decide entre `/tmp` local
(volume não persistente) e S3; não há backup automático do Redis no código.

### B.8 CORS, cookies e lacunas de autorização

- CORS HTTP: `CORS_ORIGIN` (lista separada por vírgulas) ou o default
  `http://localhost:5173,http://localhost:5174,https://nuwell.app,https://www.nuwell.app`
  (`src/app.js:86-99`). **`https://nuwell.studio` não está no default**; precisa
  entrar na variável de produção.
- `credentials: true` (`app.js:97`) sem uso de cookies no frontend novo; o token
  vai em `Authorization`/`auth.token`. Se não houver cookie, pode ser `false`.
- Socket.IO: `CORS_ORIGIN || "*"` com `credentials: true` (`websocket.js:41-44`);
  configurar a mesma lista e evitar wildcard.
- Sem autenticação: `POST /api/auth/revoke-token`,
  **todas** as rotas de `/api/code-activity`, `GET .../open-response/.../image`,
  `/api/upload`, `/api/file/:id`, `/api/presentation-builder/*`, `/api/lesson/*`,
  `/api/assets/*` e `/api/mock/*`. `GET /api/protected` tem auth, mas é rota de
  teste e deve sair.
- Uploads: JSON global 10 MB; multer 10 MB (upload/live) e 25 MB × 50
  (builder); PDF local 48 MB; importação local 240 MB/500 arquivos.
- Rate limiting: global 1000/15 min; auth 20/min; live 120/min + 20/min no
  start + 20/min no upload; code session 30/min; stats 120/min. **Builder,
  upload, lesson, assets e mock não têm limite específico** — só o global.
- Não há CSRF porque não há cookie de sessão; o risco é token vazado e rota
  aberta. Não há criptografia em repouso no Redis/S3 no código.

## C. Cabeçalhos e regras do servidor estático

### C.1 O que existe hoje

| Requisito do ADR-001 | Estado no snapshot | Evidência |
|---|---|---|
| Build estático com `.br` | **existe**: `vite/brotli.ts` compacta no `writeBundle` e o preview serve `.br` | `vite/brotli.ts:51-69,105-126` |
| SPA fallback | **existe no dev/preview e no `serve:local`**, mas não num servidor público versionado | `vite.config.ts:39-57`, `scripts/servir.mts:30-46` |
| COOP/COEP/CORP | **não existe** em `vite.config.ts`, `public/`, `scripts/servir.mts` ou service worker; só há comentários em código vendorizado e no backend | `vite/pdf.ts:52`; `public` sem SW; `src/lib/blocos/figura/extratorCurvas/model-cdn.js:13`; `docs/ADR-001...:11` |
| Kill-switch do service worker legado | **não existe**: não há `sw.js`, `service-worker.js`, `coi-serviceworker.js` nem registro no HTML do snapshot | busca em `src/`, `public/`, `index.html`, `homepage/`, `vite/`, `scripts/`; só comentários em `model-cdn.js:13` e `separation_lf_inference.js:598` |
| Servidor público (Railway) | **não versionado neste repositório**; não há `railway.json`/`Dockerfile`/config de static server no frontend | `railway.json` existe só no backend |
| CSP global | **não existe**; só CSP local para SVG servido (`scripts/servir.mts:64-66`) e para o PDF (`vite/pdf.ts:6`) | idem |
| Cache | **não existe** no `serve:local`; só no preview Brotli | `scripts/servir.mts:60-66`; `vite/brotli.ts:123` |

O `serve:local` atual, portanto, **não atende** ao ADR-001: ele não envia
COOP/COEP/CORP, não serve `.br` e não tem cache. O preview do Vite também não
envia COOP/COEP. Não há, no snapshot, o servidor estático de produção.

### C.2 Regras objetivas que o servidor estático do Railway precisa cumprir

1. **Raiz e fallback de navegação** (somente `GET/HEAD` com `Accept: text/html`):
   - `/` e `/homepage` → `homepage/index.html`;
   - `/projetos`, `/editor`, `/join`, `/join/*` → `index.html`;
   - arquivo existente em `dist` → serve o arquivo;
   - arquivo ausente com extensão (`.js`, `.css`, `.wasm`, `.glb`, `.png`…) →
     `404`, **não** devolver HTML;
   - nunca listar diretório; rejeitar `..`, `%2e%2e`, NUL e caminho absoluto
     depois de `decodeURIComponent` (mesmo padrão de `scripts/servir.mts:47-52`).
2. **Brotli**: se `Accept-Encoding` contém `br` e existe `<arquivo>.br`, servir o
   `.br` com `Content-Encoding: br`, `Content-Type` do arquivo original,
   `Content-Length` do `.br` e `Vary: Accept-Encoding`; se não existir, servir o
   original. Nunca servir `.br` como URL pública. O build já só gera `.br` para
   tipos de `vite/brotli.ts:24-35` e se o resultado for menor (`:51-69`).
3. **MIME**: `.html`, `.js`/`.mjs`, `.css`, `.svg`, `.png`, `.webp`, `.woff`,
   `.woff2`, `.ttf`, `.json`, `.wasm`, `.glb` (`model/gltf-binary`) e
   `.pdf`; fallback `application/octet-stream`. Incluir
   `X-Content-Type-Options: nosniff`.
4. **Cabeçalhos de isolamento** (em HTML e, por coerência, nos demais assets):
   - `Cross-Origin-Opener-Policy: same-origin`;
   - `Cross-Origin-Embedder-Policy: require-corp`;
   - `Cross-Origin-Resource-Policy: same-origin` para os assets do próprio site.
   Se o objetivo for permitir que outros sites consumam assets, usar
   `cross-origin` apenas nos assets públicos e documentar. O backend já usa
   `Cross-Origin-Resource-Policy: cross-origin` em `/api/assets/*` e nas imagens
   de resposta (`src/routes/assets.js:16-19`, `LiveActivityController.js:280-287`).
   **Atenção:** `COEP: require-corp` quebra iframes de YouTube/Vimeo sem
   `credentialless` e fetch de CDNs sem CORP; o código já aplica
   `credentialless` quando `crossOriginIsolated` (`src/lib/blocos/video/embed.ts:170-183`),
   mas os modelos do HuggingFace/jsDelivr (`model-cdn.js:18-26`) e o Grab3D
   precisam ser testados. O comentário do próprio código diz que o
   `coi-serviceworker` está desativado por causa disso (`model-cdn.js:13`).
5. **Cache**:
   - `/assets/*` (nome com hash): `public, max-age=31536000, immutable`;
   - HTML, `homepage/index.html`, `sw.js` e arquivos sem hash:
     `no-cache`/`no-store` (o preview já faz `no-cache` para não-`/assets/`,
     `vite/brotli.ts:123`);
   - imagens/fontes públicas com hash podem ser `immutable`; sem hash,
     `public, max-age=3600` no máximo.
6. **CSP e cabeçalhos de apoio** (recomendado, não exigido pelo ADR):
   `Content-Security-Policy` compatível com MathLive, Plotly, TikZJax, workers,
   `blob:`, `data:`, WASM e os provedores de vídeo; `Referrer-Policy:
   strict-origin-when-cross-origin`; `Permissions-Policy` restringindo câmera,
   microfone e geolocalização (atividades com foto usam `<input type=file>`, não
   `getUserMedia`; confirmar antes de bloquear). Não foi possível fixar uma CSP
   sem testar o app inteiro: **não verificado**.
7. **Kill-switch do service worker legado**: como não há SW no repositório, o
   servidor deve responder, com `Content-Type: application/javascript` e
   `Cache-Control: no-store`, em `/sw.js`, `/service-worker.js` e
   `/coi-serviceworker.js` (e em qualquer URL/escopo que o 5.3 descobrir no
   domínio antigo) um script que se auto-desregistre e apague os caches:
   ```js
   self.addEventListener('install', () => self.skipWaiting());
   self.addEventListener('activate', (event) => event.waitUntil((async () => {
     await self.registration.unregister();
     for (const key of await caches.keys()) await caches.delete(key);
     await self.clients.claim();
   })()));
   ```
   Isso força a atualização na próxima navegação; o browser pode levar até 24 h
   para buscar o script. **Não** usar `Clear-Site-Data: "*"` no HTML: apagaria
   também o IndexedDB/localStorage dos projetos do usuário. Se o SW antigo tiver
   outro caminho/escopo, ele precisa ser levantado no 5.3 (`não verificado`).
8. **API e WebSocket**: escolher uma das duas topologias e registrar no 5.2:
   - **same-origin**: o servidor estático faz proxy de `/api` e `/socket.io`
     (com upgrade) para o backend; não precisa CORS; o frontend fica com
     `VITE_API_URL` vazio. É o que o dev faz (`vite.config.ts:78-82`).
   - **cross-origin**: `VITE_API_URL=https://api.nuwell.studio`, CORS do backend
     com `https://nuwell.studio` e Socket.IO com a mesma origem. Sem cookies,
     `credentials` pode ser `false`.
   A primeira reduz CORS e mixed content, mas dá ao servidor estático uma função
   de proxy; a segunda mantém o estático “puro”. Decisão do dono.
9. **Compressão**: o servidor deve negociar `br`; se não, pode cair para gzip ou
   identidade. Não recomprimir `.br` (já está comprimido) e não aplicar Brotli em
   `.png/.webp/.woff2` (`vite/brotli.ts:23-35`).
10. **Health/observabilidade**: o estático não tem health check próprio; usar
    `GET /` ou um `/healthz` estático e monitorar 404/5xx. O backend já tem
    `/health` com Redis (`src/controllers/HealthController.js:1-34`).

## D. Superfície de risco do site público

### D.1 `eval`/`new Function` e `innerHTML`

| Arquivo:linha | Uso | Classificação |
|---|---|---|
| `src/lib/blocos/codigo/execucao/javascript.worker.ts:104-105` | `AsyncFunction` constructor para executar o código do slide | **risco aceito/consciente**: é o runtime de código do professor; worker novo por execução, timeout de 3 s (`workerRunner.ts:12-58`), bloqueia `fetch`, `XMLHttpRequest`, `importScripts` e `WebSocket`, mas **não é sandbox** (o próprio comentário em `:20-27` diz que `import()` dinâmico, storage e outros globais exigem isolamento de origem/CSP). No site público, um deck malicioso pode executar código no worker; revisar CSP/isolamento ou desabilitar execução por padrão |
| `src/lib/blocos/codigo/execucao/python.worker.ts` / `picoc.worker.ts` | runtimes WASM do código do aluno/professor | **risco baixo** (sem `eval` JS; mesmo worker same-origin; validar limites e WASM) |
| `public/figure-studio/*.js` (6 arquivos; ex.: `comum/navegacaoOpcoes.js:110,131,137,143`) | `innerHTML` no runtime legado do estúdio de figura, carregado por `FiguraImagemEstudio.svelte:171-173` | **não verificado**: os trechos vistos usam `escape()`, mas os arquivos não foram auditados linha a linha; risco residual até revisão |
| `public/vendor/tikzjax/tikzjax.js` e `.min.js` | bundle de terceiro (TikZJax), minificado, usado pelo compilador TeX local (`src/lib/tikz/compiler.ts:19-60`) | **não auditado** (terceiro; origem/licença em `public/vendor/tikzjax/LICENSE`) |
| `src/lib/block-studio/equacao/graficos/engine.bundle.js` | bundle gerado/minificado do motor de equações | **não auditado**; não é first-party legível. O código-fonte em `src/lib/block-studio/equacao/graficos/` usa mathjs (parse/compile), não `eval` textual |

Não foram encontrados `eval(` nem `new Function` em código first-party legível
além do `AsyncFunction` acima. `innerHTML` first-party:

| Arquivo:linha | Conteúdo | Classificação |
|---|---|---|
| `src/lib/blocos/atividade/aluno/EnunciadoAluno.svelte:28` | `marcador.innerHTML = markup` do MathLive, depois de `sanitizarEnunciadoHtml`/`sanitizarLatexEnunciado` | **sanitizado** no HTML de entrada; o markup final vem do MathLive (não verificado para `\href`) |
| `src/lib/blocos/titulo/controlador.js:344,352,405,433,551,795,800,833` | UI interna do editor de título; `renderText` escapa `run.text` (`:433`) e as cores vêm do schema `#rrggbb` (`src/lib/deck/esquema.ts:23`) | **conteúdo próprio/sanitizado** |
| `src/lib/blocos/titulo/controlador.js:1460,1466` | ícones SVG internos | **conteúdo próprio** |
| `src/lib/components/DeckSlide.svelte:358,633` | limpa `innerHTML` quando vazio | **sem risco** |
| `src/lib/slides/equationMorph/morphEngine.ts:169,229,293` | saída do KaTeX (`katex.render`, `trust` padrão `false`) | **sanitizado** |
| `src/lib/tikz/proprio/rotulos-canvas.ts:77` | saída do KaTeX com `trust:false` (`rotulos.ts:35-48`) | **sanitizado** |
| `homepage/index.html:1097,1114,1907,1951,1975,2046` | traduções/blocos estáticos da homepage; `data-i18n-html` é dicionário próprio | **conteúdo próprio** |

`insertAdjacentHTML`, `document.write` e `outerHTML =` não foram encontrados em
código first-party legível.

### D.2 `{@html}` em Svelte — 22 ocorrências no snapshot

O `docs/PADRAO-DE-CODIGO.md:23` registra 24 ocorrências de
`svelte/no-at-html-tags` numa fotografia anterior. A busca atual encontra 22;
a diferença provavelmente é de dois casos removidos/alterados, **não
verificado**. Classificação:

| # | Arquivo:linha | Origem do HTML | Classificação |
|---|---|---|---|
| 1 | `src/lib/block-studio/BlockStudioDialog.svelte:756` | `htmlControles` gerado por `renderizarFerramenta`; valores passam por `esc()` (`src/lib/block-studio/controlesHtml.ts:1-38`) | **conteúdo próprio/sanitizado** |
| 2 | `src/lib/block-studio/BlockStudioDialog.svelte:768` | `iconeFerramenta(...)`, SVG interno (`src/lib/block-studio/icones.ts`) | **conteúdo próprio** |
| 3 | `src/lib/block-studio/BlockStudioDialog.svelte:796` | idem | **conteúdo próprio** |
| 4 | `src/lib/block-studio/equacao/EquacaoAnotacoes.svelte:444` | `renderizarEquacaoAnotada` → KaTeX com `trust` restrito a `\htmlData`/`data-*` (`src/lib/math/annotations/render.ts:579-605`) | **sanitizado** |
| 5 | `src/lib/block-studio/equacao/EquacaoAnotada.svelte:57` | idem | **sanitizado** |
| 6 | `src/lib/block-studio/equacao/sistemaLinear/GraficoSvg.svelte:69` | SVG gerado por `svgGrafico2D/3D` a partir de números/formatos | **conteúdo próprio** |
| 7 | `src/lib/block-studio/figura/tikz/FiguraTikzEstudio.svelte:305` | SVG do TikZJax; `sanitizarSvgTikz` remove elementos ativos e aplica allowlist de URL/CSS (`src/lib/tikz/compiler.ts`) | **sanitizado; ver docs/SEGURANCA-XSS.md** |
| 8 | `src/lib/block-studio/tabela/TabelaEstudio.svelte:643` | SVG do gráfico de tabela; rótulos passam por `esc()` (`src/lib/blocos/tabela/grafico.ts:36-39`) | **conteúdo próprio/sanitizado** |
| 9 | `src/lib/blocos/atividade/aluno/EnunciadoAluno.svelte:38` | `limpo = sanitizarEnunciadoHtml(html)`; allowlist de tags/atributos e URLs (`src/lib/blocos/atividade/aluno/sanitizarEnunciado.ts:1-140`) | **sanitizado** |
| 10 | `src/lib/blocos/tabela/TabelaBloco.svelte:309` | mesmo gerador de gráfico de tabela | **conteúdo próprio/sanitizado** |
| 11 | `src/lib/blocos/titulo/EditorTitulo.svelte:292` | `markup` de `montarEditorTitulo` (`controlador.js`); texto escapado, cores do schema hex | **conteúdo próprio/sanitizado** |
| 12 | `src/lib/blocos/vazado/Vazado.svelte:399` | `formula.innerSvg` do motor de equações/MathJax (`src/lib/math/mathJaxSvg.ts:8-20`) | **sanitizado** pelo `SafeHandler` do MathJax; ver docs/SEGURANCA-XSS.md |
| 13 | `src/lib/components/CodeBlock.svelte:357` | `highlightedLineHtml` do highlight.js, que escapa o código | **sanitizado** |
| 14 | `src/lib/components/ColorControl.svelte:86` | `colorLine` com `escapeAttr` (`src/lib/block-studio/cores.ts:254-294`) | **sanitizado** |
| 15 | `src/lib/components/DeckSlide.svelte:864` | literal `'\n'` | **sem risco** |
| 16 | `src/lib/components/DeckSlide.svelte:897` | literal `'\n'` | **sem risco** |
| 17 | `src/lib/components/FiguraTikzPropria.svelte:260` | `svg2d.markup` do motor próprio, geometria/cores validadas (`src/lib/tikz/proprio/svg2d.ts:46-173`) | **conteúdo próprio** |
| 18 | `src/lib/components/FiguraTikzPropria.svelte:290` | `rotulo.html` do KaTeX com `trust:false` (`src/lib/tikz/proprio/rotulos.ts:35-48`) | **sanitizado** |
| 19 | `src/lib/components/FonteAoVivoView.svelte:1310` | `destacarPorCaminho` usa `escaparHtml` (`src/lib/components/sintaxeFonte.ts:7-13,425`) | **sanitizado** |
| 20 | `src/lib/components/LatexMath.svelte:23` | `markup`/`mathml` do MathLive (`src/lib/math/mathLive.ts`) | **sanitizado**: comandos de link/atributo perigosos são removidos antes do MathLive; ver docs/SEGURANCA-XSS.md |
| 21 | `src/lib/components/PainelMarkdown.svelte:927` | highlight de Markdown com `escaparHtml` | **sanitizado** |
| 22 | `src/lib/components/TikzFigure.svelte:494` | SVG compilado e sanitizado por `src/lib/tikz/compiler.ts` | **sanitizado**; ver docs/SEGURANCA-XSS.md |

### D.3 `postMessage`, `window.open` e iframes

| Superfície | Ocorrências | Avaliação |
|---|---|---|
| `postMessage` entre janelas | **nenhuma** `window.addEventListener('message')` no frontend novo. Só mensagens de Worker dedicado (`src/lib/blocos/codigo/execucao/workerRunner.ts:56`, `javascript.worker.ts:119`, `python.worker.ts:33`, `picoc.worker.ts:62`, `tikz/proprio/worker.ts:11`) e `self.postMessage` | **sem risco cross-origin**: Workers são do mesmo módulo/origem. Não há checagem de `event.origin` porque não há janela externa; se um dia houver, exigir `origin`/`source` |
| `window.open` | `src/lib/blocos/video/VideoBloco.svelte:88` | **baixo**: `noopener,noreferrer`; URL vem de `embed.sourceUrl`, provedor reconhecido e protocolo `http(s)` validado (`src/lib/blocos/video/embed.ts:120-165`) |
| links `target="_blank"` | `GaleriaObjeto3d.svelte:109,121`, `VideoBloco.svelte:198`, `FonteAoVivoView.svelte:1120`, homepage `:872` | **baixo**: todos com `rel="noopener noreferrer"` |
| iframe de vídeo | `VideoBloco.svelte:147-153` | **médio**: iframe sem `sandbox`, com `allow` amplo, mas `src` é player fixo de YouTube/Vimeo/Dailymotion; sob COEP exige `credentialless` (`embed.ts:170-183`). Testar CSP/COEP |

### D.4 `fetch` para URLs de usuário e serviços externos

No site estático não há SSRF privilegiado: o `fetch` é do navegador e sujeito a
CORS. Ainda assim, há requisições a URLs que vêm do deck/usuário e a terceiros:

| Arquivo:linha | Destino | Risco/observação |
|---|---|---|
| `src/lib/presentation/pdfDownload.ts:13` | qualquer `url()` de CSS ou `src` de imagem do documento, ao montar o HTML de PDF | **baixo/médio**: pode buscar imagens externas do deck; `fetch` sem credenciais cross-origin; no site, o PDF local some e isso só roda se o botão for reabilitado |
| `src/lib/projetos/pacoteNuwell.ts:244` | assets referenciados no NDJSON (`extrairAssetsDoNDJSON`, `:119-133`) | **baixo**: referências são `imagens/`/`modelos/`; não foi verificado se um deck adulterado pode forçar URL externa nessa regex |
| `src/lib/blocos/comparacao/arquivos.ts:179`, `dispositivo/copia.ts:22`, `vazado/amostragem.ts:32`, `vazado/copia.ts:23`, `objeto3d/arquivos.ts:64`, `objeto3d/cena.ts:41` | imagem/modelo referenciado no deck | **baixo**: CORS apenas; `vazado` usa `redirect:'error'`; sem credenciais |
| `src/lib/estrutura/PainelEstrutura.svelte:237` | baixa imagem de endereço informado pelo usuário | **baixo**: mesmo-origin `/api` ou CORS; espelha pasta local |
| `src/lib/blocos/codigo/execucao/remoteProviders.ts:71,101` | Judge0 (`ce.judge0.com`) e Wandbox (`wandbox.org`) | **médio (privacidade)**: envia o código do slide para terceiros. Desligado por padrão (`execucaoRemotaCodigo:false`, `src/lib/state/editorViewPreferences.ts:98`), mas é opt-in e precisa de aviso no site público |
| `src/lib/blocos/objeto3d/catalogos.ts:45-50` | `/api/modelos3d` (local) | **só local**; no site, decidir Grab3D direto/estático |
| `src/lib/blocos/figura/extratorCurvas/model-cdn.js:18-26` | HuggingFace e `cdn.jsdelivr.net`; fallback `/api/assets/model/` | **médio**: rede de terceiros e fallback backend; sob COEP, testar CORP. Cache `nuwell-model-cache` |
| `vite/projetos.ts:294-316` (`/api/projetos/:nome/imagens-url`) | URL http(s) escolhida pelo usuário, **baixada pelo servidor** | **SSRF local**: a única superfície em que o servidor busca URL arbitrária; não vai ao site público, mas deve ser removida ou bloqueada por IP privado |

### D.5 Armazenamento no navegador

| Chave/API | Conteúdo | Risco/observação |
|---|---|---|
| IndexedDB `nuwell-workspace-db` (`src/lib/projetos/bancoNavegador.ts:27-30`) | decks, metadados e assets dos projetos | **dados do usuário**; sem criptografia; backup é responsabilidade do usuário (ADR-001) |
| IndexedDB `nuwell-pasta-local` (`src/lib/projetos/pastaLocal.svelte.ts:11-12`) | `FileSystemDirectoryHandle` da pasta escolhida | permissão do navegador; não é conteúdo, mas dá acesso à pasta |
| CacheStorage `nuwell-model-cache` (`model-cdn.js:61`) | modelos ONNX/runtime | cache de terceiros; sem PII |
| `localStorage` `nuwell-novo-frontend:active-project` (`src/lib/projetos/autossave.svelte.ts:43`) | nome do projeto ativo | baixo |
| `localStorage` `nuwell-novo-frontend:janela:<id>` e `sessionStorage` `nuwell-novo-frontend:sessao` (`src/lib/windows/memoria.ts:24-27`) | geometria/visão de janelas | baixo |
| `sessionStorage` `nuwell-live-session` (`src/lib/backend/sessionStore.svelte.ts:6-41`) | `sessionId`, `accessCode`, `role`, `userId`, `professorName` | **PII**: nome do professor e código de acesso; o token **não** é persistido (`authToken` só em memória, `:50-113`) |
| `localStorage` `nuwell-dashboard:theme`, `:view`, `:left-open`, `:right-open` (`src/lib/workspace/estado.svelte.ts:16-19`) | preferências do dashboard | baixo |
| `localStorage` `nuwell:*-bounds`, `nuwell:*-font-scale`, `nuwell:studio:pins:*`, `nuwell:slide-inline-edit-mode` (`BlockStudioDialog.svelte:80-81`, `LiveActivityMonitor.svelte:24-25`, `RunCodeOverlay.svelte:29-30`, `monitorJanela.svelte.ts:17-18`, `editorStudio.svelte.ts:33`, `SlideStage.svelte:148`) | geometria, zoom, pinos, modo de edição | baixo |
| `localStorage` `nuwellLang` (`homepage/index.html:959,1077-1088`) | idioma da homepage | baixo |
| `localStorage`/`sessionStorage` genéricos | centralizados em `src/lib/windows/armazenamento.ts:1-70`; `npm run check:janelas` proíbe outros acessos | bom controle; a homepage é exceção (`nuwellLang`) |

Não foi encontrado token JWT em `localStorage`/IndexedDB; o `authToken` fica em
memória e é reconstruído via `/api/auth`. Isso é positivo, mas o `sessionStorage`
guarda `accessCode`/`professorName`, que são dados pessoais/sensíveis o
suficiente para orientar a política de retenção do 5.2.

## Decisões que dependem do dono

1. **Topologia da API**: proxy same-origin (`/api`, `/socket.io` no servidor
   estático) ou `api.nuwell.studio` com CORS? A primeira reduz CORS; a segunda
   mantém o estático “puro”.
2. **COOP/COEP**: ativar `require-corp` no site inteiro (como o ADR pede) e
   aceitar o custo de `credentialless`/CORP em YouTube, HuggingFace, jsDelivr e
   Grab3D — ou manter o site sem isolamento e rever o ADR? O código hoje declara
   o `coi-serviceworker` desativado.
3. **PDF**: impressão do navegador no site (recomendado pelo ADR) ou worker de
   PDF no backend? Hoje o botão ainda chama `/api/pdf`.
4. **Importação multi-formato**: implementar no cliente (Web Worker +
   IndexedDB) antes do corte, ou o site público só importa `.ndjson/.json` e a
   importação rica fica no `serve:local`?
5. **Catálogo 3D**: buscar o Grab3D direto no navegador (depende de CORS) ou
   publicar um catálogo/modelos estáticos no build?
6. **Modelos do extrator de curvas**: manter `/api/assets/model/` como fallback
   ou mover para CDN/asset estático e remover a rota do backend público?
7. **Service worker legado**: qual URL/escopo ele usa no domínio antigo? Sem
   essa informação, o kill-switch cobre apenas os caminhos prováveis.
8. **Rotas legadas**: remover `/api/upload`, `/api/file`, `/api/lesson`,
   `/api/presentation-builder`, `/api/mock` agora ou só depois do aceite de 5.6
   (o plano proíbe apagar o legado antes)?
9. **Métricas**: manter `/api/stats` público (e usá-lo na homepage) ou remover
   enquanto não houver consumidor?
10. **Retenção de dados pessoais**: nomes de aluno/professor, respostas abertas
    e imagens ficam 4 h no Redis; o dono precisa aprovar esse prazo e a política
    de acesso à imagem de resposta aberta (hoje sem auth).

## Ordem sugerida de trabalho

**P — antes de qualquer deploy público**

1. Fechar autorização do `/api/code-activity/*` (todas as rotas) e do
   `/api/auth/revoke-token`; exigir professor/aluno e sessão. Sem isso, qualquer
   pessoa encerra/inicia atividade e forja progresso. Também forçar
   `studentId = user.jti` em progresso/imagem/rename de `/api/live-activity` para
   um aluno não escrever no registro de outro.
2. Fechar `GET .../open-response/.../image` (token/sessão ou URL assinada) e
   revisar `prompt-html`; remover `/api/protected`.
3. Decidir e implementar a topologia API/CORS; incluir `https://nuwell.studio`
   em `CORS_ORIGIN` e no Socket.IO, ou usar proxy same-origin.
4. Implementar o servidor estático com fallback, `.br`, MIME, COOP/COEP/CORP,
   cache e kill-switch do SW (seção C.2); testar o app sob COEP.
5. Trocar a sonda `/api/status` do build público por flag de build; garantir
   que o botão de PDF não chame `/api/pdf` no estático (usar impressão ou
   esconder).
6. Remover do caminho público as rotas de upload/importação legada ou colocá-las
   atrás de auth; no mínimo, `/api/upload`, `/api/file`, `/api/presentation-builder`
   e `/api/lesson` não podem ficar anônimas.

**M — para o corte e a paridade**

1. Importador Beamer no cliente (Web Worker) e gravação de assets no IndexedDB;
   liberar os formatos em `DashboardDialogs` quando `ehNavegador`.
2. Catálogo 3D no cliente (ou snapshot estático) e remoção de
   `/api/modelos3d`.
3. Migrar o Modo Fonte ao Vivo para `showDirectoryPicker` ou declarar
   explicitamente que ele é só local.
4. Remover `/api/mock`, `/api/protected` e as rotas de builder/lesson após o
   aceite do legado (5.6).
5. Documentar retenção/backup (4 h de atividades, 400 dias de métricas, export
   manual do workspace) e o aviso de que trocar de origem não migra
   `localStorage`/IndexedDB (ADR-001, consequência).

**G — depois do corte**

1. CSP estrita e revisão dos 6 scripts de `public/figure-studio`, do
   `tikzjax` e do `engine.bundle.js`.
2. Isolamento real do runtime de código (origem separada/iframe sandbox) ou
   desabilitar execução de código no site público.
3. Observabilidade do estático (404/5xx, Core Web Vitals) e do backend (taxa de
   erro, Redis, fila, cota de 2 GB), com alertas e limite de gasto no Railway.
4. Ensaiar restauração de backup e rollback por serviço (5.5), incluindo o
   kill-switch do SW e a migração de dados do domínio antigo (5.3).

## Não verificado

- Se o frontend legado (`nuwell-frontend` React) ainda está publicado/em uso e
  se algum cliente externo consome `/api/presentation-builder/*` ou
  `/api/lesson/*`.
- Qual URL/escopo o service worker legado usa no domínio antigo; não há SW no
  snapshot.
- Se `https://grab3d.com` e os CDNs de modelos permitem CORS para o domínio
  público; e se COEP `require-corp` quebra esses fetchs/iframes na prática.
- Se o MathLive bloqueia `\href`/`javascript:` em todas as versões usadas; e se
  o motor de equações (MathJax SVG) sanitiza completamente o SVG.
- Se o build público terá `VITE_BACKEND_ENABLED=true`; hoje o padrão é `false`
  (`.env.example:1-6`) e o site ficaria sem atividades ao vivo.
- A configuração real do servidor estático do Railway (não versionada neste
  repositório) e os valores de produção de `CORS_ORIGIN`, `STORAGE_TYPE`,
  `REDIS_URL` e `TOKEN_SECRET`.
- A cobertura linha a linha dos scripts de `public/figure-studio` e dos bundles
  minificados (`tikzjax`, `engine.bundle.js`).
