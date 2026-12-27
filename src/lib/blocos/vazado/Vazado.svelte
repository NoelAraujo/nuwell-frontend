<script lang="ts" module>
  let sequenciaMascara = 0;
</script>

<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { contentScale } from '../../zoom/contentScale.svelte';
  import { converterLaTeXParaSvg, type MathJaxSvg } from '../../math/mathJaxSvg';
  import { urlImagemVazado } from './arquivos';
  import { imagemLocalReativa } from '../../projetos/imagemLocalReativa.svelte';
  import { desenharImagemMovimento } from './imagemMovimento';
  import { medirContrasteVazado } from './medicaoContraste';
  import type { ResultadoContrasteVazado } from './contraste';
  import {
    calcularGeometriaTextoVazado,
    latexDeLinhaVazado,
    linhaVazadoTemFormulaMista,
    OCUPACAO_MAXIMA_ALTURA,
    quebrarTextoVazado,
    type LinhaVisivelVazado,
  } from './geometria';
  import { CSS_DA_FAMILIA_VAZADO, type DadosVazado } from './modelo';

  interface Props {
    dados: DadosVazado;
    projeto?: string;
    imageLoading?: 'eager' | 'lazy';
    apresentacaoAtiva?: boolean;
    avisosDeAutoria?: boolean;
    editavel?: boolean;
    onfoco?: (foco: DadosVazado['fundo']['foco']) => void;
    oncontraste?: (resultado: ResultadoContrasteVazado | null, erro: boolean) => void;
  }
  let {
    dados,
    projeto = '',
    imageLoading = 'eager',
    apresentacaoAtiva = false,
    avisosDeAutoria = false,
    editavel = false,
    onfoco,
    oncontraste,
  }: Props = $props();
  sequenciaMascara += 1;
  const mascaraId = `vazado-mask-${sequenciaMascara}`;
  let quadro: HTMLDivElement;
  let camadaFundo: HTMLDivElement;
  let imagemOriginal = $state<HTMLImageElement>();
  let imagemMovimento = $state<HTMLCanvasElement>();
  let medidor: HTMLSpanElement;
  let svgMascara: SVGSVGElement;
  let largura = $state(0);
  let altura = $state(0);
  let passoLinhaPx = $state(0);
  let geometria = $state<ReturnType<typeof calcularGeometriaTextoVazado>>(null);
  let imagemCarregada = $state(false);
  let imagemMovimentoPronta = $state(false);
  let imagemFalhou = $state(false);
  let erroMedicao = $state(false);
  /** Linhas depois da quebra por palavras; vazio até a primeira medida. */
  let quebradas = $state<LinhaVisivelVazado[]>([]);
  /** Altura que o texto pede quando o bloco cresce com o conteúdo (slide com rolagem). */
  let alturaMinima = $state(0);
  let sequenciaMedicao = 0;
  let sequenciaContraste = 0;
  let formulas = $state<Record<number, MathJaxSvg>>({});
  let linhasFormulaComErro = $state<number[]>([]);
  let sequenciaFormula = 0;
  let movimentoReduzido = $state(false);
  let ponteiroToque = $state(false);
  let abaVisivel = $state(true);
  let imprimindo = $state(false);
  let quadroParallax = 0;
  let parallaxX = 0;
  let parallaxY = 0;
  let alvoParallaxX = 0;
  let alvoParallaxY = 0;
  let assinaturaImagemMovimento = '';
  let ultimaFonteImagem = '';

  const linhasOriginais = $derived(dados.texto.split(/\r\n|\r|\n/));
  const linhasMistas = $derived(linhasOriginais.filter(linhaVazadoTemFormulaMista));
  const linhas = $derived(
    linhasOriginais.map((linha) =>
      latexDeLinhaVazado(linha) || !dados.visual.maiusculas ? linha : linha.toUpperCase(),
    ),
  );
  const visiveis = $derived(quebradas.length ? quebradas : linhas.map((texto, origem) => ({ texto, origem })));
  const imagemLocal = imagemLocalReativa(() => ({
    projeto,
    referencia: dados.fundo.tipo === 'imagem' ? dados.fundo.imagem : '',
  }));
  const fonte = $derived.by(() => {
    if (dados.fundo.tipo !== 'imagem' || !dados.fundo.imagem) return { url: '', erro: '' };
    try {
      return { url: imagemLocal.resolver(urlImagemVazado(dados.fundo.imagem, projeto)), erro: '' };
    } catch (erro) {
      return { url: '', erro: erro instanceof Error ? erro.message : 'Referência de imagem inválida.' };
    }
  });
  const familia = $derived(CSS_DA_FAMILIA_VAZADO[dados.visual.familia]);
  const estiloFundo = $derived(
    dados.fundo.tipo === 'gradiente'
      ? `linear-gradient(${dados.fundo.gradiente.angulo}deg, ${dados.fundo.gradiente.inicio}, ${dados.fundo.gradiente.fim})`
      : dados.fundo.cor,
  );
  const centroTexto = $derived(geometria?.centroYpx ?? altura * dados.visual.posicaoVertical);
  const tamanhoTexto = $derived(geometria?.tamanhoCqw ?? dados.visual.tamanho);
  const alinhamentoTexto = $derived(
    dados.visual.alinhamento === 'centro' ? 'middle' : dados.visual.alinhamento === 'direita' ? 'end' : 'start',
  );
  const xTexto = $derived(
    dados.visual.alinhamento === 'centro'
      ? largura / 2
      : dados.visual.alinhamento === 'direita'
        ? largura / 2 + (geometria?.larguraMaximaPx ?? largura * dados.visual.largura) / 2
        : largura / 2 - (geometria?.larguraMaximaPx ?? largura * dados.visual.largura) / 2,
  );
  const textoNoIdioma = (pt: string, en: string) => (idioma.atual === 'en-US' ? en : pt);
  const statusImagem = $derived.by(() => {
    if (dados.fundo.tipo !== 'imagem') return '';
    if (fonte.erro) return fonte.erro;
    if (imagemFalhou) return textoNoIdioma('Imagem indisponível.', 'Image unavailable.');
    if (!dados.fundo.imagem) return textoNoIdioma('Escolher imagem', 'Choose an image');
    return imagemCarregada ? '' : textoNoIdioma('Carregando imagem…', 'Loading image…');
  });
  const avisosFormula = $derived.by(() => {
    if (!avisosDeAutoria) return '';
    const avisos: string[] = [];
    if (linhasFormulaComErro.length)
      avisos.push(
        textoNoIdioma('Fórmula inválida; exibindo o texto original.', 'Invalid formula; showing its source text.'),
      );
    if (linhasMistas.length)
      avisos.push(
        textoNoIdioma(
          'Texto misturado com fórmula é exibido sem formatação.',
          'Mixed text and formulas are shown as plain text.',
        ),
      );
    return avisos.join(' ');
  });
  const animacaoPermitida = $derived(apresentacaoAtiva && !movimentoReduzido && !imprimindo);
  const parallaxAtivo = $derived(
    animacaoPermitida &&
      dados.movimento.parallax &&
      dados.fundo.tipo === 'imagem' &&
      imagemCarregada &&
      !ponteiroToque &&
      abaVisivel,
  );
  const proxyMovimentoAtivo = $derived(
    animacaoPermitida &&
      imagemMovimentoPronta &&
      (dados.movimento.kenBurns ||
        dados.movimento.entrada ||
        (dados.movimento.parallax && !ponteiroToque && abaVisivel)),
  );
  const filtroImagem = $derived(
    `blur(${dados.efeitos.desfoque}cqw) saturate(${dados.efeitos.saturacao}) hue-rotate(${dados.efeitos.matiz}deg)`,
  );
  const rotuloAcessivel = $derived(dados.fundo.alt ? `${dados.texto}. ${dados.fundo.alt}` : dados.texto);
  const focoEditavel = $derived(editavel && dados.fundo.tipo === 'imagem');
  const rotuloFoco = $derived(
    idioma.atual === 'en-US'
      ? `Image focal point: ${Math.round(dados.fundo.foco.x * 100)}%, ${Math.round(dados.fundo.foco.y * 100)}%. Click to move; use arrow keys to fine-tune.`
      : `Ponto focal da imagem: ${Math.round(dados.fundo.foco.x * 100)}%, ${Math.round(dados.fundo.foco.y * 100)}%. Clique para mover e use as setas para ajustar.`,
  );

  function definirFoco(x: number, y: number) {
    onfoco?.({ x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) });
  }

  function moverFocoPeloClique(event: MouseEvent) {
    const alvo = event.currentTarget;
    if (!(alvo instanceof HTMLElement)) return;
    const quadro = alvo.getBoundingClientRect();
    definirFoco((event.clientX - quadro.left) / quadro.width, (event.clientY - quadro.top) / quadro.height);
  }

  function moverFocoPeloTeclado(event: KeyboardEvent) {
    const passo = event.shiftKey ? 0.05 : 0.01;
    const delta = {
      x: event.key === 'ArrowLeft' ? -passo : event.key === 'ArrowRight' ? passo : 0,
      y: event.key === 'ArrowUp' ? -passo : event.key === 'ArrowDown' ? passo : 0,
    };
    if (!delta.x && !delta.y) return;
    event.preventDefault();
    definirFoco(dados.fundo.foco.x + delta.x, dados.fundo.foco.y + delta.y);
  }

  function limparParallax() {
    if (quadroParallax) cancelAnimationFrame(quadroParallax);
    quadroParallax = 0;
    parallaxX = parallaxY = alvoParallaxX = alvoParallaxY = 0;
    camadaFundo?.style.setProperty('--vazado-parallax-x', '0px');
    camadaFundo?.style.setProperty('--vazado-parallax-y', '0px');
  }

  function animarParallax() {
    quadroParallax = 0;
    if (!parallaxAtivo || !camadaFundo) {
      limparParallax();
      return;
    }
    parallaxX += (alvoParallaxX - parallaxX) * 0.12;
    parallaxY += (alvoParallaxY - parallaxY) * 0.12;
    if (Math.abs(alvoParallaxX - parallaxX) < 0.03 && Math.abs(alvoParallaxY - parallaxY) < 0.03) {
      parallaxX = alvoParallaxX;
      parallaxY = alvoParallaxY;
    }
    camadaFundo.style.setProperty('--vazado-parallax-x', `${parallaxX}px`);
    camadaFundo.style.setProperty('--vazado-parallax-y', `${parallaxY}px`);
    if (parallaxX !== alvoParallaxX || parallaxY !== alvoParallaxY)
      quadroParallax = requestAnimationFrame(animarParallax);
  }

  function moverParallax(event: PointerEvent) {
    if (!parallaxAtivo || event.pointerType !== 'mouse' || !quadro) return;
    const caixa = quadro.getBoundingClientRect();
    if (caixa.width <= 0 || caixa.height <= 0) return;
    alvoParallaxX = (0.5 - (event.clientX - caixa.left) / caixa.width) * caixa.width * 0.06;
    alvoParallaxY = (0.5 - (event.clientY - caixa.top) / caixa.height) * caixa.height * 0.06;
    if (!quadroParallax) quadroParallax = requestAnimationFrame(animarParallax);
  }

  function prepararImagemMovimento() {
    if (!imagemOriginal?.naturalWidth || !imagemMovimento) return;
    const larguraQuadro = camadaFundo.clientWidth;
    const alturaQuadro = camadaFundo.clientHeight;
    const larguraSlide = quadro.closest<HTMLElement>('.deck-slide')?.clientWidth ?? quadro.clientWidth;
    if (!larguraQuadro || !alturaQuadro) return;
    const assinatura = JSON.stringify([
      imagemOriginal.currentSrc,
      dados.efeitos,
      dados.fundo.foco,
      larguraQuadro,
      alturaQuadro,
      larguraSlide,
    ]);
    if (assinatura === assinaturaImagemMovimento) return;
    imagemMovimentoPronta = desenharImagemMovimento({
      imagem: imagemOriginal,
      canvas: imagemMovimento,
      larguraQuadro,
      alturaQuadro,
      larguraSlide,
      efeitos: dados.efeitos,
      foco: dados.fundo.foco,
    });
    if (!imagemMovimentoPronta) {
      console.warn('[nuwell:vazado] Canvas indisponível; movimento usará a imagem original.');
      return;
    }
    assinaturaImagemMovimento = assinatura;
  }

  function recolherParallax() {
    alvoParallaxX = alvoParallaxY = 0;
    if (parallaxAtivo && !quadroParallax) quadroParallax = requestAnimationFrame(animarParallax);
  }

  onMount(() => {
    const reducao = matchMedia('(prefers-reduced-motion: reduce)');
    const toque = matchMedia('(pointer: coarse)');
    const impressaoMedia = matchMedia('print');
    const atualizar = () => {
      movimentoReduzido = reducao.matches;
      ponteiroToque = toque.matches;
      abaVisivel = document.visibilityState === 'visible';
      imprimindo = impressaoMedia.matches;
    };
    const visibilidade = () => {
      abaVisivel = document.visibilityState === 'visible';
      if (!abaVisivel) limparParallax();
    };
    const antesDeImprimir = () => {
      imprimindo = true;
      limparParallax();
    };
    const depoisDeImprimir = () => {
      imprimindo = impressaoMedia.matches;
    };
    atualizar();
    reducao.addEventListener('change', atualizar);
    toque.addEventListener('change', atualizar);
    impressaoMedia.addEventListener('change', atualizar);
    document.addEventListener('visibilitychange', visibilidade);
    window.addEventListener('beforeprint', antesDeImprimir);
    window.addEventListener('afterprint', depoisDeImprimir);
    return () => {
      limparParallax();
      reducao.removeEventListener('change', atualizar);
      toque.removeEventListener('change', atualizar);
      impressaoMedia.removeEventListener('change', atualizar);
      document.removeEventListener('visibilitychange', visibilidade);
      window.removeEventListener('beforeprint', antesDeImprimir);
      window.removeEventListener('afterprint', depoisDeImprimir);
    };
  });

  $effect(() => {
    if (!parallaxAtivo) limparParallax();
  });

  $effect(() => {
    const url = fonte.url;
    const efeitos = JSON.stringify(dados.efeitos);
    const movimento = JSON.stringify(dados.movimento);
    const prontoParaMover = animacaoPermitida;
    void parallaxAtivo;
    void imagemMovimento;
    void url;
    void efeitos;
    void movimento;
    if (
      !prontoParaMover ||
      !imagemCarregada ||
      (!dados.movimento.kenBurns && !dados.movimento.parallax && !dados.movimento.entrada)
    ) {
      imagemMovimentoPronta = false;
      assinaturaImagemMovimento = '';
      return;
    }
    let ativo = true;
    void tick().then(() => {
      if (ativo) untrack(prepararImagemMovimento);
    });
    return () => {
      ativo = false;
    };
  });

  function medirTexto() {
    if (!quadro || !medidor) return;
    const slide = quadro.closest<HTMLElement>('.deck-slide');
    const tamanhoSlide = slide?.clientWidth ?? quadro.clientWidth;
    const larguraQuadro = quadro.clientWidth;
    const alturaQuadro = quadro.clientHeight;
    if (tamanhoSlide <= 0 || larguraQuadro <= 0 || alturaQuadro <= 0) return;
    const estilo = getComputedStyle(medidor);
    const contexto = document.createElement('canvas').getContext('2d');
    if (!contexto) {
      erroMedicao = true;
      return;
    }
    contexto.font = estilo.font;
    const tamanhoBasePx = Number.parseFloat(estilo.fontSize);
    const espacamento = Number.parseFloat(estilo.letterSpacing) || 0;
    const medir = (texto: string, origem: number) => {
      if (formulas[origem]) return (formulas[origem]!.width * tamanhoBasePx) / 15;
      const caracteres = Array.from(texto).length;
      return contexto.measureText(texto).width + Math.max(0, caracteres - 1) * espacamento;
    };
    const maiorLinha = Math.max(
      tamanhoBasePx,
      ...linhas.map((_, indice) => ((formulas[indice]?.height ?? 0) * tamanhoBasePx) / 15),
    );
    // Na grade com rolagem o bloco acompanha o texto, como um parágrafo; no resto, o texto satura nele.
    const caixa = quadro.closest<HTMLElement>('[data-block]');
    const cresce = Boolean(quadro.closest('[data-rolagem]')) && !!caixa && getComputedStyle(caixa).position !== 'absolute';
    const satura = !cresce && !contentScale.conteudoPodePassar;
    const quebra = quebrarTextoVazado({
      linhas,
      medir,
      inteira: (origem) => Boolean(latexDeLinhaVazado(linhas[origem]!)),
      larguraMaximaPx: larguraQuadro * dados.visual.largura,
      alturaMaximaPx: satura ? alturaQuadro * OCUPACAO_MAXIMA_ALTURA : undefined,
      alturaDeUmaLinhaPx: maiorLinha,
      passoLinhaPx: tamanhoBasePx * 1.15,
    });
    const alturaTexto = (quebra.linhas.length - 1) * tamanhoBasePx * 1.15 + maiorLinha;
    const alturaPedida = cresce ? Math.ceil((alturaTexto * quebra.escala) / OCUPACAO_MAXIMA_ALTURA) : 0;
    const resultado = calcularGeometriaTextoVazado({
      alturaTextoPx: contentScale.conteudoPodePassar && !cresce ? undefined : alturaTexto,
      larguraQuadro,
      alturaQuadro: Math.max(alturaQuadro, alturaPedida),
      largurasLinhasPx: quebra.linhas.map((linha) => medir(linha.texto, linha.origem)),
      tamanhoCqw: dados.visual.tamanho,
      larguraMaxima: dados.visual.largura,
      posicaoVertical: dados.visual.posicaoVertical,
      alinhamento: dados.visual.alinhamento,
    });
    erroMedicao = resultado === null;
    if (resultado) {
      largura = larguraQuadro;
      altura = Math.max(alturaQuadro, alturaPedida);
      alturaMinima = alturaPedida;
      quebradas = quebra.linhas;
      geometria = resultado;
      const escalaSlide = Number.parseFloat(slide?.style.getPropertyValue('--deck-slide-content-scale') || '') || 1;
      passoLinhaPx = ((resultado.tamanhoCqw * tamanhoSlide) / 100) * contentScale.value * escalaSlide * 1.15;
      if (animacaoPermitida && imagemCarregada) prepararImagemMovimento();
    }
  }

  $effect(() => {
    const fontesLaTeX = linhasOriginais.flatMap((linha, indice) => {
      const latex = latexDeLinhaVazado(linha);
      return latex ? [{ indice, latex }] : [];
    });

    const sequencia = ++sequenciaFormula;
    formulas = {};
    linhasFormulaComErro = [];
    void Promise.all(
      fontesLaTeX.map(async ({ indice, latex }) => {
        try {
          return { indice, svg: await converterLaTeXParaSvg(latex) };
        } catch {
          return { indice, erro: true as const };
        }
      }),
    ).then((resultados) => {
      if (sequencia !== sequenciaFormula) return;
      const renderizadas: Record<number, MathJaxSvg> = {};
      for (const resultado of resultados) if (resultado.svg) renderizadas[resultado.indice] = resultado.svg;
      formulas = renderizadas;
      linhasFormulaComErro = resultados.flatMap((resultado) => ('erro' in resultado ? [resultado.indice] : []));
    });
    return () => {
      sequenciaFormula++;
    };
  });

  $effect(() => {
    const assinatura = JSON.stringify([
      dados.texto,
      dados.fundo,
      dados.visual,
      dados.veu,
      projeto,
      largura,
      altura,
      formulas,
    ]);
    void assinatura;
    if (!avisosDeAutoria || !oncontraste || !svgMascara || largura <= 0 || altura <= 0) return;
    const sequencia = ++sequenciaContraste;
    const controlador = new AbortController();
    const callback = untrack(() => oncontraste);
    void medirContrasteVazado({ dados, projeto, svgMascara, largura, altura, signal: controlador.signal })
      .then((resultado) => {
        if (sequencia === sequenciaContraste) untrack(() => callback(resultado, false));
      })
      .catch((erro) => {
        if (controlador.signal.aborted || sequencia !== sequenciaContraste) return;
        console.warn('[nuwell:vazado] Falha ao medir contraste:', erro);
        untrack(() => callback(null, true));
      });
    return () => {
      sequenciaContraste++;
      controlador.abort();
    };
  });

  $effect(() => {
    const assinatura = JSON.stringify([
      dados.texto,
      dados.visual,
      contentScale.value,
      contentScale.conteudoPodePassar,
      projeto,
      formulas,
    ]);
    void assinatura;
    if (!quadro) return;
    let ativo = true;
    const observar = () => {
      const sequencia = ++sequenciaMedicao;
      void document.fonts.ready.then(async () => {
        await tick();
        // Fonte embutida só é baixada quando usada: medir antes dela daria a largura da substituta.
        if (medidor) await document.fonts.load(getComputedStyle(medidor).font, dados.texto).catch(() => []);
        if (ativo && sequencia === sequenciaMedicao) medirTexto();
      });
    };
    const resize = new ResizeObserver(observar);
    resize.observe(quadro);
    const slide = quadro.closest<HTMLElement>('.deck-slide');
    if (slide) resize.observe(slide);
    let escalaSlide = slide?.style.getPropertyValue('--deck-slide-content-scale') ?? '';
    const escalaObservada = new MutationObserver(() => {
      const atual = slide?.style.getPropertyValue('--deck-slide-content-scale') ?? '';
      if (atual !== escalaSlide) {
        escalaSlide = atual;
        observar();
      }
    });
    if (slide) escalaObservada.observe(slide, { attributes: true, attributeFilter: ['style'] });
    observar();
    return () => {
      ativo = false;
      sequenciaMedicao++;
      resize.disconnect();
      escalaObservada.disconnect();
    };
  });

  function geometriaFormula(indice: number, svg: MathJaxSvg) {
    const slide = quadro.closest<HTMLElement>('.deck-slide');
    const tamanhoSlide = slide?.clientWidth ?? largura;
    const escalaSlide = Number.parseFloat(slide?.style.getPropertyValue('--deck-slide-content-scale') || '') || 1;
    const tamanhoPx = ((tamanhoTexto * tamanhoSlide) / 100) * contentScale.value * escalaSlide;
    const escala = tamanhoPx / 15;
    const larguraPx = svg.width * escala;
    const alturaPx = svg.height * escala;
    const margem = geometria?.larguraMaximaPx ?? largura * dados.visual.largura;
    const x =
      dados.visual.alinhamento === 'centro'
        ? (largura - larguraPx) / 2
        : dados.visual.alinhamento === 'direita'
          ? largura / 2 + margem / 2 - larguraPx
          : largura / 2 - margem / 2;
    const linhaY = centroTexto + (indice - (visiveis.length - 1) / 2) * passoLinhaPx + tamanhoPx * 0.35;
    return { x, y: linhaY - (svg.height + svg.verticalAlign) * escala, larguraPx, alturaPx, escala };
  }

  $effect(() => {
    const url = fonte.url;
    // O rascunho é recriado a cada ajuste. Só trocar a URL reinicia o load:
    // a mesma imagem em cache não emite outro evento ao alterar texto/efeitos.
    untrack(() => {
      if (url === ultimaFonteImagem) return;
      ultimaFonteImagem = url;
      imagemCarregada = Boolean(
        url &&
        imagemOriginal?.complete &&
        imagemOriginal.naturalWidth > 0 &&
        imagemOriginal.currentSrc === new URL(url, document.baseURI).href,
      );
      imagemMovimentoPronta = false;
      assinaturaImagemMovimento = '';
      imagemFalhou = false;
    });
  });
