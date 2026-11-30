# Nuwell frontend — mesa de composição

Editor de slides para **professores de exatas**, em **Svelte 5 + TypeScript** (Vite).
Você descreve o conteúdo e a ferramenta cuida da composição: equações, gráficos, 3D,
código e dinâmicas de sala são blocos nativos, não imagens coladas. O deck é um arquivo
de texto aberto (NDJSON, `deck.ndjson`), em uma grade de blocos. Site oficial:
<https://nuwell.studio>.

**Princípios** (detalhes em [`docs/VISAO.md`](docs/VISAO.md)): ensinar vem primeiro; o
trabalho é seu e sai fácil (formato aberto, sem lock-in); sem conta obrigatória e sem
rastreamento; ciência como conteúdo de primeira classe; comece pelo arquivo que você já
tem (PowerPoint, Beamer, Markdown, Jupyter); seguro por padrão; e honestidade sobre o que
é local e o que passa por um servidor. Licença **AGPL-3.0-or-later**; o nome e o logotipo
seguem a [política de marca](TRADEMARKS.md). Quer ajudar? Veja
[`CONTRIBUTING.md`](CONTRIBUTING.md).

## Como ele é

O editor reúne a estrutura do deck (à esquerda), o slide no palco, a faixa de slides embaixo e as ferramentas de inserção, edição e destaque no alto. As telas abaixo vêm da demonstração pública, o Tour do Nuwell, e foram geradas por `scripts/capturar-readme.mjs`.

![Capa do Tour do Nuwell com fundo dinâmico, no editor](docs/imagens/editor-capa.webp)

_Capa com fundo dinâmico. Este fundo é um placeholder genérico, como explicado na seção seguinte._

![Slide com equação, texto e citação no editor](docs/imagens/editor-movimento.webp)

_Equações são blocos nativos, escritos em LaTeX e editáveis, e não imagens coladas._

![Slide com equação implícita e caixa de destaque no editor](docs/imagens/editor-orbitas.webp)

_Cada slide é uma grade de blocos. O painel Estrutura mostra e reordena os blocos de qualquer slide._

## O que é experimental e onde procuramos ajuda

O Nuwell é um projeto jovem, e nem tudo nele tem o mesmo grau de maturidade. O núcleo do editor, que reúne os blocos, a grade, o formato NDJSON, as equações e as atividades ao vivo, é o que testamos com mais rigor. Outras partes são experimentos que funcionam em certos casos e falham em outros, e preferimos dizer isso aqui a deixar você descobrir sozinho.

- O **S-score**, o indicador de carga visual de um slide (o `EntropyBadge`, que usa entropia de luminância, de cor e de bordas), é uma heurística em avaliação. Ele sugere se um slide está carregado demais, mas seus limiares ainda não foram calibrados com aulas reais, então trate o número como uma dica e não como uma nota.
- A **extração de curvas de figuras**, que lê uma imagem de gráfico e tenta recuperar as séries de dados (`src/lib/blocos/figura/extratorCurvas/`, com modelos ONNX e OCR rodando no navegador), é experimental. Funciona melhor em gráficos limpos e perde precisão com curvas que se cruzam, tracejados, imagens em tons de cinza e pontos sem linha. Confira sempre o resultado contra o original.
- As **importações** de PowerPoint, ODP, Beamer, Jupyter e Reveal cobrem os casos comuns, mas não prometem fidelidade visual total. Layouts complexos, tabelas de design e figuras vetoriais podem chegar simplificados.
- As **cenas e os fundos dinâmicos** (cosmos, biologia, matemática, música e outras, em `src/lib/blocos/dinamico/`) são placeholders genéricos, feitos por quem desenvolve e não por quem desenha.

