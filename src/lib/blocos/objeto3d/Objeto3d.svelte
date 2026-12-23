<script lang="ts" module>
  import type { DadosObjeto3d } from './modelo';
  export interface ControleObjeto3d {
    capturar: (proporcao?: number) => Promise<Blob>;
    camera: () => DadosObjeto3d['camera'];
    restaurar: () => void;
  }

  /** Teclas do enquadramento: [azimute, elevação, zoom] aplicados à câmera. */
  const TECLAS_DE_CAMERA: Record<string, [number, number, number]> = {
    ArrowLeft: [-5, 0, 1],
    ArrowRight: [5, 0, 1],
    ArrowUp: [0, 5, 1],
    ArrowDown: [0, -5, 1],
    '+': [0, 0, 0.9],
    '=': [0, 0, 0.9],
    '-': [0, 0, 1.1],
  };
</script>

<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { reservarCenaViva } from '../../three/cena-viva';
  import { abrirAssetObjeto3d, enviarAssetObjeto3d } from './arquivos';
  import { pontoDoPonteiro, limitar } from './geometria';
  import { copiarComRotulos, dimensoesDoPoster } from './poster';
  import { colaboracao } from '../../colaboracao/registro.svelte';
  import Rotulo3d from './Rotulo3d.svelte';
  import type { VetorObjeto3d } from './modelo';
  import type { RotuloProjetado } from './cena';

  let {
    dados,
    projeto = '',
    ativo = true,
    estatico = false,
    apresentacao = false,
    editavel = false,
    modo = 'camera',
    oncontrole,
    onpronto,
    onponto,
    onchange,
    onconfigurar,
    oncatalogos,
  }: {
    dados: DadosObjeto3d;
    projeto?: string;
    ativo?: boolean;
    estatico?: boolean;
    apresentacao?: boolean;
    editavel?: boolean;
    modo?: 'camera' | 'rotulos' | 'modelo';
    oncontrole?: (controle: ControleObjeto3d | null) => void;
    onpronto?: (clipes: string[]) => void;
    onponto?: (ponto: VetorObjeto3d) => void;
    onchange?: (patch: Partial<DadosObjeto3d>) => void;
    onconfigurar?: () => void;
    oncatalogos?: () => void;
  } = $props();

  let host: HTMLDivElement, canvas: HTMLCanvasElement;
  let motor = $state.raw<Awaited<ReturnType<typeof import('./cena').criarCena>> | null>(null);

  // Ambiente e visibilidade.
  let largura = $state(1),
    altura = $state(1),
    visivel = $state(false),
    aba = $state(true),
    reduzido = $state(false),
    exportando = $state(false);
  // Carregamento e interação.
  let cancelado = $state(false),
    arquivoDesenhado = $state('');
  let erro = $state(''),
    carregando = $state(false),
    progresso = $state(0),
    pronto = $state(false),
    tentativa = $state(0),
    interagir = $state(false),
    pausado = $state(false);
  let avisos = $state<string[]>([]),
    confirmarPeso = $state<((sim: boolean) => void) | null>(null);
  let projetados = $state<RotuloProjetado[]>([]);
  let controller: AbortController | null = null,
    versao = 0,
    quadro = 0,
    ultimo = 0;
  let arrastoModelo: { id: number; x: number; y: number; orientacao: VetorObjeto3d } | null = null;

  let poster = $state('');
  const imagemPoster = $derived(dados.poster?.imagem ?? '');
  $effect(() => {
    void colaboracao.ativos;
    const referencia = imagemPoster,
      nome = projeto;
    poster = '';
    if (!referencia || !nome) return;
    let ativo = true,
      liberar = () => {};
    void abrirAssetObjeto3d(referencia, nome)
      .then((aberto) => {
        if (!ativo) aberto.liberar();
        else ({ url: poster, liberar } = aberto);
      })
      .catch(() => {});
    return () => {
      ativo = false;
      liberar();
    };
  });
  const manual = $derived(
    Boolean(motor) &&
      ativo &&
      !estatico &&
      !exportando &&
      (editavel ? modo === 'camera' : (apresentacao || interagir) && dados.camera.permitirGiro),
  );
  const temMovimento = $derived(dados.rotacao.modo === 'automatica' || Boolean(dados.animacao.clipe));
  const animar = $derived(
    !reduzido && !pausado && !estatico && !exportando && (apresentacao || editavel) && temMovimento,
  );
  const mostrarCanvas = $derived(
    pronto && arquivoDesenhado === dados.modelo.arquivo && !erro && !estatico && !exportando,
  );
  /** Rótulos visíveis agora (os escondidos atrás do modelo ou fora do quadro ficam de fora), com a projeção no quadro. */
  const rotulosProjetados = $derived(
    dados.rotulos.flatMap((rotulo) => {
      const ponto = projetados.find((p) => p.id === rotulo.id);
      return ponto?.visivel ? [{ rotulo, ponto }] : [];
    }),
  );

  function parar() {
    if (quadro) cancelAnimationFrame(quadro);
    quadro = 0;
    ultimo = 0;
  }

  function desenhar(agora = performance.now()) {
    quadro = 0;
    if (!motor || !ativo || !visivel || !aba || exportando) return;
    const dt = ultimo ? (agora - ultimo) / 1000 : 0;
    ultimo = agora;
    try {
      projetados = motor.desenhar(dados, largura, altura, dt, animar, manual);
      arquivoDesenhado = dados.modelo.arquivo;
      pronto = true;
    } catch (e) {
      erro = e instanceof Error ? e.message : 'Não foi possível desenhar o modelo.';
      desligar();
      return;
    }
    if (animar) quadro = requestAnimationFrame(desenhar);
  }

  function invalidar() {
    if (!quadro) quadro = requestAnimationFrame(desenhar);
  }

  function desligar() {
    versao++;
    parar();
    controller?.abort();
    controller = null;
    motor?.descartar();
    motor = null;
    carregando = false;
    confirmarPeso?.(false);
    confirmarPeso = null;
    oncontrole?.(null);
  }

  function cancelarCarregamento() {
    cancelado = true;
    desligar();
  }

  function alternarInteracao() {
    if (!interagir) {
      interagir = true;
      return;
    }
    const camera = motor?.cameraAtual();
    interagir = false;
    // Guardado agora: o envio do pôster termina depois, e até lá o slide da tela pode ser outro.
    const gravar = onchange;
    if (!camera || !gravar) return;
    if (dados.poster && JSON.stringify(camera) === JSON.stringify(dados.camera)) return;
    gravar({ camera });
    if (!motor || !projeto) return;
    const proporcao = largura > 0 && altura > 0 ? largura / altura : 16 / 9;
    const tamanho = dimensoesDoPoster(proporcao);
    const pontos = motor.desenhar({ ...dados, camera }, tamanho.largura, tamanho.altura, 0, false, false);
    const copia = copiarComRotulos(canvas, host, largura, dados.rotulos, pontos);
    invalidar();
    copia.toBlob((blob) => {
      if (!blob) return;
      void enviarAssetObjeto3d(projeto, 'imagens', blob)
        .then((imagem) => {
          gravar({ camera, poster: { imagem, proporcao } });
        })
        .catch(() => {
          // A câmera já foi salva; se o envio do poster falhar, o enquadramento permanece preservado.
        });
    }, 'image/png');
  }

  function restaurarEnquadramento() {
    motor?.restaurar();
    pausado = true;
    invalidar();
  }

  /** O que a cena precisa saber do bloco; respostas de uma cena que já foi trocada (`seq` velho) são ignoradas. */
  function criarPonte(seq: number, abortar: AbortController) {
    return {
      invalidar,
      camera: (camera: DadosObjeto3d['camera']) => {
        if (seq !== versao || !editavel || modo !== 'camera' || !onchange) return false;
        onchange({ camera });
        return true;
      },
      interagir: () => {
        if (dados.rotacao.pausarAoInteragir) pausado = true;
      },
      perda: (e: Error) => {
        if (seq === versao) {
          erro = e.message;
          desligar();
        }
      },
      progresso: (n: number) => {
        if (seq === versao) progresso = n;
      },
      aviso: (motivos: string[]) =>
        new Promise<boolean>((resolve) => {
          if (abortar.signal.aborted) {
            resolve(false);
            return;
          }
          avisos = motivos;
          confirmarPeso = resolve;
        }),
    };
  }

  async function ligar() {
    const seq = ++versao,
      abortar = new AbortController();
    controller?.abort();
    controller = abortar;
    erro = '';
    avisos = [];
    carregando = true;
    cancelado = false;
    if (arquivoDesenhado !== dados.modelo.arquivo) pronto = false;
    progresso = 0;
    pausado = false;
    try {
      const { criarCena, tentarNovamente } = await import('./cena');
      if (seq !== versao) return;
      if (tentativa) tentarNovamente();
      const aberto = await abrirAssetObjeto3d(dados.modelo.arquivo, projeto);
      const novo = await criarCena(canvas, aberto.url, dados, abortar.signal, criarPonte(seq, abortar)).finally(
        aberto.liberar,
      );
      if (seq !== versao) {
        novo.descartar();
        return;
      }
      motor = novo;
      carregando = false;
      onpronto?.(novo.stats.clipes);
      oncontrole?.({
        capturar,
        camera: () => novo.cameraAtual(),
        restaurar: () => {
          novo.restaurar();
          pausado = true;
          invalidar();
        },
      });
      invalidar();
    } catch (e) {
      if (seq === versao && !abortar.signal.aborted) {
        erro = e instanceof Error ? e.message : 'WebGL indisponível. Use o poster ou tente novamente.';
        carregando = false;
      }
    }
  }

  /** Só o arquivo (texto) decide se a cena precisa ser refeita; girar, mudar a câmera ou a luz só redesenha. */
  const arquivo = $derived(dados.modelo.arquivo);

  $effect(() => {
    void projeto;
    void tentativa;
    void colaboracao.ativos;
    if (!arquivo || !projeto || !ativo || !visivel || !aba || estatico || exportando) return;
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
  $effect(() => {
    void JSON.stringify(dados);
    void largura;
    void altura;
    void manual;
    void animar;
    if (motor) invalidar();
  });

  /** PNG do enquadramento restaurado, com os rótulos visíveis desenhados por cima. */
  async function capturar(proporcao = largura / altura): Promise<Blob> {
    if (!motor || carregando || erro) throw new Error(erro || 'Aguarde o modelo antes de aplicar.');
    const tamanho = dimensoesDoPoster(proporcao);
    motor.restaurar();
    const pontos = motor.desenhar(dados, tamanho.largura, tamanho.altura, 0, false, false);
    const copia = copiarComRotulos(canvas, host, largura, dados.rotulos, pontos);
    invalidar();
    return new Promise((resolve, reject) =>
      copia.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Falha ao gerar o poster.'))), 'image/png'),
    );
  }

  function moverRotulo(id: string, caixa: { x: number; y: number }) {
    onchange?.({ rotulos: dados.rotulos.map((item) => (item.id === id ? { ...item, caixa } : item)) });
  }

  function inicio(e: PointerEvent) {
    if (!(manual || editavel)) return;
    e.stopPropagation();
    canvas.focus();
    if (!editavel || modo === 'camera') return;
    e.preventDefault();
    if (modo === 'rotulos') {
      const p = pontoDoPonteiro(e.clientX, e.clientY, canvas.getBoundingClientRect());
      const ponto = motor?.escolher(p.x, p.y);
      if (ponto) onponto?.(ponto);
    }
    if (modo === 'modelo') {
      canvas.setPointerCapture(e.pointerId);
      arrastoModelo = { id: e.pointerId, x: e.clientX, y: e.clientY, orientacao: { ...dados.modelo.orientacao } };
    }
  }

  /** Arrastar o modelo gira a orientação salva: vertical em x (até 180°), horizontal em y (até 360°). */
  function mover(e: PointerEvent) {
    if (!arrastoModelo) return;
    e.preventDefault();
    e.stopPropagation();
    const retangulo = canvas.getBoundingClientRect(),
      a = arrastoModelo;
    const x = limitar(a.orientacao.x + ((e.clientY - a.y) / retangulo.height) * 180, -180, 180);
    const y = limitar(a.orientacao.y + ((e.clientX - a.x) / retangulo.width) * 360, -180, 180);
    onchange?.({ modelo: { ...dados.modelo, orientacao: { ...a.orientacao, x, y } } });
  }

  function fim() {
    if (arrastoModelo && canvas.hasPointerCapture(arrastoModelo.id)) canvas.releasePointerCapture(arrastoModelo.id);
    arrastoModelo = null;
  }

  function tecla(e: KeyboardEvent) {
    if (!manual || !motor) return;
    const passo = TECLAS_DE_CAMERA[e.key];
    if (e.key !== 'Home' && !passo) return;
    e.preventDefault();
    e.stopPropagation();
    if (passo) motor.moverCamera(...passo);
    else restaurarEnquadramento();
  }

  onMount(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)'),
      print = matchMedia('print');
    const movimento = () => {
      reduzido = media.matches;
      invalidar();
    };
    const impressao = () => {
      exportando = print.matches;
    };
    const visibilidade = () => {
      aba = !document.hidden;
      if (!aba) parar();
    };
    const preparar = () => {
        exportando = true;
      },
      finalizar = () => {
        exportando = false;
      };
    movimento();
    visibilidade();
    media.addEventListener('change', movimento);
    print.addEventListener('change', impressao);
    document.addEventListener('visibilitychange', visibilidade);
    document.addEventListener('nuwell:preparar-figuras', preparar);
    document.addEventListener('nuwell:finalizar-exportacao', finalizar);
    const resize = new ResizeObserver(([e]) => {
      largura = e!.contentRect.width;
      altura = e!.contentRect.height;
      fim();
    });
    resize.observe(host);
    const intersection = new IntersectionObserver(([e]) => {
      visivel = Boolean(e?.isIntersecting);
    });
    intersection.observe(host);
    return () => {
      desligar();
      resize.disconnect();
      intersection.disconnect();
      media.removeEventListener('change', movimento);
      print.removeEventListener('change', impressao);
      document.removeEventListener('visibilitychange', visibilidade);
      document.removeEventListener('nuwell:preparar-figuras', preparar);
      document.removeEventListener('nuwell:finalizar-exportacao', finalizar);
    };
  });
