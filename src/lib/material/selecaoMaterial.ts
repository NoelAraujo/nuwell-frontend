import { tick } from 'svelte';
import { editor } from '../state/editor.svelte';
import { campoDe } from './camposAtivos';

const nome = 'material-selecao';
const seletor = '.campo-material-fonte, .campo-material-pronto';

function visivel(raiz: Element) {
  return raiz.querySelector<HTMLElement>(
    '.campo-material-pronto, .campo-material:not(.is-pronto) > .campo-material-fonte',
  );
}

function trecho(intervalo: Range) {
  const fragmento = intervalo.cloneContents();
  for (const formula of fragmento.querySelectorAll<HTMLElement>('[data-fonte], [data-equacao-latex]')) {
    formula.replaceWith(formula.dataset.fonte ?? '$' + formula.dataset.equacaoLatex + '$');
  }
  return fragmento.textContent ?? '';
}

/** Campos contenteditable independentes limitam a seleção nativa ao primeiro parágrafo. */
export function selecaoMaterial(raiz: HTMLElement) {
  if (typeof Highlight === 'undefined' || !CSS.highlights) return;
  const eventos = new AbortController();
  const opcoes = { capture: true, signal: eventos.signal };
  let origem: HTMLElement | null = null;
  let ponto: Range | null = null;
  let selecionados: HTMLElement[] = [];
  let copia = '';
  let cortes: Parameters<typeof editor.apagarSelecaoMaterial>[0] = [];
  let recorte = '';
  let invalida = false;
  let cursor = 0;

  async function apagar() {
    const primeiro = cortes[0];
    if (!primeiro || invalida || !selecionados.every((el) => raiz.contains(el))) {
      limpar();
      return;
    }
    const secao = raiz.querySelector('[data-secao-material="' + primeiro.slideId + '"]');
    const pos = cursor;
    const aplicado = editor.apagarSelecaoMaterial(cortes);
    limpar();
    if (!aplicado) return;
    await tick();
    const alvo =
      secao?.querySelector('[data-mat-id="' + CSS.escape(primeiro.id) + '"]') ??
      secao?.querySelector('[data-quick-slide]');
    campoDe(alvo)?.focar(pos);
  }

  function limpar() {
    CSS.highlights.delete(nome);
    cortes = [];
    selecionados = [];
    copia = '';
  }

  function campos() {
    return Array.from(raiz.querySelectorAll<HTMLElement>('.campo-material')).filter(
      (el) => !el.querySelector('[data-quick-slide]') && campoDe(el.querySelector('[data-campo-material]'))?.valor,
    );
  }

  function mostrar(lista: HTMLElement[], inicio?: Range, fim?: Range) {
    cortes = [];
    invalida = false;
    cursor = 0;
    const marca = new Highlight();
    const textos: string[] = [];
    const editaveis: string[] = [];
    for (const [i, el] of lista.entries()) {
      const corpo = visivel(el);
      if (!corpo) continue;
      const r = document.createRange();
      r.selectNodeContents(corpo);
      const parcialInicio = i === 0 && inicio && corpo.contains(inicio.startContainer);
      const parcialFim = i === lista.length - 1 && fim && corpo.contains(fim.startContainer);
      if (parcialInicio) r.setStart(inicio.startContainer, inicio.startOffset);
      if (parcialFim) r.setEnd(fim.startContainer, fim.startOffset);
      marca.add(r);
      const valor = campoDe(el.querySelector('[data-campo-material]'))?.valor;
      const parte = parcialInicio || parcialFim ? trecho(r) : (valor ?? trecho(r));
      textos.push(parte);
      const id = el.querySelector<HTMLElement>('[data-mat-id]')?.dataset.matId;
      const slideId = Number(el.closest<HTMLElement>('[data-secao-material]')?.dataset.secaoMaterial);
      if (!id || !valor || !parte) continue;
      // A faixa inicial é um sufixo, a final um prefixo. Nunca procure por
      // conteúdo no meio da nota: o mesmo trecho pode aparecer várias vezes.
      const de = parcialInicio ? valor.length - parte.length : 0;
      if (valor.slice(de, de + parte.length) !== parte) {
        invalida = true;
        continue;
      }
      editaveis.push(parte);
      if (!cortes.length) cursor = de;
      cortes.push({ slideId, id, original: valor, restante: valor.slice(0, de) + valor.slice(de + parte.length) });
    }
    recorte = editaveis.join('\n\n');
    selecionados = lista;
    copia = textos.join('\n\n');
    window.getSelection()?.removeAllRanges();
    CSS.highlights.set(nome, marca);
  }

  function alvo(e: PointerEvent) {
    if (e.target instanceof Element && e.target.closest('.campo-embutido')) return null;
    const el = e.target instanceof Element ? e.target.closest(seletor)?.closest<HTMLElement>('.campo-material') : null;
    return el && raiz.contains(el) && !el.querySelector('[data-quick-slide]') ? el : null;
  }

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      origem = alvo(e);
      if (origem && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        e.stopPropagation();
        const atual = origem;
        mostrar(campos().filter((el) => selecionados.includes(el) !== (el === atual)));
        origem = null;
        return;
      }
      limpar();
      ponto = origem ? (document.caretRangeFromPoint?.(e.clientX, e.clientY) ?? null) : null;
    },
    opcoes,
  );

  document.addEventListener(
    'pointermove',
    (e) => {
      if (!origem || !(e.buttons & 1)) return;
      const destino = alvo(e);
      if (!destino) return;
      if (origem === destino) {
        if (copia) limpar();
        return;
      }
      const lista = campos();
      const a = lista.indexOf(origem);
      const b = lista.indexOf(destino);
      if (a < 0 || b < 0) return;
      const fim = document.caretRangeFromPoint?.(e.clientX, e.clientY);
      mostrar(
        lista.slice(Math.min(a, b), Math.max(a, b) + 1),
        (a < b ? ponto : fim) ?? undefined,
        (a < b ? fim : ponto) ?? undefined,
      );
    },
    opcoes,
  );

  function soltar() {
    origem = null;
    if (copia) window.getSelection()?.removeAllRanges();
  }
  document.addEventListener('pointerup', soltar, opcoes);
  document.addEventListener('pointercancel', soltar, opcoes);
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'a' &&
        e.target instanceof Element &&
        raiz.contains(e.target) &&
        !e.target.closest('[data-quick-slide]') &&
        e.target.closest(seletor)
      ) {
        e.preventDefault();
        e.stopPropagation();
        mostrar(campos());
        return;
      }
      if (!copia || ['Control', 'Meta', 'Shift'].includes(e.key)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') return;
      if (['Backspace', 'Delete'].includes(e.key)) {
        void apagar();
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      limpar();
    },
    opcoes,
  );
  document.addEventListener(
    'cut',
    (e) => {
      if (!copia || !e.clipboardData) return;
      e.preventDefault();
      e.stopPropagation();
      if (!invalida && cortes.length) {
        e.clipboardData.setData('text/plain', recorte);
        void apagar();
      }
    },
    opcoes,
  );
  document.addEventListener(
    'copy',
    (e) => {
      if (!copia || !e.clipboardData) return;
      e.preventDefault();
      e.stopPropagation();
      e.clipboardData.setData('text/plain', copia);
    },
    opcoes,
  );
  return {
    destroy() {
      eventos.abort();
      limpar();
    },
  };
}