**Procuramos designers.** A parte visual do site, em especial os fundos dinâmicos, precisa de gente que desenhe de verdade, porque o que existe hoje foi montado só para provar que a ideia funciona. Queremos estilos pensados e vistos por humanos, com critério de composição, cor e movimento que não distraiam professor ou aluno durante a aula, em linha com o que diz o [`docs/VISAO.md`](docs/VISAO.md). Se você desenha, anima ou projeta interfaces e quer propor estilos, temas ou cenas, abra uma issue ou um pull request com a sua proposta. Feedback humano sobre o que já existe também ajuda muito, mesmo que seja só "isto distrai" ou "isto ficou feio".

## Requisitos e instalação

- **Node ≥ 24** (`.nvmrc`). Instale sempre pelo lockfile:

```bash
npm ci
```

- Linux com **systemd (cgroup v2)** para rodar testes (veja [Testes](#testes-limite-obrigatório-de-memória)).
- Google Chrome (ou `CHROME_PATH`) só para testes de navegador e para gerar PDF no modo local.

## Comandos

| Comando                                              | O que faz                                                                                          |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `npm run dev`                                        | servidor de desenvolvimento em <http://127.0.0.1:5190> (porta: `PORT`)                             |
| `./servidor.sh [start\|stop\|restart\|status\|logs]` | mesmo servidor em segundo plano (com Redis e backend opcionais; `NO_BACKEND=1` sobe só o frontend) |
| `npm run check`                                      | tipos (svelte-check) e regras do repositório (camadas, skeleton, escala de conteúdo, janelas)      |
| `npm run build`                                      | build estático em `dist/` (com `.br` ao lado de cada JS/CSS/HTML)                                  |
| `npm run preview`                                    | serve o `dist/` (Brotli/gzip) — só a versão estática                                               |
| `npm run serve:local`                                | serve o build com persistência em disco, WebSocket e PDF (uso **local**; veja abaixo)              |
| `npm test -- <arquivo>`                              | testes sob limite de memória                                                                       |

## Demonstração

Ao abrir o app, a apresentação inicial é o **Tour do Nuwell** (`examples/tour-nuwell/`, conteúdo 100 % sintético). O README da pasta lista o que experimentar em cada slide. Projetos locais em `projetos/` **não entram** no build.

## Modos de execução e dados

Decisão registrada em [ADR-001](docs/ADR-001-site-oficial-estatico.md):

- **Site oficial: estático.** Os projetos ficam no navegador do usuário (IndexedDB/OPFS); exporte o projeto para guardar backup. Não há servidor de arquivos de projetos.
- **Desenvolvimento e `serve:local`:** gravam `projetos/<nome>/deck.ndjson` em disco, com API, edição por agentes (`/api/sincronizar`) e PDF por Chrome headless. **Não exponha este modo na internet** (sem autenticação). `NUWELL_PROJECT_ROOT` troca a raiz da pasta `projetos/`; `PORT` troca a porta.

### Variáveis de ambiente (sem segredos; modelo em `.env.example`)

| Variável                      | Para quê                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `VITE_BACKEND_ENABLED`        | liga as atividades ao vivo (padrão `false`)                                    |
| `NUWELL_BACKEND_PROXY`        | URL do backend para o proxy de dev/preview (`/api`, `/socket.io`)              |
| `VITE_API_URL`                | vazio usa a mesma origem; defina só para acesso direto (exige CORS no backend) |
| `NUWELL_PDF_CHROMIUM_CHANNEL` | `chromium` para usar o Chromium do Playwright no PDF                           |

### O que depende do backend

Só as **atividades ao vivo** (quiz, votação, resposta aberta com turma) e a autenticação do professor. O editor, a apresentação e a demo funcionam sem backend. Backend: repositório `nuwell-backend` (porta padrão 3300).

### Limitações conhecidas

- Sem sincronização entre dispositivos no site oficial; backup é por exportação.
- A suíte completa (`npm test`) ainda não cabe no teto de 4 GiB: rode por grupos (`npm test -- scripts/arquivo.test.mjs`).
- O armazenamento local do navegador pertence à origem: trocar de domínio não leva os projetos junto.

### Armazenamento local

`localStorage` guarda preferências e geometria de janelas; `sessionStorage`, as janelas abertas; o IndexedDB, os projetos e mídia do modo navegador. As chaves usam o prefixo `nuwell-novo-frontend:` e **permanecem assim de propósito** (decisão da troca 4.5: preservar o namespace evita perder preferências e o projeto ativo de quem já usa o editor; renomear exigiria migração sem ganho funcional).

## Testes: limite obrigatório de memória

Use `npm test` ou `npm test -- scripts/arquivo.test.mjs`. A entrada unificada
`./scripts/testes.sh` executa até dois arquivos em paralelo sob **systemd-run**, com **4 GiB
para toda a árvore**, **zero swap**, heap Node de 1536 MiB e timeout de 300 s.
Um lock impede verificações simultâneas. `npm run check` também está protegido.
Não execute `node --test` diretamente: os testes recusam execução sem cgroup limitado.
Para reproduções avulsas: `./scripts/teste-memoria-limitada.sh node scripts/exemplo.mjs`.
Detalhes em [TESTES-E-MEMORIA.md](docs/TESTES-E-MEMORIA.md) e [AGENTS.md](AGENTS.md).

**Fixtures:** ficam em `test-fixtures/` (sintéticas ou autorais; veja o [README](test-fixtures/README.md) delas). Testes que escrevem usam raiz temporária.

## Importar Beamer e editar

No cabeçalho, **Importar Beamer** aceita um `.tex` com arquivos auxiliares selecionados juntos ou um ZIP. Revise os avisos e escolha **Importar e abrir**: um projeto novo guarda `deck.ndjson`, imagens, origem, schema e instruções para agentes. Se houver mais de um principal, informe seu caminho no pacote.

O painel **Estrutura** oferece **Editar conteúdo** por bloco. **Título e metadados** no cabeçalho edita título e metadados. Edições têm desfazer/refazer (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` ou `Ctrl+Y`) e salvamento automático. Depois de importar, a edição usa o modelo Nuwell; o parser Beamer não é chamado novamente.

Para usar o build com persistência e WebSocket, em Node 24 ou superior:

```bash
npm run build
npm run serve:local
```

O serviço escuta em `127.0.0.1:5190`. `PORT` altera a porta; `NUWELL_PROJECT_ROOT` define outra raiz para a pasta `projetos/`. `npm run preview` serve somente a versão estática. O serviço local também é usado pelo Vite durante desenvolvimento.

**Gerar PDF** baixa o arquivo pelo serviço local ou pelo servidor de desenvolvimento. O serviço usa Google Chrome em modo headless com sandbox. Para usar o Chromium instalado pelo Playwright, execute `npx playwright install chromium` e defina `NUWELL_PDF_CHROMIUM_CHANNEL=chromium`.

Agentes podem editar o NDJSON diretamente ou usar `/api/sincronizar`, com operações por ID e revisão. Mudanças externas aparecem sem recarregar. Se houver edição local concorrente, o editor conserva o rascunho e pede escolher a versão a manter.

Listas aninhadas e caixas Beamer mantêm estrutura editável; figuras sem tamanho explícito são ampliadas no bloco sem corte, citações recebem referências por slide e o código usa realce local. TikZ é compilado no navegador: por padrão o compilador próprio (Three.js, editável no estúdio) e, quando ele não cobre a figura, TeX WebAssembly local; a fonte editável é sempre preservada (veja [Figuras TikZ](#figuras-tikz)). Overlays avançados ainda preservam a fonte com aviso; a importação não executa TeX no servidor. Consulte a [matriz de suporte](docs/BEAMER-SUPORTE.md), o [protocolo do documento](docs/PROTOCOLO-DECK.md) e o [checklist de execução](docs/PLANO-BEAMER-NDJSON.md).

Verificação reproduzível (Chrome instalado; `CHROME_PATH` pode indicar outro executável):

```bash
npm test
npm run check
./scripts/teste-memoria-limitada.sh node scripts/beamer-e2e-browser.mjs
./scripts/teste-memoria-limitada.sh node scripts/beamer-production-browser.mjs # requer build atualizado
```

Os testes completos de importação usam uma pasta temporária de projetos e removem seus dados ao terminar.

## Estrutura

```
nuwell-frontend/
├── index.html                   entrada do Vite
├── servidor.sh                  start | stop | restart | status | logs
├── vite/projetos.ts             pasta `projetos/` + API (`GET|PUT`, imagens) + watcher `deck:mudou` (só no dev)
├── projetos/<nome>/deck.ndjson  o deck salvo no modo local (fonte da verdade) — criado pelo autosave
├── examples/tour-nuwell/        a demonstração pública
└── src/
    ├── main.ts                  monta o App no <body> e carrega o CSS; liga o autosave (dev)
    ├── App.svelte               cabeçalho, palco, faixa e janelas; atalho Esc
    ├── styles/                  CSS global do mockup, sem alteração (base + composition)
    ├── assets/                  fontes e a foto do slide de exemplo
    └── lib/
        ├── types.ts             Slide, Block, BlockType, Grade, LayoutKey, medições
        ├── deck/grade.ts        o layout como dado: grade, ordem de leitura, trocar/inserir/remover (puro)
        ├── deck/presets.ts      os 7 layouts prontos como grade; aplicar layout a um slide
        ├── deck/catalogo.ts     os tipos de bloco: nome, descrição e os defaults do bloco novo (puro)
        ├── deck/editar.ts       criar/duplicar/apagar bloco e slide, e o id livre (puro)
        ├── deck/ndjson.ts       o `deck.ndjson`: serializar, parsear, validar e abrir (estrito) (puro)
        ├── deck/projetos.ts     nome do projeto, caminhos e URLs da API (puro, usado pelo servidor e pelo navegador)
        ├── projetos/            cliente da API (`api.ts`) e o autosave (`autossave.svelte.ts`)
        ├── deck/mover.ts        mover bloco dentro do slide e entre slides (puro)
        ├── data/slides.ts       os três slides iniciais
        ├── data/layouts.ts      catálogo de layouts, categorias, objetivos e busca
        ├── state/editor.svelte.ts   estado do editor (`editor`): slides, ativo, troca de blocos
        ├── estrutura/           painel Estrutura (árvore slides → blocos, arrastar)
        ├── windows/             janelas flutuantes: geometria (puro), memória, adaptador e o shell
        └── components/
            ├── DeckSlide.svelte          o slide (palco, miniatura, prévia, apresentação)
            ├── SlideStage.svelte         palco + troca de posições dos blocos
            ├── Filmstrip.svelte          faixa de slides
            ├── SlideSettingsDialog.svelte    janela arrastável "Configurações do slide"
            ├── LayoutPicker.svelte       painel Composição (objetivos, biblioteca, prévia)
            ├── LayoutMeasurer.svelte     diagramas e compatibilidade, calculados da grade
            ├── GlobalSettingsDialog.svelte   nome, zoom e faixa de slides
            ├── PresentationDialog.svelte
            ├── EditorHeader.svelte
            └── Icon.svelte
```

## Decisões que valem saber

**O CSS é global e é o contrato visual.** As classes (`.deck-slide`, `.d-title`,
`[data-layout=…]`…) são as do mockup, e os componentes geram o mesmo DOM.

**Os slides são dados, não HTML.** Cada `Slide` tem uma lista de blocos
(`blocks: {id, type, data}[]`) e a **grade** dele (`grid`: colunas, linhas e
`grid-template-areas`). O layout é dado, e não regra de CSS: trocar blocos, arrastar
no painel Estrutura e aplicar um layout mudam a grade. Um bloco que não está na grade
fica oculto, mas é guardado. A grade com `rolagem` (layout "Uma coluna") tem as linhas
na altura do conteúdo, e o slide rola. Plano completo em
[`docs/PLANO-NDJSON-IA.md`](./docs/PLANO-NDJSON-IA.md); testes da grade:
`npm test -- scripts/grade.test.mjs`.

**O deck mora em `projetos/<nome>/deck.ndjson`, e salva sozinho.** O formato é o do
plano (§3): a 1ª linha é o cabeçalho e cada linha seguinte é um item (o slide, com a
grade dele, e os blocos que vêm depois). Quem lê e escreve é `src/lib/deck/ndjson.ts`
(**leitura estrita**: recusa o arquivo inteiro no primeiro problema). O
`vite/projetos.ts` é o plugin do Vite que serve a API (`GET`/`PUT` com revisão sha256 —
o segundo `PUT` com a mesma revisão de origem leva **409** — e as imagens do projeto) e
que avisa a página pelo evento `deck:mudou` quando o arquivo muda por fora. O autosave
(`src/lib/projetos/autossave.svelte.ts`) grava com atraso a cada mudança e, ao abrir a
página, carrega o que já está no disco; o nome da pasta é o slug do título. Só existe
no `npm run dev`: o build é estático.

**Para ver isso acontecendo (o teste de 30 segundos).** Com o editor aberto, edite
`projetos/<nome>/deck.ndjson` em qualquer editor e **salve**: a tela
acompanha em menos de um segundo, **sem recarregar**, e um aviso no canto inferior
direito diz que foi o arquivo. Vale para qualquer mudança: o texto de um bloco, os
nomes em `areas` (a posição na grade), `colunas`/`linhas` (a grade), o `t` do
cabeçalho (o título) e até apagar/duplicar uma linha de bloco. Se o arquivo **não
abrir**, a tela **fica como está** (nada de tela em branco) e o aviso explica o erro
com a linha. O caminho da pasta **não muda** quando você muda o título: uma vez aberto,
o projeto fica — senão a IA que edita o arquivo perderia o projeto.

**Compatibilidade de layout vem da grade.** O `LayoutMeasurer` calcula o diagrama e o
aviso "ficaria fora do slide" a partir da grade que o slide receberia, sem desenhar.

**Proporção da apresentação.** Em Configurações → Cor de destaque, o seletor "Proporção da apresentação" alterna entre **Preencher a tela** (padrão, usa a proporção da janela) e **Manter a proporção do slide** (letterbox/pillarbox com o fundo da apresentação ao redor); a escolha fica salva neste navegador.

**Nada de `z-index` numérico.** As camadas globais usam os tokens de
`src/styles/layers.css`, e o `npm run check` reprova número solto. Regras e escala em
[`docs/CAMADAS.md`](./docs/CAMADAS.md).

**Tamanho do conteúdo pela variável.** O slider muda só fontes e imagens dentro dos
blocos (`--deck-content-scale`); o `npm run check` reprova `font-size` de bloco que não
a use. Regras em [`docs/TAMANHO-DO-CONTEUDO.md`](./docs/TAMANHO-DO-CONTEUDO.md).

**Skeleton só por `data-skeleton`.** Qualquer elemento vira o próprio placeholder
(`use:skeleton`, `setSkeleton`, `withSkeleton`), e o `npm run check` reprova
implementação paralela. Regras em [`docs/SKELETON.md`](./docs/SKELETON.md).

**A janela volta onde estava.** Cada janela flutuante tem uma memória em
`src/lib/windows/`: a geometria (posição e tamanho) sobrevive ao F5 e à sessão
(`localStorage`), e quais janelas estavam abertas — com a aba ativa — sobrevive ao
F5 e morre com a aba (`sessionStorage`). `localStorage`/`sessionStorage` só podem
ser tocados pelo adaptador do módulo; o `npm run check` reprova o resto. Regras e
o passo a passo de uma janela nova em [`docs/JANELAS.md`](./docs/JANELAS.md).

Imagens e fontes ficam em `src/assets/`, **já compactadas**: fontes em WOFF2,
divididas em latim (sempre) e resto dos glifos (só baixa se a página usar, via
`unicode-range` em `src/styles/fonts.css`), e imagens em WebP. Os originais (OTF, JPEG)
ficam em `assets-originais/`, que não é servido. Para gerar de novo:

```bash
python3 -m venv .venv-assets && .venv-assets/bin/pip install fonttools brotli Pillow
.venv-assets/bin/python scripts/compactar-assets.py
```

A página não carrega nada de fora (sem CDN, Google Fonts ou imagem remota). As imagens da demo e a foto do deck de reserva são da NASA (domínio público); créditos em `examples/tour-nuwell/CREDITOS.md`.

## Figuras TikZ

O bloco `figura` com `tikz` usa dois motores. O **próprio** converte o TikZ num
modelo geométrico (`figuraModelo`, versão 1, cm), desenha com Three.js, aceita
3D com câmera real e pode ser editado no estúdio. O **TeX** (TikZJax) é a
reserva e mantém o visual original, sem edição geométrica. `tikzMotor` escolhe
`auto` (padrão, com fallback), `proprio` (sem fallback, mostra o erro) ou `tex`.

- **Prioridade de exibição:** `edicaoFigura` (editor de imagens) > `figuraModelo` > fonte `tikz`. Editar a fonte não apaga o modelo; só "Voltar ao TikZ" o remove.
- **Estúdio:** a primeira alteração cria o modelo no rascunho; Aplicar grava numa transação do deck, Cancelar descarta; histórico local de 40 passos. A câmera 3D persistida é a do estúdio; girar na apresentação é temporário.
- **Limites:** 500 elementos, 10.000 pontos, 2.000 pontos de código por rótulo, 50.000 caracteres de fonte, 4096 px por lado.
- **Chave global:** `nuwell-novo-frontend:tikz-proprio` em `localStorage`. `false` desliga só novas compilações `auto` (vão ao TeX); modelos salvos continuam visíveis. Código: `definirMotorProprioAtivo(true | false | null)`.
- **Exportação:** aguardar `prepararFigurasParaExportacao()`; `beforeprint` nativo é só melhor esforço.
- **Cobertura:** medida num corpus de 27 fontes (19 próprias, 5 TeX, 3 falhas nos dois), não é cobertura geral de TikZ. Relatório: [docs/validacoes-tikz](docs/validacoes-tikz/README.md). Contrato: [protocolo](docs/PROTOCOLO-DECK.md#persistência-de-figuras-tikz--modelo-v1).
- **Núcleo adaptado:** a fonte vendorizada está em `vendor/tikz-editor/`; refazer o pacote com `npm run build:tikz-core`.

## Mermaid

Diagramas Mermaid são renderizados **no navegador** (sem Kroki ou backend) e
moram no bloco `figura` pelo campo opcional `mermaid` com a fonte editável.
O módulo `mermaid` só é baixado quando um slide tem diagrama; a fonte entra por
cerca ` ```mermaid ` no Markdown/importadores, pelo estúdio da figura ou
por **Figura → Mermaid** no painel Estrutura.

- **Segurança:** `securityLevel: 'strict'`, `startOnLoad: false`, fila serial,
  timeout e SVG passado por allowlist pura + DOMPurify (sem `script`,
  `foreignObject`, `on*`, `javascript:`). Veja [docs/MERMAID-NAVEGADOR.md](docs/MERMAID-NAVEGADOR.md).
- **Tema:** claro/escuro acompanham os tokens do app; cache por hash da fonte ×
  tema; erro de sintaxe aparece no bloco sem derrubar o slide.
- **Prioridade:** `edicaoFigura` > `figuraModelo` > `tikz` > `mermaid`.
- **Exportação:** `prepararFigurasParaExportacao()` aguarda Mermaid e TikZ.

## Procedência do código portado

Veja [docs/PROCEDENCIA-CODIGO-PORTADO.md](docs/PROCEDENCIA-CODIGO-PORTADO.md).

### Bloco de título

O editor e o renderer do título ficam em `src/lib/blocos/titulo/`. O NDJSON v2 mantém texto simples para leitores antigos e oferece trechos rich e aparência de título opcionais. Ver [o contrato e os arquivos do bloco](src/lib/blocos/titulo/README.md). Rode `npm run test:titulo` para os testes específicos.
