<script lang="ts">
  import { untrack, flushSync } from 'svelte';
  import { criarReproducaoComparacao } from './reproducao';
  import type { DadosComparacao, LadoComparacao } from './modelo';
  import { urlImagemComparacao } from './referencias';
  import {
    enquadrarImagemComparacao,
    pontoDaImagemNoQuadro,
    anotacaoComparacaoVisivel,
    recorteInicialComparacao,
    caixaRotuloComparacao,
    fimConectorComparacao,
    percentualComparacao,
    organizarRotulosComparacao,
    type TamanhoComparacao,
    type RetanguloComparacao,
  } from './geometria';

  interface Props {
    dados: DadosComparacao;
    interativo?: boolean;
    ativo?: boolean;
    exploravel?: boolean;
    chave?: string;
    /** Contexto explícito para referências relativas; nunca usar o projeto global. */
    projeto?: string;
    /** Prévia controlada; a posição de execução nunca é gravada em `dados`. */
    posicao?: number;
    imageLoading?: 'eager' | 'lazy';
    previas?: Partial<Record<LadoComparacao, string>>;
    isolada?: LadoComparacao;
    sobrepor?: boolean;
    onposicao?: (value: number) => void;
    onmedida?: (info: {
      quadro: TamanhoComparacao;
      imagens: Partial<Record<LadoComparacao, RetanguloComparacao | null>>;
      rotulos: Record<string, RetanguloComparacao>;
    }) => void;
    idioma?: 'pt-BR' | 'en-US';
  }
  let {
    dados,
    interativo = false,
    ativo = true,
    exploravel = false,
    chave = '',
    projeto = '',
    posicao,
    previas = {},
    isolada,
    sobrepor = false,
    onposicao,
    onmedida,
    imageLoading = 'eager',
    idioma = 'pt-BR',
  }: Props = $props();
  let imprimindo = $state(false);
  let posicaoLocal = $state<number | undefined>();
  let tocando = $state(false);
  let reduzido = $state(false);
  let automaticoIniciado = $state(false);
  const motor = criarReproducaoComparacao(
    (value) => (posicaoLocal = value),
    (value) => (tocando = value),
  );
  const habilitado = $derived(Boolean(onposicao) || (interativo && ativo) || exploravel);
  const preCarregarAuto = $derived(interativo && ativo && dados.revelacao.modo === 'automatico' && !reduzido);
  let largura = $state(0);
  let altura = $state(0);
  type EstadoImagem = TamanhoComparacao & { estado: 'pronta' | 'indisponivel' };
  let estados = $state<Partial<Record<string, EstadoImagem>>>({});
  let medidas = $state<Partial<Record<string, TamanhoComparacao>>>({});
  const lados: LadoComparacao[] = ['revelada', 'inicial'];
  const quadro = $derived({ largura, altura });
  const percentual = $derived(
    percentualComparacao(
      imprimindo
        ? dados.revelacao.posicaoInicial
        : isolada
          ? isolada === 'inicial'
            ? 100
            : 0
          : (posicao ?? posicaoLocal ?? dados.revelacao.posicaoInicial),
    ),
  );
  const vertical = $derived(dados.revelacao.direcao === 'vertical');
  const vazio = $derived(!dados.inicial.imagem && !dados.revelada.imagem && !previas.inicial && !previas.revelada);
  const palavras = $derived(
    idioma === 'en-US'
      ? {
          comparacao: 'Comparison',
          vazia: 'Comparison without images.',
          ausente: 'Image not provided.',
          carregando: 'Loading image…',
          indisponivel: 'Image unavailable.',
          inicial: 'Initial image',
          revelada: 'Revealed image',
        }
      : {
          comparacao: 'Comparação',
          vazia: 'Comparação sem imagens.',
          ausente: 'Imagem não fornecida.',
          carregando: 'Carregando imagem…',
          indisponivel: 'Imagem indisponível.',
          inicial: 'Imagem inicial',
          revelada: 'Imagem revelada',
        },
  );
  const fontes = $derived(
    lados.map((lado) => {
      const camada = dados[lado];
      let src = '';
      let erro = false;
      try {
        src = previas[lado]?.startsWith('blob:') ? previas[lado]! : urlImagemComparacao(camada.imagem, projeto);
      } catch {
        erro = true;
      }
      const chave = `${lado}\u0000${projeto}\u0000${src || camada.imagem}`;
      const estado: 'ausente' | 'indisponivel' | 'carregando' | 'pronta' =
        !camada.imagem && !previas[lado] ? 'ausente' : erro ? 'indisponivel' : (estados[chave]?.estado ?? 'carregando');
      const geometria =
        estado === 'pronta' ? enquadrarImagemComparacao(estados[chave]!, quadro, camada.transformacao) : null;
      return { lado, camada, chave, src, estado, geometria };
    }),
  );
  const carregando = $derived(
    fontes.some(
      (fonte) => fonte.estado === 'carregando' && (fonte.lado === 'inicial' ? percentual > 0 : percentual < 100),
    ),
  );
  const anotacoes = $derived(
    organizarRotulosComparacao(
      dados.anotacoes.flatMap((anotacao) => {
        if (sobrepor) return [];
        const fonte = fontes.find((f) => f.lado === anotacao.camada);
        if (!fonte?.geometria) return [];
        const ponto = pontoDaImagemNoQuadro(anotacao.ponto, fonte.geometria);
        if (!anotacaoComparacaoVisivel(ponto, quadro, anotacao.camada, dados.revelacao.direcao, percentual)) return [];
        const caixa = caixaRotuloComparacao(anotacao.caixa, quadro, medidas[anotacao.id] ?? { largura: 0, altura: 0 });
        return [{ ...anotacao, ponto, caixa }];
      }),
      quadro,
    ).map((anotacao) => ({ ...anotacao, fim: fimConectorComparacao(anotacao.ponto, anotacao.caixa) })),
  );

  // Uma instância pode ser reaproveitada ao trocar slides. Não conservar estado de outras imagens/notas.
  $effect(() => {
    const chaves = fontes.map((fonte) => fonte.chave);
    const ids = dados.anotacoes.map((nota) => nota.id);
    const anteriores = untrack(() => estados);
    const tamanhos = untrack(() => medidas);
    if (Object.keys(anteriores).some((chave) => !chaves.includes(chave)))
      estados = Object.fromEntries(Object.entries(anteriores).filter(([chave]) => chaves.includes(chave)));
    if (Object.keys(tamanhos).some((id) => !ids.includes(id)))
      medidas = Object.fromEntries(Object.entries(tamanhos).filter(([id]) => ids.includes(id)));
  });
  let assinatura = '';
  $effect(() => {
    const atual = `${chave}:${ativo}:${interativo}:${dados.revelacao.direcao}:${dados.revelacao.posicaoInicial}:${dados.revelacao.modo}:${dados.revelacao.duracao}`;
    if (atual !== assinatura) {
      assinatura = atual;
      motor.pausar();
      posicaoLocal = undefined;
      automaticoIniciado = false;
    }
    if (!exploravel && !interativo) {
      motor.pausar();
      posicaoLocal = undefined;
    }
  });
  $effect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const atualizar = () => {
      reduzido = media.matches;
      if (media.matches) motor.pausar();
    };
    atualizar();
    media.addEventListener('change', atualizar);
    return () => media.removeEventListener('change', atualizar);
  });
  const prontoAuto = $derived(fontes.length === 2 && fontes.every((fonte) => fonte.estado === 'pronta'));
  $effect(() => {
    if (
      interativo &&
      ativo &&
      !reduzido &&
      dados.revelacao.modo === 'automatico' &&
      prontoAuto &&
      !automaticoIniciado
    ) {
      automaticoIniciado = true;
      untrack(() => motor.iniciar(dados.revelacao.posicaoInicial, dados.revelacao.duracao));
    }
    if (!ativo) motor.pausar();
  });
  $effect(() => {
    const antes = () => {
      motor.pausar();
      flushSync(() => (imprimindo = true));
    };
    const depois = () => flushSync(() => (imprimindo = false));
    window.addEventListener('beforeprint', antes);
    window.addEventListener('afterprint', depois);
    return () => {
      window.removeEventListener('beforeprint', antes);
      window.removeEventListener('afterprint', depois);
    };
  });
  $effect(() => () => motor.descartar());
  function mudarDivisao(value: number) {
    motor.pausar();
    automaticoIniciado = true;
    const p = percentualComparacao(value);
    if (onposicao) onposicao(p);
    else posicaoLocal = p;
  }
  function teclaDivisao(event: KeyboardEvent) {
    if (event.key === 'Escape' && exploravel && !interativo) {
      event.stopPropagation();
      event.preventDefault();
      motor.pausar();
      posicaoLocal = undefined;
      return;
    }
    const delta: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 };
    if (!(event.key in delta) && !['Home', 'End', ' '].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === ' ') {
      motor.pausar();
      return;
    }
    mudarDivisao(
      event.key === 'Home' ? 0 : event.key === 'End' ? 100 : percentual + delta[event.key]! * (event.shiftKey ? 10 : 1),
    );
  }
  function pararPropagacao(event: KeyboardEvent) {
    if (['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key))
      event.stopPropagation();
  }
  let ultimaMedida = '';
  $effect(() => {
    const info = {
      quadro,
      imagens: Object.fromEntries(fontes.map((fonte) => [fonte.lado, fonte.geometria])),
      rotulos: Object.fromEntries(anotacoes.map((nota) => [nota.id, nota.caixa])),
    };
    const assinatura = JSON.stringify(info);
    if (assinatura !== ultimaMedida) {
      ultimaMedida = assinatura;
      untrack(() => onmedida?.(info));
    }
  });
  function arrastarDivisao(event: PointerEvent) {
    if (!habilitado) return;
    event.preventDefault();
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement;
    input.focus();
    input.setPointerCapture(event.pointerId);
    const mover = (e: PointerEvent) => {
      const rect = input.getBoundingClientRect();
      mudarDivisao(
        percentualComparacao(
          (vertical ? (e.clientX - rect.left) / rect.width : (e.clientY - rect.top) / rect.height) * 100,
        ),
      );
    };
    mover(event);
    input.onpointermove = (e) => {
      if (input.hasPointerCapture(e.pointerId)) mover(e);
    };
    input.onpointerup = (e) => {
      input.releasePointerCapture(e.pointerId);
      input.onpointermove = null;
    };
  }
  function terminou(chave: string, imagem: HTMLImageElement, falhou = false) {
    if (!fontes.some((fonte) => fonte.chave === chave && fonte.src === imagem.getAttribute('src'))) return;
    estados = {
      ...estados,
      [chave]: {
        estado: falhou || !imagem.naturalWidth ? 'indisponivel' : 'pronta',
        largura: imagem.naturalWidth,
        altura: imagem.naturalHeight,
      },
    };
  }
  function conferirCache(node: HTMLImageElement, chave: string) {
    let ativo = true;
    queueMicrotask(() => {
      if (ativo && node.isConnected && node.complete) terminou(chave, node, !node.naturalWidth);
    });
    return {
      destroy: () => {
        ativo = false;
      },
    };
  }
  function medirRotulo(node: HTMLElement, id: string) {
    const medir = () => {
      const medida = { largura: node.offsetWidth, altura: node.offsetHeight };
      if (medidas[id]?.largura !== medida.largura || medidas[id]?.altura !== medida.altura)
        medidas = { ...medidas, [id]: medida };
    };
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(medir);
    });
    observer.observe(node);
    return {
      destroy: () => {
        observer.disconnect();
        cancelAnimationFrame(frame);
      },
    };
  }
  function areaEstado(lado: LadoComparacao): string {
    const tamanho = lado === 'inicial' ? percentual : 100 - percentual;
    const inicio = lado === 'inicial' ? 0 : percentual;
    return vertical
      ? `left:${inicio}%;width:${tamanho}%;top:0;height:100%`
      : `top:${inicio}%;height:${tamanho}%;left:0;width:100%`;
  }
