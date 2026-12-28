import { criarControleDeOscilacao } from './encaixe/controleDeOscilacao';
import { FLUTUANTES, medirTransbordo } from './encaixe/medidorDeTransbordo';
import { alinharMoldura, encaixarBloco } from './encaixe/nucleo.js';

const VARIAVEIS_ESCALA = ['--deck-content-scale', '--deck-slide-content-scale'];

/** Limita a ampliação pela geometria real do bloco, sem cortar seu conteúdo. */
export function limitarConteudo(
  root: HTMLElement,
  initial: {
    ativo: boolean;
    escala: number;
    /** Dependências de conteúdo que pedem nova medição no update da ação. */
    conteudo: string | readonly unknown[];
    eixo?: 'ambos' | 'largura';
  },
) {
  let options = initial;
  let frame = 0;
  let disposed = false;
  const oscilacao = criarControleDeOscilacao();
  /** `zoom` que cada filho tinha antes do encaixe, para restaurar. */
  const original = new Map<HTMLElement, string>();

  function restore() {
    for (const [element, zoom] of original) element.style.zoom = zoom;
    original.clear();
    alinharMoldura(root);
  }
  function agendarMedicao() {
    if (!disposed && !frame) frame = requestAnimationFrame(fit);
  }
  function schedule() {
    oscilacao.reiniciar();
    agendarMedicao();
  }
  function fitNow() {
    if (disposed) return;
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    oscilacao.reiniciar();
    fit();
  }
  function scheduleResize(width: number, height: number) {
    if (root.hasAttribute('data-abrindo-animando') || root.closest('[data-abrindo-animando]')) return;
    if (oscilacao.registrarTamanho(width, height)) agendarMedicao();
  }

  function fit() {
    frame = 0;
    if (
      root.classList.contains('piece') ||
      root.querySelector('.piece, [data-flow-lines-host]') ||
      root.closest('.is-entering, .is-leaving, [data-flow-body="true"], [data-abrindo-animando]')
    ) {
      return;
    }
    restore();
    // Marca quem se encaixa e em que eixo: a exportação HTML leva a marca e o player refaz o encaixe no zoom dele.
    const eixo = options.ativo ? (options.eixo === 'largura' ? 'largura' : 'ambos') : undefined;
    if (eixo && root.dataset.encaixe !== eixo) root.dataset.encaixe = eixo;
    else if (!eixo && root.dataset.encaixe) delete root.dataset.encaixe;
    if (!options.ativo || !root.clientWidth || !root.clientHeight) return;
    root.setAttribute('data-encaixe-medindo', '');
    try {
      const medidor = medirTransbordo(root, { vertical: options.eixo !== 'largura' });
      const { filhos } = medidor;

      const teto = oscilacao.teto();
      if (teto === 1 && medidor.cabe()) {
        oscilacao.esquecerMenor();
        return;
      }

      const originais = new Map<Element, number>();
      for (const filho of filhos) {
        original.set(filho, filho.style.zoom);
        originais.set(filho, Number(filho.style.zoom) || 1);
        // O zoom próprio do filho vai junto na exportação HTML: o player refaz o encaixe a partir dele.
        if (filho.style.zoom) filho.dataset.encaixeBase = filho.style.zoom;
      }
      // O conteúdo satura: encolhe o quanto for preciso para caber (docs/ENCAIXE-DE-CONTEUDO.md).
      const fator = encaixarBloco(root, { vertical: options.eixo !== 'largura', teto, originais, medidor });
      oscilacao.lembrar(fator);
    } finally {
      root.removeAttribute('data-encaixe-medindo');
    }
  }

  // A escala chega por variável CSS aplicada pelo PAI, em momento que não é o do `update` desta ação (já vimos as duas
  // ordens). Sem observar a variável, o quadro seguinte era pintado com a fonte nova e o fator antigo (um pisco por passo
  // do slider) ou, pior, a medição usava a fonte velha e nunca mais era refeita.
  const escalas = new MutationObserver(schedule);
  // Na criação da ação o pai ainda não aplicou o estilo: procura de novo a cada `update`, antes de a variável mudar.
  function observarEscalas() {
    escalas.disconnect();
    for (let acima = root.parentElement; acima; acima = acima.parentElement) {
      const elemento = acima;
      if (VARIAVEIS_ESCALA.some((nome) => elemento.style.getPropertyValue(nome)))
        escalas.observe(elemento, { attributes: true, attributeFilter: ['style'] });
    }
  }
  observarEscalas();

  const resize = new ResizeObserver(([entry]) => {
    if (entry) scheduleResize(entry.contentRect.width, entry.contentRect.height);
  });
  resize.observe(root);
  const noFlutuante = (no: Node) => (no instanceof Element ? no : no.parentElement)?.closest(FLUTUANTES);
  const mutation = new MutationObserver((registros) => {
    // Abrir/fechar o menu de contexto só mexe num filho flutuante: não muda o que cabe no bloco.
    const relevante = registros.some(
      (r) =>
        !noFlutuante(r.target) &&
        ![...r.addedNodes, ...r.removedNodes].every((no) => no instanceof Element && no.matches(FLUTUANTES)),
    );
    if (relevante) schedule();
  });
  mutation.observe(root, { childList: true, characterData: true, subtree: true });
  root.addEventListener('load', schedule, true);
  root.addEventListener('contentgeometrychange', schedule);
  root.addEventListener('contentgeometryfitnow', fitNow);
  void document.fonts.ready.then(schedule);
  // Fontes pedidas depois (as da matemática chegam na primeira fórmula desenhada) mudam o tamanho do texto sem mudar o
  // bloco nem o DOM: sem medir de novo, o encaixe ficava preso no fator calculado com a fonte provisória (lista com
  // fórmulas encolhida a ~8%).
  document.fonts.addEventListener('loadingdone', schedule);
  schedule();

  return {
    update(next: typeof initial) {
      options = next;
      observarEscalas();
      schedule();
    },
    destroy() {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      escalas.disconnect();
      root.removeEventListener('load', schedule, true);
      root.removeEventListener('contentgeometrychange', schedule);
      root.removeEventListener('contentgeometryfitnow', fitNow);
      document.fonts.removeEventListener('loadingdone', schedule);
      restore();
    },
  };
}
