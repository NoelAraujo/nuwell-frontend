import { encaixarLegenda, limparLegenda } from './encaixe/nucleo.js';

let fontesProntas = false;
let promessaFontes: Promise<void> | null = null;
const ouvintesFontes = new Set<() => void>();

function aoCarregarFontes(callback: () => void): () => void {
  if (typeof document === 'undefined' || !document.fonts || fontesProntas) return () => {};
  ouvintesFontes.add(callback);
  promessaFontes ??= document.fonts.ready.then(() => {
    fontesProntas = true;
    for (const cb of ouvintesFontes) cb();
    ouvintesFontes.clear();
  });
  return () => {
    ouvintesFontes.delete(callback);
  };
}

/** Legendas começam no papel secundário do slide e só diminuem se não couberem (regra em `encaixarLegenda`, que o
 * player do HTML também usa). Aqui fica só quando refazer: tamanho da figura, texto, fontes e imagem carregada.
 */
export function ajustarLegenda(legenda: HTMLElement, inicial: { ativo: boolean; chave: string }) {
  if (legenda.closest('.thumb-preview, .dash-thumb-slide')) {
    return {
      update() {},
      destroy() {},
    };
  }
  let opcoes = inicial;
  let quadro = 0;
  let encerrado = false;
  const figura = legenda.parentElement;
  let midiaObservada: HTMLElement | null = null;

  function limpar() {
    limparLegenda(legenda);
  }

  function agendar() {
    if (!encerrado && !quadro) quadro = requestAnimationFrame(ajustar);
  }

  function ajustar() {
    quadro = 0;
    limpar();
    try {
      medir();
    } finally {
      delete legenda.dataset.legendaMedindo;
    }
  }

  function medir() {
    if (!opcoes.ativo) legenda.style.removeProperty('font-size');
    if (!opcoes.ativo) return;
    const midia = encaixarLegenda(legenda);
    if (midia && midia !== midiaObservada) {
      if (midiaObservada) tamanho.unobserve(midiaObservada);
      tamanho.observe(midia);
      midiaObservada = midia;
    }
  }

  legenda.dataset.legendaMedindo = '';
  // Observa a figura, e não a legenda: mudar a letra muda a legenda e faria um laço.
  const tamanho = new ResizeObserver(agendar);
  if (figura) tamanho.observe(figura);
  const texto = new MutationObserver(agendar);
  texto.observe(legenda, { childList: true, characterData: true, subtree: true });
  figura?.addEventListener('load', agendar, true);
  const cancelarFontes = aoCarregarFontes(agendar);
  agendar();
  return {
    update(proximo: typeof inicial) {
      if (proximo.ativo === opcoes.ativo && proximo.chave === opcoes.chave) return;
      opcoes = proximo;
      agendar();
    },
    destroy() {
      encerrado = true;
      cancelAnimationFrame(quadro);
      tamanho.disconnect();
      texto.disconnect();
      figura?.removeEventListener('load', agendar, true);
      cancelarFontes();
      limpar();
      legenda.style.removeProperty('font-size');
      delete legenda.dataset.legendaMedindo;
    },
  };
}
