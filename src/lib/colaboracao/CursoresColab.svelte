<script lang="ts">
  /* eslint-disable svelte/prefer-svelte-reactivity -- conjuntos e mapas locais, descartados a cada medição */
  import { editor } from '../state/editor.svelte';
  import { pontoDoIndice } from './marcacao';
  import { painel } from './painel.svelte';

  interface Cursor {
    id: string;
    apelido: string;
    cor: string;
    x: number;
    y: number;
    altura: number;
  }
  interface Selecao {
    id: string;
    cor: string;
    retangulos: { x: number; y: number; largura: number; altura: number }[];
  }
  interface Moldura {
    id: string;
    x: number;
    y: number;
    largura: number;
    altura: number;
    cor: string;
    /** Quem está neste bloco e não tem cursor visível: o nome vai na etiqueta. */
    etiquetas: { apelido: string; detalhe: string }[];
  }
  interface PontoDoSlide {
    id: string;
    slideId: number;
    x: number;
    y: number;
    cor: string;
    inicial: string;
    apelido: string;
  }

  const CORES = ['#d9480f', '#2b8a3e', '#7048e8', '#c2255c', '#1971c2', '#e67700', '#0c8599', '#5c940d'];
  let cursores = $state.raw<Cursor[]>([]);
  let selecoes = $state.raw<Selecao[]>([]);
  let molduras = $state.raw<Moldura[]>([]);
  let pontos = $state.raw<PontoDoSlide[]>([]);

  const alcance = (campo: HTMLElement, indice: number): [Node, number] =>
    pontoDoIndice(campo, Math.max(0, indice)) as [Node, number];

  function medir() {
    const sessao = painel.sessao;
    const estado = painel.estado;
    if (!sessao || !estado) {
      cursores = selecoes = molduras = pontos = [];
      return;
    }
    const pessoas = estado.info?.pessoas ?? [];
    const proprio = sessao.credencial.pessoaId;
    const corDe = (pessoaId: string) =>
      CORES[
        Math.max(
          0,
          pessoas.findIndex((p) => p.id === pessoaId),
        ) % CORES.length
      ]!;
    const apelidoDe = (pessoaId: string) => pessoas.find((p) => p.id === pessoaId)?.apelido ?? '…';
    const outros = estado.presencas.filter((p) => p.pessoaId !== proprio);
    const slideAtual = editor.slide?.id;

    const novosCursores: Cursor[] = [];
    const novasSelecoes: Selecao[] = [];
    const comCursor = new Set<string>();
    for (const { id, pessoaId, onde } of outros) {
      const indice = sessao.indiceDe(onde.cursor);
      if (!onde.campo || indice === null || onde.parado) continue;
      const campo = document.querySelector<HTMLElement>(`.main-preview [data-colab="${CSS.escape(onde.campo)}"]`);
      if (!campo) continue;
      const alvo = document.createRange();
      alvo.setStart(...alcance(campo, indice));
      alvo.collapse(true);
      const caixa = alvo.getClientRects()[0] ?? campo.getBoundingClientRect();
      novosCursores.push({
        id,
        apelido: apelidoDe(pessoaId),
        cor: corDe(pessoaId),
        x: caixa.left,
        y: caixa.top,
        altura: Math.min(caixa.height, 60),
      });
      comCursor.add(id);
      const inicio = sessao.indiceDe(onde.inicio);
      if (inicio !== null && inicio !== indice) {
        const faixa = document.createRange();
        faixa.setStart(...alcance(campo, Math.min(inicio, indice)));
        faixa.setEnd(...alcance(campo, Math.max(inicio, indice)));
        novasSelecoes.push({
          id,
          cor: corDe(pessoaId),
          retangulos: [...faixa.getClientRects()].map((r) => ({
            x: r.left,
            y: r.top,
            largura: r.width,
            altura: r.height,
          })),
        });
      }
    }

    // Quem está em qual bloco deste slide: contorno colorido e nome, mesmo sem cursor de texto.
    const porBloco = new Map<string, Moldura>();
    for (const { id, pessoaId, onde } of outros) {
      if (onde.parado || !onde.blocoId || onde.slideId !== slideAtual) continue;
      const elemento = document.querySelector<HTMLElement>(`.main-preview [data-block="${CSS.escape(onde.blocoId)}"]`);
      if (!elemento) continue;
      const caixa = elemento.getBoundingClientRect();
      const atual = porBloco.get(onde.blocoId) ?? {
        id: onde.blocoId,
        x: caixa.left,
        y: caixa.top,
        largura: caixa.width,
        altura: caixa.height,
        cor: corDe(pessoaId),
        etiquetas: [],
      };
      atual.etiquetas.push({
        apelido: apelidoDe(pessoaId),
        detalhe: onde.estudio ? 'no estúdio' : comCursor.has(id) ? '' : 'editando',
      });
      porBloco.set(onde.blocoId, atual);
    }

    // No painel de slides: uma bolinha com a inicial de cada pessoa sobre o slide em que ela está.
    const novosPontos: PontoDoSlide[] = [];
    const contagem = new Map<number, number>();
    for (const { id, pessoaId, onde } of outros) {
      if (onde.slideId === undefined) continue;
      const miniatura = document.querySelector<HTMLElement>(`.mesa-thumb-button[data-slide-id="${onde.slideId}"]`);
      if (!miniatura) continue;
      const caixa = miniatura.getBoundingClientRect();
      const n = contagem.get(onde.slideId) ?? 0;
      contagem.set(onde.slideId, n + 1);
      const apelido = apelidoDe(pessoaId);
      novosPontos.push({
        id,
        slideId: onde.slideId,
        x: caixa.right - 8 - n * 18,
        y: caixa.top + 6,
        cor: corDe(pessoaId),
        inicial: apelido.slice(0, 1).toUpperCase(),
        apelido: onde.parado ? `${apelido} (ausente)` : apelido,
      });
    }

    cursores = novosCursores;
    selecoes = novasSelecoes;
    molduras = [...porBloco.values()];
    pontos = novosPontos;
  }

  $effect(() => {
    const pulso = setInterval(medir, 200);
    return () => clearInterval(pulso);
  });
