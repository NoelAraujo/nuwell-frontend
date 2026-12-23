<script lang="ts">
  import { limitarConteudo } from '../../actions/limitarConteudo';
  import { contentScale } from '../../zoom/contentScale.svelte';
  import { DURACAO_PADRAO_RELOGIO, type DadosRelogio } from './modelo';

  let {
    dados,
    interativo = true,
    idioma = 'pt-BR',
    cresce = false,
  }: {
    dados: DadosRelogio;
    interativo?: boolean;
    idioma?: 'pt-BR' | 'en-US';
    /** A linha da grade acompanha a altura do conteúdo: só a largura limita o texto. */
    cresce?: boolean;
  } = $props();

  const ingles = $derived(idioma === 'en-US');
  const totalSegundos = $derived(Math.max(1, dados.duracaoSegundos ?? DURACAO_PADRAO_RELOGIO));

  let agora = $state(new Date());
  let restantes = $state(DURACAO_PADRAO_RELOGIO);
  let rodando = $state(false);

  $effect(() => {
    // Atualiza o contador inicial quando o modo ou duração muda.
    void dados.modo;
    const dur = totalSegundos;
    rodando = false;
    restantes = dur;
  });

  $effect(() => {
    if (dados.modo === 'relogio') {
      agora = new Date();
      const id = setInterval(() => {
        agora = new Date();
      }, 1000);
      return () => clearInterval(id);
    }

    if (!rodando) return;

    const id = setInterval(() => {
      if (restantes <= 1) {
        restantes = 0;
        rodando = false;
      } else {
        restantes -= 1;
      }
    }, 1000);
    return () => clearInterval(id);
  });

  function formatarCronometro(seg: number): string {
    const h = Math.floor(seg / 3600);
    const m = Math.floor((seg % 3600) / 60);
    const s = seg % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  const textoHora = $derived.by(() => {
    const opts: Intl.DateTimeFormatOptions = {
      hour: '2-digit',
      minute: '2-digit',
      ...(dados.mostrarSegundos !== false ? { second: '2-digit' } : {}),
      hour12: Boolean(dados.formato12h),
    };
    return new Intl.DateTimeFormat(idioma, opts).format(agora);
  });

  const textoData = $derived.by(() => {
    if (!dados.mostrarData) return '';
    return new Intl.DateTimeFormat(idioma, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(agora);
  });

  const progresso = $derived(
    dados.modo === 'cronometro' ? Math.max(0, Math.min(100, (restantes / totalSegundos) * 100)) : 100,
  );
  const encerrado = $derived(dados.modo === 'cronometro' && restantes <= 0);

  function alternar() {
    if (restantes <= 0) restantes = totalSegundos;
    rodando = !rodando;
  }

  function reiniciar() {
    rodando = false;
    restantes = totalSegundos;
  }

  function pararEvento(evento: Event) {
    evento.stopPropagation();
  }

  function aoClicar(acao: () => void) {
    return (evento: MouseEvent) => {
      evento.stopPropagation();
      acao();
    };
  }
</script>

<div
  class="d-relogio-block"
  class:is-finished={encerrado}
  data-relogio-modo={dados.modo}
  use:limitarConteudo={{
    ativo: !contentScale.conteudoPodePassar,
    escala: contentScale.value,
    eixo: cresce ? 'largura' : 'ambos',
    conteudo: JSON.stringify([dados, encerrado, interativo]),
  }}
>
  {#if dados.titulo?.trim()}
    <p class="d-relogio-titulo">{dados.titulo}</p>
  {/if}

  <time class="d-relogio-display" aria-live="off">
    {dados.modo === 'relogio' ? textoHora : formatarCronometro(restantes)}
  </time>

  {#if dados.modo === 'relogio' && textoData}
    <p class="d-relogio-data">{textoData}</p>
  {/if}

  {#if dados.modo === 'cronometro'}
    <div class="d-relogio-bar" aria-hidden="true">
      <div class="d-relogio-bar-fill" style:width={`${progresso}%`}></div>
    </div>

    {#if encerrado}
      <p class="d-relogio-aviso">{ingles ? 'Time is up!' : 'Tempo esgotado!'}</p>
    {/if}

    {#if interativo}
      <div class="d-relogio-controls">
        <button
          type="button"
          class="d-relogio-btn d-relogio-btn--primary"
          onpointerdown={pararEvento}
          onmousedown={pararEvento}
          onclick={aoClicar(alternar)}
        >
          {rodando ? (ingles ? 'Pause' : 'Pausar') : ingles ? 'Start' : 'Iniciar'}
        </button>
        <button
          type="button"
          class="d-relogio-btn"
          onpointerdown={pararEvento}
          onmousedown={pararEvento}
          onclick={aoClicar(reiniciar)}
        >
          {ingles ? 'Reset' : 'Reiniciar'}
        </button>
      </div>
    {/if}
  {/if}
</div>

<style>
  .d-relogio-block {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1.1cqw;
    width: 100%;
    height: 100%;
    padding: 1.8cqw;
    border-radius: var(--deck-radius, 0.8cqw);
    background: var(--surface-sunken);
    border: 1px solid var(--line-soft);
    text-align: center;
    overflow: hidden;
  }

  .d-relogio-block.is-finished {
    border-color: var(--danger);
    background: var(--danger-soft);
  }

  .d-relogio-titulo {
    margin: 0;
    color: var(--deck-muted);
    font-size: var(--deck-font-subtitulo);
    font-weight: 600;
  }

  .d-relogio-display {
    font-family: var(--font-mono);
    font-size: calc(7.5cqw * var(--deck-content-scale, 1) * var(--deck-slide-content-scale, 1));
    font-weight: 700;
    letter-spacing: -0.03em;
    line-height: 1;
    color: var(--deck-ink);
    font-variant-numeric: tabular-nums;
  }

  .d-relogio-block.is-finished .d-relogio-display {
    color: var(--danger);
  }

  .d-relogio-data {
    margin: 0;
    color: var(--deck-muted);
    font-size: var(--deck-font-corpo);
    text-transform: capitalize;
  }

  .d-relogio-bar {
    width: min(72%, 34cqw);
    height: 0.55cqw;
    border-radius: var(--radius-pill);
    background: var(--line);
    overflow: hidden;
  }

  .d-relogio-bar-fill {
    height: 100%;
    background: var(--accent);
    transition: width 0.3s linear;
  }

  .d-relogio-block.is-finished .d-relogio-bar-fill {
    background: var(--danger);
  }

  .d-relogio-aviso {
    margin: 0;
    color: var(--danger);
    font-size: var(--deck-font-corpo);
    font-weight: 700;
  }

  .d-relogio-controls {
    display: flex;
    align-items: center;
    gap: 0.7cqw;
    margin-top: 0.3cqw;
  }

  .d-relogio-btn {
    padding: 0.45cqw 1.2cqw;
    min-height: 0;
    border-radius: var(--radius-pill);
    border: 1px solid var(--line-strong);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--deck-font-secundario);
    font-weight: 600;
    cursor: pointer;
  }

  .d-relogio-btn:hover {
    background: var(--surface-hover);
  }

  .d-relogio-btn--primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--ink-inverse);
  }

  .d-relogio-btn--primary:hover {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
  }

  .d-relogio-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .d-relogio-bar-fill {
      transition: none;
    }
  }
</style>
