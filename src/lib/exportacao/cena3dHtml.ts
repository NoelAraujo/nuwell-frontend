import type { LeituraTikz } from '../cenas3d/tikz.js';
import { nomesDasEtapas, type DadosCena3d, disciplinasDe, tituloDaCena3d } from '../blocos/cena3d/modelo.ts';

const ESTILO = {
  host: 'position:relative;width:100%;height:100%;overflow:hidden;container-type:size;',
  imagem: 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;',
  canvas: 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;',
  pins: 'position:absolute;inset:0;pointer-events:none;',
} as const;

function elemento<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  estilo: string,
  atributos: Record<string, string> = {},
) {
  const el = document.createElement(tag);
  el.style.cssText = estilo;
  for (const [nome, valor] of Object.entries(atributos)) el.setAttribute(nome, valor);
  return el;
}

/**
 * Bloco da cena 3D como vai no HTML exportado: a imagem estática, o canvas que o player liga só no slide ativo, a
 * camada dos pins e o cartão. Os dados vão em atributos (escapados pelo serializador do DOM).
 */
export function montarBlocoCena3d(
  dados: DadosCena3d,
  poster?: string,
  tikz: [fonte: string, leitura: LeituraTikz][] = [],
  imagens: [arquivo: string, dataUrl: string][] = [],
): HTMLElement {
  const nomes = nomesDasEtapas(dados);
  const host = elemento('div', ESTILO.host, {
    role: 'group',
    'aria-label': tituloDaCena3d(dados),
    'data-nw-cena3d': '',
    'data-nw-cena3d-dados': JSON.stringify(dados),
    'data-nw-etapas': String(nomes.length),
    'data-nw-disciplinas': disciplinasDe(dados).join(','),
    ...(tikz.length && { 'data-nw-tikz': JSON.stringify(tikz) }),
    ...(imagens.length && { 'data-nw-imagens': JSON.stringify(imagens) }),
  });
  if (poster) host.append(elemento('img', ESTILO.imagem, { src: poster, alt: '', 'data-nw-poster': '' }));
  host.append(
    elemento('canvas', ESTILO.canvas, { hidden: '', 'data-nw-canvas': '' }),
    elemento('div', ESTILO.pins, { 'data-nw-pins': '', 'aria-hidden': 'true' }),
  );
  if (dados.notas)
    host.append(
      elemento('aside', '', { class: 'cena3d-cartao', hidden: '', 'data-nw-cartao': '', 'aria-live': 'polite' }),
    );
  return host;
}
