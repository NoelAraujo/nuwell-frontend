<script lang="ts">
  import { etapasDaFigura, mostrarEtapa } from '../tikz/etapas';
  import { verticesTematicosTikz } from '../blocos/grafos/tikz';
  import { tick, untrack } from 'svelte';
  import { skeleton as skeletonAction } from '../actions/skeleton';
  import { whenVisible } from '../actions/lazy';
  import { compileTikz, getCachedPreparedTikz } from '../tikz/compiler';
  import { prepareTikzSource } from '../tikz/source';
  import { compilarFiguraTikz } from '../tikz/coordenador';
  import { resolverPrioridadeFigura } from '../tikz/proprio/prioridade';
  import type { ResolucaoFiguraTikz } from '../tikz/proprio/prioridade';
  import type { Figura, TikzMotor } from '../tikz/proprio/modelo';
  import type { IdentidadeFigura } from '../tikz/proprio/identidade';
  import type { ImagemFiguraTikz } from '../tikz/proprio/imagem';
  import { motorProprioAtivo, assinarConfiguracaoTikz } from '../tikz/configuracao';
  import { contentScale } from '../zoom/contentScale.svelte';
  import { calculateTikzZoomSize, readTikzBaseSize } from '../tikz/zoom';
  import { DEFAULT_SLIDE_WIDTH_PX } from '../deck/mediaZoom';
  import { registrarPreparacaoFigura, exportacaoEmAndamento } from '../tikz/exportacao';
  import { registrarFigura } from '../block-studio/figura/registro';

  interface Props {
    source?: string;
    modelo?: Figura;
    motor?: TikzMotor;
    /** Clique atual das `\etapa{n}` do código; ausente mostra a figura completa. */
    etapa?: number;
    atributosDaEtapa?: (etapa: number) => Record<string, string | number | boolean | undefined>;
    libraries?: string[];
    opcoesLatex?: string;
    interactive?: boolean;
    onsourcechange?: (source: string) => void;
    editable?: boolean;
    label?: string;
    compact?: boolean;
    allowGrow?: boolean;
    skeleton?: boolean;
  }

  let {
    source = '',
    modelo,
    motor: motorPedido,
    libraries,
    opcoesLatex,
    etapa,
    atributosDaEtapa,
    interactive = false,
    onsourcechange,
    editable = true,
    label = 'Figura TikZ',
    compact = false,
    allowGrow = false,
    skeleton = true,
  }: Props = $props();
  // Só o TeX marca as etapas no SVG.
  const motor = $derived(etapasDaFigura(source) ? 'tex' : motorPedido);

  const initialCached = untrack(() => {
    if (modelo !== undefined) return '';
    try {
      const resolved = resolverPrioridadeFigura({
        tikz: source,
        ...(motor === undefined ? {} : { tikzMotor: motor }),
        ...(libraries === undefined ? {} : { tikzBibliotecas: libraries }),
        ...(opcoesLatex === undefined ? {} : { opcoesLatex }),
      });
      if (resolved.tipo !== 'tikz' || !podeUsarCacheTex(resolved)) return '';
      return (
        getCachedPreparedTikz(
          prepareTikzSource(resolved.tikz, { libraries: resolved.bibliotecas, opcoesLatex: resolved.opcoesLatex }),
        ) ?? ''
      );
    } catch {
      return '';
    }
  });
  let draft = $state(untrack(() => source));
  let svg = $state(initialCached ?? '');
  let error = $state('');
  let status = $state<'compiling' | 'ready' | 'error'>(initialCached ? 'ready' : 'compiling');
  let editorOpen = $state(false);
  let compileVersion = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let typingDebounce = false;
  let sourceId = `tikz-source-${Math.random().toString(36).slice(2)}`;
  let previewElement = $state<HTMLDivElement>();
  let baseSize = $state<{ width: number; height: number } | null>(null);
  let propriaFigura = $state<Figura | null>(null);
  let imagemPropria = $state<ImagemFiguraTikz | null>(null);
  let identidadePropria = $state<IdentidadeFigura | null>(null);
  let FiguraPropriaComponente = $state<typeof import('./FiguraTikzPropria.svelte').default>();
  let configRevision = $state(0);
  let retryRevision = $state(0);
  let sourcePrepared: import('../tikz/source').PreparedTikzSource | undefined;
  let identidadeFingerprint = '';
  let renderProprioAtual: AbortController | undefined;
  let renderProprioVersao = 0;
  let assinaturaFiguraImagem = '';

  const COMPILE_FAILURE_MESSAGE = 'Não foi possível gerar a figura.';
  const TYPING_DEBOUNCE_MS = 350;
  const VISIBILITY_MARGIN = '240px';

  type ResolucaoTikz = Extract<ResolucaoFiguraTikz, { tipo: 'tikz' }>;

  /** O cache guarda o SVG do TeX, então só vale quando a fonte vai para o TeX. */
  function podeUsarCacheTex(resolvido: ResolucaoTikz): boolean {
    return resolvido.motor === 'tex' || (resolvido.motor === 'auto' && !motorProprioAtivo());
  }

  const resolve = () =>
    resolverPrioridadeFigura({
      ...(modelo === undefined ? {} : { figuraModelo: modelo }),
      tikz: draft,
      ...(motor === undefined ? {} : { tikzMotor: motor }),
      ...(libraries === undefined ? {} : { tikzBibliotecas: libraries }),
      ...(opcoesLatex === undefined ? {} : { opcoesLatex }),
    });

  /**
   * Fator do tamanho natural da figura até a tela: o zoom do conteúdo × a largura
   * do slide sobre a de referência (900 px), como nas imagens (`scaleMediaSizeToSlide`).
   * Sem o segundo fator a figura tinha os mesmos pixels num slide de 900 e num de
   * 2560: em tela grande nem o zoom máximo a fazia ocupar o slide. A identidade
   * (letra e traço, já em `cqw`) é dividida pelo mesmo fator para não crescer duas vezes.
   */
  function escalaNoSlide(elemento: HTMLElement): number {
    return zoomDoConteudo(elemento) * fatorDoSlide(elemento);
  }
  function zoomDoConteudo(elemento: HTMLElement): number {
    return Number.parseFloat(getComputedStyle(elemento).getPropertyValue('--deck-content-scale')) || 1;
  }
  function fatorDoSlide(elemento: HTMLElement): number {
    return (
      (elemento.closest<HTMLElement>('.deck-slide')?.clientWidth || DEFAULT_SLIDE_WIDTH_PX) / DEFAULT_SLIDE_WIDTH_PX
    );
  }

  /** A letra e o traço medidos já vêm em `cqw`; dividir pela escala evita crescer duas vezes. */
  function identidadeEscalada(base: IdentidadeFigura, escala: number): IdentidadeFigura {
    return {
      ...base,
      tamanhoTextoPx: base.tamanhoTextoPx / escala,
      pesosTraco: base.pesosTraco.map((peso) => peso / escala) as [number, number, number, number],
      tamanhosPonto: base.tamanhosPonto.map((ponto) => ponto / escala) as [number, number, number, number],
    };
  }

  function atualizarIdentidade(): void {
    if (!previewElement) return;
    import('../tikz/proprio/identidade').then(({ identidadeFiguraDoContainer }) => {
      if (!previewElement) return;
      const base = identidadeFiguraDoContainer(previewElement);
      const identidade = identidadeEscalada(base, escalaNoSlide(previewElement));
      const fingerprint = JSON.stringify(identidade);
      if (fingerprint === identidadeFingerprint) return;
      identidadeFingerprint = fingerprint;
      identidadePropria = identidade;
      if (propriaFigura && imagemPropria && status === 'ready') {
        void registrarPreparacaoFigura(iniciarProprio(propriaFigura, compileVersion, new AbortController().signal));
      }
    });
  }

  function atualizarImagem(imagem: ImagemFiguraTikz): void {
    imagemPropria = imagem;
    baseSize = { width: imagem.largura, height: imagem.altura };
  }

  async function iniciarProprio(figura: Figura, version: number, signal: AbortSignal): Promise<void> {
    renderProprioAtual?.abort();
    const localController = new AbortController();
    renderProprioAtual = localController;
    const generation = ++renderProprioVersao;
    const abortRender = () => localController.abort();
    signal.addEventListener('abort', abortRender, { once: true });
    if (signal.aborted) abortRender();
    const renderSignal = localController.signal;
    const generationAtual = () =>
      !renderSignal.aborted && generation === renderProprioVersao && version === compileVersion;
    const assinaturaFiguraAtual = JSON.stringify(figura);
    const cameraPreservada =
      interactive && figura.dimensao === 3 && assinaturaFiguraAtual === assinaturaFiguraImagem
        ? imagemPropria?.camera
        : undefined;
    FiguraPropriaComponente = (await import('./FiguraTikzPropria.svelte')).default;
    if (!generationAtual()) {
      signal.removeEventListener('abort', abortRender);
      return;
    }
    if (!previewElement) await tick();
    if (!generationAtual() || !previewElement) {
      signal.removeEventListener('abort', abortRender);
      return;
    }
    const { identidadeFiguraDoContainer } = await import('../tikz/proprio/identidade');
    if (!generationAtual()) {
      signal.removeEventListener('abort', abortRender);
      return;
    }
    const { renderizarImagemFigura } = await import('../tikz/proprio/imagem');
    if (!generationAtual()) {
      signal.removeEventListener('abort', abortRender);
      return;
    }
    const { criarRecuperacaoDesenho } = await import('../tikz/proprio/recuperacao');
    if (!generationAtual()) {
      signal.removeEventListener('abort', abortRender);
      return;
    }
    const identidade = identidadeEscalada(identidadeFiguraDoContainer(previewElement), escalaNoSlide(previewElement));
    identidadeFingerprint = JSON.stringify(identidade);
    identidadePropria = identidade;
    const recuperar = criarRecuperacaoDesenho<ImagemFiguraTikz>({
      renderizar: (f, options) =>
        renderizarImagemFigura(f, identidade, {
          ...options,
          aparar: true,
          ...(cameraPreservada ? { camera: cameraPreservada } : {}),
        }),
      tex: async (prepared) => {
        const { compilePreparedTikz } = await import('../tikz/compiler');
        return compilePreparedTikz(prepared);
      },
    });
    try {
      const resultado = await recuperar({
        figura,
        fonte: sourcePrepared,
        motor: motor ?? 'auto',
        modeloEditado: modelo !== undefined,
        ultimaImagem: imagemPropria ?? undefined,
        signal: renderSignal,
      });
      if (!generationAtual()) return;
      if (resultado.tipo === 'imagem') {
        if (!propriaFigura || assinaturaFiguraAtual !== assinaturaFiguraImagem) propriaFigura = figura;
        atualizarImagem(resultado.imagem);
        assinaturaFiguraImagem = assinaturaFiguraAtual;
        svg = '';
        error = '';
        status = 'ready';
        registrarFigura('prévia: modelo TikZ renderizado', {
          dimensao: figura.dimensao,
          elementos: figura.elementos.length,
        });
      } else if (resultado.tipo === 'tex') {
        propriaFigura = null;
        imagemPropria = null;
        assinaturaFiguraImagem = '';
        svg = resultado.svg;
        baseSize = null;
        error = '';
        status = 'ready';
        registrarFigura('prévia: recuperação via TeX', { motor: motor ?? 'auto', motivo: resultado.motivo.codigo });
      } else {
        if (!imagemPropria) propriaFigura = figura;
        if (resultado.ultimaImagem) atualizarImagem(resultado.ultimaImagem);
        error = resultado.motivo.mensagem;
        status = 'error';
        registrarFigura('prévia: falha de desenho TikZ', {
          motor: motor ?? 'auto',
          motivo: resultado.motivo.codigo,
          recurso: resultado.motivo.recurso,
        });
      }
    } catch (cause) {
      if (!generationAtual()) return;
      if (!imagemPropria) propriaFigura = figura;
      error = cause instanceof Error ? cause.message : COMPILE_FAILURE_MESSAGE;
      status = 'error';
      registrarFigura('prévia: falha ao preparar figura TikZ', { motor: motor ?? 'auto', erro: error });
    } finally {
      signal.removeEventListener('abort', abortRender);
      if (renderProprioAtual === localController) renderProprioAtual = undefined;
    }
  }

  $effect(() => () => {
    renderProprioAtual?.abort();
  });

  function showCompiled(markup: string): void {
    svg = markup;
    propriaFigura = null;
    baseSize = null;
    error = '';
    status = 'ready';
  }

  function showFailure(cause: unknown): void {
    svg = '';
    error = cause instanceof Error ? cause.message : COMPILE_FAILURE_MESSAGE;
    status = 'error';
  }

  $effect(() => {
    const incoming = source;
    if (incoming !== untrack(() => draft)) {
      typingDebounce = false;
      draft = incoming;
    }
  });

  $effect(() => {
    const value = draft;
    const isCompact = compact;
    const preview = previewElement;
    const selected = resolve();
    void configRevision;
    void retryRevision;
    const version = ++compileVersion;
    clearTimeout(debounceTimer);
    error = '';

    let fonteParaCache: import('../tikz/source').PreparedTikzSource | null = null;
    if (selected.tipo === 'tikz') {
      try {
        fonteParaCache = prepareTikzSource(selected.tikz, {
          libraries: selected.bibliotecas,
          opcoesLatex: selected.opcoesLatex,
        });
      } catch (cause) {
        showFailure(cause);
        return;
      }
    }
    const cachePermitido = selected.tipo === 'tikz' && podeUsarCacheTex(selected);
    const cached = cachePermitido && fonteParaCache ? getCachedPreparedTikz(fonteParaCache) : null;
    if (cached) {
      showCompiled(cached);
      typingDebounce = false;
      return;
    }

    status = 'compiling';
    const controller = new AbortController();
    const delayMs = typingDebounce && !(preparandoExportacao || exportacaoEmAndamento()) ? TYPING_DEBOUNCE_MS : 0;
    typingDebounce = false;

    const runCompilation = async () => {
      try {
        if (isCompact && preview && !(preparandoExportacao || exportacaoEmAndamento())) {
          const abortado = new Promise<void>((resolve) => {
            controller.signal.addEventListener('abort', () => resolve(), { once: true });
          });
          await Promise.race([whenVisible(preview, VISIBILITY_MARGIN, controller.signal), abortado]);
        }
        if (controller.signal.aborted || version !== compileVersion) return;
        if (selected.tipo === 'modelo') {
          await iniciarProprio(selected.figura, version, controller.signal);
          return;
        }
        if (selected.tipo === 'erro-modelo' || selected.tipo === 'erro-motor' || selected.tipo === 'erro-fonte') {
          propriaFigura = modelo ?? null;
          showFailure(new Error(selected.mensagem));
          return;
        }
        if (selected.tipo === 'tikz') {
          sourcePrepared = prepareTikzSource(selected.tikz, {
            libraries: selected.bibliotecas,
            opcoesLatex: selected.opcoesLatex,
          });
          const effectiveMotor = selected.motor === 'auto' && !motorProprioAtivo() ? 'tex' : selected.motor;
          const resultado = await compilarFiguraTikz(selected.tikz, {
            motor: effectiveMotor,
            libraries: selected.bibliotecas,
            opcoesLatex: selected.opcoesLatex,
            signal: controller.signal,
          });
          if (controller.signal.aborted || version !== compileVersion) return;
          sourcePrepared = resultado.fonte;
          if (resultado.motor === 'tex') {
            propriaFigura = null;
            imagemPropria = null;
            showCompiled(resultado.svg);
            registrarFigura('prévia: TikZ compilado via TeX', {
              motor: resultado.motor,
              motivo: resultado.motivo.codigo,
            });
            return;
          }
          registrarFigura('prévia: TikZ compilado no motor próprio', { motor: resultado.motor, motivo: 'disponível' });
          await iniciarProprio(resultado.figura, version, controller.signal);
          return;
        }
        if (selected.tipo === 'imagem') {
          const markup = await compileTikz(value);
          if (!controller.signal.aborted && version === compileVersion) showCompiled(markup);
          return;
        }
        propriaFigura = null;
        if (controller.signal.aborted || version !== compileVersion) return;
      } catch (cause: unknown) {
        if (controller.signal.aborted || version !== compileVersion) return;
        registrarFigura('prévia: erro de compilação TikZ', {
          motor: selected.tipo === 'tikz' ? selected.motor : 'modelo',
          erro: cause instanceof Error ? cause.message : String(cause),
        });
        showFailure(cause);
      } finally {
        if (!exportacaoEmAndamento()) preparandoExportacao = false;
      }
    };

    if (delayMs > 0) {
      debounceTimer = setTimeout(() => {
        void registrarPreparacaoFigura(runCompilation());
      }, delayMs);
    } else {
      // Async code reads current image/camera state before its first await. Keep
      // those transient reads out of this effect's dependency set; inputs above
      // are the intentional compile dependencies.
      untrack(() => {
        void registrarPreparacaoFigura(runCompilation());
      });
    }

    return () => {
      controller.abort();
      clearTimeout(debounceTimer);
    };
  });

  let preparandoExportacao = exportacaoEmAndamento();
  $effect(() => {
    const iniciarExportacao = () => {
      const ativo = exportacaoEmAndamento();
      if (ativo && !preparandoExportacao) {
        preparandoExportacao = true;
        configRevision += 1;
      }
    };
    const finalizarExportacao = () => {
      preparandoExportacao = exportacaoEmAndamento();
    };
    document.addEventListener('nuwell:preparar-figuras', iniciarExportacao);
    document.addEventListener('nuwell:finalizar-exportacao', finalizarExportacao);
    document.addEventListener('nuwell:figuras-preparadas', finalizarExportacao);
    return () => {
      document.removeEventListener('nuwell:preparar-figuras', iniciarExportacao);
      document.removeEventListener('nuwell:finalizar-exportacao', finalizarExportacao);
      document.removeEventListener('nuwell:figuras-preparadas', finalizarExportacao);
    };
  });

  $effect(() => {
    const stop = assinarConfiguracaoTikz(() => {
      configRevision += 1;
    });
    return stop;
  });

  $effect(() => {
    const preview = previewElement;
    if (!preview) return;
    atualizarIdentidade();
    const observer = new MutationObserver(atualizarIdentidade);
    observer.observe(preview, { attributes: true, attributeFilter: ['class', 'style'] });
    if (preview.parentElement)
      observer.observe(preview.parentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style', 'data-theme', 'data-accent'],
    });
    const stage = preview.closest('.deck-slide, .slide-stage, .slide-surface');
    if (stage && stage !== preview.parentElement)
      observer.observe(stage, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-accent'] });
    const resizeObserver = new ResizeObserver(atualizarIdentidade);
    resizeObserver.observe(preview);
    if (preview.parentElement) resizeObserver.observe(preview.parentElement);
    return () => {
      observer.disconnect();
      resizeObserver.disconnect();
    };
  });

  function updateSource(value: string): void {
    typingDebounce = true;
    draft = value;
    onsourcechange?.(value);
  }

  async function compileNow(): Promise<void> {
    if (propriaFigura) {
      const { reiniciarRenderizadorTikz, estadoRenderizadorTikz } = await import('../tikz/proprio/renderizador');
      if (estadoRenderizadorTikz().perdido) reiniciarRenderizadorTikz();
    }
    retryRevision += 1;
  }

  $effect(() => {
    void contentScale.value;
    const currentSvg = svg;
    const currentStatus = status;
    const grows = allowGrow;
    const compactMode = compact;
    const preview = previewElement;
    const ownImage = imagemPropria;
    if (!preview || !compactMode || currentStatus !== 'ready' || (!currentSvg && !ownImage)) return;
    let active = true;
    const resize = () => {
      const graphic = ownImage ? null : preview.querySelector<SVGSVGElement>('svg');
      const imageFrame = preview.querySelector<HTMLElement>('.tikz-figure__own-image');
      const image = preview.querySelector<HTMLImageElement>('img');
      if (graphic) baseSize ??= readTikzBaseSize(graphic);
      else if (ownImage) baseSize ??= { width: ownImage.largura, height: ownImage.altura };
      if (!baseSize) return;
      const frame = preview.parentElement;
      const availableWidth = frame?.clientWidth || preview.clientWidth || null;
      const availableHeight = grows ? null : frame?.clientHeight || preview.clientHeight || null;
      // O fator do slide entra na base (o zoom tem piso de 50%; a miniatura não).
      const fator = fatorDoSlide(preview);
      const dimensions = calculateTikzZoomSize(
        { width: baseSize.width * fator, height: baseSize.height * fator },
        zoomDoConteudo(preview),
        availableWidth,
        availableHeight,
        grows,
      );
      if (!dimensions) return;
      const width = `${dimensions.width}px`;
      const height = `${dimensions.height}px`;
      const sizedElement = graphic ?? imageFrame ?? image;
      if (!sizedElement) return;
      if (sizedElement.style.width !== width) sizedElement.style.width = width;
      if (sizedElement.style.height !== height) sizedElement.style.height = height;
      sizedElement.style.maxWidth = 'none';
      sizedElement.style.maxHeight = 'none';
    };
    void tick().then(() => {
      if (active) resize();
    });
    const observer = new ResizeObserver(() => {
      if (active) resize();
    });
    observer.observe(preview);
    if (preview.parentElement) observer.observe(preview.parentElement);
    return () => {
      active = false;
      observer.disconnect();
    };
  });

  let svgComEtapa = '';
  $effect(() => {
    const [alvo, atual, figura] = [previewElement, etapa, svg];
    if (!alvo || !figura || !figura.includes('data-etapa')) return;
    const atributos = atributosDaEtapa;
    void tick().then(() => {
      // No HTML exportado (capturado no passo 0) quem revela é o player, pelos atributos de fragmento.
      const exporta = Boolean(atributos && alvo.closest('.html-export-offscreen'));
      // Só anima a troca de etapa; figura recém-desenhada já nasce no estado certo.
      mostrarEtapa(
        alvo,
        exporta ? undefined : atual,
        !exporta && svgComEtapa === figura && atual !== undefined ? 450 : 0,
      );
      svgComEtapa = figura;
      if (!exporta || !atributos) return;
      for (const no of alvo.querySelectorAll<SVGGElement>('g[data-etapa]')) {
        if (no.style.opacity === '0') continue;
        no.removeAttribute('style');
        no.removeAttribute('aria-hidden');
        for (const [nome, valor] of Object.entries(atributos(Number.parseInt(no.dataset.etapa!, 10))))
          if (valor !== undefined) no.setAttribute(nome, String(valor));
      }
    });
  });

  const showSkeleton = $derived(skeleton && status === 'compiling' && !svg && !imagemPropria);
