<script lang="ts">
  /*
   * Diagrama e compatibilidade de cada layout, calculados da GRADE que o slide
   * receberia (`slideAs`), sem desenhar nada: com o layout como dado, a grade É o
   * desenho. Antes, 13 slides invisíveis eram montados fora da tela só para medir.
   *
   * Na grade com rolagem as linhas têm a altura do conteúdo; o diagrama as mostra
   * iguais, uma embaixo da outra, que é o que importa para escolher.
   */
  import { LAYOUTS } from '../data/layouts';
  import { slideAs } from '../data/slides';
  import { retangulos, type Grade } from '../deck/grade';
  import { clonarJson } from '../deck/clonarJson';
  import type { DiagramRect, LayoutKey, LayoutMeasure, Measurement, Slide } from '../types';

  let { slide, onmeasure }: { slide: Slide; onmeasure: (measurement: Measurement) => void } = $props();

  const DIAGRAM_MARGIN = 2;
  const DIAGRAM_WIDTH = 156;
  const DIAGRAM_HEIGHT = 86;

  /** Retângulos da grade na caixa 160×90 do SVG (margem de 2). */
  function diagrama(grade: Grade): DiagramRect[] {
    const soma = (pesos: number[]) => pesos.reduce((a, b) => a + b, 0);
    const linhas = grade.rolagem ? grade.linhas.map(() => 1) : grade.linhas;
    const [largura, altura] = [soma(grade.colunas), soma(linhas)];
    const ate = (pesos: number[], i: number) => soma(pesos.slice(0, i));
    const caixas = [
      ...[...retangulos(grade).values()].map((caixa) => ({ caixa, vaga: false })),
      ...(grade.vagas ?? []).map((caixa) => ({ caixa, vaga: true })),
    ];
    return caixas.map(({ caixa, vaga }) => ({
      ...(vaga && { vaga }),
      x: DIAGRAM_MARGIN + (ate(grade.colunas, caixa.c0) / largura) * DIAGRAM_WIDTH,
      y: DIAGRAM_MARGIN + (ate(linhas, caixa.l0) / altura) * DIAGRAM_HEIGHT,
      w: ((ate(grade.colunas, caixa.c1) - ate(grade.colunas, caixa.c0)) / largura) * DIAGRAM_WIDTH,
      h: ((ate(linhas, caixa.l1) - ate(linhas, caixa.l0)) / altura) * DIAGRAM_HEIGHT,
    }));
  }

  function measure(): Measurement {
    const visiveis = retangulos(slide.grid);
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- Map local de uma medição pontual, não reativo
    const layouts = new Map<LayoutKey, LayoutMeasure>();
    for (const { key } of LAYOUTS) {
      const grade = slideAs(slide, key).grid;
      const naGrade = retangulos(grade);
      // Fica de fora o bloco que aparece hoje e sumiria no layout novo.
      const missing = slide.blocks
        .filter((block) => visiveis.has(block.id) && !naGrade.has(block.id))
        .map((block) => block.type);
      // O diagrama desenha a grade REAL que o slide receberia, não o preset estático:
      // o layout é dado, então o desenho acompanha o conteúdo e as áreas reservadas.
      layouts.set(key, { rects: diagrama(grade), fits: missing.length === 0, missing });
    }
    return { blockCount: visiveis.size, layouts };
  }

  $effect(() => {
    void clonarJson(slide);
    onmeasure(measure());
  });
</script>
