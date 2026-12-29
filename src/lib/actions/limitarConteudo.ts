import { criarControleDeOscilacao } from './encaixe/controleDeOscilacao';
import { FLUTUANTES, medirTransbordo } from './encaixe/medidorDeTransbordo';
import { alinharMoldura, encaixarBloco } from './encaixe/nucleo.js';

const VARIAVEIS_ESCALA = ['--deck-content-scale', '--deck-slide-content-scale'];

// Cache LRU dos fatores de zoom por (eixo, caixa, fonte, escala, conteúdo).
// Quando um slide já visitado volta ao palco ou entra na apresentação (`fitNow`),
// o fator calculado é reaplicado e conferido em 1 reflow em vez de 8–15 passos.
const LIMITE_CACHE_ENCAIXE = 300;
const cacheEncaixe = new Map<string, { fator: number; zooms: number[] }>();

function guardarCacheEncaixe(chave: string, valor: { fator: number; zooms: number[] }) {
  cacheEncaixe.delete(chave);
  if (cacheEncaixe.size >= LIMITE_CACHE_ENCAIXE) {
    const maisAntiga = cacheEncaixe.keys().next().value;
    if (maisAntiga !== undefined) cacheEncaixe.delete(maisAntiga);
  }
  cacheEncaixe.set(chave, valor);
}

// Compartilha uma única assinatura de fontes entre todos os blocos da página:
// acessar `document.fonts.ready` em cada bloco montado forçava style/font recalc (~290 ms por navegação).
let fontesJaProntas = false;
let promessaFontes: Promise<void> | null = null;
const ouvintesFontes = new Set<() => void>();
let listenerLoadingDoneLigado = false;

function notificarFontes() {
  cacheEncaixe.clear();
  for (const cb of ouvintesFontes) cb();
}

function assinarFontes(callback: () => void): () => void {
  if (typeof document === 'undefined' || !document.fonts) return () => {};
  ouvintesFontes.add(callback);
  if (!listenerLoadingDoneLigado) {
    listenerLoadingDoneLigado = true;
    document.fonts.addEventListener('loadingdone', notificarFontes);
  }
  if (!fontesJaProntas) {
    promessaFontes ??= document.fonts.ready.then(() => {
      fontesJaProntas = true;
      notificarFontes();
    });
  }
  return () => {
    ouvintesFontes.delete(callback);
  };
}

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
  // Miniaturas da mesa/grade/dashboard já escalam por `cqw` + `--deck-content-scale` com
  // `overflow: hidden`: pular a busca iterativa evita observadores e reflows.
  if (root.closest('.thumb-preview, .dash-thumb-slide')) {
    return {
      update() {},
      destroy() {},
    };
  }

  let options = initial;
  let frame = 0;
  let disposed = false;
  let observandoEscalas = false;
  let ultimaChaveCache: string | null = null;
  const oscilacao = criarControleDeOscilacao();
  /** `zoom` que cada filho tinha antes do encaixe, para restaurar. */
  const original = new Map<HTMLElement, string>();

  function invalidarCacheLocal() {
    if (ultimaChaveCache !== null) {
      cacheEncaixe.delete(ultimaChaveCache);
      ultimaChaveCache = null;
    }
  }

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
      const podeCachear =
        teto === 1 &&
        typeof options.conteudo === 'string' &&
        filhos.length > 0 &&
        !root.querySelector('.box-equation');
      let chaveCache: string | null = null;
      if (podeCachear) {
        const estiloRaiz = getComputedStyle(root);
        chaveCache = `${eixo}\0${Math.round(root.clientWidth)}x${Math.round(root.clientHeight)}\0${estiloRaiz.fontSize}\0${estiloRaiz.getPropertyValue('--deck-content-scale')}\0${estiloRaiz.getPropertyValue('--deck-slide-content-scale')}\0${options.escala}\0${root.dataset.boxVisual ?? ''}\0${options.conteudo}`;
      }
      if (chaveCache) {
        const salvo = cacheEncaixe.get(chaveCache);
        if (salvo && salvo.zooms.length === filhos.length) {
          for (let i = 0; i < filhos.length; i++) {
            const filho = filhos[i]!;
            original.set(filho, filho.style.zoom);
            if (filho.style.zoom) filho.dataset.encaixeBase = filho.style.zoom;
            const base = Number(filho.style.zoom) || 1;
            filho.style.zoom = String(salvo.zooms[i]! * base);
          }
          alinharMoldura(root);
          if (medidor.cabe()) {
            ultimaChaveCache = chaveCache;
            oscilacao.lembrar(salvo.fator);
            return;
          }
          restore();
          cacheEncaixe.delete(chaveCache);
        }
      }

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
      if (chaveCache && fator < 1) {
        const zooms = filhos.map((filho) => {
          const base = originais.get(filho) ?? 1;
          return (Number(filho.style.zoom) || base) / base;
        });
        ultimaChaveCache = chaveCache;
        guardarCacheEncaixe(chaveCache, { fator, zooms });
      }
    } finally {
      root.removeAttribute('data-encaixe-medindo');
    }
  }

  // A escala chega por variável CSS aplicada pelo PAI, em momento que não é o do `update` desta ação (já vimos as duas
  // ordens). Sem observar a variável, o quadro seguinte era pintado com a fonte nova e o fator antigo (um pisco por passo
  // do slider) ou, pior, a medição usava a fonte velha e nunca mais era refeita.
  const escalas = new MutationObserver(schedule);
  // Na criação da ação o pai ainda não aplicou o estilo: procura de novo no primeiro `update`, antes de a variável mudar.
  function observarEscalas() {
    escalas.disconnect();
    observandoEscalas = false;
    for (let acima = root.parentElement; acima; acima = acima.parentElement) {
      const elemento = acima;
      if (VARIAVEIS_ESCALA.some((nome) => elemento.style.getPropertyValue(nome))) {
        escalas.observe(elemento, { attributes: true, attributeFilter: ['style'] });
        observandoEscalas = true;
      }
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
    if (relevante) {
      invalidarCacheLocal();
      schedule();
    }
  });
  mutation.observe(root, { childList: true, characterData: true, subtree: true });
  const aoCarregarMidia = () => {
    invalidarCacheLocal();
    schedule();
  };
  root.addEventListener('load', aoCarregarMidia, true);
  root.addEventListener('contentgeometrychange', aoCarregarMidia);
  root.addEventListener('contentgeometryfitnow', fitNow);
  // Fontes pedidas depois (as da matemática chegam na primeira fórmula desenhada) mudam o tamanho do texto sem mudar o
  // bloco nem o DOM: sem medir de novo, o encaixe ficava preso no fator calculado com a fonte provisória (lista com
  // fórmulas encolhida a ~8%).
  const cancelarFontes = assinarFontes(schedule);
  schedule();

  return {
    update(next: typeof initial) {
      const mudou =
        next.ativo !== options.ativo ||
        next.escala !== options.escala ||
        next.eixo !== options.eixo ||
        next.conteudo !== options.conteudo;
      options = next;
      if (!observandoEscalas || mudou) observarEscalas();
      if (mudou) schedule();
    },
    destroy() {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      escalas.disconnect();
      root.removeEventListener('load', aoCarregarMidia, true);
      root.removeEventListener('contentgeometrychange', aoCarregarMidia);
      root.removeEventListener('contentgeometryfitnow', fitNow);
      cancelarFontes();
      restore();
    },
  };
}