</script>

<div
  bind:this={quadro}
  class="vazado"
  style:min-height={alturaMinima ? `${alturaMinima}px` : undefined}
  class:animar-entrada={animacaoPermitida && dados.movimento.entrada}
  class:parallax-ativo={parallaxAtivo}
  class:aba-oculta={!abaVisivel}
  class:usa-proxy-movimento={proxyMovimentoAtivo}
>
  <div
    class="vazado-cena"
    role={focoEditavel ? undefined : 'img'}
    aria-label={focoEditavel ? undefined : rotuloAcessivel}
    aria-busy={Boolean(fonte.url && !imagemCarregada && !imagemFalhou)}
    data-formula-mista={linhasMistas.length ? '' : undefined}
    onpointermove={moverParallax}
    onpointerleave={recolherParallax}
  >
    <div bind:this={camadaFundo} class="vazado-parallax-fundo" aria-hidden="true">
      <div
        class="vazado-fundo"
        class:ken-burns={animacaoPermitida && dados.movimento.kenBurns && dados.fundo.tipo === 'gradiente'}
        style:background={estiloFundo}
      ></div>
      {#if fonte.url && !imagemFalhou}
        <img
          bind:this={imagemOriginal}
          class="vazado-imagem"
          class:ken-burns={animacaoPermitida && dados.movimento.kenBurns && imagemCarregada && !imagemMovimentoPronta}
          src={fonte.url}
          alt=""
          loading={imageLoading}
          decoding="async"
          draggable="false"
          style:object-position={`${dados.fundo.foco.x * 100}% ${dados.fundo.foco.y * 100}%`}
          style:filter={filtroImagem}
          onload={() => {
            imagemCarregada = true;
          }}
          onerror={() => {
            imagemFalhou = true;
            imagemCarregada = false;
          }}
        />
        <canvas
          bind:this={imagemMovimento}
          class="vazado-imagem-movimento"
          class:ken-burns={animacaoPermitida && dados.movimento.kenBurns && imagemMovimentoPronta}
          style:object-position={`${dados.fundo.foco.x * 100}% ${dados.fundo.foco.y * 100}%`}
          aria-hidden="true"
        ></canvas>
      {/if}
    </div>
    <!-- A vinheta pertence ao quadro: zoom e parallax movem só o fundo. -->
    {#if dados.efeitos.vinheta > 0}<div
        class="vazado-vinheta"
        style:opacity={dados.efeitos.vinheta}
        aria-hidden="true"
      ></div>{/if}
    <svg
      bind:this={svgMascara}
      class="vazado-mascara"
      viewBox={`0 0 ${largura || 1} ${altura || 1}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <mask id={mascaraId} x="0" y="0" width="100%" height="100%" maskUnits="userSpaceOnUse">
          <rect width="100%" height="100%" fill="white" />
          {#each visiveis as { texto: linha, origem }, indice (indice)}
            {@const formula = formulas[origem]}
            {@const formulaPosicao = formula ? geometriaFormula(indice, formula) : null}
            {#if formula && formulaPosicao}
              <svg
                x={formulaPosicao.x}
                y={formulaPosicao.y}
                width={formulaPosicao.larguraPx}
                height={formulaPosicao.alturaPx}
                viewBox={formula.viewBox}
                preserveAspectRatio="none"
                style:color="black"
                style:transform={dados.visual.italico ? 'skewX(-12deg)' : 'none'}
                style:transform-origin="center"
                style:overflow="visible"
                aria-hidden="true"
              >
                <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG gerado por converterLaTeXParaSvg (motor de equações). -->
                {@html formula.innerSvg}
              </svg>
            {:else}
              <text
                x={xTexto}
                y={centroTexto + (indice - (visiveis.length - 1) / 2) * passoLinhaPx}
                text-anchor={alinhamentoTexto}
                dominant-baseline="central"
                style:font-family={familia}
                style:font-size={`calc(${tamanhoTexto}cqw * var(--deck-content-scale, 1) * var(--deck-slide-content-scale, 1))`}
                style:font-weight={dados.visual.peso}
                style:font-style={dados.visual.italico ? 'italic' : 'normal'}
                style:letter-spacing={`calc(${dados.visual.espacamento}cqw * var(--deck-content-scale, 1) * var(--deck-slide-content-scale, 1))`}
                fill="black"
              >
                {linha}
              </text>
            {/if}
          {/each}
        </mask>
      </defs>
      <rect
        width="100%"
        height="100%"
        fill={dados.veu.cor}
        fill-opacity={dados.veu.opacidade}
        mask={`url(#${mascaraId})`}
      />
    </svg>
    {#if focoEditavel}
      <button
        type="button"
        class="vazado-foco"
        aria-label={`${rotuloAcessivel}. ${rotuloFoco}`}
        onclick={moverFocoPeloClique}
        onkeydown={moverFocoPeloTeclado}
      >
        <span
          class="vazado-foco-marcador"
          style:left={`${dados.fundo.foco.x * 100}%`}
          style:top={`${dados.fundo.foco.y * 100}%`}
          aria-hidden="true"
        ></span>
      </button>
    {/if}
  </div>
  {#if avisosFormula || statusImagem || erroMedicao}
    <div class="vazado-status" role="status">
      {[
        avisosFormula,
        statusImagem,
        erroMedicao ? (idioma.atual === 'en-US' ? 'Unable to fit the text.' : 'Não foi possível ajustar o texto.') : '',
      ]
        .filter(Boolean)
        .join(' ')}
    </div>
  {/if}
  <span
    bind:this={medidor}
    class="vazado-medidor"
    aria-hidden="true"
    style:font-family={familia}
    style:font-size={`calc(${dados.visual.tamanho}cqw * var(--deck-content-scale, 1) * var(--deck-slide-content-scale, 1))`}
    style:font-weight={dados.visual.peso}
    style:font-style={dados.visual.italico ? 'italic' : 'normal'}
    style:letter-spacing={`calc(${dados.visual.espacamento}cqw * var(--deck-content-scale, 1) * var(--deck-slide-content-scale, 1))`}
  >
    {linhas[0]}
  </span>
</div>

<style>
  .vazado {
    position: relative;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    isolation: isolate;
    border-radius: inherit;
    font-synthesis: weight style;
  }
  .vazado-cena {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: inherit;
  }
  .vazado-parallax-fundo {
    position: absolute;
    inset: 0;
    transform: translate3d(var(--vazado-parallax-x, 0px), var(--vazado-parallax-y, 0px), 0);
  }
  .vazado-fundo,
  .vazado-imagem,
  .vazado-imagem-movimento,
  .vazado-vinheta,
  .vazado-mascara {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .vazado.parallax-ativo .vazado-parallax-fundo {
    inset: -4%;
    transform: translate3d(var(--vazado-parallax-x, 0px), var(--vazado-parallax-y, 0px), 0) scale(1.08);
  }
  .vazado-imagem {
    display: block;
    object-fit: cover;
  }
  .vazado-imagem-movimento {
    display: none;
    object-fit: cover;
  }
  .vazado.usa-proxy-movimento .vazado-imagem {
    display: none;
  }
  .vazado.usa-proxy-movimento .vazado-imagem-movimento {
    display: block;
  }
  .vazado-fundo.ken-burns,
  .vazado-imagem.ken-burns {
    animation: vazado-ken-burns 12s ease-in-out infinite alternate;
    will-change: transform;
  }
  .vazado-imagem-movimento.ken-burns {
    animation: vazado-ken-burns 12s ease-in-out infinite alternate;
    will-change: transform;
  }
  .vazado.animar-entrada .vazado-cena {
    animation: vazado-entrada 560ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .vazado-vinheta {
    background: radial-gradient(ellipse at center, transparent 38%, #000 100%);
    pointer-events: none;
  }
  .vazado-mascara {
    overflow: visible;
  }
  .vazado-foco {
    position: absolute;
    inset: 0;
    z-index: var(--layer-slide-detail);
    width: 100%;
    height: 100%;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: inherit;
    background: transparent;
    cursor: crosshair;
    pointer-events: auto;
  }
  .vazado-foco-marcador {
    position: absolute;
    width: 16px;
    height: 16px;
    border: 2px solid white;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 0 1px var(--ink);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
  .vazado-medidor {
    position: absolute;
    visibility: hidden;
    white-space: pre;
    pointer-events: none;
  }
  .vazado-status {
    position: absolute;
    inset: auto 2cqw 2cqw;
    padding: 0.45cqw 0.7cqw;
    color: white;
    background: #000b;
    font: 600 calc(1.2cqw * var(--deck-content-scale, 1) * var(--deck-slide-content-scale, 1))/1.3 var(--font-ui);
    text-align: center;
  }
  .vazado.aba-oculta .vazado-fundo.ken-burns,
  .vazado.aba-oculta .vazado-imagem.ken-burns,
  .vazado.aba-oculta .vazado-imagem-movimento.ken-burns,
  .vazado.aba-oculta.animar-entrada .vazado-cena {
    animation-play-state: paused !important;
  }
  @keyframes vazado-ken-burns {
    from {
      transform: scale(1.02) translate3d(1%, 0.5%, 0);
    }
    to {
      transform: scale(1.22) translate3d(-2.5%, -1.5%, 0);
    }
  }
  @keyframes vazado-entrada {
    from {
      opacity: 0;
      transform: translateY(1.5%) scale(0.985);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  :global([data-presentation-static]) .vazado-fundo.ken-burns,
  :global([data-presentation-static]) .vazado-imagem.ken-burns,
  :global([data-presentation-static]) .vazado-imagem-movimento.ken-burns,
  :global([data-presentation-static]) .vazado.animar-entrada .vazado-cena {
    animation: none !important;
  }
  :global([data-presentation-static]) .vazado-parallax-fundo {
    transform: none !important;
  }
  /* cloneNode não copia pixels do canvas; a cópia estática usa a imagem original. */
  :global([data-presentation-static]) .vazado.usa-proxy-movimento .vazado-imagem {
    display: block;
  }
  :global([data-presentation-static]) .vazado.usa-proxy-movimento .vazado-imagem-movimento {
    display: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .vazado-fundo.ken-burns,
    .vazado-imagem.ken-burns,
    .vazado-imagem-movimento.ken-burns,
    .vazado.animar-entrada .vazado-cena {
      animation: none !important;
    }
    .vazado-parallax-fundo {
      transform: none !important;
    }
  }
  @media print {
    .vazado-fundo.ken-burns,
    .vazado-imagem.ken-burns,
    .vazado-imagem-movimento.ken-burns,
    .vazado.animar-entrada .vazado-cena {
      animation: none !important;
    }
    .vazado-parallax-fundo {
      transform: none !important;
    }
  }
</style>