</script>

<div
  class="objeto3d"
  bind:this={host}
  data-pronto={mostrarCanvas}
  data-live={Boolean(motor)}
  style:background={dados.fundo.tipo === 'tema' ? dados.fundo.cor || 'var(--panel)' : 'transparent'}
>
  {#if poster}<img
      class="object3d-poster"
      class:oculto={mostrarCanvas}
      src={poster}
      alt={dados.modelo.nome || 'Objeto 3D'}
    />{/if}
  <canvas
    bind:this={canvas}
    class:oculto={!mostrarCanvas}
    style:touch-action={manual || editavel ? 'none' : 'auto'}
    role={manual ? 'application' : 'img'}
    aria-label={manual
      ? 'Girar objeto 3D. Setas giram, mais e menos aproximam, Home restaura.'
      : dados.modelo.nome || 'Objeto 3D'}
    tabindex={manual || editavel ? 0 : -1}
    onpointerdown={inicio}
    onpointermove={mover}
    onpointerup={fim}
    onpointercancel={fim}
    onlostpointercapture={fim}
    onkeydown={tecla}
    onwheel={(e) => {
      if (manual) e.stopPropagation();
    }}
  ></canvas>
  {#if mostrarCanvas}
    <svg class="object3d-linhas" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {#each rotulosProjetados as item (item.rotulo.id)}<line
          x1={item.ponto.x * 100}
          y1={item.ponto.y * 100}
          x2={item.rotulo.caixa.x * 100}
          y2={item.rotulo.caixa.y * 100}
        />{/each}
    </svg>
    {#each rotulosProjetados as item (item.rotulo.id)}
      <Rotulo3d
        rotulo={item.rotulo}
        {largura}
        {altura}
        retanguloDoCanvas={() => canvas.getBoundingClientRect()}
        editavel={editavel && modo === 'rotulos'}
        aomudar={(caixa) => moverRotulo(item.rotulo.id, caixa)}
      />
    {/each}
  {/if}
  {#if !dados.modelo.arquivo}<div class="object3d-status">
      Objeto 3D{#if onconfigurar}<div class="object3d-escolher">
          <button
            type="button"
            onclick={(e) => {
              e.stopPropagation();
              onconfigurar?.();
            }}
          >
            Escolher modelo
          </button>{#if oncatalogos}<button
              type="button"
              onclick={(e) => {
                e.stopPropagation();
                oncatalogos?.();
              }}
            >
              Catálogos
            </button>{/if}
        </div>{:else}<span>Abra Configurar bloco para escolher um modelo GLB ou FBX.</span>{/if}
    </div>
  {:else if !estatico && !exportando}
    {#if erro}<div class="object3d-status" role="status">
        {erro}<button type="button" onclick={() => tentativa++}>Tentar novamente</button>
      </div>
    {:else if avisos.length && confirmarPeso}<div class="object3d-status" role="status">
        Modelo pesado para este aparelho: {avisos.join('; ')}.<button
          type="button"
          onclick={() => {
            confirmarPeso?.(true);
            confirmarPeso = null;
          }}
        >
          Abrir mesmo assim
        </button><button type="button" onclick={cancelarCarregamento}>Cancelar carregamento</button>
      </div>
    {:else if carregando && !mostrarCanvas}<div class="object3d-status" role="status">
        Carregando modelo… {Math.round(progresso * 100)}%<progress
          max="1"
          value={progresso}
          aria-label="Carregamento do modelo"
        ></progress><button type="button" onclick={cancelarCarregamento}>Cancelar carregamento</button>
      </div>{/if}
    {#if cancelado && !motor && !carregando && !erro}<div class="object3d-status">
        <button type="button" onclick={() => tentativa++}>Carregar modelo</button>
      </div>{/if}
    {#if pronto && motor}<div class="object3d-acoes">
        {#if !apresentacao && !editavel && dados.camera.permitirGiro}<button
            type="button"
            aria-pressed={interagir}
            onclick={(e) => {
              e.stopPropagation();
              alternarInteracao();
            }}
          >
            {interagir ? 'Concluir interação' : 'Interagir com objeto'}
          </button>{/if}
        {#if manual}<button
            type="button"
            onclick={(e) => {
              e.stopPropagation();
              restaurarEnquadramento();
            }}
          >
            Restaurar enquadramento
          </button>{/if}
        {#if pausado && !reduzido && temMovimento}<button
            type="button"
            onclick={(e) => {
              e.stopPropagation();
              pausado = false;
              invalidar();
            }}
          >
            Retomar animação
          </button>{/if}
      </div>{/if}
  {/if}
  {#if dados.credito.exigeAtribuicao}<div class="object3d-credito">
      {[dados.credito.autor, dados.credito.licenca, dados.credito.fonte].filter(Boolean).join(' · ') ||
        'Crédito pendente'}
    </div>{/if}
</div>

<style>
  .objeto3d {
    position: relative;
    /* Avisos, botões e rótulos saturam numa fração do bloco (`cqmin`), para o zoom não cortá-los. */
    container-type: size;
    isolation: isolate;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    color: var(--ink);
  }
  canvas,
  .object3d-poster,
  .object3d-linhas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  canvas:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -3px;
  }
  .oculto {
    visibility: hidden;
  }
  .object3d-linhas {
    pointer-events: none;
    overflow: visible;
  }
  .object3d-linhas line {
    stroke: var(--ink);
    stroke-width: 1.5;
    vector-effect: non-scaling-stroke;
  }
  .object3d-escolher {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .object3d-status {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    flex-direction: column;
    padding: 16px;
    text-align: center;
    background: color-mix(in srgb, var(--panel) 90%, transparent);
    font-size: min(calc(14px * var(--deck-slide-content-scale, 1) * var(--deck-content-scale, 1)), max(10px, 8cqmin));
  }
  .object3d-acoes {
    position: absolute;
    right: 8px;
    bottom: 28px;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-width: calc(100% - 16px);
  }
  button {
    color: var(--ink);
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 6px 10px;
    font: inherit;
    font-size: min(calc(12px * var(--deck-slide-content-scale, 1) * var(--deck-content-scale, 1)), max(9px, 7cqmin));
    cursor: pointer;
  }
  button:hover {
    background: var(--hover, var(--panel));
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .object3d-credito {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    background: var(--panel);
    color: var(--ink);
    padding: 3px 8px;
    overflow-wrap: anywhere;
    font-size: min(calc(10px * var(--deck-slide-content-scale, 1) * var(--deck-content-scale, 1)), max(8px, 5cqmin));
  }
  @media print {
    canvas,
    .object3d-linhas,
    :global(.object3d-rotulo),
    .object3d-acoes,
    .object3d-status {
      display: none !important;
    }
    .object3d-poster {
      visibility: visible !important;
    }
  }
</style>
