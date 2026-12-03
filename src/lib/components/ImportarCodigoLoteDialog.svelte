<script lang="ts">
  /**
   * Inserção em lote de códigos-fonte como slides.
   *
   * A coluna esquerda é a fila (ordem, título, linguagem e tamanho); a direita
   * concentra as regras. A geração é uma única operação reversível: inserção no
   * editor (`aplicarOperacoes`) ou criação de apresentação no Dashboard
   * (`oncriar`).
   */
  import { tick } from 'svelte';
  import { strFromU8, unzipSync } from 'fflate';
  import { idDeSlide } from '../deck/ndjson';
  import { proximoIdLivreDeSlide } from '../state/operacoesDeSlides';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import {
    ACCEPT_CODIGO,
    LINGUAGENS_CODIGO,
    ehArquivoCodigo,
    linguagemPorExtensao,
  } from '../blocos/codigo/codigoExtensoes';
  import {
    AVISO_LINHAS_CODIGO,
    contarLinhasCodigo,
    dividirCodigoPorMarcador,
    gerarSlidesCodigo,
    tituloDoNomeDoArquivo,
    type ItemCodigoLote,
    type ModoLoteCodigo,
    type RegrasLoteCodigo,
  } from '../blocos/codigo/loteCodigo';
  import { CODE_THEMES } from '../blocos/codigo/temas';
  import type { Slide } from '../types';
  import Icon from './Icon.svelte';

  type ModoJanela = 'editor' | 'dashboard';
  type OrdemFila = 'natural' | 'alfabetica' | 'linguagem' | 'manual';
  type ItemDaFila = ItemCodigoLote & { id: string };
  type ResultadoCriacao = { ok: boolean; erro?: string };

  let {
    modo = 'editor',
    oncriar,
    onfechar,
  }: {
    /** `editor` insere depois do slide atual; `dashboard` cria uma apresentação. */
    modo?: ModoJanela;
    /** Criação no Dashboard; devolve `ok: false` com a mensagem para a janela. */
    oncriar?: (entrada: { titulo: string; slides: Slide[] }) => Promise<ResultadoCriacao> | ResultadoCriacao;
    /** Fechamento sem gerar slides (cancelar, Esc ou clique no fundo). */
    onfechar?: () => void;
  } = $props();

  const LIMITE_ARQUIVO_LOTE = 512 * 1024;
  const LIMITE_ZIP = 24 * 1024 * 1024;
  const LIMITE_ENTRADAS_ZIP = 500;
  const PASTAS_IGNORADAS = new Set([
    '.git',
    '.hg',
    '.svn',
    'node_modules',
    'dist',
    'build',
    'coverage',
    '__pycache__',
    '.venv',
    'venv',
    'target',
    '.next',
    '.nuxt',
    '.idea',
    '.vscode',
  ]);

  const pt = $derived(idioma.atual === 'pt-BR');
  const label = (textoPt: string, textoEn: string) => (pt ? textoPt : textoEn);

  let dialogEl = $state<HTMLDialogElement>();
  let entradaArquivo = $state<HTMLInputElement>();
  let entradaPasta = $state<HTMLInputElement>();
  let itens = $state<ItemDaFila[]>([]);
  let regras = $state<RegrasLoteCodigo>({
    modo: 'arquivo',
    tituloDoNome: true,
    mostrarLinguagem: true,
    executar: true,
    numeracao: false,
    quebraDeLinha: false,
    compactoAcimaDe20: true,
    tema: 'default',
  });
  const SINTAXE_PREVIA_TEMA: Readonly<Record<string, readonly [string, string, string, string]>> = {
    default: ['#2563eb', '#059669', '#d97706', '#64748b'],
    dark: ['#60a5fa', '#34d399', '#f59e0b', '#94a3b8'],
    nord: ['#88c0d0', '#a3be8c', '#ebcb8b', '#81a1c1'],
    dracula: ['#ff79c6', '#50fa7b', '#8be9fd', '#bd93f9'],
    solarized: ['#268bd2', '#859900', '#b58900', '#2aa198'],
  };

  let ordemAtiva = $state<OrdemFila>('natural');
  let tituloApresentacao = $state('');
  let arrastando = $state(false);
  let lendo = $state(false);
  let gerando = $state(false);
  let erro = $state('');
  let aviso = $state('');
  let proximoItem = 0;
  let returnFocus: HTMLElement | null = null;

  /** Contagem para o resumo do rodapé, sem montar os blocos do lote inteiro. */
  const quantidadeSlides = $derived.by(() => {
    if (!itens.length) return 0;
    if (regras.modo === 'duplo') return Math.ceil(itens.length / 2);
    if (regras.modo === 'marcador') {
      return itens.reduce((total, item) => total + Math.max(1, dividirCodigoPorMarcador(item.codigo).length), 0);
    }
    return itens.length;
  });

  const tituloPadrao = $derived(itens.length === 1 ? itens[0]!.titulo.trim() || 'Códigos-fonte' : 'Códigos-fonte');

  const tituloFinal = $derived(tituloApresentacao.trim() || tituloPadrao);
  const podeGerar = $derived(!lendo && !gerando && itens.length > 0 && quantidadeSlides > 0);

  const colatorNatural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const colatorAlfabetico = new Intl.Collator(undefined, { sensitivity: 'base' });

  function caminhoIgnorado(nome: string): boolean {
    const segmentos = nome.replace(/\\/g, '/').split('/').filter(Boolean);
    return segmentos.some((segmento) => segmento.startsWith('.') || PASTAS_IGNORADAS.has(segmento.toLowerCase()));
  }

  function nomeDoArquivo(arquivo: File): string {
    return arquivo.webkitRelativePath || arquivo.name;
  }

  function nomeBase(nome: string): string {
    return nome.split(/[\\/]/).pop() ?? nome;
  }

  function tituloDoItem(nome: string): string {
    return regras.tituloDoNome ? tituloDoNomeDoArquivo(nome) : nomeBase(nome);
  }

  function adicionarItem(nome: string, codigo: string): boolean {
    if (itens.some((item) => item.nome === nome)) return false;
    const linguagem = linguagemPorExtensao(nome) || 'plaintext';
    itens.push({ id: `codigo-${++proximoItem}`, nome, codigo, linguagem, titulo: tituloDoItem(nome) });
    return true;
  }

  async function lerArquivoTexto(arquivo: File): Promise<string | null> {
    if (arquivo.size === 0 || arquivo.size > LIMITE_ARQUIVO_LOTE) return null;
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    if (bytes.includes(0)) return null;
    const texto = new TextDecoder('utf-8')
      .decode(bytes)
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n');
    return texto.trim() ? texto : null;
  }

  async function extrairZip(arquivo: File, ignorados: string[]): Promise<number> {
    if (arquivo.size > LIMITE_ZIP) {
      ignorados.push(arquivo.name);
      return 0;
    }
    let entradas: Record<string, Uint8Array>;
    try {
      entradas = unzipSync(new Uint8Array(await arquivo.arrayBuffer()));
    } catch {
      erro = label(`Não foi possível abrir ${arquivo.name}.`, `Could not open ${arquivo.name}.`);
      return 0;
    }
    const nomes = Object.keys(entradas);
    if (nomes.length > LIMITE_ENTRADAS_ZIP) {
      erro = label(
        `O .zip ${arquivo.name} tem arquivos demais (limite: ${LIMITE_ENTRADAS_ZIP}).`,
        `${arquivo.name} has too many files (limit: ${LIMITE_ENTRADAS_ZIP}).`,
      );
      return 0;
    }
    let adicionados = 0;
    let total = 0;
    for (const nome of nomes) {
      if (nome.endsWith('/') || nome.startsWith('__MACOSX/') || caminhoIgnorado(nome)) continue;
      if (!ehArquivoCodigo(nome)) continue;
      const dados = entradas[nome]!;
      if (!dados.byteLength || dados.byteLength > LIMITE_ARQUIVO_LOTE || dados.includes(0)) continue;
      total += dados.byteLength;
      if (total > LIMITE_ZIP) break;
      const texto = strFromU8(dados)
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n');
      if (!texto.trim()) continue;
      if (adicionarItem(nome, texto)) adicionados++;
    }
    return adicionados;
  }

  /** Lê a lista (arquivos soltos, `.zip` ou pasta via `webkitdirectory`) e preenche a fila. */
  async function adicionarArquivos(lista: FileList | readonly File[] | null): Promise<void> {
    const arquivos = Array.from(lista ?? []);
    if (!arquivos.length || lendo) return;
    lendo = true;
    erro = '';
    aviso = '';
    const ignorados: string[] = [];
    try {
      for (const arquivo of arquivos) {
        const nome = nomeDoArquivo(arquivo);
        if (caminhoIgnorado(nome)) {
          ignorados.push(nome);
          continue;
        }
        if (/\.zip$/i.test(arquivo.name)) {
          await extrairZip(arquivo, ignorados);
          continue;
        }
        if (!ehArquivoCodigo(nome)) {
          ignorados.push(nome);
          continue;
        }
        const texto = await lerArquivoTexto(arquivo);
        if (!texto) {
          ignorados.push(nome);
          continue;
        }
        adicionarItem(nome, texto);
      }
      if (ordemAtiva !== 'manual') reordenar(ordemAtiva);
      if (ignorados.length) {
        const nomes = ignorados.slice(0, 4).join(', ');
        aviso = label(
          `${ignorados.length} arquivo(s) ignorado(s): ${nomes}${ignorados.length > 4 ? '…' : ''}`,
          `${ignorados.length} file(s) ignored: ${nomes}${ignorados.length > 4 ? '…' : ''}`,
        );
      }
    } catch (causa) {
      erro =
        causa instanceof Error
          ? causa.message
          : label('Não foi possível ler os arquivos.', 'Could not read the files.');
    } finally {
      lendo = false;
    }
  }

  function reordenar(ordem: Exclude<OrdemFila, 'manual'>): void {
    ordemAtiva = ordem;
    const comparar =
      ordem === 'natural'
        ? (a: ItemDaFila, b: ItemDaFila) => colatorNatural.compare(a.nome, b.nome)
        : ordem === 'alfabetica'
          ? (a: ItemDaFila, b: ItemDaFila) => colatorAlfabetico.compare(a.nome, b.nome)
          : (a: ItemDaFila, b: ItemDaFila) =>
              colatorAlfabetico.compare(a.linguagem, b.linguagem) || colatorNatural.compare(a.nome, b.nome);
    itens = [...itens].sort(comparar);
  }

  function moverItem(indice: number, deslocamento: -1 | 1): void {
    const destino = indice + deslocamento;
    if (destino < 0 || destino >= itens.length) return;
    const proximos = [...itens];
    const [movido] = proximos.splice(indice, 1);
    if (!movido) return;
    proximos.splice(destino, 0, movido);
    itens = proximos;
    ordemAtiva = 'manual';
    void tick().then(() => {
      dialogEl
        ?.querySelector<HTMLElement>(
          `[data-item-id="${movido.id}"] [data-acao="${deslocamento < 0 ? 'subir' : 'descer'}"]`,
        )
        ?.focus({ preventScroll: true });
    });
  }

  function removerItem(id: string): void {
    itens = itens.filter((item) => item.id !== id);
  }

  function definirTituloDoNome(valor: boolean): void {
    regras.tituloDoNome = valor;
    itens = itens.map((item) => ({
      ...item,
      titulo: valor ? tituloDoNomeDoArquivo(item.nome) : nomeBase(item.nome),
    }));
  }

  function definirModo(modo: ModoLoteCodigo): void {
    regras.modo = modo;
  }

  function abrirEscolhaDeArquivos(): void {
    if (!lendo) entradaArquivo?.click();
  }

  function aoArrastarSobre(evento: DragEvent): void {
    if (!evento.dataTransfer?.types.includes('Files')) return;
    evento.preventDefault();
    evento.dataTransfer.dropEffect = 'copy';
    arrastando = true;
  }

  function aoSoltar(evento: DragEvent): void {
    if (!evento.dataTransfer?.types.includes('Files')) return;
    evento.preventDefault();
    arrastando = false;
    void adicionarArquivos(evento.dataTransfer.files);
  }

  function fechar(gerouSlides = false): void {
    if (dialogEl?.open) dialogEl.close();
    erro = '';
    aviso = '';
    if (!gerouSlides) {
      onfechar?.();
      const alvo = returnFocus;
      returnFocus = null;
      if (alvo?.isConnected) alvo.focus({ preventScroll: true });
    }
  }

  function cancelar(evento: Event): void {
    evento.preventDefault();
    if (!gerando) fechar();
  }

  function clicarNoFundo(evento: MouseEvent): void {
    if (evento.target === dialogEl && !gerando) fechar();
  }

  function inserirNoEditor(slides: Slide[]): void {
    const base = editor.slide?.id;
    if (base === undefined) {
      erro = label('Não há um slide aberto para receber o lote.', 'There is no open slide to receive the batch.');
      return;
    }
    const existentes: Slide[] = [...editor.slides];
    const comIds: Slide[] = [];
    for (const slide of slides) {
      const id = proximoIdLivreDeSlide(existentes);
      if (id === null) {
        erro = label('A apresentação não comporta mais slides.', 'The presentation cannot hold more slides.');
        return;
      }
      const novo = { ...slide, id };
      existentes.push(novo);
      comIds.push(novo);
    }
    const operacoes = comIds.map((slide, indice) => ({
      op: 'insert-slide' as const,
      slide,
      depois: idDeSlide(indice === 0 ? base : comIds[indice - 1]!.id),
    }));
    const resultado = editor.aplicarOperacoes(operacoes);
    if (!resultado.ok) {
      erro = resultado.erro;
      return;
    }
    const primeiro = editor.slides.findIndex((slide) => slide.id === comIds[0]!.id);
    if (primeiro >= 0) editor.selectSlide(primeiro);
    editor.notificar(
      label(
        `${comIds.length} slide(s) inserido(s) a partir de código-fonte.`,
        `${comIds.length} slide(s) inserted from source code.`,
      ),
    );
    fechar(true);
  }

  async function gerar(): Promise<void> {
    if (!podeGerar) return;
    erro = '';
    const slides = gerarSlidesCodigo(itens, regras);
    if (!slides.length) {
      erro = label('Nenhum slide seria gerado com estas regras.', 'These rules would generate no slides.');
      return;
    }
    if (modo === 'editor') {
      inserirNoEditor(slides);
      return;
    }
    if (!oncriar) {
      erro = label('A criação da apresentação não está disponível.', 'Creating the presentation is unavailable.');
      return;
    }
    const titulo = tituloFinal.trim();
    if (!titulo) {
      erro = label('Informe o título da apresentação.', 'Enter the presentation title.');
      return;
    }
    gerando = true;
    try {
      const resultado = await oncriar({ titulo, slides });
      if (!resultado.ok) {
        erro = resultado.erro ?? label('Não foi possível criar a apresentação.', 'Could not create the presentation.');
        return;
      }
      fechar(true);
    } catch (causa) {
      erro =
        causa instanceof Error
          ? causa.message
          : label('Não foi possível criar a apresentação.', 'Could not create the presentation.');
    } finally {
      gerando = false;
    }
  }

  /** Abre a janela; os arquivos recebidos entram na fila já lidos. */
  export async function abrir(arquivos: File[] = []): Promise<void> {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    itens = [];
    erro = '';
    aviso = '';
    arrastando = false;
    lendo = false;
    gerando = false;
    tituloApresentacao = '';
    ordemAtiva = 'natural';
    proximoItem = 0;
    regras = {
      modo: 'arquivo',
      tituloDoNome: true,
      mostrarLinguagem: true,
      executar: true,
      numeracao: false,
      quebraDeLinha: false,
      compactoAcimaDe20: true,
      tema: 'default',
    };
    await tick();
    if (dialogEl && !dialogEl.open) dialogEl.showModal();
    await tick();
    if (arquivos.length) await adicionarArquivos(arquivos);
    dialogEl?.querySelector<HTMLElement>('[data-foco-inicial]')?.focus({ preventScroll: true });
  }
