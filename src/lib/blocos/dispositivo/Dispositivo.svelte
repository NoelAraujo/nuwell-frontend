<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { reservarCenaViva } from '../../three/cena-viva';
  import { PADROES_DISPOSITIVO } from './modelo';
  import type { DadosDispositivo } from './modelo';
  import { urlImagemDispositivo } from './arquivos';
  import { imagemLocalReativa } from '../../projetos/imagemLocalReativa.svelte';
  import {
    deslocamentoDoArrasto,
    flutuacao,
    giroDoArrasto,
    inclinacaoDoPonteiro,
    limitar,
    LIMITE_DESLOCAMENTO,
    LIMITE_GIRO_ESPECTADOR,
    LIMITE_POSE,
    passoDoTeclado,
  } from './gestos';
  let {
    dados,
    projeto = '',
    ativo = true,
    estatico = false,
    apresentacao = false,
    editavel = false,
    modo = 'girar',
    onchange,
    oncaptura,
  }: {
    dados: DadosDispositivo;
    projeto?: string;
    ativo?: boolean;
    estatico?: boolean;
    apresentacao?: boolean;
    editavel?: boolean;
    modo?: 'girar' | 'mover';
    onchange?: (patch: Partial<DadosDispositivo>) => void;
    oncaptura?: (capturar: ((proporcao?: number) => Promise<Blob>) | null) => void | (() => void);
  } = $props();
  let host: HTMLDivElement, canvas: HTMLCanvasElement;
  let visivel = $state(false),
    abaVisivel = $state(true),
    reduzido = $state(false),
    impressao = $state(false),
    exportando = $state(false),
    posterMemoria = $state('');
  const somentePoster = $derived(impressao || exportando);
  let interagir = $state(false),
    aviso = $state(''),
    erro = $state(''),
    carregando = $state(false),
    pronto = $state(false),
    tentativa = $state(0);
  let largura = $state(0),
    altura = $state(0),
    larguraAssentada = $state(0),
    alturaAssentada = $state(0),
    snapshot = $state(''),
    assinaturaDesenhada = $state(''),
    estruturaDesenhada = $state('');
  // Redimensionar (zoom, arrasto) não pode recriar a cena a cada passo: nos blocos estáticos a proporção só vale depois de assentar.
  const assinatura = $derived(
    JSON.stringify([dados, Math.round((larguraAssentada / Math.max(1, alturaAssentada)) * 100)]),
  );
  const assinaturaDados = $derived(JSON.stringify(dados));
  let dadosDesenhados = $state('');
  let temporizadorTamanho = 0;
  let motor = $state.raw<Awaited<ReturnType<typeof import('./motor').criarMotor>> | null>(null);
  let texturasPendentes: Promise<void> = Promise.resolve();
  let chaveTexturas = '';
  let abortar: AbortController | null = null,
    quadro = 0,
    versao = 0;
  let yaw = 0,
    pitch = 0,
    hoverX = 0,
    hoverY = 0;
  let arrasto: { id: number; x: number; y: number; yaw: number; pitch: number; dx: number; dy: number } | null = null;
  const descricao = $derived(
    [dados.telas.principal.alt, dados.telas.secundaria?.alt].filter(Boolean).join('. ') || 'Dispositivo',
  );
  const manual = $derived(editavel || ((apresentacao || interagir) && !dados.comportamento.travar));
  const posterLocal = imagemLocalReativa(() => ({ projeto, referencia: dados.poster?.imagem ?? '' }));
  const posterPersistido = $derived(
    dados.poster?.imagem ? posterLocal.resolver(urlImagemDispositivo(dados.poster.imagem, projeto)) : '',
  );
  const poster = $derived(somentePoster && posterMemoria ? posterMemoria : posterPersistido);
  const TOLERANCIA_PROPORCAO_POSTER = 0.015;
  /** O poster só vale na proporção em que foi gerado. Fora dela, mostrá-lo (com `contain`) o deixava pequeno e miúdo até a cena ao vivo ocupar o bloco e "pular". */
  function naProporcaoDoPoster(largura: number, altura: number): boolean {
    return Math.abs((dados.poster?.proporcao ?? 1) - largura / Math.max(1, altura)) <= TOLERANCIA_PROPORCAO_POSTER;
  }
  const posterServe = $derived(larguraAssentada > 0 && naProporcaoDoPoster(larguraAssentada, alturaAssentada));
  const precisaCena = $derived(
    !estatico || ((!poster || !naProporcaoDoPoster(larguraAssentada, alturaAssentada)) && snapshot !== assinatura),
  );
  function parar() {
    if (quadro) cancelAnimationFrame(quadro);
    quadro = 0;
  }
  function renderizar(agora = performance.now()) {
    quadro = 0;
    if (!motor || !ativo || !abaVisivel || !visivel || somentePoster) return;
    const flutuar = !reduzido && dados.comportamento.flutuar && (apresentacao || editavel);
    const oscilacao = flutuar ? flutuacao(agora) : { rotacao: 0, inclinacao: 0, altura: 0 };
    try {
      motor.desenhar(
        dados,
        largura,
        altura,
        dados.pose.rotacao + yaw + hoverX + oscilacao.rotacao,
        dados.pose.inclinacao + pitch + hoverY + oscilacao.inclinacao,
        oscilacao.altura,
      );
      assinaturaDesenhada = assinatura;
      estruturaDesenhada = estrutura;
      dadosDesenhados = assinaturaDados;
      pronto = true;
      if (estatico) {
        snapshot = assinatura;
        return;
      }
      if (flutuar) quadro = requestAnimationFrame(renderizar);
    } catch (e) {
      erro = e instanceof Error ? e.message : 'WebGL indisponível.';
      desligar();
    }
  }
  function invalidar() {
    if (!quadro) quadro = requestAnimationFrame(renderizar);
  }
  function desligar() {
    versao++;
    parar();
    abortar?.abort();
    abortar = null;
    motor?.descartar();
    motor = null;
    carregando = false;
    fim();
  }
  async function ligar() {
    const seq = ++versao;
    abortar?.abort();
    const controller = new AbortController();
    abortar = controller;
    carregando = true;
    erro = '';
    try {
      const modulo = await import('./motor');
      if (seq !== versao) return;
      if (tentativa) modulo.tentarNovamente();
      const novo = await modulo.criarMotor(canvas, dados, projeto, controller.signal, (e) => {
        if (seq === versao) {
          erro = e.message;
          desligar();
        }
      });
      if (seq !== versao) {
        novo.descartar();
        return;
      }
      motor = novo;
      chaveTexturas = chaveDasTelas(dados);
      aviso = novo.avisos.join(' ');
      erro = '';
      carregando = false;
      invalidar();
    } catch (e) {
      if (seq === versao && !controller.signal.aborted) {
        erro = e instanceof Error ? e.message : 'WebGL indisponível.';
        carregando = false;
      }
    }
  }
  // Trocar textura preserva malhas, ambiente e câmera. A abertura articula a tampa sem refazer o modelo; outros materiais remontam o modelo.
  const estrutura = $derived(JSON.stringify([dados.aparelho, dados.orientacao, dados.cor, dados.reflexo]));
  // Um canvas de uma versão anterior não pode encobrir o poster recém-aplicado.
  // Só a proporção mudou (redimensionamento): o último quadro continua valendo, escalado por object-fit, até o novo ficar pronto.
  const imagemAtual = $derived(
    pronto &&
      (assinaturaDesenhada === assinatura ||
        dadosDesenhados === assinaturaDados ||
        (motor !== null && estruturaDesenhada === estrutura)),
  );
  $effect(() => {
    void estrutura;
    void tentativa;
    void projeto;
    if (!ativo || !abaVisivel || !visivel || !precisaCena || somentePoster) return;
    const liberar = reservarCenaViva(
      host,
      () => {
        void untrack(ligar);
      },
      desligar,
    );
    return () => {
      liberar();
      desligar();
    };
  });
  const chaveDasTelas = (d: DadosDispositivo) =>
    JSON.stringify([
      d.telas.principal.imagem,
      d.telas.principal.ajuste,
      d.telas.secundaria?.imagem,
      d.telas.secundaria?.ajuste,
    ]);
  const telas = $derived(chaveDasTelas(dados));
  $effect(() => {
    const chave = telas,
      atual = motor;
    if (!atual || chaveTexturas === chave) return;
    chaveTexturas = chave;
    texturasPendentes = atual
      .trocarTelas(untrack(() => dados))
      .then(() => {
        if (motor === atual && telas === chave) {
          aviso = atual.avisos.join(' ');
          erro = '';
          invalidar();
        }
      })
      .catch((e) => {
        if (motor === atual && telas === chave && e?.name !== 'AbortError') erro = String(e.message || e);
      });
  });
  $effect(() => {
    void dados;
    void largura;
    void altura;
    void reduzido;
    if (motor) invalidar();
  });
  $effect(() => {
    void ativo;
    yaw = pitch = hoverX = hoverY = 0;
    fim();
  });
  async function capturar(proporcao?: number): Promise<Blob> {
    await texturasPendentes;
    if (!motor || carregando || erro) return Promise.reject(new Error(erro || 'Aguarde a prévia do dispositivo.'));
    const aspecto = proporcao && proporcao > 0 ? proporcao : largura / altura;
    const w = aspecto >= 1 ? 1200 : 1200 * aspecto,
      h = aspecto >= 1 ? 1200 / aspecto : 1200;
    motor.desenhar(dados, w, h);
    const resultado = new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Não foi possível gerar o poster.'))),
        'image/png',
      ),
    );
    invalidar();
    return resultado;
  }
  onMount(() => {
    const limparCaptura = oncaptura?.(capturar);
    const media = matchMedia('(prefers-reduced-motion: reduce)'),
      print = matchMedia('print');
    const movimento = () => {
      reduzido = media.matches;
      hoverX = hoverY = 0;
      invalidar();
    };
    const prepararPoster = () => {
      if (imagemAtual && !erro && (!posterPersistido || !naProporcaoDoPoster(largura, altura)))
        posterMemoria = canvas.toDataURL('image/png');
    };
    const imprimir = () => {
      if (print.matches) prepararPoster();
      impressao = print.matches;
    };
    const prepararExportacao = () => {
      prepararPoster();
      exportando = true;
    };
    const finalizarExportacao = () => {
      exportando = false;
      posterMemoria = '';
    };
    document.addEventListener('nuwell:preparar-figuras', prepararExportacao);
    document.addEventListener('nuwell:finalizar-exportacao', finalizarExportacao);
    const visibilidade = () => {
      abaVisivel = !document.hidden;
      if (!abaVisivel) parar();
    };
    movimento();
    imprimir();
    visibilidade();
    media.addEventListener('change', movimento);
    print.addEventListener('change', imprimir);
    document.addEventListener('visibilitychange', visibilidade);
    const resize = new ResizeObserver(([entry]) => {
      largura = entry!.contentRect.width;
      altura = entry!.contentRect.height;
      fim();
      clearTimeout(temporizadorTamanho);
      const assentar = () => {
        larguraAssentada = largura;
        alturaAssentada = altura;
      };
      if (!larguraAssentada || !estatico) assentar();
      else temporizadorTamanho = window.setTimeout(assentar, 180);
    });
    resize.observe(host);
    const observer = new IntersectionObserver(([entry]) => {
      visivel = Boolean(entry?.isIntersecting);
    });
    observer.observe(host);
    return () => {
      clearTimeout(temporizadorTamanho);
      resize.disconnect();
      observer.disconnect();
      media.removeEventListener('change', movimento);
      print.removeEventListener('change', imprimir);
      document.removeEventListener('visibilitychange', visibilidade);
      document.removeEventListener('nuwell:preparar-figuras', prepararExportacao);
      document.removeEventListener('nuwell:finalizar-exportacao', finalizarExportacao);
      desligar();
      if (limparCaptura) limparCaptura();
      else oncaptura?.(null);
    };
  });
  function inicio(e: PointerEvent) {
    if (!manual || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    canvas.focus();
    canvas.setPointerCapture(e.pointerId);
    arrasto = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      yaw,
      pitch,
      dx: dados.deslocamento.x,
      dy: dados.deslocamento.y,
    };
  }
  function arrastar(e: PointerEvent, atual: NonNullable<typeof arrasto>) {
    e.preventDefault();
    e.stopPropagation();
    const ponto = { x: e.clientX, y: e.clientY },
      caixa = canvas.getBoundingClientRect();
    if (modo === 'mover' && editavel) {
      onchange?.({ deslocamento: deslocamentoDoArrasto(atual, ponto, caixa) });
      return;
    }
    const giro = giroDoArrasto(atual, ponto, caixa);
    if (!editavel) {
      yaw = giro.yaw;
      pitch = giro.pitch;
      return;
    }
    onchange?.({
      pose: {
        ...dados.pose,
        rotacao: limitar(dados.pose.rotacao + giro.yaw - yaw, -LIMITE_POSE.rotacao, LIMITE_POSE.rotacao),
        inclinacao: limitar(
          dados.pose.inclinacao + giro.pitch - pitch,
          -LIMITE_POSE.inclinacao,
          LIMITE_POSE.inclinacao,
        ),
      },
    });
    atual.x = e.clientX;
    atual.y = e.clientY;
  }
  function mover(e: PointerEvent) {
    if (arrasto) {
      arrastar(e, arrasto);
      invalidar();
      return;
    }
    if (reduzido || !dados.comportamento.inclinarComMouse || !(apresentacao || editavel)) return;
    const inclinacao = inclinacaoDoPonteiro({ x: e.clientX, y: e.clientY }, canvas.getBoundingClientRect());
    hoverX = inclinacao.x;
    hoverY = inclinacao.y;
    invalidar();
  }
  function fim() {
    if (arrasto && canvas?.hasPointerCapture(arrasto.id)) canvas.releasePointerCapture(arrasto.id);
    arrasto = null;
  }
  function restaurar(e: MouseEvent | KeyboardEvent) {
    if (!manual) return;
    e.preventDefault();
    e.stopPropagation();
    yaw = pitch = hoverX = hoverY = 0;
    if (editavel)
      onchange?.({
        tamanho: PADROES_DISPOSITIVO.tamanho,
        deslocamento: { ...PADROES_DISPOSITIVO.deslocamento },
        pose: { ...dados.pose, rotacao: PADROES_DISPOSITIVO.rotacao, inclinacao: PADROES_DISPOSITIVO.inclinacao },
      });
    invalidar();
  }
  function tecla(e: KeyboardEvent) {
    if (!manual) return;
    if (e.key === 'Home') {
      restaurar(e);
      return;
    }
    const passo = passoDoTeclado(e.key);
    if (!passo) return;
    e.preventDefault();
    e.stopPropagation();
    if (editavel && modo === 'mover')
      onchange?.({
        deslocamento: {
          x: limitar(dados.deslocamento.x + passo.x / 100, -LIMITE_DESLOCAMENTO, LIMITE_DESLOCAMENTO),
          y: limitar(dados.deslocamento.y + passo.y / 100, -LIMITE_DESLOCAMENTO, LIMITE_DESLOCAMENTO),
        },
      });
    else if (editavel)
      onchange?.({
        pose: {
          ...dados.pose,
          rotacao: limitar(dados.pose.rotacao + passo.x, -LIMITE_POSE.rotacao, LIMITE_POSE.rotacao),
          inclinacao: limitar(dados.pose.inclinacao + passo.y, -LIMITE_POSE.inclinacao, LIMITE_POSE.inclinacao),
        },
      });
    else {
      yaw = limitar(yaw + passo.x, -LIMITE_GIRO_ESPECTADOR.yaw, LIMITE_GIRO_ESPECTADOR.yaw);
      pitch = limitar(pitch + passo.y, -LIMITE_GIRO_ESPECTADOR.pitch, LIMITE_GIRO_ESPECTADOR.pitch);
    }
    invalidar();
  }
