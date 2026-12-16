import { mount, unmount, tick } from 'svelte';
import DeckSlide from './DeckSlide.svelte';
import { avaliarEntropiaSlide, type OpcoesAvaliacaoEntropia } from '../deck/entropia/index';
import type { Slide } from '../types';

export interface PropostaTabela {
  linhas: number[];
  antes: number;
  depois: number;
  score: number;
}

export function tabelaComTexto(slide: Slide) {
  const { grid, blocks } = slide;
  if (
    grid.colunas.length !== 1 ||
    grid.areas.length !== blocks.length ||
    grid.linhas.length !== blocks.length ||
    grid.linhas.some((p) => !Number.isFinite(p) || p <= 0) ||
    grid.areas.some((r) => r.length !== 1) ||
    !blocks.every((b) => grid.areas.some((r) => r[0] === b.id))
  )
    return false;
  return (
    blocks.filter((b) => b.type === 'tabela').length === 1 &&
    blocks.some((b) => b.type === 'texto') &&
    blocks.every(
      (b) =>
        b.type === 'titulo' ||
        b.type === 'texto' ||
        (b.type === 'tabela' && !b.data.grafico?.ativo && !b.data.mapaCalor?.ativo),
    )
  );
}

function medir(alvo: HTMLElement, slide: Slide) {
  const conteudo = alvo.querySelector<HTMLElement>('.deck-content');
  if (!conteudo || !conteudo.clientHeight) return null;
  let cabe = conteudo.scrollHeight <= conteudo.clientHeight + 1 && conteudo.scrollWidth <= conteudo.clientWidth + 1;
  let altura = 0,
    sobra = 0,
    menor = Infinity;
  const fontes: number[] = [];
  const blocos = Array.from(conteudo.querySelectorAll<HTMLElement>('[data-block]'));
  for (const bloco of slide.blocks) {
    const el = blocos.find((b) => b.dataset.block === bloco.id);
    if (!el || !el.clientHeight) return null;
    const h = el.getBoundingClientRect().height;
    altura += h;
    if (bloco.type === 'tabela') {
      const tabela = el.querySelector('table');
      if (!tabela) return null;
      sobra = h - tabela.getBoundingClientRect().height;
    }
    if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) cabe = false;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let fonte = Infinity;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.textContent?.trim() || !node.parentElement) continue;
      range.selectNodeContents(node);
      if (!range.getBoundingClientRect().height) continue;
      const pai = node.parentElement;
      fonte = Math.min(fonte, parseFloat(getComputedStyle(pai).fontSize) * pai.currentCSSZoom);
    }
    if (!Number.isFinite(fonte)) return null;
    fontes.push(fonte);
    if (bloco.type === 'texto') menor = Math.min(menor, fonte);
  }
  return { fontes, menor, cabe, folga: sobra / altura };
}

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

// Usa o mesmo encaixe do palco, em cópias inertes, só enquanto o painel está aberto.
async function renderizar(slide: Slide, larguras: number[], escala: number, showLabels: boolean, signal: AbortSignal) {
  const raiz = document.createElement('div');
  raiz.inert = true;
  raiz.style.cssText =
    'position:fixed;top:0;right:100%;opacity:0;pointer-events:none;contain:strict;width:1280px;height:1280px;overflow:hidden';
  raiz.style.setProperty('--deck-content-scale', String(escala));
  document.body.append(raiz);
  const instancias: ReturnType<typeof mount>[] = [];
  const limpar = () => raiz.remove();
  signal.addEventListener('abort', limpar, { once: true });
  try {
    const alvos = larguras.map((w) => {
      const target = document.createElement('div');
      target.style.width = w + 'px';
      raiz.append(target);
      instancias.push(
        mount(DeckSlide, {
          target,
          props: { slide, showLabels, skeleton: false, ariaHidden: true, escalaConteudo: escala },
        }),
      );
      return target;
    });
    await tick();
    await frame();
    await document.fonts.ready;
    await frame();
    await frame();
    if (signal.aborted) return null;
    const medidas = alvos.map((a) => medir(a, slide));
    if (medidas.some((m) => !m)) return null;
    return medidas.filter((m) => m !== null);
  } finally {
    signal.removeEventListener('abort', limpar);
    limpar();
    for (const instancia of instancias) await unmount(instancia);
  }
}

export async function proporRedistribuicao(
  slide: Slide,
  largura: number,
  showLabels: boolean,
  opcoes: OpcoesAvaliacaoEntropia,
  signal: AbortSignal,
): Promise<PropostaTabela | null> {
  if (!tabelaComTexto(slide) || !largura || signal.aborted) return null;
  const larguras = [...new Set([largura, 900, 1280])];
  const simular = (s: Slide) => renderizar(s, larguras, opcoes.escalaConteudo ?? 1, showLabels, signal);
  const base = await simular(slide);
  if (!base || signal.aborted) return null;
  const { grid } = slide;
  const tipos = grid.areas.map(([id]) => slide.blocks.find((b) => b.id === id)?.type);
  const soma = grid.linhas.reduce((a, b) => a + b, 0);
  const livre = Math.min(...base.map((m) => m.folga)) * soma;
  if (!(livre > 0)) return null;
  const texto = grid.linhas.reduce((a, b, i) => a + (tipos[i] === 'texto' ? b : 0), 0);
  const original = avaliarEntropiaSlide(slide, opcoes);
  if (!original.sugestoes.some((s) => s.codigo === 'dividir-slide')) return null;
  let melhor: PropostaTabela | null = null;
  let ganhoMinimo = 0;
  for (const fracao of [0.5, 0.75, 0.9]) {
    if (signal.aborted) return null;
    const delta = livre * fracao;
    const linhas = grid.linhas.map((p, i) =>
      tipos[i] === 'texto' ? p * (1 + delta / texto) : tipos[i] === 'tabela' ? p - delta : p,
    );
    if (linhas.some((p) => p <= 0)) continue;
    const candidato = { ...slide, grid: { ...grid, linhas } };
    const { score } = avaliarEntropiaSlide(candidato, opcoes);
    if (score > original.score) continue;
    const teste = await simular(candidato);
    if (!teste || teste.some((m, i) => !m.cabe || m.fontes.some((f, j) => f < base[i].fontes[j]))) continue;
    const ganho = Math.min(...teste.map((m, i) => m.menor - base[i].menor));
    if (ganho >= 1 && ganho > ganhoMinimo) {
      ganhoMinimo = ganho;
      melhor = { linhas, antes: base[0].menor, depois: teste[0].menor, score };
    }
  }
  return melhor;
}
