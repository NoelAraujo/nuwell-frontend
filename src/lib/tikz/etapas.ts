/**
 * Etapas dentro de uma figura TikZ: `\etapa{2}{…}` surge no 2º clique depois da figura e esmaece no seguinte;
 * `\etapa{2-3}{…}` fica aceso até o 3º e sai. O TeX marca cada trecho com um `<g data-etapa>` no SVG.
 */
const ETAPA = /\\etapa\s*\{\s*(\d{1,2})\s*(?:-\s*(\d{1,2})\s*)?\}/g;
const semComentarios = (fonte: string) => fonte.replace(/((?:^|[^\\])(?:\\\\)*)%[^\n]*/g, '$1');

/** Quantos cliques a figura pede depois de aparecer (0 = sem etapas). */
export function etapasDaFigura(fonte: string | undefined): number {
  if (!fonte?.includes('\\etapa')) return 0;
  return Math.max(0, ...[...semComentarios(fonte).matchAll(ETAPA)].map((m) => Number(m[2] ?? m[1])));
}

/** Define `\etapa` para o TeX. O trecho oculto conta no tamanho, então a figura não muda de lugar entre os cliques. */
export const MACRO_ETAPA =
  '\\def\\etapa#1#2{\\scope\\special{dvisvgm:raw <g data-etapa="#1">}#2\\special{dvisvgm:raw </g>}\\endscope}';

/** Opacidade do que já passou: ainda dá contexto, sem disputar o olhar com a etapa atual. */
const PASSADA = '0.22';

/** Mostra no SVG já desenhado o que pertence à etapa; sem etapa (editor, PDF), o estado final. */
export function mostrarEtapa(raiz: Element, etapa: number | undefined, duracaoMs: number): void {
  const grupos = [...raiz.querySelectorAll<SVGGElement>('g[data-etapa]')].map((no) => {
    const [de = 0, ate = Infinity] = (no.dataset.etapa ?? '').split('-').map(Number);
    return { no, de, ate };
  });
  const atual = etapa ?? Math.max(0, ...grupos.map((g) => (g.ate === Infinity ? g.de : g.ate)));
  for (const { no, de, ate } of grupos) {
    const visivel = atual >= de && atual <= ate;
    no.style.transition = duracaoMs ? `opacity ${duracaoMs}ms ease` : '';
    const passada = etapa !== undefined && ate === Infinity && de < atual;
    no.style.opacity = !visivel ? '0' : passada ? PASSADA : '1';
    no.setAttribute('aria-hidden', String(!visivel));
  }
}
