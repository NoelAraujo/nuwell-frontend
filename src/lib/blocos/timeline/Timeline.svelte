<script lang="ts">
  import { flushSync, onMount } from 'svelte';
  import { contentScale } from '../../zoom/contentScale.svelte';
  import MathText from '../../components/MathText.svelte';
  import { urlImagemTimeline } from './arquivos';
  import { imagemLocalReativa } from '../../projetos/imagemLocalReativa.svelte';
  import { calcularGeometriaTimeline } from './geometria';
  import type { DadosTimeline } from './modelo';

  interface Props {
    dados: DadosTimeline;
    projeto?: string;
    estatico?: boolean;
    etapa?: number;
    anterior?: { data?: string };
    seguinte?: { data?: string };
    animar?: boolean;
    selecionado?: number;
    onselecionar?: (indice: number) => void;
    idioma?: 'pt-BR' | 'en-US';
  }
  let {
    dados,
    projeto = '',
    estatico = false,
    etapa,
    anterior,
    seguinte,
    animar = false,
    selecionado,
    onselecionar,
    idioma = 'pt-BR',
  }: Props = $props();
  let raiz: HTMLDivElement;
  let sondaData: HTMLSpanElement;
  let sondaTitulo: HTMLSpanElement;
  let painel: HTMLDivElement | undefined = $state();
  let largura = $state(0),
    altura = $state(0);
  let fonteData = $state(14),
    fonteTitulo = $state(16),
    alturaDetalhe = $state(0);
  let escolha = $state<number | undefined>();
  let etapaDaEscolha = $state<number | undefined>();
  let imprimindo = $state(false);
  const semInteracao = $derived(estatico || imprimindo);
  let dadosAnteriores: DadosTimeline | undefined;
  let atualAnterior: number | undefined;
  let detalheAnimado = $state(false);
  const palavras = $derived(
    idioma === 'en-US'
      ? { nome: 'Timeline', vazio: 'Add events', selecionado: 'Selected event' }
      : { nome: 'Linha do tempo', vazio: 'Adicionar eventos', selecionado: 'Evento selecionado' },
  );
  const inicial = $derived(Math.max(0, Math.min(dados.eventos.length - 1, dados.destaque ?? 0)));
  const limite = $derived(
    (!imprimindo || selecionado !== undefined) && etapa !== undefined && dados.revelacao === 'um-a-um'
      ? Math.min(etapa, dados.eventos.length - 1)
      : dados.eventos.length - 1,
  );
  const escolhaAtual = $derived(etapaDaEscolha === etapa ? escolha : undefined);
  const atual = $derived(
    Math.max(
      0,
      Math.min(
        limite,
        selecionado ?? (imprimindo ? inicial : ((!estatico ? escolhaAtual : undefined) ?? etapa ?? inicial)),
      ),
    ),
  );
  $effect(() => {
    if (etapaDaEscolha !== etapa) escolha = undefined;
  });
  const eventoAtual = $derived(dados.eventos[atual]);
  const imagemLocal = imagemLocalReativa(() => ({ projeto, referencia: eventoAtual?.imagem ?? '' }));
  const continuidade = $derived(Boolean(anterior || seguinte));
  interface Medidas {
    largura: number;
    altura: number;
    fonteData: number;
    fonteTitulo: number;
    alturaDetalhe: number;
  }
  const calcularGeometria = (medidas: Medidas) =>
    calcularGeometriaTimeline({
      eventos: dados.eventos,
      ...medidas,
      orientacao: dados.orientacao,
      escala: dados.escala,
      detalhe: dados.detalhe,
      continuidade,
    });
  const geometria = $derived(calcularGeometria({ largura, altura, fonteData, fonteTitulo, alturaDetalhe }));
  const tamanhoMarco = $derived(Math.max(6, Math.min(16, fonteData * 0.7)));
  const foco = $derived(geometria.marcos[atual]);
  const vertical = $derived(dados.orientacao === 'vertical');
  const eixoVisivel = $derived({
    x1: anterior && !vertical ? 0 : geometria.eixo.x1,
    y1: anterior && vertical ? 0 : geometria.eixo.y1,
    x2: seguinte && !vertical ? largura : geometria.eixo.x2,
    y2: seguinte && vertical ? altura : geometria.eixo.y2,
  });
  const painelVisivel = $derived(dados.detalhe !== false && geometria.painelPermitido && Boolean(eventoAtual));

  // A seleção é local e nunca altera os dados persistentes do bloco.
  $effect(() => {
    if (dados !== dadosAnteriores) {
      dadosAnteriores = dados;
      escolha = undefined;
    }
  });
  $effect(() => {
    const ativo = animar && !imprimindo && etapa !== undefined;
    if (atualAnterior !== undefined && atualAnterior !== atual && ativo) {
      detalheAnimado = true;
    }
    atualAnterior = atual;
  });

  function selecionar(indice: number) {
    if (semInteracao) return;
    etapaDaEscolha = etapa;
    escolha = indice;
    onselecionar?.(indice);
  }
  function navegar(event: KeyboardEvent, indice: number) {
    const passo =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    const destino = event.key === 'Home' ? 0 : event.key === 'End' ? dados.eventos.length - 1 : indice + passo;
    if (!passo && event.key !== 'Home' && event.key !== 'End') {
      if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const proximo = Math.max(0, Math.min(limite, destino));
    selecionar(proximo);
    raiz.querySelector<HTMLButtonElement>(`[data-timeline-evento="${proximo}"]`)?.focus();
  }

  // clientWidth/clientHeight ignoram transformações visuais do palco/miniatura.
  const lerMedidas = (): Medidas => ({
    largura: raiz.clientWidth,
    altura: raiz.clientHeight,
    fonteData: parseFloat(getComputedStyle(sondaData).fontSize) || 14,
    fonteTitulo: parseFloat(getComputedStyle(sondaTitulo).fontSize) || 16,
    alturaDetalhe: painel?.offsetHeight ?? 0,
  });

  /** Quanto conteúdo a geometria mostra: rótulo com título vale 2, só o ano 1; o painel de detalhe conta à parte. */
  function conteudoVisivel(medidas: Medidas) {
    const { marcos, painelPermitido } = calcularGeometria(medidas);
    const peso = { titulo: 2, ano: 1, marcos: 0 };
    return { rotulos: marcos.reduce((soma, m) => soma + peso[m.rotulo.densidade], 0), painel: painelPermitido };
  }

  /**
   * O texto cresce com o zoom só enquanto a linha continua mostrando o que mostra a 100%. Sem isto a fonte grande
   * não cabia nos rótulos, e eles (ou o painel) sumiam ao ampliar. Aplica o `zoom` na raiz e devolve as medidas.
   */
  function medirComSaturacao(): Medidas {
    raiz.style.zoom = '';
    const semLimite = lerMedidas();
    const estilo = getComputedStyle(raiz);
    const escala =
      (parseFloat(estilo.getPropertyValue('--deck-content-scale')) || 1) *
      (parseFloat(estilo.getPropertyValue('--deck-slide-content-scale')) || 1);
    if (contentScale.conteudoPodePassar || escala <= 1) return semLimite;
    const medirEm = (fator: number) => {
      raiz.style.zoom = String(fator);
      return lerMedidas();
    };
    const alvo = conteudoVisivel(medirEm(1 / escala));
    const basta = (medidas: Medidas) => {
      const visivel = conteudoVisivel(medidas);
      return visivel.rotulos >= alvo.rotulos && (visivel.painel || !alvo.painel);
    };
    if (basta(semLimite)) {
      raiz.style.zoom = '';
      return semLimite;
    }
    for (let fator = 0.95; fator > 1 / escala; fator *= 0.95) {
      const medidas = medirEm(fator);
      if (basta(medidas)) return medidas;
    }
    return medirEm(1 / escala);
  }

  let remedir: (() => void) | undefined;
  $effect(() => {
    void [contentScale.value, contentScale.conteudoPodePassar, dados];
    remedir?.();
  });

  onMount(() => {
    let frame = 0;
    const medir = () => {
      frame = 0;
      ({ largura, altura, fonteData, fonteTitulo, alturaDetalhe } = medirComSaturacao());
    };
    const agendar = () => {
      if (!frame) frame = requestAnimationFrame(medir);
    };
    remedir = agendar;
    const observador = new ResizeObserver(agendar);
    for (const elemento of [raiz, sondaData, sondaTitulo]) observador.observe(elemento);
    let painelObservado: HTMLDivElement | undefined;
    const pararPainel = $effect.root(() => {
      $effect(() => {
        if (painelObservado) observador.unobserve(painelObservado);
        painelObservado = painel;
        if (painelObservado) observador.observe(painelObservado);
        agendar();
      });
    });
    const antesDeImprimir = () => {
      flushSync(() => {
        imprimindo = true;
      });
    };
    const depoisDeImprimir = () => {
      imprimindo = false;
    };
    const midiaImpressao = window.matchMedia('print');
    const mudarMidiaImpressao = (event: MediaQueryListEvent) => {
      flushSync(() => {
        imprimindo = event.matches;
      });
    };
    imprimindo = midiaImpressao.matches;
    midiaImpressao.addEventListener('change', mudarMidiaImpressao);
    window.addEventListener('beforeprint', antesDeImprimir);
    window.addEventListener('afterprint', depoisDeImprimir);
    medir();
    return () => {
      remedir = undefined;
      pararPainel();
      observador.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('beforeprint', antesDeImprimir);
      window.removeEventListener('afterprint', depoisDeImprimir);
      midiaImpressao.removeEventListener('change', mudarMidiaImpressao);
    };
  });
</script>

<div
  class="timeline"
  class:vertical
  class:animar={animar && !imprimindo && etapa !== undefined}
  class:estatico={semInteracao}
  class:losango={dados.marcador === 'losango'}
  bind:this={raiz}
  role="group"
  aria-label={palavras.nome}
  data-timeline-orientacao={vertical ? 'vertical' : 'horizontal'}
  data-timeline-estilo={dados.estilo ?? 'classico'}
  data-timeline-trecho={continuidade || undefined}
  data-timeline-selecionado={atual}
  data-timeline-detalhe={painelVisivel}
  data-timeline-escala={geometria.escalaEfetiva}
  data-timeline-aviso-escala={geometria.semValoresNumericos || undefined}
  style:--timeline-acento={dados.cor ?? 'var(--deck-ink)'}
>
  <span class="sonda data" bind:this={sondaData} aria-hidden="true">M</span>
  <span class="sonda titulo" bind:this={sondaTitulo} aria-hidden="true">M</span>
  {#if !dados.eventos.length}
    <p class="vazio">{palavras.vazio}</p>
  {/if}
  {#if dados.eventos.length || continuidade}
    <svg class="trilho" width="100%" height="100%" aria-hidden="true">
      <line class="eixo" {...eixoVisivel} />
      {#if continuidade && !anterior}<circle class="ponta" cx={eixoVisivel.x1} cy={eixoVisivel.y1} r="2" />{/if}
      {#if continuidade && !seguinte}<circle class="ponta" cx={eixoVisivel.x2} cy={eixoVisivel.y2} r="2" />{/if}
      {#if foco}
        {@const eixo = eixoVisivel}
        {@const extensao = vertical ? eixo.y2 - eixo.y1 : eixo.x2 - eixo.x1}
        {@const percorrido = vertical ? foco.y - eixo.y1 : foco.x - eixo.x1}
        {@const fracao = extensao > 0 ? percorrido / extensao : 0}
        <line
          class="progresso"
          x1={eixo.x1}
          y1={eixo.y1}
          x2={eixo.x2}
          y2={eixo.y2}
          style:transform-origin={`${eixo.x1}px ${eixo.y1}px`}
          style:transform={vertical ? `scaleY(${fracao})` : `scaleX(${fracao})`}
        />
      {/if}
      {#if !vertical}
        {#each geometria.marcos as marco (marco.indice)}
          {#if marco.indice <= limite && marco.rotulo.densidade !== 'marcos'}
            <line
              class="haste"
              x1={marco.x}
              y1={marco.y}
              x2={marco.x}
              y2={marco.lado === 'acima' ? marco.rotulo.y + marco.rotulo.altura : marco.rotulo.y}
            />
          {/if}
        {/each}
      {/if}
    </svg>
    {#if anterior}
      <span class="vizinho anterior" style:--eixo={`${vertical ? eixoVisivel.x1 : eixoVisivel.y1}px`}>
        <span aria-hidden="true">{vertical ? '▲' : '◀'}</span>
        {anterior.data ?? ''}
      </span>
    {/if}
    {#if seguinte}
      <span class="vizinho seguinte" style:--eixo={`${vertical ? eixoVisivel.x2 : eixoVisivel.y2}px`}>
        {seguinte.data ?? ''} <span aria-hidden="true">{vertical ? '▼' : '▶'}</span>
      </span>
    {/if}
    {#each geometria.marcos as marco (marco.indice)}
      {@const evento = dados.eventos[marco.indice]}
      {@const nome = `${evento.quando} · ${evento.titulo}`}
      {#snippet conteudo()}
        <span class="marcador" aria-hidden="true"></span>
        {#if marco.rotulo.densidade !== 'marcos'}
          <span
            class="rotulo"
            class:acima={marco.lado === 'acima'}
            aria-hidden="true"
            data-timeline-rotulo={marco.indice}
            data-timeline-lado={marco.lado}
            data-timeline-densidade={marco.rotulo.densidade}
            style:left={`${marco.rotulo.x - marco.x + tamanhoMarco / 2}px`}
            style:top={`${marco.rotulo.y - marco.y + tamanhoMarco / 2}px`}
            style:width={`${marco.rotulo.largura}px`}
            style:height={`${marco.rotulo.altura}px`}
          >
            <span class="quando">
              <MathText
                text={marco.rotulo.densidade === 'ano'
                  ? (evento.quando.match(/\d{4}/)?.[0] ?? evento.quando)
                  : evento.quando}
              />
            </span>
            {#if marco.rotulo.densidade === 'titulo'}<span class="titulo"><MathText text={evento.titulo} /></span>{/if}
          </span>
        {/if}
      {/snippet}
      {#if marco.indice <= limite}
        {#if semInteracao}
          <span
            class="evento"
            class:passado={marco.indice < atual}
            class:atual={marco.indice === atual}
            class:futuro={marco.indice > atual}
            style:left={`${marco.x - tamanhoMarco / 2}px`}
            style:top={`${marco.y - tamanhoMarco / 2}px`}
            style:width={`${tamanhoMarco}px`}
            style:height={`${tamanhoMarco}px`}
            role="img"
            aria-label={nome}
          >
            {@render conteudo()}
          </span>
        {:else}
          <button
            type="button"
            class="evento swiper-no-swiping"
            class:passado={marco.indice < atual}
            class:atual={marco.indice === atual}
            class:futuro={marco.indice > atual}
            style:left={`${marco.x - tamanhoMarco / 2}px`}
            style:top={`${marco.y - tamanhoMarco / 2}px`}
            style:width={`${tamanhoMarco}px`}
            style:height={`${tamanhoMarco}px`}
            data-timeline-evento={marco.indice}
            aria-label={nome}
            title={nome}
            aria-pressed={marco.indice === atual}
            tabindex={marco.indice === atual ? 0 : -1}
            onclick={(event) => {
              event.stopPropagation();
              selecionar(marco.indice);
            }}
            onkeydown={(event) => navegar(event, marco.indice)}
          >
            {@render conteudo()}
          </button>
        {/if}
      {/if}
    {/each}
    {#if eventoAtual && dados.detalhe !== false}
      {@const imagemUrl = eventoAtual.imagem
        ? imagemLocal.resolver(urlImagemTimeline(eventoAtual.imagem, projeto))
        : ''}
      <div
        class="detalhe"
        class:animar-detalhe={detalheAnimado}
        class:oculto={!painelVisivel}
        class:largo={!geometria.larguraDetalheLateral && largura >= fonteTitulo * 32}
        class:lateral={geometria.larguraDetalheLateral > 0}
        class:com-imagem={Boolean(imagemUrl)}
        style:width={geometria.larguraDetalheLateral ? `${geometria.larguraDetalheLateral}px` : undefined}
        bind:this={painel}
        aria-hidden={!painelVisivel}
        style:bottom={geometria.larguraDetalheLateral ? undefined : `${geometria.margemInferiorDetalhe}px`}
        data-timeline-painel
      >
        {#key atual}
          <div class="detalhe-cabecalho">
            <span class="detalhe-quando"><MathText text={eventoAtual.quando} /></span>
            <h3><MathText text={eventoAtual.titulo} /></h3>
          </div>
          {#if eventoAtual.texto || imagemUrl}
            <div class="detalhe-corpo">
              {#if imagemUrl}<img
                  class="detalhe-imagem"
                  src={imagemUrl}
                  alt={eventoAtual.alt ?? eventoAtual.titulo}
                />{/if}
              {#if eventoAtual.texto}<p><MathText text={eventoAtual.texto} preserveLineBreaks /></p>{/if}
            </div>
          {/if}
        {/key}
      </div>
    {/if}
    {#if geometria.semValoresNumericos}<p class="aviso-escala" role="status">
        {idioma === 'en-US'
          ? 'No numeric dates; equal spacing is used.'
          : 'Sem datas numéricas; o espaçamento igual foi usado.'}
      </p>{/if}
    {#if !semInteracao && eventoAtual}<span class="anuncio" aria-live="polite" aria-atomic="true">
        {palavras.selecionado}: {eventoAtual?.quando} · {eventoAtual?.titulo}
      </span>{/if}
  {/if}
</div>

<style>
  .timeline {
    position: relative;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    color: var(--blk-cor, var(--deck-ink));
    font-family: var(--font-ui);
    font-size: var(--deck-font-corpo, var(--deck-font-base));
    line-height: 1.25;
    text-align: left;
    isolation: isolate;
  }
  .timeline ::selection {
    background: var(--timeline-acento);
    color: var(--panel);
  }
  .sonda {
    position: absolute;
    visibility: hidden;
    pointer-events: none;
    width: max-content;
    height: auto;
  }
  .data,
  .quando {
    font-size: var(--deck-font-secundario, var(--deck-font-sm));
  }
  .sonda.titulo,
  .rotulo .titulo {
    font-size: var(--deck-font-corpo, var(--deck-font-base));
  }
  .timeline .trilho {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    overflow: hidden;
    pointer-events: none;
    fill: none;
  }
  .eixo,
  .progresso {
    stroke-width: 3;
    stroke-linecap: round;
  }
  .eixo {
    stroke: color-mix(in srgb, var(--deck-ink) 22%, transparent);
  }
  .progresso {
    stroke: var(--timeline-acento);
  }
  .ponta {
    fill: var(--timeline-acento);
  }
  .vizinho {
    position: absolute;
    top: var(--eixo);
    max-width: 22%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 0.15em 0.4em;
    background: var(--blk-fundo, var(--panel));
    font-size: var(--deck-font-secundario, var(--deck-font-sm));
    color: var(--deck-ink);
  }
  .vizinho.anterior {
    left: 0;
  }
  .vizinho.seguinte {
    right: 0;
  }
  .vertical .vizinho {
    left: calc(var(--eixo) + 0.8em);
    right: auto;
    top: 0;
    max-width: 45%;
  }
  .vertical .vizinho.seguinte {
    top: auto;
    bottom: 0;
  }
  .vertical[data-timeline-trecho] .detalhe:not(.lateral) {
    left: 8%;
  }
  .haste {
    stroke: color-mix(in srgb, var(--deck-ink) 28%, transparent);
    stroke-width: 1;
  }
  .evento {
    position: absolute;
    display: block;
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    min-width: 0;
    min-height: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    overflow: visible;
    text-align: inherit;
  }
  button.evento {
    cursor: pointer;
    touch-action: manipulation;
  }
  .marcador {
    position: absolute;
    inset: 0;
    box-sizing: border-box;
    border: 2px solid var(--timeline-acento);
    border-radius: 50%;
    background: var(--timeline-acento);
  }
  .losango .marcador {
    border-radius: 1px;
    transform: rotate(45deg);
  }
  .futuro .marcador {
    background: var(--blk-fundo, var(--panel));
  }
  .passado .marcador {
    opacity: 0.72;
  }
  .atual .marcador {
    outline: 2px solid var(--timeline-acento);
    outline-offset: 3px;
  }
  button.evento:focus-visible {
    outline: none;
  }
  button.evento:focus-visible .marcador {
    outline: 2px solid var(--deck-ink);
    outline-offset: 6px;
  }
  button.evento:hover .marcador {
    outline: 2px solid var(--timeline-acento);
    outline-offset: 4px;
  }
  .rotulo {
    position: absolute;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    overflow: hidden;
    text-align: center;
    line-height: 1.2;
  }
  .rotulo.acima {
    justify-content: flex-end;
  }
  .quando {
    display: block;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .rotulo .titulo {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    font-weight: 450;
  }
  .atual .quando {
    color: var(--timeline-acento);
  }
  .vertical .rotulo {
    text-align: left;
    justify-content: center;
  }
  .vertical .rotulo .titulo {
    -webkit-line-clamp: 1;
    line-clamp: 1;
  }
  .detalhe {
    position: absolute;
    left: 3%;
    right: 3%;
    box-sizing: border-box;
    overflow-wrap: anywhere;
    border: 1px solid color-mix(in srgb, var(--deck-ink) 18%, transparent);
    border-radius: 0.4em;
    background: var(--blk-fundo, var(--panel));
    padding: 0.5em 0.65em;
  }
  .detalhe.lateral {
    left: auto;
    top: 50%;
    transform: translateY(-50%);
  }
  .detalhe.oculto {
    visibility: hidden;
    pointer-events: none;
  }
  .detalhe.largo {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: 1em;
    align-items: start;
  }
  .detalhe.largo:not(:has(p)) {
    grid-template-columns: minmax(0, 1fr);
  }
  .detalhe-quando {
    display: block;
    color: var(--timeline-acento);
    font-size: var(--deck-font-secundario, var(--deck-font-sm));
    font-weight: 750;
    font-variant-numeric: tabular-nums;
  }
  .detalhe h3 {
    margin: 0;
    font-size: var(--deck-font-subtitulo, var(--deck-font-lg));
    font-weight: 700;
    line-height: 1.15;
    overflow-wrap: anywhere;
  }
  .detalhe p {
    margin: 0.35em 0 0;
    font-size: var(--deck-font-corpo, var(--deck-font-base));
    line-height: 1.35;
    overflow-wrap: anywhere;
  }
  .detalhe.largo p {
    margin: 0;
  }
  .detalhe-corpo {
    display: flex;
    flex-direction: column;
    gap: 0.45em;
    min-width: 0;
  }
  .detalhe-imagem {
    display: block;
    width: 100%;
    max-height: 4.5em;
    object-fit: contain;
    border-radius: 0.3em;
    background: color-mix(in srgb, var(--timeline-acento) 4%, transparent);
  }
  .detalhe.largo .detalhe-corpo {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 0.75em;
  }
  .detalhe.largo .detalhe-imagem {
    width: auto;
    max-width: 36%;
    max-height: 4.5em;
    flex: none;
  }
  .timeline[data-timeline-estilo='cartao'] .detalhe {
    border-top: 3px solid var(--timeline-acento);
    box-shadow: 0 6px 18px color-mix(in srgb, var(--deck-ink) 8%, transparent);
    border-radius: 0.6em;
  }
  .timeline[data-timeline-estilo='cartao'] .rotulo {
    padding: 0.15em 0.35em;
    border-radius: 0.3em;
    background: color-mix(in srgb, var(--blk-fundo, var(--panel)) 88%, var(--timeline-acento) 12%);
  }
  .timeline[data-timeline-estilo='trilho'] .eixo,
  .timeline[data-timeline-estilo='trilho'] .progresso {
    stroke-width: 5;
  }
  .timeline[data-timeline-estilo='trilho'] .marcador {
    box-shadow: 0 0 0 3px var(--blk-fundo, var(--panel));
  }
  .timeline[data-timeline-estilo='trilho'] .quando {
    font-weight: 800;
    letter-spacing: 0.02em;
  }
  .timeline[data-timeline-estilo='capsula'] .quando {
    display: inline-block;
    padding: 0.12em 0.55em;
    border-radius: 999px;
    background: color-mix(in srgb, var(--timeline-acento) 14%, var(--panel));
  }
  .timeline[data-timeline-estilo='capsula'] .detalhe {
    border-radius: 0.85em;
  }
  .timeline[data-timeline-estilo='capsula'] .detalhe-quando {
    display: inline-block;
    padding: 0.12em 0.6em;
    border-radius: 999px;
    background: color-mix(in srgb, var(--timeline-acento) 14%, var(--panel));
    margin-bottom: 0.25em;
  }
  .vazio {
    display: grid;
    place-items: center;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 1em;
    font-size: var(--deck-font-corpo, var(--deck-font-base));
    text-align: center;
  }
  .aviso-escala {
    position: absolute;
    right: 0.5em;
    top: 0.35em;
    max-width: 45%;
    margin: 0;
    padding: 0.2em 0.35em;
    background: var(--blk-fundo, var(--panel));
    color: var(--blk-cor, var(--deck-ink));
    font-size: var(--deck-font-secundario, var(--deck-font-sm));
    line-height: 1.2;
    text-align: end;
  }
  .anuncio {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }
  @media (prefers-reduced-motion: no-preference) {
    .animar .progresso {
      transition: transform var(--fragment-duration, 220ms) ease;
    }
    .animar .detalhe.animar-detalhe:not(.oculto) > * {
      animation: timeline-detalhe var(--fragment-duration, 220ms) ease both;
    }
  }
  :global([data-presentation-static]) .animar .progresso {
    transition: none;
  }
  :global([data-presentation-static]) .animar .detalhe > * {
    animation: none;
  }
  @keyframes timeline-detalhe {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  @media print {
    button.evento {
      pointer-events: none;
    }
    .anuncio {
      display: none;
    }
    /* A exportação em PDF força `visibility: visible` em tudo; a opacidade mantém estes ocultos. */
    .sonda,
    .detalhe.oculto {
      opacity: 0;
    }
  }
</style>