</script>

{#each selecoes as selecao (selecao.id)}
  {#each selecao.retangulos as r, i (i)}
    <span
      class="selecao-colega"
      aria-hidden="true"
      style:left={`${r.x}px`}
      style:top={`${r.y}px`}
      style:width={`${r.largura}px`}
      style:height={`${r.altura}px`}
      style:--cor={selecao.cor}
    ></span>
  {/each}
{/each}

{#each molduras as moldura (moldura.id)}
  <span
    class="moldura-colega"
    aria-hidden="true"
    data-moldura-bloco={moldura.id}
    style:left={`${moldura.x}px`}
    style:top={`${moldura.y}px`}
    style:width={`${moldura.largura}px`}
    style:height={`${moldura.altura}px`}
    style:--cor={moldura.cor}
  >
    {#each moldura.etiquetas.filter((e) => e.detalhe) as etiqueta (etiqueta.apelido)}
      <span class="etiqueta-colega">{etiqueta.apelido} · {etiqueta.detalhe}</span>
    {/each}
  </span>
{/each}

{#each cursores as cursor (cursor.id)}
  <span
    class="cursor-colega"
    aria-hidden="true"
    data-cursor-de={cursor.apelido}
    style:left={`${cursor.x}px`}
    style:top={`${cursor.y}px`}
    style:height={`${cursor.altura}px`}
    style:--cor={cursor.cor}
  >
    <span>{cursor.apelido}</span>
  </span>
{/each}

{#each pontos as ponto (ponto.id)}
  <span
    class="ponto-colega"
    data-ponto-de={ponto.apelido}
    title={ponto.apelido}
    aria-hidden="true"
    style:left={`${ponto.x - 16}px`}
    style:top={`${ponto.y}px`}
    style:--cor={ponto.cor}
  >
    {ponto.inicial}
  </span>
{/each}

<style>
  .cursor-colega,
  .moldura-colega,
  .selecao-colega,
  .ponto-colega {
    position: fixed;
    pointer-events: none;
  }
  .cursor-colega {
    z-index: var(--layer-menu);
    width: 2px;
    background: var(--cor);
  }
  .cursor-colega span {
    position: absolute;
    bottom: 100%;
    left: 0;
    padding: 1px 4px;
    border-radius: 4px 4px 4px 0;
    background: var(--cor);
    color: #fff;
    font: 600 10px/1.4 var(--font-ui);
    white-space: nowrap;
  }
  .selecao-colega {
    z-index: var(--layer-menu);
    background: color-mix(in srgb, var(--cor) 25%, transparent);
  }
  .moldura-colega {
    z-index: var(--layer-menu);
    border: 2px solid color-mix(in srgb, var(--cor) 70%, transparent);
    border-radius: 6px;
  }
  .etiqueta-colega {
    position: absolute;
    bottom: 100%;
    left: -2px;
    margin-bottom: 2px;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--cor);
    color: #fff;
    font: 600 10px/1.4 var(--font-ui);
    white-space: nowrap;
  }
  .ponto-colega {
    z-index: var(--layer-menu);
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border: 1px solid #fff;
    border-radius: 50%;
    background: var(--cor);
    color: #fff;
    font: 700 9px/1 var(--font-ui);
  }
</style>
