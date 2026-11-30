<script lang="ts">
  import { criarReproducaoComparacao } from '../../blocos/comparacao/reproducao';
  import Comparacao from '../../blocos/comparacao/Comparacao.svelte';
  import {
    pontoDoQuadroNaImagem,
    pontoDaImagemNoQuadro,
    type TamanhoComparacao,
    type RetanguloComparacao,
  } from '../../blocos/comparacao/geometria';
  import type { LadoComparacao, PontoComparacao } from '../../blocos/comparacao/modelo';
  import { uiComparacao as ui } from './ui.svelte';
  import { sessaoEstudio } from '../sessao.svelte';
  import { untrack } from 'svelte';
  import { estadoEstudio } from '../../state/editorStudio.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import { autossave } from '../../projetos/autossave.svelte';
  import { slugDoTitulo } from '../../deck/projetos';
  import { editor } from '../../state/editor.svelte';
  import ComparacaoControles from './ComparacaoControles.svelte';
  let { modo = 'previa', ferramenta = 'comparisonImages' }: { modo?: 'previa' | 'controles'; ferramenta?: string } =
    $props();
  const dados = $derived(sessaoEstudio.rascunho?.type === 'comparacao' ? sessaoEstudio.rascunho.data : null);
  let root = $state<HTMLDivElement>();
  let geometria = $state.raw<{
    quadro: TamanhoComparacao;
    imagens: Partial<Record<LadoComparacao, RetanguloComparacao | null>>;
    rotulos?: Record<string, RetanguloComparacao>;
  }>({ quadro: { largura: 0, altura: 0 }, imagens: {} });
  const nota = $derived(dados?.anotacoes.find((n) => n.id === ui.notaId));
  const caixaExibida = $derived(nota ? geometria.rotulos?.[nota.id] : undefined);
  const ponto = $derived(
    nota && geometria.imagens[nota.camada] ? pontoDaImagemNoQuadro(nota.ponto, geometria.imagens[nota.camada]!) : null,
  );
  const motor = criarReproducaoComparacao((value) => (ui.posicao = value));
  const pt = (a: string, b: string) => (idioma.atual === 'en-US' ? b : a);
  function local(event: PointerEvent): PontoComparacao {
    const rect = root!.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  }
  function drag(event: PointerEvent, tipo: 'imagem' | 'ponto' | 'caixa') {
    if (ui.ocupado || !dados) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const start = local(event),
      offset = { ...dados[ui.lado].transformacao.deslocamento };
    const mover = (e: PointerEvent) => {
      const p = local(e);
      if (tipo === 'imagem')
        ui.alterarTransformacao({
          deslocamento: {
            x: Math.max(-0.5, Math.min(0.5, offset.x + p.x - start.x)),
            y: Math.max(-0.5, Math.min(0.5, offset.y + p.y - start.y)),
          },
        });
      else if (tipo === 'caixa')
        ui.alterarAnotacao({ caixa: { x: Math.max(0, Math.min(1, p.x)), y: Math.max(0, Math.min(1, p.y)) } });
      else if (nota && geometria.imagens[nota.camada]) {
        const q = pontoDoQuadroNaImagem(
          { x: p.x * geometria.quadro.largura, y: p.y * geometria.quadro.altura },
          geometria.imagens[nota.camada]!,
        );
        ui.alterarAnotacao({ ponto: { x: Math.max(0, Math.min(1, q.x)), y: Math.max(0, Math.min(1, q.y)) } });
      }
    };
    target.onpointermove = (e) => {
      if (target.hasPointerCapture(e.pointerId)) mover(e);
    };
    target.onpointerup = (e) => {
      target.releasePointerCapture(e.pointerId);
      target.onpointermove = null;
    };
  }
  function adicionar(event: MouseEvent) {
    if (!dados || ui.ocupado || !root) return;
    event.stopPropagation();
    const image = geometria.imagens[ui.lado];
    if (!image) {
      ui.erro = pt('Escolha uma imagem antes de anotar.', 'Choose an image first.');
      return;
    }
    const rect = root.getBoundingClientRect();
    const p =
      event.detail === 0
        ? { x: 0.5, y: 0.5 }
        : pontoDoQuadroNaImagem(
            {
              x: ((event.clientX - rect.left) / rect.width) * geometria.quadro.largura,
              y: ((event.clientY - rect.top) / rect.height) * geometria.quadro.altura,
            },
            image,
          );
    if (p.x < 0 || p.y < 0 || p.x > 1 || p.y > 1) {
      ui.erro = pt('Clique dentro da imagem.', 'Click inside the image.');
      return;
    }
    ui.adicionarAnotacao(p);
  }
  function key(event: KeyboardEvent, tipo: 'ponto' | 'caixa') {
    if (!nota || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const p = { ...nota[tipo] },
      step = event.shiftKey ? 0.05 : 0.01;
    if (event.key === 'ArrowLeft') p.x -= step;
    if (event.key === 'ArrowRight') p.x += step;
    if (event.key === 'ArrowUp') p.y -= step;
    if (event.key === 'ArrowDown') p.y += step;
    ui.alterarAnotacao({ [tipo]: { x: Math.max(0, Math.min(1, p.x)), y: Math.max(0, Math.min(1, p.y)) } });
  }
  export function testar() {
    motor.pausar();
    ui.adicionando = false;
    ui.alinhando = false;
    ui.isolada = false;
    if (!dados) return;
    ui.posicao = dados.revelacao.posicaoInicial;
    if (dados.revelacao.modo === 'automatico') motor.iniciar(ui.posicao, dados.revelacao.duracao);
  }
  let ultimoTeste = ui.teste;
  $effect(() => {
    const sequencia = ui.teste;
    if (!sequencia) motor.pausar();
    if (modo === 'previa' && sequencia && sequencia !== ultimoTeste) {
      ultimoTeste = sequencia;
      untrack(testar);
    }
  });
  $effect(() => {
    if (ui.ocupado || estadoEstudio.ferramentaAtiva !== 'comparisonReveal') motor.pausar();
  });
  $effect(() => () => motor.descartar());
</script>

{#if modo === 'controles'}
  <ComparacaoControles {ferramenta} />
{:else if dados}
  <div class="comparacao-estudio" bind:this={root}>
    <Comparacao
      {dados}
      projeto={autossave.nome || slugDoTitulo(editor.title)}
      previas={ui.previas}
      posicao={ui.posicao}
      isolada={ui.isolada ? ui.lado : undefined}
      sobrepor={ui.alinhando}
      idioma={idioma.atual}
      onmedida={(info) => (geometria = info)}
      onposicao={!ui.ocupado && !ui.alinhando && !ui.adicionando
        ? (value) => {
            motor.pausar();
            ui.posicao = value;
          }
        : undefined}
    />
    {#if !ui.ocupado && ui.alinhando}<button
        class="hit"
        aria-label={pt('Arrastar a imagem para alinhar', 'Drag image to align')}
        onpointerdown={(e) => drag(e, 'imagem')}
      ></button>{/if}
    {#if !ui.ocupado && ui.adicionando}<button
        class="hit"
        aria-label={pt('Clique na imagem para adicionar anotação', 'Click image to add annotation')}
        onclick={adicionar}
      ></button>{/if}
    {#if !ui.ocupado && nota && estadoEstudio.ferramentaAtiva === 'comparisonNotes' && !ui.alinhando && !ui.adicionando}
      {#if ponto && ponto.x >= 0 && ponto.y >= 0 && ponto.x <= geometria.quadro.largura && ponto.y <= geometria.quadro.altura}<button
          class="handle"
          style:left={`${ponto.x}px`}
          style:top={`${ponto.y}px`}
          aria-label={pt('Mover ponto da anotação', 'Move annotation anchor')}
          onpointerdown={(e) => drag(e, 'ponto')}
          onkeydown={(e) => key(e, 'ponto')}
        ></button>{/if}
      <button
        class="handle label-handle"
        class:acima={caixaExibida && caixaExibida.y > geometria.quadro.altura / 2}
        style:left={`${caixaExibida ? caixaExibida.x + caixaExibida.largura / 2 : nota.caixa.x * geometria.quadro.largura}px`}
        style:top={`${caixaExibida ? (caixaExibida.y > geometria.quadro.altura / 2 ? caixaExibida.y : caixaExibida.y + caixaExibida.altura) : nota.caixa.y * geometria.quadro.altura}px`}
        aria-label={pt('Mover caixa da anotação', 'Move annotation label')}
        onpointerdown={(e) => drag(e, 'caixa')}
        onkeydown={(e) => key(e, 'caixa')}
      ></button>
    {/if}
  </div>
{/if}

<style>
  .comparacao-estudio {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 0;
  }
  .hit {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: crosshair;
    touch-action: none;
  }
  .hit:focus-visible {
    opacity: 0.15;
    background: var(--accent);
  }
  .handle {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 0.8em;
    height: 0.8em;
    min-height: 0;
    padding: 0;
    border: 2px solid var(--accent);
    border-radius: 50%;
    background: var(--panel);
    cursor: move;
    touch-action: none;
  }
  .label-handle {
    border-radius: 2px;
    transform: translate(-50%, 0.15em);
  }
  .label-handle.acima {
    transform: translate(-50%, calc(-100% - 0.15em));
  }
  .handle:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
</style>
