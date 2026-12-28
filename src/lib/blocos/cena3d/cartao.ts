import { escreverAnotacao } from '../../cenas3d/anotacao.ts';
import './cartao.css';

export interface ConteudoDoCartao {
  nome: string;
  destaque?: string;
  nota?: string;
  fase?: 'in' | 'out';
}

// Duas ondas e a soma delas: azul tracejada, laranja, e verde (soma) ou vermelha (cancelamento).
const ONDAS = {
  in: {
    outra: 'M3 22 Q18 7 33 22 T63 22 T93 22 T123 22',
    soma: 'M3 20 Q18 1 33 20 T63 20 T93 20 T123 20',
    cor: '#1d9a68',
    legenda: ['Em fase (soma)', 'In phase (adds up)'],
  },
  out: {
    outra: 'M3 20 Q18 35 33 20 T63 20 T93 20 T123 20',
    soma: 'M3 20 L123 20',
    cor: '#e0433f',
    legenda: ['Fora de fase (π)', 'Out of phase (π)'],
  },
} as const;

function novo(tag: string, classe: string, texto = ''): HTMLElement {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  escreverAnotacao(el, texto);
  return el;
}

function diagramaDeFase(fase: 'in' | 'out', ingles: boolean): HTMLElement {
  const { outra, soma, cor, legenda } = ONDAS[fase];
  const quadro = novo('div', 'cena3d-cartao-ondas');
  quadro.innerHTML = `<svg viewBox="0 0 126 40" aria-hidden="true" fill="none">
    <path d="M3 20 Q18 5 33 20 T63 20 T93 20 T123 20" stroke="#3659d6" stroke-width="1.8" stroke-dasharray="4 2.5"/>
    <path d="${outra}" stroke="#ee7d2b" stroke-width="1.8"/><path d="${soma}" stroke="${cor}" stroke-width="2.8"/></svg>`;
  quadro.append(novo('small', '', legenda[ingles ? 1 : 0]));
  return quadro;
}

/** Preenche o cartão da etapa (`.cena3d-cartao`). O bloco e o HTML exportado usam este mesmo desenho. */
export function preencherCartao(cartao: HTMLElement, conteudo: ConteudoDoCartao, ingles: boolean): void {
  const cabeca = novo('div', 'cena3d-cartao-cabeca');
  cabeca.append(novo('b', '', conteudo.nome));
  if (conteudo.destaque) cabeca.append(novo('span', 'cena3d-cartao-selo', conteudo.destaque));
  const corpo = novo('div', 'cena3d-cartao-corpo');
  corpo.append(novo('span', '', conteudo.nota));
  if (conteudo.fase) corpo.append(diagramaDeFase(conteudo.fase, ingles));
  cartao.replaceChildren(cabeca, corpo);
}