</script>

<dialog
  class="lote-dialog"
  bind:this={dialogEl}
  aria-labelledby="lote-titulo"
  oncancel={cancelar}
  onclick={clicarNoFundo}
>
  <div class="lote-shell">
    <header class="lote-head">
      <div class="lote-head-text">
        <h2 id="lote-titulo">
          {modo === 'dashboard'
            ? label('Nova apresentação a partir de códigos-fonte', 'New presentation from source code')
            : label('Inserir slides de código-fonte', 'Insert slides from source code')}
        </h2>
        <p>
          {label(
            'Monte a fila, ajuste títulos e linguagens e gere todos os slides de uma vez.',
            'Build the queue, adjust titles and languages, and generate every slide at once.',
          )}
        </p>
      </div>
      <button
        type="button"
        class="lote-close"
        aria-label={label('Fechar', 'Close')}
        disabled={gerando}
        onclick={() => fechar()}
      >
        <Icon name="close" />
      </button>
    </header>

    <div class="lote-body">
      <section class="lote-column lote-fila" aria-labelledby="lote-fila-titulo">
        <div class="lote-section-head">
          <h3 id="lote-fila-titulo">{label('Fila e ordem dos slides', 'Queue and slide order')}</h3>
          <span class="lote-count">
            {itens.length}
            {itens.length === 1 ? label('arquivo', 'file') : label('arquivos', 'files')}
          </span>
        </div>

        <input
          bind:this={entradaArquivo}
          type="file"
          multiple
          accept={`${ACCEPT_CODIGO},.zip`}
          hidden
          onchange={(evento) => {
            const alvo = evento.currentTarget;
            void adicionarArquivos(alvo.files).then(() => (alvo.value = ''));
          }}
        />
        <input
          bind:this={entradaPasta}
          type="file"
          webkitdirectory
          multiple
          hidden
          onchange={(evento) => {
            const alvo = evento.currentTarget;
            void adicionarArquivos(alvo.files).then(() => (alvo.value = ''));
          }}
        />

        <div
          class="lote-dropzone"
          class:dragging={arrastando}
          class:reading={lendo}
          class:compact={itens.length > 0}
          role="button"
          tabindex="0"
          data-foco-inicial
          aria-label={label('Soltar arquivos de código ou abrir o seletor', 'Drop code files or open the picker')}
          aria-busy={lendo}
          ondragover={aoArrastarSobre}
          ondragleave={() => (arrastando = false)}
          ondrop={aoSoltar}
          onclick={abrirEscolhaDeArquivos}
          onkeydown={(evento) => {
            if (evento.key === 'Enter' || evento.key === ' ') {
              evento.preventDefault();
              abrirEscolhaDeArquivos();
            }
          }}
        >
          <span class="lote-dropzone-icon" aria-hidden="true">
            <Icon name="code" />
          </span>
          <div class="lote-dropzone-text">
            <strong>
              {lendo
                ? label('Lendo arquivos…', 'Reading files…')
                : label('Arraste arquivos ou um .zip para cá', 'Drop files or a .zip here')}
            </strong>
            <small>
              {label(
                'Aceita .py, .js, .ts, .java, .go, .rs, .jl, .sql e outras linguagens de código',
                'Accepts .py, .js, .ts, .java, .go, .rs, .jl, .sql, and other source languages',
              )}
            </small>
          </div>
        </div>

        <div class="lote-toolbar">
          <div class="lote-source-actions">
            <button type="button" class="lote-ghost" disabled={lendo} onclick={abrirEscolhaDeArquivos}>
              <Icon name="plus" />{label('Escolher arquivos', 'Choose files')}
            </button>
            <button
              type="button"
              class="lote-ghost"
              disabled={lendo}
              onclick={() => {
                if (!lendo) entradaPasta?.click();
              }}
            >
              <Icon name="folder-open" />{label('Escolher pasta', 'Choose folder')}
            </button>
          </div>

          {#if itens.length > 0}
            <div class="lote-order-row">
              <span class="lote-order-label">{label('Ordenar', 'Sort')}</span>
              <div class="lote-segmented" role="group" aria-label={label('Ordenar a fila', 'Sort the queue')}>
                <button
                  type="button"
                  class="lote-order"
                  class:active={ordemAtiva === 'natural'}
                  aria-pressed={ordemAtiva === 'natural'}
                  onclick={() => reordenar('natural')}
                >
                  {label('Natural', 'Natural')}
                </button>
                <button
                  type="button"
                  class="lote-order"
                  class:active={ordemAtiva === 'alfabetica'}
                  aria-pressed={ordemAtiva === 'alfabetica'}
                  onclick={() => reordenar('alfabetica')}
                >
                  {label('Alfabética', 'Alphabetical')}
                </button>
                <button
                  type="button"
                  class="lote-order"
                  class:active={ordemAtiva === 'linguagem'}
                  aria-pressed={ordemAtiva === 'linguagem'}
                  onclick={() => reordenar('linguagem')}
                >
                  {label('Linguagem', 'Language')}
                </button>
              </div>
            </div>
          {/if}
        </div>

        {#if itens.length > 0}
          <ol class="lote-items" aria-label={label('Fila de slides', 'Slide queue')}>
            {#each itens as item, indice (item.id)}
              {@const linhas = contarLinhasCodigo(item.codigo)}
              <li class="lote-item" data-item-id={item.id}>
                <span class="lote-item-number" aria-hidden="true">#{indice + 1}</span>
                <select
                  class="lote-item-language"
                  value={item.linguagem}
                  aria-label={label(`Linguagem de ${item.nome}`, `Language of ${item.nome}`)}
                  onchange={(evento) => (item.linguagem = evento.currentTarget.value)}
                >
                  {#each LINGUAGENS_CODIGO as linguagem (linguagem.valor)}
                    <option value={linguagem.valor}>{linguagem.rotulo}</option>
                  {/each}
                </select>
                <span
                  class="lote-item-lines"
                  class:warn={linhas > AVISO_LINHAS_CODIGO}
                  title={linhas > AVISO_LINHAS_CODIGO
                    ? label(
                        `Mais de ${AVISO_LINHAS_CODIGO} linhas: considere o modo compacto`,
                        `Over ${AVISO_LINHAS_CODIGO} lines: consider compact mode`,
                      )
                    : undefined}
                >
                  {linhas}
                  {label('linhas', 'lines')}
                  {#if linhas > AVISO_LINHAS_CODIGO}<span class="lote-warn-dot" aria-hidden="true"></span>{/if}
                </span>
                <span class="lote-item-name" title={item.nome}>{item.nome}</span>
                <div class="lote-item-actions">
                  <button
                    type="button"
                    class="lote-icon"
                    data-acao="subir"
                    disabled={indice === 0}
                    aria-label={label(`Mover ${item.nome} para cima`, `Move ${item.nome} up`)}
                    title={label('Mover para cima', 'Move up')}
                    onclick={() => moverItem(indice, -1)}
                  >
                    <Icon name="arrow-up" />
                  </button>
                  <button
                    type="button"
                    class="lote-icon"
                    data-acao="descer"
                    disabled={indice === itens.length - 1}
                    aria-label={label(`Mover ${item.nome} para baixo`, `Move ${item.nome} down`)}
                    title={label('Mover para baixo', 'Move down')}
                    onclick={() => moverItem(indice, 1)}
                  >
                    <Icon name="arrow-down" />
                  </button>
                  <button
                    type="button"
                    class="lote-icon danger"
                    aria-label={label(`Remover ${item.nome}`, `Remove ${item.nome}`)}
                    title={label('Remover', 'Remove')}
                    onclick={() => removerItem(item.id)}
                  >
                    <Icon name="trash" />
                  </button>
                </div>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="lote-empty">
            {label(
              'Nenhum arquivo na fila. Escolha uma pasta ou arraste os códigos que devem virar slides.',
              'No files queued yet. Choose a folder or drag the source files that should become slides.',
            )}
          </p>
        {/if}

        {#if aviso}
          <p class="lote-note" role="status">{aviso}</p>
        {/if}
      </section>

      <section class="lote-column lote-regras" aria-labelledby="lote-regras-titulo">
        <div class="lote-section-head">
          <h3 id="lote-regras-titulo">{label('Regras do lote', 'Batch rules')}</h3>
        </div>

        {#if modo === 'dashboard'}
          <label class="lote-field">
            <span>{label('Título da apresentação', 'Presentation title')}</span>
            <input
              type="text"
              value={tituloApresentacao}
              placeholder={tituloPadrao}
              oninput={(evento) => (tituloApresentacao = evento.currentTarget.value)}
            />
          </label>
        {/if}

        <fieldset class="lote-fieldset">
          <legend>{label('Modo de geração', 'Generation mode')}</legend>
          <label class="lote-radio" class:active={regras.modo === 'arquivo'}>
            <input
              type="radio"
              name="lote-modo"
              value="arquivo"
              checked={regras.modo === 'arquivo'}
              onchange={() => definirModo('arquivo')}
            />
            <span class="lote-radio-text">
              <strong>{label('1 slide por arquivo', '1 slide per file')}</strong>
              <small>
                {label(
                  'Cada arquivo vira um slide com título e código',
                  'Each file becomes a slide with title and code',
                )}
              </small>
            </span>
          </label>
          <label class="lote-radio" class:active={regras.modo === 'marcador'}>
            <input
              type="radio"
              name="lote-modo"
              value="marcador"
              checked={regras.modo === 'marcador'}
              onchange={() => definirModo('marcador')}
            />
            <span class="lote-radio-text">
              <strong>{label('Dividir por marcador', 'Split by marker')}</strong>
              <small>
                <code># --- Título</code>, <code>// --- Título</code>, <code>-- --- Título</code>
              </small>
            </span>
          </label>
          <label class="lote-radio" class:active={regras.modo === 'duplo'}>
            <input
              type="radio"
              name="lote-modo"
              value="duplo"
              checked={regras.modo === 'duplo'}
              onchange={() => definirModo('duplo')}
            />
            <span class="lote-radio-text">
              <strong>{label('2 arquivos lado a lado por slide', '2 files side by side per slide')}</strong>
              <small>{label('Grade de duas colunas, um código em cada', 'Two-column grid, one code in each')}</small>
            </span>
          </label>
        </fieldset>

        <fieldset class="lote-fieldset">
          <legend>{label('Títulos', 'Titles')}</legend>
          <div class="lote-card-group">
            <div class="lote-toggle-row">
              <div class="lote-toggle-copy">
                <span class="lote-toggle-title">
                  {label('Gerar título a partir do nome do arquivo', 'Generate title from the file name')}
                </span>
                <small class="lote-toggle-hint">
                  {label(
                    'Ex.: slide-2-python.py → Python. Desligado, usa o nome exato do arquivo.',
                    'E.g. slide-2-python.py → Python. Off, the exact file name is used.',
                  )}
                </small>
              </div>
              <button
                type="button"
                class="settings-switch"
                role="switch"
                aria-checked={regras.tituloDoNome}
                aria-label={label('Gerar título a partir do nome do arquivo', 'Generate title from the file name')}
                onclick={() => definirTituloDoNome(!regras.tituloDoNome)}
              >
                <span></span>
              </button>
            </div>
            <div class="lote-toggle-row">
              <div class="lote-toggle-copy">
                <span class="lote-toggle-title">
                  {label('Mostrar linguagem como subtítulo', 'Show language as subtitle')}
                </span>
              </div>
              <button
                type="button"
                class="settings-switch"
                role="switch"
                aria-checked={regras.mostrarLinguagem}
                aria-label={label('Mostrar linguagem como subtítulo', 'Show language as subtitle')}
                onclick={() => (regras.mostrarLinguagem = !regras.mostrarLinguagem)}
              >
                <span></span>
              </button>
            </div>
          </div>
        </fieldset>

        <fieldset class="lote-fieldset">
          <legend>{label('Padrão dos blocos de código', 'Code block defaults')}</legend>
          <div class="lote-card-group">
            <div class="lote-toggle-row">
              <div class="lote-toggle-copy">
                <span class="lote-toggle-title">{label('Permitir execução', 'Allow execution')}</span>
              </div>
              <button
                type="button"
                class="settings-switch"
                role="switch"
                aria-checked={regras.executar}
                aria-label={label('Permitir execução', 'Allow execution')}
                onclick={() => (regras.executar = !regras.executar)}
              >
                <span></span>
              </button>
            </div>
            <div class="lote-toggle-row">
              <div class="lote-toggle-copy">
                <span class="lote-toggle-title">{label('Numeração de linhas', 'Line numbers')}</span>
              </div>
              <button
                type="button"
                class="settings-switch"
                role="switch"
                aria-checked={regras.numeracao}
                aria-label={label('Numeração de linhas', 'Line numbers')}
                onclick={() => (regras.numeracao = !regras.numeracao)}
              >
                <span></span>
              </button>
            </div>
            <div class="lote-toggle-row">
              <div class="lote-toggle-copy">
                <span class="lote-toggle-title">{label('Quebra de linha', 'Soft wrap')}</span>
              </div>
              <button
                type="button"
                class="settings-switch"
                role="switch"
                aria-checked={regras.quebraDeLinha}
                aria-label={label('Quebra de linha', 'Soft wrap')}
                onclick={() => (regras.quebraDeLinha = !regras.quebraDeLinha)}
              >
                <span></span>
              </button>
            </div>
            <div class="lote-toggle-row">
              <div class="lote-toggle-copy">
                <span class="lote-toggle-title">
                  {label('Modo compacto se > 20 linhas', 'Compact mode over 20 lines')}
                </span>
              </div>
              <button
                type="button"
                class="settings-switch"
                role="switch"
                aria-checked={regras.compactoAcimaDe20}
                aria-label={label('Modo compacto se > 20 linhas', 'Compact mode over 20 lines')}
                onclick={() => (regras.compactoAcimaDe20 = !regras.compactoAcimaDe20)}
              >
                <span></span>
              </button>
            </div>
            <div class="lote-theme-field">
              <span class="lote-toggle-title">{label('Tema', 'Theme')}</span>
              <div
                class="lote-theme-grid"
                role="radiogroup"
                aria-label={label('Tema dos blocos de código', 'Code block theme')}
              >
                {#each CODE_THEMES as tema (tema.id)}
                  {@const selecionado = regras.tema === tema.id}
                  {@const cores = SINTAXE_PREVIA_TEMA[tema.id] ?? SINTAXE_PREVIA_TEMA.default!}
                  <button
                    type="button"
                    class="lote-theme-card"
                    class:active={selecionado}
                    role="radio"
                    aria-checked={selecionado}
                    onclick={() => (regras.tema = tema.id)}
                  >
                    <span
                      class="lote-theme-preview"
                      style:background={tema.corFundo}
                      style:border-color={tema.borda === 'transparent' ? tema.corSecundaria : tema.borda}
                      aria-hidden="true"
                    >
                      <span class="lote-swatch-row">
                        <span style:width="28%" style:background={cores[0]}></span>
                        <span style:width="44%" style:background={tema.corTexto} style:opacity="0.72"></span>
                      </span>
                      <span class="lote-swatch-row is-indent">
                        <span style:width="22%" style:background={cores[2]}></span>
                        <span style:width="48%" style:background={cores[1]}></span>
                      </span>
                      <span class="lote-swatch-row is-indent">
                        <span style:width="36%" style:background={tema.corTexto} style:opacity="0.55"></span>
                        <span style:width="24%" style:background={cores[3]}></span>
                      </span>
                      <span class="lote-swatch-row">
                        <span style:width="18%" style:background={cores[0]}></span>
                        <span style:width="30%" style:background={tema.corSecundaria}></span>
                      </span>
                      {#if selecionado}
                        <span class="lote-theme-check">
                          <Icon name="check" strokeWidth={2.4} />
                        </span>
                      {/if}
                    </span>
                    <span class="lote-theme-name">{tema.nome}</span>
                  </button>
                {/each}
              </div>
            </div>
          </div>
        </fieldset>

        {#if erro}
          <p class="lote-error" role="alert">{erro}</p>
        {/if}
      </section>
    </div>

    <footer class="lote-foot">
      <p class="lote-summary" role="status">
        {#if quantidadeSlides > 0}
          {label(
            `Criará ${quantidadeSlides} ${quantidadeSlides === 1 ? 'slide' : 'slides'} a partir de ${itens.length} ${itens.length === 1 ? 'arquivo' : 'arquivos'}.`,
            `Will create ${quantidadeSlides} ${quantidadeSlides === 1 ? 'slide' : 'slides'} from ${itens.length} ${itens.length === 1 ? 'file' : 'files'}.`,
          )}
        {:else}
          {label('Nenhum slide será criado ainda.', 'No slides will be created yet.')}
        {/if}
      </p>
      <div class="lote-foot-actions">
        <button type="button" class="lote-btn" disabled={gerando} onclick={() => fechar()}>
          {label('Cancelar', 'Cancel')}
        </button>
        <button type="button" class="lote-btn primary" disabled={!podeGerar} onclick={() => void gerar()}>
          {gerando
            ? label('Criando…', 'Creating…')
            : modo === 'dashboard'
              ? label(
                  `Criar apresentação (${quantidadeSlides} ${quantidadeSlides === 1 ? 'slide' : 'slides'})`,
                  `Create presentation (${quantidadeSlides} ${quantidadeSlides === 1 ? 'slide' : 'slides'})`,
                )
              : label(
                  `Inserir ${quantidadeSlides} ${quantidadeSlides === 1 ? 'slide' : 'slides'}`,
                  `Insert ${quantidadeSlides} ${quantidadeSlides === 1 ? 'slide' : 'slides'}`,
                )}
        </button>
      </div>
    </footer>
  </div>
</dialog>

<style>
  .lote-dialog {
    width: min(1040px, calc(100vw - 32px));
    max-width: none;
    max-height: calc(100dvh - 32px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-window);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-dialog);
    overflow: hidden;
  }

  .lote-dialog::backdrop {
    background: rgba(var(--n-900-rgb), 0.42);
    backdrop-filter: blur(4px);
  }

  .lote-shell {
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 32px);
    min-height: 0;
  }

  .lote-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding: 20px 24px 16px;
    border-bottom: 1px solid var(--line-soft);
  }

  .lote-head-text h2 {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.25;
    color: var(--ink);
  }

  .lote-head-text p {
    margin: 4px 0 0;
    max-width: 62ch;
    font-size: 12.5px;
    line-height: 1.45;
    color: var(--muted);
  }

  .lote-close {
    display: grid;
    place-items: center;
    flex: none;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    transition:
      background-color 120ms ease,
      color 120ms ease;
  }

  .lote-close:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .lote-close:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .lote-body {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
    gap: 0;
    min-height: 0;
    overflow: hidden;
  }

  .lote-column {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
    min-height: 0;
    padding: 18px 24px 22px;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .lote-regras {
    gap: 16px;
    border-left: 1px solid var(--line-soft);
    background: var(--surface-sunken);
  }

  .lote-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .lote-section-head h3 {
    margin: 0;
    font-family: var(--font-ui);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .lote-count {
    padding: 2px 8px;
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    white-space: nowrap;
  }

  .lote-dropzone {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 16px;
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-lg);
    background: var(--surface-sunken);
    color: var(--ink);
    cursor: pointer;
    transition:
      border-color 120ms ease,
      background-color 120ms ease,
      padding 120ms ease;
  }

  .lote-dropzone.compact {
    padding: 11px 14px;
  }

  .lote-dropzone:hover,
  .lote-dropzone:focus-visible {
    border-color: var(--accent);
    background: var(--accent-soft);
    outline: none;
  }

  .lote-dropzone.dragging {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .lote-dropzone.reading {
    cursor: progress;
    opacity: 0.8;
  }

  .lote-dropzone-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 34px;
    height: 34px;
    border-radius: var(--radius-control);
    background: var(--panel);
    border: 1px solid var(--line-soft);
    color: var(--accent-ink);
  }

  .lote-dropzone-icon :global(svg) {
    width: 18px;
    height: 18px;
  }

  .lote-dropzone-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .lote-dropzone-text strong {
    font-size: 13px;
    font-weight: 600;
    color: var(--ink);
  }

  .lote-dropzone-text small {
    font-size: 11.5px;
    line-height: 1.4;
    color: var(--muted);
  }

  .lote-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
  }

  .lote-source-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .lote-ghost,
  .lote-order,
  .lote-icon,
  .lote-btn {
    font-family: var(--font-ui);
    cursor: pointer;
  }

  .lote-ghost {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--ink);
    font-size: 12px;
    font-weight: 500;
    transition:
      border-color 120ms ease,
      background-color 120ms ease;
  }

  .lote-ghost :global(svg) {
    width: 14px;
    height: 14px;
    color: var(--muted);
  }

  .lote-ghost:hover:not(:disabled) {
    border-color: var(--line-strong);
    background: var(--surface-hover);
  }

  .lote-ghost:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .lote-order-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .lote-order-label {
    font-size: 11.5px;
    font-weight: 500;
    color: var(--muted);
  }

  .lote-segmented {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-control);
    background: var(--surface-sunken);
  }

  .lote-order {
    padding: 4px 9px;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 500;
    line-height: 1.25;
    transition:
      background-color 120ms ease,
      color 120ms ease,
      border-color 120ms ease;
  }

  .lote-order:hover:not(.active) {
    color: var(--ink);
  }

  .lote-order.active {
    border-color: var(--line-soft);
    background: var(--panel);
    color: var(--ink);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(var(--n-900-rgb), 0.08);
  }

  .lote-items {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .lote-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 8px 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--panel);
    transition: border-color 120ms ease;
  }

  .lote-item:hover {
    border-color: var(--line-strong);
  }

  .lote-item:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent-soft);
  }

  .lote-item-number {
    display: grid;
    place-items: center;
    flex: none;
    min-width: 28px;
    height: 24px;
    padding: 0 5px;
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }

  .lote-item-language {
    flex: none;
    width: 112px;
    padding: 4px 7px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-sunken);
    color: var(--ink);
    font-family: var(--font-ui);
    font-size: 11.5px;
    font-weight: 500;
    cursor: pointer;
  }

  .lote-item-language:focus {
    border-color: var(--accent);
    outline: none;
  }

  .lote-item-lines {
    display: inline-flex;
    align-items: center;
    flex: none;
    gap: 5px;
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    white-space: nowrap;
  }

  .lote-item-lines.warn {
    color: var(--warning);
    font-weight: 600;
  }

  .lote-warn-dot {
    width: 6px;
    height: 6px;
    border-radius: var(--radius-pill);
    background: var(--warning);
  }

  .lote-item-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-mono);
    font-size: 11.5px;
    color: var(--ink);
  }

  .lote-item-actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 2px;
  }

  .lote-icon {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--muted);
    transition:
      background-color 120ms ease,
      border-color 120ms ease,
      color 120ms ease;
  }

  .lote-icon :global(svg) {
    width: 14px;
    height: 14px;
  }

  .lote-icon:hover:not(:disabled) {
    border-color: var(--line-soft);
    background: var(--surface-hover);
    color: var(--ink);
  }

  .lote-icon.danger:hover:not(:disabled) {
    border-color: var(--danger-line);
    background: var(--danger-soft);
    color: var(--danger);
  }

  .lote-icon:disabled {
    opacity: 0.28;
    cursor: default;
  }

  .lote-empty {
    margin: 0;
    padding: 20px 16px;
    border: 1px dashed var(--line);
    border-radius: var(--radius-lg);
    color: var(--muted);
    font-size: 12px;
    line-height: 1.5;
    text-align: center;
  }

  .lote-field,
  .lote-fieldset {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
  }

  .lote-field > span,
  .lote-fieldset > legend {
    padding: 0;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .lote-field input {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--ink);
    font-family: var(--font-ui);
    font-size: 12.5px;
    transition:
      border-color 120ms ease,
      box-shadow 120ms ease;
  }

  .lote-field input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent-soft);
    outline: none;
  }

  .lote-card-group {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--panel);
    overflow: hidden;
  }

  .lote-toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
  }

  .lote-toggle-row + .lote-toggle-row,
  .lote-toggle-row + .lote-theme-field {
    border-top: 1px solid var(--line-soft);
  }

  .lote-toggle-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .lote-toggle-title {
    font-size: 12.5px;
    font-weight: 500;
    line-height: 1.35;
    color: var(--ink);
  }

  .lote-toggle-hint {
    font-size: 11px;
    line-height: 1.4;
    color: var(--muted);
  }

  .lote-theme-field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px 12px;
    margin: 0;
  }

  .lote-theme-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .lote-theme-card {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 5px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
  }

  .lote-theme-preview {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
    height: 48px;
    padding: 7px 8px;
    border: 1.5px solid var(--line);
    border-radius: var(--radius-md);
    box-sizing: border-box;
    transition:
      border-color 120ms ease,
      box-shadow 120ms ease,
      transform 120ms ease;
  }

  .lote-theme-card:hover .lote-theme-preview {
    transform: translateY(-1px);
  }

  .lote-theme-card:focus-visible {
    outline: none;
  }

  .lote-theme-card:focus-visible .lote-theme-preview {
    box-shadow: 0 0 0 2px var(--accent-soft);
    border-color: var(--accent);
  }

  .lote-theme-card.active .lote-theme-preview {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent-soft);
  }

  .lote-swatch-row {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 3.5px;
  }

  .lote-swatch-row.is-indent {
    padding-left: 8px;
  }

  .lote-swatch-row span {
    display: block;
    height: 100%;
    border-radius: 2px;
  }

  .lote-theme-check {
    position: absolute;
    right: 5px;
    bottom: 5px;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--accent);
    color: var(--ink-inverse);
    box-shadow: 0 1px 3px rgba(var(--n-900-rgb), 0.28);
  }

  .lote-theme-check :global(svg) {
    width: 10px;
    height: 10px;
  }

  .lote-theme-name {
    font-size: 11px;
    font-weight: 500;
    line-height: 1.25;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .lote-theme-card.active .lote-theme-name {
    color: var(--ink);
    font-weight: 600;
  }

  .lote-radio {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--panel);
    cursor: pointer;
    transition:
      border-color 120ms ease,
      background-color 120ms ease;
  }

  .lote-radio:hover:not(.active) {
    border-color: var(--line-strong);
  }

  .lote-radio.active {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .lote-radio input {
    appearance: none;
    flex: none;
    width: 16px;
    height: 16px;
    margin: 2px 0 0;
    border: 1.5px solid var(--line-strong);
    border-radius: 50%;
    background: var(--panel);
    cursor: pointer;
    transition:
      border-color 120ms ease,
      border-width 120ms ease;
  }

  .lote-radio input:checked {
    border-width: 5px;
    border-color: var(--accent);
  }

  .lote-radio input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .lote-radio-text {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .lote-radio-text strong {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--ink);
  }

  .lote-radio-text small {
    font-size: 11px;
    line-height: 1.45;
    color: var(--muted);
  }

  .lote-radio-text code {
    padding: 1px 5px;
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
    border: 1px solid var(--line-soft);
    font-family: var(--font-mono);
    font-size: 10.5px;
    color: var(--ink);
  }

  .lote-note {
    margin: 0;
    font-size: 11px;
    line-height: 1.45;
    color: var(--muted);
  }

  .lote-error {
    margin: 0;
    padding: 8px 10px;
    border: 1px solid var(--danger-line);
    border-radius: var(--radius-control);
    background: var(--danger-soft);
    color: var(--danger);
    font-size: 12px;
    line-height: 1.45;
  }

  .lote-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 24px;
    border-top: 1px solid var(--line-soft);
    background: var(--panel);
  }

  .lote-summary {
    margin: 0;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }

  .lote-foot-actions {
    display: flex;
    flex: none;
    gap: 8px;
  }

  .lote-btn {
    padding: 8px 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--ink);
    font-size: 12.5px;
    font-weight: 600;
    transition:
      background-color 120ms ease,
      border-color 120ms ease;
  }

  .lote-btn:hover:not(:disabled) {
    border-color: var(--line-strong);
    background: var(--surface-hover);
  }

  .lote-btn.primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--ink-inverse);
  }

  .lote-btn.primary:hover:not(:disabled) {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
  }

  .lote-btn:disabled {
    opacity: 0.55;
    cursor: default;
  }

  @media (max-width: 840px) {
    .lote-body {
      grid-template-columns: 1fr;
      overflow-y: auto;
    }

    .lote-column {
      overflow: visible;
    }

    .lote-regras {
      border-left: 0;
      border-top: 1px solid var(--line-soft);
    }

    .lote-foot {
      flex-direction: column;
      align-items: stretch;
    }

    .lote-foot-actions {
      justify-content: flex-end;
    }
  }
</style>
