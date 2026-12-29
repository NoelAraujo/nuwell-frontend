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
  import { idDeSlide } from '../deck/ndjson';
  import { proximoIdLivreDeSlide } from '../state/operacoesDeSlides';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { ACCEPT_CODIGO, LINGUAGENS_CODIGO } from '../blocos/codigo/codigoExtensoes';
  import {
    AVISO_LINHAS_CODIGO,
    contarLinhasCodigo,
    dividirCodigoPorMarcador,
    gerarSlidesCodigo,
    type ModoLoteCodigo,
    type RegrasLoteCodigo,
  } from '../blocos/codigo/loteCodigo';
  import {
    lerArquivosCodigoLote,
    ordenarItensLote,
    regrasPadraoLoteCodigo,
    tituloParaItemLote,
    type ItemDaFila,
    type OrdemFila,
  } from '../blocos/codigo/loteArquivos';
  import type { Slide } from '../types';
  import Icon from './Icon.svelte';
  import ImportarCodigoLoteRegras from './ImportarCodigoLoteRegras.svelte';
  import './importar-codigo-lote.css';

  type ModoJanela = 'editor' | 'dashboard';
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

  const pt = $derived(idioma.atual === 'pt-BR');
  const label = (textoPt: string, textoEn: string) => (pt ? textoPt : textoEn);

  let dialogEl = $state<HTMLDialogElement>();
  let entradaArquivo = $state<HTMLInputElement>();
  let entradaPasta = $state<HTMLInputElement>();
  let itens = $state<ItemDaFila[]>([]);
  let regras = $state<RegrasLoteCodigo>(regrasPadraoLoteCodigo());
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

  /** Lê a lista (arquivos soltos, `.zip` ou pasta via `webkitdirectory`) e preenche a fila. */
  async function adicionarArquivos(lista: FileList | readonly File[] | null): Promise<void> {
    const arquivos = Array.from(lista ?? []);
    if (!arquivos.length || lendo) return;
    lendo = true;
    erro = '';
    aviso = '';
    try {
      const existentes = new Set(itens.map((item) => item.nome));
      const { adicionados, ignorados, erro: erroLeitura } = await lerArquivosCodigoLote(arquivos, existentes, label);
      if (erroLeitura) erro = erroLeitura;
      for (const novo of adicionados) {
        itens.push({
          id: `codigo-${++proximoItem}`,
          nome: novo.nome,
          codigo: novo.codigo,
          linguagem: novo.linguagem,
          titulo: tituloParaItemLote(novo.nome, regras.tituloDoNome),
        });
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
    itens = ordenarItensLote(itens, ordem);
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
      titulo: tituloParaItemLote(item.nome, valor),
    }));
  }

  function definirModo(proximoModo: ModoLoteCodigo): void {
    regras.modo = proximoModo;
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
    regras = regrasPadraoLoteCodigo();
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

      <ImportarCodigoLoteRegras
        {modo}
        {tituloApresentacao}
        {tituloPadrao}
        {regras}
        {erro}
        ontitulo={(valor) => (tituloApresentacao = valor)}
        onmodo={definirModo}
        ontitulodonome={definirTituloDoNome}
      />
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
