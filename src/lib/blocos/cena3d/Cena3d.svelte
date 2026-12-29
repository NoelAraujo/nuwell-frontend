<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { MotorCena3d } from '../../cenas3d/motor/contrato.ts';
  import '../../cenas3d/anotacaoKatex.ts';
  import type { EtapaMotor } from '../../cenas3d/tipos.ts';
  import { idioma } from '../../state/idioma.svelte';
  import { exportacaoEmAndamento, registrarPreparacaoFigura } from '../../tikz/exportacao';
  import { carregarConteudo, carregarDisciplinas, carregarMontagem, carregarMotor, urlDoPoster } from './carga.ts';
  import CartaoEtapa from './CartaoEtapa.svelte';
  import PalcoMockup from './PalcoMockup.svelte';
  import { accent } from '../../state/accent.svelte';
  import { tema } from '../../state/tema.svelte';
  import { chaveDoInstantaneo, obterInstantaneo } from './instantaneo.ts';
  import { instrucoesDaCamera } from './instrucoes.ts';
  import { disciplinasDe, nomesDasEtapas, tituloDaCena3d, type DadosCena3d } from './modelo.ts';
  import { pedirVaga } from './vagas.ts';

  let {
    dados,
    etapa = dados.etapa,
    estatico = false,
    apresentacao = false,
    ativo = true,
    projeto = '',
  }: {
    dados: DadosCena3d;
    etapa?: number;
    estatico?: boolean;
    apresentacao?: boolean;
    ativo?: boolean;
    /** Projeto de onde saem as imagens das camadas. */
    projeto?: string;
  } = $props();

  const AVISO_DE_DEMORA_MS = 400;
  /** Espera a animação de transição do slide (~150 ms) antes de inicializar o WebGL. */
  const ATRASO_ATIVACAO_WEBGL_MS = 180;
  const CARTAO_MARGEM = 20;
  // Imagens paradas: leves nas miniaturas, nítidas no PDF projetado ou impresso.
  const LARGURA_NA_MINIATURA = 320;
  const LARGURA_NA_TELA = 800;
  const LARGURA_NA_EXPORTACAO = 1600;

  let raiz = $state<HTMLElement>();
  let canvas = $state<HTMLCanvasElement>();
  let camadaPins = $state<HTMLElement>();
  let motor = $state.raw<MotorCena3d | null>(null);
  let etapasCarregadas = $state.raw<EtapaMotor[] | null>(null);
  let pronto = $state(false);
  let semWebgl = $state(false);
  let erroDeRede = $state(false);
  let demorou = $state(false);
  let tentativa = $state(0);
  let temVaga = $state(false);
  let exportando = $state(exportacaoEmAndamento());
  let visivel = $state(false);
  let alturaDoCartao = $state(0);
  let larguraDoBloco = $state(0);
  let alturaDoBloco = $state(0);
  let posterPronto = $state(false);
  let posterFalhou = $state(false);
  let instantaneo = $state<{ chave: string; url: string; largura: number } | null>(null);

  const en = $derived(idioma.atual === 'en-US');
  const titulo = $derived(tituloDaCena3d(dados));
  const nomes = $derived(nomesDasEtapas(dados));
  const etapaAtual = $derived(Math.max(0, Math.min(nomes.length - 1, etapa)));
  const gira = $derived(apresentacao && dados.girar);
  // Cenas com o que o motor não desenha são mostradas pelo mockup; miniaturas e PDF ficam com a aproximação dele.
  const usaPalco = $derived(!!dados.estudio && !estatico && !exportando);
  const temCena = $derived((!!dados.cena || !!dados.montagem) && !usaPalco);
  const querViver = $derived(temCena && ativo && visivel && !estatico && !exportando && !semWebgl);
  const vivo = $derived(querViver && temVaga);
  const cena = $derived(dados.cena);
  const montagem = $derived(dados.montagem);
  const urlPoster = $derived(!dados.cena || dados.montagem || posterFalhou ? null : urlDoPoster(dados.cena));
  const info = $derived.by(() => {
    const salva = dados.montagem?.etapas[etapaAtual];
    if (salva) return { nome: salva.nome, destaque: salva.destaque, nota: salva.nota, fase: salva.fase };
    const e = etapasCarregadas?.[etapaAtual];
    return e && { nome: e.name, destaque: e.badge, nota: e.note, fase: e.phase };
  });
  const textoAlternativo = $derived(`${titulo}${nomes[etapaAtual] ? `: ${nomes[etapaAtual]}` : ''}`);

  const cartaoVisivel = $derived(dados.notas && !!info?.nota);
  const reserva = $derived(cartaoVisivel ? alturaDoCartao + CARTAO_MARGEM : 0);
  // Duas casas bastam e evitam uma imagem nova a cada pixel de diferença.
  const formato = $derived({
    largura: exportando ? LARGURA_NA_EXPORTACAO : estatico ? LARGURA_NA_MINIATURA : LARGURA_NA_TELA,
    altura: Number((larguraDoBloco ? alturaDoBloco / larguraDoBloco : 9 / 16).toFixed(2)),
    cartao: Number((larguraDoBloco ? reserva / larguraDoBloco : 0).toFixed(2)),
  });

  // A imagem estática só vale se for da etapa e do conteúdo atuais.
  /** Peças com "cores do tema" leem o destaque ao serem montadas: trocar a cor remonta a cena. */
  const corDoTema = $derived(
    dados.montagem?.pecas.some((p) => p.params?.coresDoTema === true) ? `|${accent.value}|${tema.value}` : '',
  );
  const chaveAtual = $derived(chaveDoInstantaneo(dados, etapaAtual, formato, projeto) + corDoTema);
  const imagemEstatica = $derived(instantaneo?.chave === chaveAtual ? instantaneo.url : null);
  const precisaDeInstantaneo = $derived(
    temCena && !vivo && (visivel || exportando) && (!!dados.montagem || etapaAtual !== 0 || posterFalhou),
  );

  $effect(() => {
    if (!querViver) return;
    let liberar: (() => void) | undefined;
    // Ao navegar rápido entre slides no palco, o pôster já cobre a área; atrasar
    // o pedido de vaga evita compilar shaders WebGL em slides só de passagem.
    const timer = setTimeout(() => {
      liberar = pedirVaga((viva) => (temVaga = viva));
    }, ATRASO_ATIVACAO_WEBGL_MS);
    return () => {
      clearTimeout(timer);
      liberar?.();
      temVaga = false;
    };
  });

  // Motor, Three.js e a disciplina da cena baixam juntos; o pôster já está na tela enquanto isso.
  $effect(() => {
    void tentativa; // Tentar de novo recria o canvas e o motor.
    if (!vivo || !canvas || !camadaPins) return;
    const [alvo, pins] = [canvas, camadaPins];
    let cancelado = false;
    let instancia: MotorCena3d | null = null;
    erroDeRede = false;
    const demora = setTimeout(() => (demorou = true), AVISO_DE_DEMORA_MS);
    Promise.all([carregarMotor(), carregarMontagem(), carregarDisciplinas(untrack(() => disciplinasDe(dados)))])
      .then(([{ criarMotorCena3d }]) => {
        if (cancelado) return;
        instancia = criarMotorCena3d({
          canvas: alvo,
          camadaPins: pins,
          girar: untrack(() => gira),
          aoFalhar: () => {
            if (!cancelado) semWebgl = true;
          },
        });
        motor = instancia;
      })
      .catch(() => {
        if (!cancelado) erroDeRede = true;
      })
      .finally(() => clearTimeout(demora));
    return () => {
      cancelado = true;
      clearTimeout(demora);
      instancia?.destruir();
      motor = null;
      pronto = demorou = false;
      etapaMostrada = -1;
    };
  });

  $effect(() => {
    void cena;
    posterPronto = posterFalhou = false;
    etapasCarregadas = null;
  });

  // Troca de cena ou de montagem no mesmo bloco.
  let etapaMostrada = -1;
  $effect(() => {
    const m = motor;
    if (!m) return;
    void corDoTema;
    const [idDaCena, montada, doProjeto] = [cena, montagem, projeto];
    const inicial = untrack(() => etapaAtual);
    let cancelado = false;
    // A etapa só anima depois que a cena nova estiver montada.
    pronto = erroDeRede = false;
    const demora = setTimeout(() => (demorou = true), AVISO_DE_DEMORA_MS);
    (async () => {
      const conteudo = await carregarConteudo({ cena: idDaCena, montagem: montada }, doProjeto);
      if (cancelado || !conteudo) return;
      etapasCarregadas = conteudo.etapas;
      await m.carregar(conteudo, inicial);
      if (cancelado) return;
      etapaMostrada = inicial;
      pronto = true;
    })()
      .catch(() => {
        if (!cancelado) erroDeRede = true;
      })
      .finally(() => {
        clearTimeout(demora);
        if (!cancelado) demorou = false;
      });
    return () => {
      cancelado = true;
      clearTimeout(demora);
    };
  });

  // Avanço do slide: anima até a etapa com a duração do bloco.
  $effect(() => {
    const [m, indice] = [motor, etapaAtual];
    if (!m || !pronto || indice === etapaMostrada) return;
    etapaMostrada = indice;
    void m.irPara(
      indice,
      untrack(() => dados.transicao),
    );
  });

  // A cena se acomoda acima do cartão em vez de ficar por baixo dele.
  $effect(() => motor?.definirReserva(reserva));
  $effect(() => motor?.definirAtivo(ativo));
  $effect(() => motor?.definirGirar(gira));

  /**
   * O texto da etapa muda a altura do cartão, que só é medida um quadro depois e pode pedir outra imagem.
   * Com a aba oculta não há quadros: o temporizador garante que a espera termina.
   */
  const layoutMedido = () =>
    new Promise<void>((resolver) => {
      setTimeout(resolver, 250);
      requestAnimationFrame(() => requestAnimationFrame(() => resolver()));
    });

  /** A captura (PDF, HTML) espera a tarefa, o DOM que ela atualiza e a medida dele. Falhas não a interrompem. */
  function aguardarNaExportacao(tarefa: Promise<unknown>) {
    if (exportando) void registrarPreparacaoFigura(tarefa.then(tick).then(layoutMedido));
  }

  // Sem motor, o texto da etapa de uma cena pronta vem só do catálogo da disciplina. Miniaturas dispensam:
  // o texto não seria legível, e o catálogo baixaria antes da hora.
  $effect(() => {
    if (vivo || !(exportando || (visivel && !estatico)) || !dados.notas || !cena || montagem) return;
    const id = cena;
    let cancelado = false;
    const textos = Promise.all([carregarDisciplinas(disciplinasDe({ cena: id })), carregarMontagem()])
      .then(([disciplinas, { motorDeCena }]) => {
        const pronta = disciplinas.flatMap((d) => d.scenes).find((c) => c.id === id);
        if (!cancelado && pronta) etapasCarregadas = motorDeCena(pronta).etapas;
      })
      .catch(() => {
        // Sem rede fica só a imagem.
      });
    aguardarNaExportacao(textos);
    return () => (cancelado = true);
  });

  // Miniaturas, PDF e slides fora de vista: uma imagem por etapa, só quando o bloco aparece.
  $effect(() => {
    if (!precisaDeInstantaneo) return;
    const [chave, { largura }] = [chaveAtual, formato];
    const atual = untrack(() => instantaneo);
    if (atual?.chave === chave && atual.largura >= largura) return;
    const controller = new AbortController();
    const imagem = obterInstantaneo(
      untrack(() => dados),
      untrack(() => etapaAtual),
      untrack(() => formato),
      untrack(() => projeto),
      controller.signal,
    )
      .then((url) => {
        if (!controller.signal.aborted) instantaneo = { chave, url, largura };
      })
      .catch(() => {
        // Sem WebGL, cancelado ao fechar a mesa ou sem rede: o pôster continua valendo.
      });
    aguardarNaExportacao(imagem);
    return () => controller.abort();
  });

  $effect(() => {
    if (!raiz) return;
    const observador = new IntersectionObserver(([e]) => (visivel = e?.isIntersecting ?? false), {
      rootMargin: '200px',
    });
    observador.observe(raiz);
    const preparar = () => (exportando = true);
    const finalizar = () => (exportando = false);
    document.addEventListener('nuwell:preparar-figuras', preparar);
    document.addEventListener('nuwell:finalizar-exportacao', finalizar);
    return () => {
      observador.disconnect();
      document.removeEventListener('nuwell:preparar-figuras', preparar);
      document.removeEventListener('nuwell:finalizar-exportacao', finalizar);
    };
  });