</script>

<div
  class="comparacao"
  class:horizontal={!vertical}
  bind:clientWidth={largura}
  bind:clientHeight={altura}
  role="group"
  aria-label={`${palavras.comparacao}: ${dados.inicial.nome || palavras.inicial} / ${dados.revelada.nome || palavras.revelada}`}
  aria-busy={carregando}
  data-comparacao-posicao={percentual}
  data-comparacao-direcao={dados.revelacao.direcao}
  data-comparacao-estatica={!habilitado || imprimindo}
  data-comparacao-ativa={ativo}
  data-comparacao-interativa={interativo}
  data-comparacao-tocando={tocando}
>
  {#if vazio}
    <div class="comparacao-vazia">{palavras.vazia}</div>
  {:else}
    {#each fontes as fonte (fonte.lado)}
      {@const visivel = sobrepor || (fonte.lado === 'inicial' ? percentual > 0 : percentual < 100)}
      <div
        class="comparacao-camada"
        class:sobreposta={sobrepor && fonte.lado === 'inicial'}
        data-camada={fonte.lado}
        data-estado={fonte.estado}
        aria-hidden={!visivel}
        style:clip-path={fonte.lado === 'inicial' && !sobrepor
          ? recorteInicialComparacao(dados.revelacao.direcao, percentual)
          : undefined}
      >
        {#if fonte.src && (visivel || preCarregarAuto)}
          {#key fonte.chave}
            <img
              src={fonte.src}
              alt={fonte.camada.descricao || fonte.camada.nome || palavras[fonte.lado]}
              loading={imageLoading}
              decoding="async"
              draggable="false"
              use:conferirCache={fonte.chave}
              class:pronta={fonte.estado === 'pronta' && fonte.geometria !== null}
              style={fonte.geometria
                ? `left:${fonte.geometria.x}px;top:${fonte.geometria.y}px;width:${fonte.geometria.largura}px;height:${fonte.geometria.altura}px`
                : ''}
              onload={(event) => terminou(fonte.chave, event.currentTarget as HTMLImageElement)}
              onerror={(event) => terminou(fonte.chave, event.currentTarget as HTMLImageElement, true)}
            />
          {/key}
        {/if}
        {#if fonte.estado !== 'pronta' && visivel}
          <div class="comparacao-estado" style={areaEstado(fonte.lado)}><span>{palavras[fonte.estado]}</span></div>
        {/if}
      </div>
    {/each}
    <svg
      class="comparacao-conectores"
      viewBox={`0 0 ${largura || 1} ${altura || 1}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {#each anotacoes as anotacao (anotacao.id)}
        {#if medidas[anotacao.id]}<line
            x1={anotacao.ponto.x}
            y1={anotacao.ponto.y}
            x2={anotacao.fim.x}
            y2={anotacao.fim.y}
          />
          <circle cx={anotacao.ponto.x} cy={anotacao.ponto.y} data-ponto-anotacao={anotacao.id} />{/if}
      {/each}
    </svg>
    <div
      class="comparacao-divisao"
      class:vertical
      style={vertical ? `left:${percentual}%;top:0;height:100%` : `top:${percentual}%;left:0;width:100%`}
      aria-hidden="true"
    ></div>
    {#each fontes as fonte (fonte.lado)}
      {@const visivel = sobrepor || (fonte.lado === 'inicial' ? percentual > 0 : percentual < 100)}
      {#if visivel && (fonte.camada.nome.trim() || fonte.camada.credito.trim())}
        <div class="comparacao-identificacao" data-camada={fonte.lado}>
          {#if fonte.camada.nome.trim()}<span class="comparacao-nome" title={fonte.camada.nome}>
              {fonte.camada.nome}
            </span>{/if}
          {#if fonte.camada.credito.trim()}<span class="comparacao-credito" title={fonte.camada.credito}>
              {fonte.camada.credito}
            </span>{/if}
        </div>
      {/if}
    {/each}
    {#each anotacoes as anotacao (anotacao.id)}
      <span
        class="comparacao-anotacao"
        data-anotacao={anotacao.id}
        data-camada={anotacao.camada}
        data-sobreposto={anotacao.sobreposto || undefined}
        title={anotacao.texto}
        style:visibility={medidas[anotacao.id] ? 'visible' : 'hidden'}
        style:left={`${anotacao.caixa.x}px`}
        style:top={`${anotacao.caixa.y}px`}
        use:medirRotulo={anotacao.id}
      >
        {anotacao.texto}
      </span>
    {/each}
  {/if}
  {#if habilitado && !sobrepor && !isolada}
    <div
      class="comparacao-alca"
      class:vertical
      style:left={vertical ? `clamp(20px, ${percentual}%, calc(100% - 20px))` : '50%'}
      style:top={vertical ? '50%' : `clamp(20px, ${percentual}%, calc(100% - 20px))`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="m8 8-4 4 4 4m8-8 4 4-4 4" />
      </svg>
    </div>
    <input
      class="comparacao-slider swiper-no-swiping"
      type="range"
      min="0"
      max="100"
      value={percentual}
      aria-label={idioma === 'en-US' ? 'Comparison divider' : 'Divisão da comparação'}
      aria-valuetext={`${Math.round(100 - percentual)}%`}
      onpointerdown={arrastarDivisao}
      oninput={(event) => mudarDivisao(Number(event.currentTarget.value))}
      onkeydown={teclaDivisao}
    />
  {/if}
  {#if habilitado && !onposicao}
    {@const reproduzir = tocando
      ? idioma === 'en-US'
        ? 'Pause'
        : 'Pausar'
      : idioma === 'en-US'
        ? 'Play reveal'
        : 'Reproduzir revelação'}
    <div class="comparacao-acoes">
      <button
        aria-label={reproduzir}
        title={reproduzir}
        onclick={(event) => {
          event.stopPropagation();
          automaticoIniciado = true;
          if (tocando) motor.pausar();
          else
            motor.iniciar(percentual > 0 ? percentual : dados.revelacao.posicaoInicial || 100, dados.revelacao.duracao);
        }}
        onkeydown={pararPropagacao}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          {#if tocando}<path d="M9 5v14M15 5v14" />{:else}<path d="m8 5 11 7-11 7Z" />{/if}
        </svg>
      </button>
      <button
        aria-label={idioma === 'en-US' ? 'Restart' : 'Reiniciar'}
        title={idioma === 'en-US' ? 'Restart' : 'Reiniciar'}
        onclick={(event) => {
          event.stopPropagation();
          mudarDivisao(dados.revelacao.posicaoInicial);
        }}
        onkeydown={pararPropagacao}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 10a9 9 0 1 1 2 9M3 4v6h6" />
        </svg>
      </button>
    </div>
  {/if}
</div>

<style>
  .comparacao {
    position: relative;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    isolation: isolate;
    background: var(--blk-fundo, var(--panel));
    color: var(--blk-cor, var(--deck-ink));
    font-family: var(--font-ui);
    font-size: var(--deck-font-secundario, var(--deck-font-sm));
    line-height: 1.2;
    text-align: left;
  }
  .comparacao-acoes {
    position: absolute;
    bottom: 8px;
    left: 50%;
    transform: translateX(-50%);
  }
  .comparacao-acoes button {
    font: inherit;
    min-height: 0;
    padding: 0.25em 0.5em;
    border: 1px solid var(--deck-ink);
    border-radius: 0.2em;
    background: var(--panel);
    color: var(--deck-ink);
    white-space: nowrap;
    cursor: pointer;
  }
  .comparacao-acoes {
    display: flex;
    gap: 4px;
    max-width: 100%;
  }
  .comparacao-acoes button {
    display: grid;
    place-items: center;
    flex: none;
    width: 30px;
    height: 30px;
    padding: 5px;
  }
  .comparacao-acoes button svg {
    width: 18px;
    height: 18px;
  }
  .comparacao-acoes button:hover {
    background: var(--deck-ink);
    color: var(--panel);
  }
  .comparacao-acoes button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media print {
    .comparacao-acoes,
    .comparacao-slider,
    .comparacao-alca {
      display: none;
    }
  }
  .comparacao-camada {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: var(--panel);
  }
  .comparacao-camada::before {
    content: '';
    position: absolute;
    inset: 0;
    background: var(--blk-fundo, transparent);
  }
  .comparacao-camada.sobreposta {
    opacity: 0.5;
  }
  .comparacao-alca {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 36px;
    height: 36px;
    border: 2px solid var(--deck-ink);
    border-radius: 50%;
    background: var(--panel);
    color: var(--deck-ink);
    display: grid;
    place-items: center;
    pointer-events: none;
  }
  .comparacao-alca svg {
    width: 24px;
    height: 24px;
    transform: rotate(90deg);
  }
  .comparacao-alca.vertical svg {
    transform: none;
  }
  .comparacao-slider {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: ew-resize;
    touch-action: none;
  }
  .horizontal .comparacao-slider {
    cursor: ns-resize;
  }
  .comparacao:has(.comparacao-slider:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .comparacao-camada img {
    position: absolute;
    display: block;
    max-width: none;
    max-height: none;
    visibility: hidden;
    object-fit: fill;
    user-select: none;
    pointer-events: none;
  }
  .comparacao-camada img.pronta {
    visibility: visible;
  }
  .comparacao-vazia,
  .comparacao-estado {
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    text-align: center;
    background: var(--blk-fundo, var(--panel));
    color: var(--blk-secundaria, var(--deck-muted));
  }
  .comparacao-vazia {
    inset: 0;
    padding: 0.5em;
  }
  .comparacao-estado span {
    max-width: 100%;
    max-height: 100%;
    overflow: hidden;
    overflow-wrap: anywhere;
    padding: 0.4em;
  }
  .comparacao-divisao {
    position: absolute;
    background: var(--deck-ink);
    height: 0.06em;
    pointer-events: none;
    transform: translateY(-50%);
  }
  .comparacao-divisao.vertical {
    width: 0.06em;
    transform: translateX(-50%);
  }
  .comparacao-nome,
  .comparacao-credito,
  .comparacao-anotacao {
    box-sizing: border-box;
    margin: 0;
    padding: 0.22em 0.45em;
    border-radius: 0.18em;
    background: var(--panel);
    color: var(--blk-cor, var(--deck-ink));
    font: inherit;
    overflow-wrap: anywhere;
    pointer-events: none;
  }
  .comparacao-identificacao {
    position: absolute;
    top: 0.35em;
    left: 0.35em;
    max-width: 45%;
    max-height: calc(100% - 0.7em);
    overflow: hidden;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.15em;
    pointer-events: none;
  }
  .comparacao-identificacao[data-camada='revelada'] {
    left: auto;
    right: 0.35em;
    align-items: flex-end;
  }
  .horizontal .comparacao-identificacao[data-camada='revelada'] {
    top: auto;
    bottom: 0.35em;
  }
  .comparacao-nome,
  .comparacao-credito {
    max-width: 100%;
    overflow: hidden;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
  .comparacao-conectores {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    pointer-events: none;
    fill: var(--panel);
    stroke: var(--deck-ink);
    stroke-width: 0.06em;
  }
  .comparacao-conectores circle {
    r: 0.13em;
  }
  .comparacao-anotacao {
    position: absolute;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    width: max-content;
    max-width: min(60%, 24em);
    max-height: 100%;
    overflow: hidden;
    white-space: pre-wrap;
    border: 1px solid var(--deck-ink);
  }
  .comparacao-anotacao[data-camada='inicial'] {
    background: var(--deck-ink);
    color: var(--panel);
  }
</style>
