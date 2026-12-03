# Importação no navegador (ADR-001, item 5.1)

O site oficial é estático: não existe `/api/importar/beamer` nem `/api/projetos*`.
Este documento descreve como a importação multi-formato passou a rodar no próprio
navegador, quais são os limites e o que ficou de fora.

## Como funciona

1. `DashboardDialogs.svelte` usa `ACCEPT_IMPORT_NAVEGADOR` quando
   `modoArmazenamento.ehNavegador` e aceita múltiplos arquivos (um `.tex` + imagens
   ao lado, ou um `.zip`, por exemplo).
2. `src/lib/importacao/clienteNavegador.ts` lê os `File` e entrega o trabalho ao
   Web Worker `workerImportacao.ts` (`new Worker(new URL(...), { type: 'module' })`).
   O Worker chama `nucleoImportacao.ts`, que reutiliza os conversores puros de
   `src/lib/importacao/` — os mesmos usados por `vite/importacao.ts` no serviço
   local. Nenhum dos módulos importa `node:*` nem `vite/*`.
3. A UI recebe progresso por fase (ler, descompactar, validar, converter, imagens)
   e o botão do rodapé vira **Cancelar importação**; cancelar faz `AbortController`
   abortar e o Worker ser terminado. Se o navegador não conseguir criar ou usar o
   Worker (CSP, `postMessage` recusado), o mesmo núcleo roda na thread principal
   com yields — o resultado é idêntico porque o código é o mesmo.
4. A seleção do arquivo principal, o despacho por formato e os diagnósticos seguem
   `vite/importacao.ts` (Beamer, Markdown, PPTX, ODP, Jupyter, Reveal HTML, Org,
   código avulso e imagens avulsas).
5. As imagens referenciadas por blocos `figura` são resolvidas no pacote (inclusive
   `\graphicspath` e referência sem extensão). Cada imagem vira:
   - um binário no IndexedDB (`bancoNavegador.gravarImagem`);
   - uma referência persistente `imagens/<hash>.<ext>` no deck gravado. Ao abrir,
     o editor resolve a imagem localmente. Projetos com 64 MB ou mais de imagens
     usam URLs temporárias dos blobs na aba para evitar cópias em Base64.
6. Os arquivos originais do pacote vão para o IndexedDB em `origem/`
   (`bancoNavegador.gravarOrigem`), que é o equivalente ao diretório `origem/` do
   modo servidor. A gravação no IndexedDB continua na thread principal.
7. `backupNavegador.gravarDeckImportadoNoCliente` grava o `deck.ndjson` na mesma
   transação lógica do workspace (`bancoNavegador`), cria ou substitui a
   apresentação, e o importador chama `adotar-apresentacao` para vinculá-la ao
   projeto/pasta de destino. A UI então abre o projeto.
8. Mídia de PPTX/ODP **nunca sobe**: ela é extraída do pacote no navegador e fica
   no IndexedDB. A exportação `.ndjson` embute as imagens para abrir em outra aba
   ou navegador.

O banco do navegador passou à versão 2 para acrescentar o store `origens`; os
stores `meta`, `decks` e `assets` continuam iguais.

## Limites e defesa contra ZIP bomb

Os limites de conversão espelham `vite/importacao.ts`:

- **240 MB** de pacote descompactado no total (`LIMITE_IMPORTACAO`);
- **240 MB** por arquivo individual (comprimido e descompactado);
- **500 arquivos** de entrada e **500 entradas** por arquivo (ZIP/PPTX/ODP);
- nomes de entrada são validados contra path traversal (absoluto, `..`, `.`,
  unidade `C:`, `__assets__/` reservado e duplicatas);
- ZIP inválido/corrompido vira `ErroZipSeguro` com mensagem clara, não uma
  exceção crua do `fflate`.

A descompactação (`src/lib/importacao/zipSeguro.ts`) conta o tamanho **real**
durante o inflate, em blocos de 4 KB, e aborta antes de acumular a próxima
entrada. O orçamento é compartilhado entre ZIPs aninhados:

- teto **total** e teto **por entrada** de 240 MB;
- razão de compressão real máxima de **500:1** por entrada (o cabeçalho pode
  mentir; a razão é conferida com o tamanho comprimido do diretório central);
- até **500 entradas**, contando todos os níveis;
- até **3 níveis** de ZIP aninhado. Um `.zip` dentro de outro é expandido com o
  prefixo do caminho e o mesmo orçamento; se estourar, a importação inteira é
  abortada.

