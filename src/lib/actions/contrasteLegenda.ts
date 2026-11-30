import { amostrarLegenda } from '../blocos/figura/amostragem';
import { contrasteComVeu, veuMinimo } from '../blocos/figura/contraste';
interface Opcoes {
  fundo?: string;
  automatico?: boolean;
  veu?: number;
  chave: string;
}
export function contrasteLegenda(node: HTMLElement, inicial: Opcoes) {
  let opcoes = inicial,
    frame = 0,
    encerrado = false;
  const figura = node.parentElement;
  function agendar() {
    if (!encerrado && !frame) frame = requestAnimationFrame(medir);
  }
  function medir() {
    frame = 0;
    if (opcoes.fundo !== 'vidro') {
      node.style.removeProperty('--legenda-veu');
      delete node.dataset.contraste;
      delete node.dataset.semAmostra;
      return;
    }
    const imagem = figura?.querySelector<HTMLImageElement>('img.coast-art');
    const lum = imagem ? amostrarLegenda(imagem, node) : null;
    const veu = opcoes.automatico !== false && lum !== null ? veuMinimo(lum) : (opcoes.veu ?? 0.65);
    node.style.setProperty('--legenda-veu', String(veu));
    node.dataset.semAmostra = String(lum === null);
    if (lum !== null) node.dataset.contraste = contrasteComVeu(lum, veu).toFixed(2);
    else delete node.dataset.contraste;
  }
  const resize = new ResizeObserver(agendar);
  resize.observe(node);
  if (figura) resize.observe(figura);
  const mutacoes = new MutationObserver((registros) => {
    if (registros.some((r) => r.type === 'childList' || r.target instanceof HTMLImageElement)) agendar();
  });
  if (figura)
    mutacoes.observe(figura, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'style', 'data-skeleton'],
    });
  figura?.addEventListener('load', agendar, true);
  agendar();
  return {
    update(next: Opcoes) {
      opcoes = next;
      agendar();
    },
    destroy() {
      encerrado = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutacoes.disconnect();
      figura?.removeEventListener('load', agendar, true);
    },
  };
}
