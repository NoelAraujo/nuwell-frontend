<script lang="ts">
  import { onMount } from 'svelte';
  import FiguraTikzPropria from '/src/lib/components/FiguraTikzPropria.svelte';
  import { resolverIdentidadeFigura } from '/src/lib/tikz/proprio/identidade.ts';
  import { renderizarImagemFigura } from '/src/lib/tikz/proprio/imagem.ts';
  import { estadoRenderizadorTikz } from '/src/lib/tikz/proprio/renderizador.ts';
  import type { Figura } from '/src/lib/tikz/proprio/modelo.ts';
  const identidade = resolverIdentidadeFigura({
    tinta: '#243c30',
    texto: '#243c30',
    secundaria: '#58645d',
    acento: '#55886a',
    familiaTexto: 'sans-serif',
    tamanhoTextoPx: 16,
  });
  function modelo(z = 1): Figura {
    return {
      versao: 1,
      unidade: 'cm',
      dimensao: 3,
      camera: { posicao: [5, -7, 6], alvo: [0, 0, 0], cima: [0, 0, 1] },
      elementos: [
        {
          id: 'eixo-x',
          tipo: 'traco',
          papel: 'azul',
          trechos: [
            {
              pontos: [
                [-3, 0, 0],
                [3, 0, 0],
              ],
              fechado: false,
            },
          ],
          traco: true,
          peso: 2,
          tracejado: 'solido',
          setaInicio: false,
          setaFim: true,
          preenchimento: null,
          opacidade: 1,
        },
        {
          id: 'eixo-y',
          tipo: 'traco',
          papel: 'vermelho',
          trechos: [
            {
              pontos: [
                [0, -3, 0],
                [0, 3, 0],
              ],
              fechado: false,
            },
          ],
          traco: true,
          peso: 2,
          tracejado: 'solido',
          setaInicio: false,
          setaFim: true,
          preenchimento: null,
          opacidade: 1,
        },
        {
          id: 'diagonal',
          tipo: 'traco',
          papel: 'verde',
          trechos: [
            {
              pontos: [
                [-2, -2, -2 * z],
                [2, 2, 2 * z],
              ],
              fechado: false,
            },
          ],
          traco: true,
          peso: 3,
          tracejado: 'solido',
          setaInicio: false,
          setaFim: false,
          preenchimento: null,
          opacidade: 1,
        },
        { id: 'ponto', tipo: 'ponto', papel: 'laranja', pos: [1, 1, 2 * z], tamanho: 4 },
      ],
    };
  }
  let figura = $state(modelo());
  let imagem = $state<any>();
  let interactive = $state(true);
  let escondido = $state(false);
  let renderCallbacks = $state(0);
  let resolucoes = $state<number[]>([]);
  let cameras = $state<any[]>([]);
  let erros = $state<string[]>([]);
  let eventosPai = $state(0);
  let ultimaContagem = $state(0);
  let marcacoes = $state<string[]>([]);
  const onimagem = (nova: any) => {
    renderCallbacks += 1;
    marcacoes = [...marcacoes, JSON.stringify(nova.camera)];
    resolucoes = [...resolucoes, nova.resolucao];
    cameras = [...cameras, nova.camera];
    imagem = nova;
  };
  onMount(async () => {
    imagem = await renderizarImagemFigura(figura, identidade, { resolucao: 1 });
    (window as any).__figura = figura;
    (window as any).__estado = () => estadoRenderizadorTikz();
    (window as any).__callbacks = () => renderCallbacks;
    (window as any).__eventosPai = () => eventosPai;
    (window as any).__marcacoes = () => marcacoes;
    (window as any).__resolucoes = () => resolucoes;
    (window as any).__cameras = () => cameras;
    (window as any).__pngEntrada = () => imagem.png;
    (window as any).__raceFigura = () => {
      const node = document.querySelector('.preview.desktop .figura-tikz-propria') as HTMLDivElement;
      node.setPointerCapture = () => {};
      node.hasPointerCapture = () => false;
      const bounds = node.getBoundingClientRect();
      node.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 91,
          button: 0,
          clientX: bounds.x + 20,
          clientY: bounds.y + 20,
        }),
      );
      node.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 91,
          clientX: bounds.x + 120,
          clientY: bounds.y + 80,
        }),
      );
      requestAnimationFrame(() => {
        figura = modelo(-1.7);
        (window as any).__figura = figura;
        void renderizarImagemFigura(figura, identidade, { resolucao: 1 }).then((nova) => {
          imagem = nova;
        });
      });
    };
  });
  async function trocarModelo() {
    figura = modelo(-1.7);
    (window as any).__figura = figura;
    imagem = await renderizarImagemFigura(figura, identidade, { resolucao: 1 });
  }
  function erro(entrada: unknown) {
    erros = [...erros, String(entrada)];
  }
</script>

<svelte:head><link rel="stylesheet" href="/scripts/grupos/tikz-vista-fixture.css" /></svelte:head>
<main class="deck-slide">
  <section class="fixture-parent" onpointerdown={() => (eventosPai += 1)} onkeydown={() => (eventosPai += 1)}>
    <div class="topbar">
      <button id="toggle" onclick={() => (interactive = !interactive)}>Alternar interação</button><button
        id="hide"
        onclick={() => (escondido = !escondido)}
      >
        Ocultar quadro
      </button><button id="replace" onclick={trocarModelo}>Trocar modelo</button><output id="error">
        {erros.join('|')}
      </output>
    </div>
    {#if imagem}<div class="preview-row" class:hidden={escondido}>
        <div class="preview desktop">
          <span>Desktop</span><FiguraTikzPropria
            {figura}
            {imagem}
            {identidade}
            {interactive}
            label="Eixos no espaço"
            {onimagem}
            onerro={erro}
          />
        </div>
        <div class="preview mobile">
          <span>Mobile</span><FiguraTikzPropria
            {figura}
            {imagem}
            {identidade}
            {interactive}
            label="Eixos no espaço"
            {onimagem}
            onerro={erro}
          />
        </div>
      </div>{/if}
  </section>
</main>