</script>

<div class="dispositivo" data-fundo={dados.fundo} data-pronto={imagemAtual} data-live={Boolean(motor)} bind:this={host}>
  {#if poster && (posterServe || somentePoster)}<img
      class="device-poster"
      src={poster}
      alt={descricao}
      class:oculto={imagemAtual && !erro && !somentePoster}
    />{/if}
  <canvas
    bind:this={canvas}
    class:oculto={!imagemAtual || Boolean(erro) || somentePoster}
    class:manual
    style:touch-action={manual ? 'none' : 'auto'}
    role={manual ? 'application' : 'img'}
    aria-label={manual ? 'Girar dispositivo. Use as setas; Home restaura o enquadramento.' : descricao}
    tabindex={manual ? 0 : -1}
    onpointerdown={inicio}
    onpointermove={mover}
    onpointerup={fim}
    onpointercancel={fim}
    onlostpointercapture={fim}
    onpointerleave={() => {
      hoverX = hoverY = 0;
      invalidar();
    }}
    ondblclick={restaurar}
    onkeydown={tecla}
  ></canvas>
  {#if erro}<div class="device-status" role="status">
      <span>{erro}</span><button type="button" onclick={() => tentativa++}>Tentar novamente</button>
    </div>
  {:else if aviso}<div class="device-status" role="status">
      {aviso}<button type="button" onclick={() => tentativa++}>Tentar novamente</button>
    </div>
  {:else if carregando && !imagemAtual}<span class="device-status" role="status">Carregando dispositivo…</span>{/if}
  {#if !estatico && !apresentacao && !editavel && !dados.comportamento.travar}<button
      type="button"
      class="device-interact"
      aria-pressed={interagir}
      onclick={(e) => {
        e.stopPropagation();
        interagir = !interagir;
      }}
    >
      {interagir ? 'Concluir interação' : 'Interagir com dispositivo'}
    </button>{/if}
</div>

<style>
  .dispositivo {
    container-type: size;
    width: 100%;
    height: 100%;
    min-height: 0;
    position: relative;
    overflow: hidden;
    isolation: isolate;
  }
  .dispositivo[data-fundo='claro'] {
    background: #f2f4f7;
  }
  .dispositivo[data-fundo='escuro'] {
    background: #171a20;
  }
  .dispositivo[data-fundo='degrade'] {
    background: linear-gradient(140deg, #e1e8ef, #f8f5ed);
  }
  canvas,
  .device-poster {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  canvas.manual {
    cursor: grab;
  }
  canvas.manual:active {
    cursor: grabbing;
  }
  canvas:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -3px;
  }
  .oculto {
    visibility: hidden;
  }
  .device-status {
    position: absolute;
    inset: auto 8px 8px;
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: center;
    color: var(--ink);
    background: var(--panel);
    padding: 8px;
    font-size: min(calc(12px * var(--deck-slide-content-scale, 1) * var(--deck-content-scale, 1)), max(9px, 7cqmin));
  }
  .device-status button,
  .device-interact {
    color: var(--ink);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 6px 10px;
  }
  .device-interact {
    position: absolute;
    right: 8px;
    bottom: 8px;
    font-size: min(calc(12px * var(--deck-slide-content-scale, 1) * var(--deck-content-scale, 1)), max(9px, 7cqmin));
  }
  @media print {
    canvas,
    .device-status,
    .device-interact {
      display: none !important;
    }
    .device-poster {
      visibility: visible !important;
    }
  }
</style>