</script>

<div
  class="cena3d"
  class:gira
  class:apresentacao
  bind:this={raiz}
  bind:clientWidth={larguraDoBloco}
  bind:clientHeight={alturaDoBloco}
  role="group"
  aria-label={textoAlternativo}
  data-pronto={pronto}
  data-etapa={etapaAtual}
  data-cena={dados.cena}
>
  {#if !posterPronto && !pronto && !imagemEstatica && !usaPalco}
    <div class="vazio" aria-hidden="true"><span>{titulo}</span></div>
  {/if}
  {#if urlPoster && !imagemEstatica}
    <img
      class="imagem"
      class:oculto={pronto}
      src={urlPoster}
      alt=""
      loading={exportando ? 'eager' : 'lazy'}
      decoding="async"
      onload={() => (posterPronto = true)}
      onerror={() => (posterFalhou = true)}
    />
  {/if}
  {#if imagemEstatica}
    <!-- O canvas é transparente: acesa, a foto apareceria como um rastro atrás da animação. -->
    <img class="imagem" class:oculto={pronto} src={imagemEstatica} alt="" decoding="async" />
  {/if}
  {#if vivo}
    {#key tentativa}
      <canvas
        class:pronto
        bind:this={canvas}
        role={gira ? 'application' : undefined}
        aria-hidden={gira ? undefined : 'true'}
        aria-label={gira ? instrucoesDaCamera(en) : undefined}
      ></canvas>
    {/key}
    <div class="pins" class:pronto bind:this={camadaPins}></div>
  {/if}

  {#if usaPalco && visivel && ativo}
    <PalcoMockup estudio={dados.estudio!} etapa={etapaAtual} girar={gira} {projeto} {reserva} />
  {/if}

  {#if cartaoVisivel && info}
    <CartaoEtapa conteudo={info} anunciar={vivo && apresentacao} bind:altura={alturaDoCartao} />
  {/if}

  {#if erroDeRede}
    <div class="aviso erro" role="alert">
      <span>{en ? 'Could not load the 3D scene.' : 'Não foi possível carregar a cena 3D.'}</span>
      <button type="button" onclick={() => tentativa++}>{en ? 'Try again' : 'Tentar de novo'}</button>
    </div>
  {:else if semWebgl && !estatico && !exportando && !usaPalco}
    <div class="aviso erro" class:comImagem={posterPronto || !!imagemEstatica} role="status">
      <span>
        {#if posterPronto || imagemEstatica}
          {en ? 'Static preview' : 'Imagem estática'}
        {:else}
          {en
            ? 'Could not start 3D. Check hardware acceleration or try a browser with WebGL 2.'
            : 'O 3D não iniciou. Confira a aceleração gráfica ou tente outro navegador com WebGL 2.'}
        {/if}
      </span>
      <button type="button" onclick={() => (semWebgl = false)}>
        {en ? 'Retry 3D' : 'Tentar 3D novamente'}
      </button>
    </div>
  {:else if demorou && !pronto}
    <div class="aviso carregando" role="status">
      <i aria-hidden="true"></i>{en ? 'Loading 3D scene…' : 'Carregando cena 3D…'}
    </div>
  {/if}
</div>

<style>
  .cena3d {
    position: relative;
    isolation: isolate;
    container-type: size;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    color: var(--ink);
  }
  .gira {
    cursor: grab;
  }
  .gira:active {
    cursor: grabbing;
  }
  .vazio {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 24px;
    text-align: center;
    background: color-mix(in srgb, currentColor 6%, transparent);
    font-weight: 600;
    font-size: min(calc(22px * var(--deck-slide-content-scale, 1) * var(--deck-content-scale, 1)), 14cqmin);
    opacity: 0.7;
  }
  .imagem,
  canvas,
  .pins {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  canvas:focus-visible {
    outline: 3px solid var(--accent, #3b5bdb);
    outline-offset: -3px;
  }
  .imagem {
    object-fit: contain;
  }
  /* O pôster sai só depois que o 3D terminou de aparecer por cima. */
  .imagem.oculto {
    opacity: 0;
    transition: opacity 0s 0.3s;
  }
  canvas,
  .pins {
    opacity: 0;
    transition: opacity 0.25s ease;
  }
  canvas.pronto,
  .pins.pronto {
    opacity: 1;
  }
  .pins {
    overflow: hidden;
    pointer-events: none;
  }
  .aviso {
    position: absolute;
    top: 10px;
    right: 10px;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100% - 20px);
    padding: 5px 11px;
    font-size: min(calc(13px * var(--deck-slide-content-scale, 1) * var(--deck-content-scale, 1)), max(11px, 6cqmin));
    color: #1c2540;
    background: rgb(255 255 255 / 0.92);
    border: 1px solid #c9d1e4;
    border-radius: 999px;
    pointer-events: none;
  }
  .erro {
    top: 50%;
    right: 50%;
    padding: 10px 14px;
    transform: translate(50%, -50%);
    pointer-events: auto;
    width: max-content;
    flex-wrap: wrap;
    justify-content: center;
    border-radius: 12px;
  }
  .erro.comImagem {
    top: 10px;
    right: 10px;
    transform: none;
  }
  .erro button {
    min-height: 0;
    padding: 4px 12px;
    font: inherit;
    font-weight: 600;
    color: #fff;
    background: var(--accent, #3b5bdb);
    border: 0;
    border-radius: 999px;
    cursor: pointer;
  }
  .erro button:focus-visible {
    outline: 2px solid var(--accent, #3b5bdb);
    outline-offset: 2px;
  }
  .carregando i {
    width: 10px;
    height: 10px;
    border: 2px solid #c9d1e4;
    border-top-color: #3b5bdb;
    border-radius: 50%;
    animation: gira-indicador 0.9s linear infinite;
  }
  @keyframes gira-indicador {
    to {
      transform: rotate(1turn);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    canvas,
    .pins {
      transition: none;
    }
    .carregando i {
      animation: none;
    }
  }
</style>
