import type { DadosObjeto3d } from '../../blocos/objeto3d/modelo.ts';
import { importar } from './modulos.ts';

// Parte do player dos objetos 3D que fica sempre no HTML: liga o objeto só no slide ativo. O leitor de modelos e o
// Three.js só são abertos quando o primeiro objeto aparece.

type ModuloObjeto3d = typeof import('./objeto3d.ts');

const enderecoDaMidia = (id: string) =>
  (window as { __NUWELL_MIDIA__?: (id: string) => string }).__NUWELL_MIDIA__?.(id);

function preparar(host: HTMLElement, canvas: HTMLCanvasElement, slide: Element, id: string) {
  const dados = JSON.parse(host.dataset.nwModeloDados ?? '{}') as DadosObjeto3d;
  let desligar: (() => void) | undefined;
  /** Cada ligar/desligar troca o número: o módulo que chega depois de o slide sair é descartado. */
  let geracao = 0;
  let ligado = false;

  function ligar(url: string) {
    const minha = ++geracao;
    importar<ModuloObjeto3d>('objeto3d.js')
      .then(({ ativar }) => {
        if (minha === geracao) desligar = ativar(host, canvas, dados, url);
      })
      .catch((erro) => console.warn('[nuwell:html] Objeto 3D:', erro));
  }
  function atualizar() {
    const ativo = slide.classList.contains('is-active') && !host.closest('[data-fragment-state="future"]');
    const url = ativo ? enderecoDaMidia(id) : undefined;
    if (!!url === ligado) return;
    ligado = !!url;
    if (url) return ligar(url);
    geracao++;
    desligar?.();
    desligar = undefined;
  }

  const observador = new MutationObserver(atualizar);
  observador.observe(slide, { attributes: true, attributeFilter: ['class'] });
  const fragmento = host.closest('[data-fragment-state]');
  if (fragmento) observador.observe(fragmento, { attributes: true, attributeFilter: ['data-fragment-state'] });
  atualizar();
}

document.addEventListener('DOMContentLoaded', () => {
  for (const host of document.querySelectorAll<HTMLElement>('[data-nw-modelo]')) {
    const canvas = host.querySelector('canvas');
    const slide = host.closest('.nw-slide-wrap');
    if (canvas && slide && host.dataset.nwModelo) preparar(host, canvas, slide, host.dataset.nwModelo);
  }
});