</script>

<figure class="tikz-figure" class:compact class:grow={compact && allowGrow} data-state={status} aria-label={label}>
  {#if !compact}
    <div class="tikz-figure__toolbar">
      <span class="tikz-figure__status" aria-live="polite">
        {#if status === 'compiling'}Compilando TikZ…{:else if status === 'ready'}Figura atualizada{:else}Falha na
          compilação{/if}
      </span>
      <div class="tikz-figure__actions">
        {#if editable}
          <button
            class="tikz-figure__button"
            type="button"
            aria-expanded={editorOpen}
            onclick={() => (editorOpen = !editorOpen)}
          >
            {editorOpen ? 'Fechar código' : 'Editar código'}
          </button>
        {/if}
        <button
          class="tikz-figure__button tikz-figure__button--primary"
          type="button"
          onclick={compileNow}
          disabled={status === 'compiling'}
        >
          Compilar
        </button>
      </div>
    </div>
  {/if}

  <div
    bind:this={previewElement}
    class="tikz-figure__preview"
    class:grow={compact && allowGrow}
    aria-label="Prévia do diagrama"
    use:skeletonAction={showSkeleton}
  >
    {#if status === 'compiling' && !svg}
      <p class="tikz-figure__message">Preparando figura…</p>
    {:else if propriaFigura && imagemPropria && identidadePropria && FiguraPropriaComponente}
      <div class="tikz-figure__own-image">
        <FiguraPropriaComponente
          figura={propriaFigura}
          verticesTema={modelo ? 0 : verticesTematicosTikz(source)}
          imagem={imagemPropria}
          identidade={identidadePropria}
          {interactive}
          {label}
          onimagem={atualizarImagem}
          onerro={(cause: unknown) => {
            error = cause instanceof Error ? cause.message : String(cause);
            status = 'error';
          }}
        ></FiguraPropriaComponente>
      </div>
      {#if status === 'error'}
        <div class="tikz-figure__error" role="alert">
          <strong>Não foi possível desenhar esta figura.</strong>
          <p>{error}</p>
          <button class="tikz-figure__button" type="button" onclick={compileNow}>Tentar novamente</button>
        </div>
      {/if}
    {:else if status === 'error'}
      <div class="tikz-figure__error" role="alert">
        <strong>Não foi possível compilar este TikZ.</strong>
        <p>{error}</p>
        {#if editable}<span>Edite o código e compile novamente.</span>{/if}
        <button class="tikz-figure__button" type="button" onclick={compileNow}>Tentar novamente</button>
      </div>
    {:else if propriaFigura}
      <p class="tikz-figure__message">Preparando a figura…</p>
    {:else if svg}
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG compilado pelo TikZ e sanitizado por sanitizarSvgTikz -->
      {@html svg}
    {/if}
  </div>

  {#if editable && !compact && editorOpen}
    <label class="tikz-figure__editor-label" for={sourceId}>Código TikZ</label>
    <textarea
      id={sourceId}
      class="tikz-figure__editor"
      value={draft}
      oninput={(event) => updateSource(event.currentTarget.value)}
      spellcheck="false"
      autocapitalize="off"
      autocomplete="off"
      aria-describedby={`${sourceId}-help`}></textarea>
    <p id={`${sourceId}-help`} class="tikz-figure__help">A prévia é recompilada após uma breve pausa na digitação.</p>
  {/if}
</figure>

<style>
  /* HTML exportado: o player marca a etapa que passou (mesma opacidade de `mostrarEtapa`). */
  :global(g[data-etapa][data-fragment-state='past']:not([data-etapa*='-'])) {
    opacity: 0.22 !important;
  }
  .tikz-figure {
    display: grid;
    gap: 0.7rem;
    min-width: 0;
    margin: 0;
    color: inherit;
  }

  .tikz-figure.compact {
    gap: 0;
    width: 100%;
    height: 100%;
  }
  .tikz-figure.compact.grow {
    height: auto;
  }

  .tikz-figure__toolbar,
  .tikz-figure__actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }

  .tikz-figure__toolbar {
    min-height: 2rem;
  }
  .tikz-figure__status {
    color: var(--muted);
    font-size: 0.78rem;
  }
  .tikz-figure[data-state='error'] .tikz-figure__status {
    color: var(--danger);
  }

  .tikz-figure__button {
    min-height: 2rem;
    padding: 0.35rem 0.65rem;
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    background: var(--panel);
    color: inherit;
    font: inherit;
    font-size: 0.78rem;
    cursor: pointer;
  }

  .tikz-figure__button:hover {
    background: var(--surface-hover);
  }
  .tikz-figure__button:focus-visible,
  .tikz-figure__editor:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .tikz-figure__button:disabled {
    cursor: wait;
    opacity: 0.6;
  }
  .tikz-figure__button--primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--ink-inverse);
  }

  .tikz-figure__preview {
    display: grid;
    place-items: center;
    min-height: 7rem;
    padding: 0.75rem;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--panel);
  }

  .tikz-figure.compact .tikz-figure__preview {
    min-height: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    overflow: visible;
    border: 0;
    border-radius: var(--skeleton-radius, var(--radius-sm));
    background: transparent;
  }
  .tikz-figure.compact[data-state='compiling'] .tikz-figure__preview {
    min-height: 6.5rem;
  }
  .tikz-figure.compact .tikz-figure__preview.grow {
    height: auto;
  }

  /* `>`: só o SVG do TeX. Sem isso as regras pegavam também o ícone do botão
     "Restaurar vista" da figura própria, que ficava do tamanho de um ponto. */
  .tikz-figure__preview > :global(svg) {
    display: block;
    max-width: 100%;
    height: auto;
  }
  .tikz-figure.compact .tikz-figure__preview > :global(svg) {
    width: auto;
    max-width: 100%;
    max-height: 100%;
    font-size: var(--deck-font-base, 1rem);
  }
  .tikz-figure.compact .tikz-figure__preview.grow > :global(svg) {
    max-height: none;
  }
  .tikz-figure__message {
    margin: 0;
    color: var(--muted);
    font-size: 0.86rem;
  }
  .tikz-figure.compact .tikz-figure__message {
    font-size: var(--deck-font-sm, 0.85rem);
  }
  .tikz-figure__error {
    width: min(100%, 42rem);
    color: var(--danger);
    font-size: 0.86rem;
  }
  .tikz-figure__error p {
    margin: 0.35rem 0;
    white-space: pre-wrap;
  }
  .tikz-figure__error span {
    color: inherit;
  }
  .tikz-figure__editor-label {
    margin-block-start: 0.2rem;
    font-size: 0.82rem;
    font-weight: 650;
  }

  .tikz-figure__editor {
    box-sizing: border-box;
    width: 100%;
    min-height: 10rem;
    resize: vertical;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface-sunken);
    color: inherit;
    font: 0.78rem/1.5 var(--font-mono);
    tab-size: 2;
  }

  .tikz-figure__help {
    margin: -0.35rem 0 0;
    color: var(--muted);
    font-size: 0.75rem;
  }

  @media (max-width: 34rem) {
    .tikz-figure__toolbar {
      align-items: flex-start;
      flex-direction: column;
    }
    .tikz-figure__actions {
      width: 100%;
    }
    .tikz-figure__actions button:first-child {
      margin-inline-end: auto;
    }
  }
</style>