PPTX e ODP passam pelo mesmo extrator antes da conversão; as entradas já
descompactadas são entregues aos conversores (`converterPptx`/`converterOdp`),
evitando um segundo `unzipSync` sem limite. O ZIP de pacote continua sendo
expandido no Worker; as mídias de PPTX/ODP nunca são gravadas fora do IndexedDB.

`ErroZipSeguro` expõe `codigo: 'zip-bomba' | 'zip-invalido'`; a UI mostra a
mensagem em pt-BR e a importação não deixa deck parcial.

## Formatos

Aceitos no navegador (o que tem conversor no frontend):

`.ndjson`, `.json` (backup), `.tex`, `.md`, `.markdown`, `.pptx`, `.odp`,
`.ipynb`, `.html`, `.htm`, `.org`, `.zip`, `.bib`, e as extensões de código/imagem
listadas em `EXTENSOES_IMPORTACAO_NAVEGADOR`.

Fora da lista porque **não há conversor** no frontend novo:

- `.csv`/`.tsv` (o backend legado gera `:::table`, o frontend não importa CSV);
- vídeo-arquivo (`.mp4`, `.webm`, `.mov`, …) e áudio;
- `.pdf` — o `ACCEPT_IMPORT` antigo anunciava PDF, mas `converterPorFormato` nunca
  teve branch para ele. A lista do servidor também foi corrigida para não anunciar
  PDF.

## Diagnósticos

Erros fatais (nenhum slide importável ou diagnóstico de nível `erro`) continuam
interrompendo a importação com a mesma mensagem do servidor. Avisos (imagem
ausente/ambígua, formato de imagem não suportado, perdas do conversor) são
devolvidos em `resultado.diagnosticos`; o dashboard agora mostra a contagem de
avisos no aviso de sucesso. O modo servidor não exibia esses avisos no dashboard —
a diferença é só de apresentação, não de conversão.

## Testes

- Unitários: `npm test -- scripts/importacao-navegador.test.mjs` usa as fixtures
  de `test-fixtures/corpus-importacao/` e `test-fixtures/beamer/composto-zips.zip`,
  com `criarBackendMemoria()` injetado (sem `fake-indexeddb`).
- Segurança: `npm test -- scripts/importacao-seguranca.test.mjs` gera ZIPs
  maliciosos no próprio teste (cabeçalho que declara 1 KB e descompacta 30 MB,
  razão acima de 500:1, ZIP aninhado e 501 entradas) e confere o erro tipado.
- Worker/UI: `npm test -- scripts/importacao-worker-browser.test.mjs` importa um
  PPTX sintético grande no Chrome, mede os intervalos de `requestAnimationFrame`
  (a UI não pode congelar) e cancela a importação no meio.
- Navegador: `npm test -- scripts/importacao-navegador-browser.test.mjs` compila o
  site estático em diretório temporário, sobe um servidor simples com COOP/COEP,
  importa Beamer + Markdown no Chrome (canal `chrome`) e verifica IndexedDB,
  abertura do projeto, ausência de erros de console e ausência de requisições a
  `/api/projetos*`.

## Pendências

- **Sem prévia/importacao.json**: o fluxo do navegador grava direto; não há etapa
  de prévia com avisos antes de confirmar. O dashboard atual também não usava a
  prévia do modo servidor.
- **LaTeX ao vivo / origem monitorada**: dependem de watcher e de escrita em disco
  do serviço local. No navegador, `origem/` é guardado no IndexedDB, mas não há
  edição ao vivo do `.tex`.
- **Backup `.json` não inclui assets/origem**: é uma limitação anterior do backup;
  as imagens visíveis continuam no deck como data URLs.
- **Paridade de conversão herda as perdas conhecidas** de PPTX/ODP (matemática
  OMML/StarMath, geometria, recorte) e de Markdown (`:::table`, `:::clock`,
  `:::video`, Mermaid). Nada disso foi alterado neste trabalho.
- **Yields só entre etapas no fallback sem Worker**: se o navegador bloquear o
  Worker, PPTX/ODP muito grandes ainda podem prender a thread principal durante o
  trecho síncrono do conversor. O caminho normal usa Worker.
- **Diagnósticos finos no dashboard**: só a contagem de avisos aparece; a lista
  completa fica disponível para quem chamar `importarNoNavegador`.
