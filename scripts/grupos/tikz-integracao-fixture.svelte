<script lang="ts">
  import DeckSlide from '/src/lib/components/DeckSlide.svelte';
  import { definirMotorProprioAtivo } from '/src/lib/tikz/configuracao.ts';
  import { prepararFigurasParaExportacao } from '/src/lib/tikz/exportacao.ts';
  import { contentScale } from '/src/lib/zoom/contentScale.svelte.ts';
  const model = {
    versao: 1,
    unidade: 'cm',
    dimensao: 2,
    camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
    elementos: [
      {
        id: 'line',
        tipo: 'traco',
        papel: 'azul',
        trechos: [
          {
            pontos: [
              [0, 0, 0],
              [1, 1, 0],
            ],
            fechado: false,
          },
        ],
        traco: true,
        peso: 1,
        tracejado: 'solido',
        setaInicio: false,
        setaFim: false,
        preenchimento: null,
        opacidade: 1,
      },
    ],
  };
  const model3d = {
    versao: 1,
    unidade: 'cm',
    dimensao: 3,
    camera: { posicao: [4, 3, 12], alvo: [0, 0, 0], cima: [0, 1, 0] },
    elementos: [{ id: 'sphere', tipo: 'esfera', papel: 'azul', centro: [0, 0, 0], raio: 1.5, opacidade: 1 }],
  };
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/j3sAAAAASUVORK5CYII=';
  const slide = (id: number, data: Record<string, unknown>) => ({
    id,
    layout: 'center',
    square: false,
    category: '',
    number: '',
    footer: '',
    blocks: [
      {
        id: 'fig-' + id,
        type: 'figura',
        data: { tipo: 'imagem', imagem: '', alt: 'figura-' + id, legenda: '', ...data },
      },
    ],
    grid: { base: 'coluna', colunas: [1], linhas: [1], areas: [['fig-' + id]] },
  });
  definirMotorProprioAtivo(false);
  let mostrarAutoOn = $state(false);
  let mostrarPresentation3d = $state(false);
  let raceSlide = $state(slide(7, { tikz: '\\node {OLD};', tikzMotor: 'tex' }));
  $effect(() => {
    window.__mudarFonteRace = () => {
      raceSlide = slide(7, { tikz: '\\node {FINAL};', tikzMotor: 'tex' });
    };
    window.__prepararExportacao = () => prepararFigurasParaExportacao(document);
    window.__prepararRace = () => prepararFigurasParaExportacao(document.querySelector('[data-case="source-race"]'));
    window.__mudarZoom = () => contentScale.set(1.2);
    window.__habilitarAutoOn = () => {
      definirMotorProprioAtivo(true);
      mostrarAutoOn = true;
    };
    window.__mostrarPresentation3d = () => {
      mostrarPresentation3d = true;
    };
    window.__prepararPresentation3d = () =>
      prepararFigurasParaExportacao(document.querySelector('[data-case="presentation-3d"]'));
  });
</script>

<main>
  <section class="case" data-case="model-only">
    <DeckSlide slide={slide(1, { figuraModelo: model })} skeleton={false} showLabels={false} alturaAcompanha={true} />
  </section>
  <section class="case" data-case="forced-own">
    <DeckSlide
      slide={slide(2, { tikz: '\\node at (0,0) {$x^2$};', tikzMotor: 'proprio' })}
      skeleton={false}
      showLabels={false}
    />
  </section>
  <section class="case" data-case="auto-off">
    <DeckSlide slide={slide(3, { tikz: '\\node {TEX};', tikzMotor: 'auto' })} skeleton={false} showLabels={false} />
  </section>
  {#if mostrarAutoOn}<section class="case" data-case="auto-on">
      <DeckSlide
        slide={slide(4, { tikz: '\\draw (0,0)--(1,1);', tikzMotor: 'auto' })}
        skeleton={false}
        showLabels={false}
      />
    </section>{/if}
  <section class="case" data-case="library-fallback">
    <DeckSlide
      slide={slide(5, {
        tikz: '\\begin{tikzpicture}\\fill[pattern=north east lines] (0,0) rectangle (1,1);\\end{tikzpicture}',
        tikzMotor: 'auto',
        tikzBibliotecas: ['patterns'],
      })}
      skeleton={false}
      showLabels={false}
    />
  </section>
  <section class="case" data-case="raster-conflict">
    <DeckSlide
      slide={slide(6, {
        imagem: png,
        edicaoFigura: { imagemOriginal: png, pixels: png, referencia: png, modelo: {} },
        figuraModelo: model,
        tikz: '\\draw (0,0)--(1,1);',
      })}
      skeleton={false}
      showLabels={false}
    />
  </section>
  <section class="case" data-case="source-race">
    <DeckSlide slide={raceSlide} skeleton={false} showLabels={false} />
  </section>
  <section class="case" data-case="3d-export">
    <DeckSlide slide={slide(8, { figuraModelo: model3d })} skeleton={false} showLabels={false} />
  </section>
  {#if mostrarPresentation3d}<section class="case" data-case="presentation-3d">
      <DeckSlide
        slide={slide(9, { figuraModelo: model3d })}
        skeleton={false}
        showLabels={false}
        presentation={{
          mode: 'static',
          step: 0,
          granularity: { block: 'block', table: 'row', code: 'line', text: 'sentence', list: 'item' },
        }}
      />
    </section>{/if}
</main>
