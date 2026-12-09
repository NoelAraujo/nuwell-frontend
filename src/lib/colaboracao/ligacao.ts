// Liga um `contenteditable` a um campo compartilhado. Enquanto ligado, só este módulo
// mexe nos filhos do elemento.
import diff from 'fast-diff';
import type * as Y from 'yjs';
import { desenhar, indiceDoPonto, lerLetras, lerSelecao, montarNos, selecionar, textoDe } from './marcacao';
import { ancorar, indiceAtual, letrasDoCampo, pintar, type Campo } from './modelo';
import { camposLigados } from './registro.svelte';

export interface Ambiente {
  /** Origem das mudanças desta pessoa (o desfazer só enxerga estas). */
  origem: object;
  /** Segura o que chega dos colegas; devolve a função que solta. */
  segurar(): () => void;
  desfazer(): void;
  refazer(): void;
}

export function ligarCampo(elemento: HTMLElement, campo: Campo, ambiente: Ambiente): { destroy(): void } {
  const { texto, faixas } = campo;
  const doc = texto.doc!;
  let soltar: (() => void) | null = null;
  let guardada: Y.RelativePosition[] | null = null;
  let antes: [number, number] | null = null;
  let digitando = false;
  let mudou = false;

  function assinatura(raiz: Node): string {
    const div = document.createElement('div');
    div.append(raiz);
    return JSON.stringify(lerLetras(div));
  }

  function redesenhar(selecao: [number, number] | null) {
    desenhar(elemento, letrasDoCampo(campo));
    if (selecao) selecionar(elemento, ...selecao);
  }

  /** Depois da digitação nativa, só redesenha se a tela deixou de refletir o documento. */
  function conferir() {
    const modelo = document.createDocumentFragment();
    modelo.append(...montarNos(letrasDoCampo(campo)));
    if (JSON.stringify(lerLetras(elemento)) !== assinatura(modelo)) redesenhar(lerSelecao(elemento));
  }

  function guardarSelecao() {
    guardada = lerSelecao(elemento)?.map((i) => ancorar(texto, i)) ?? null;
  }
  const marcar = () => (mudou = true);
  function depoisDaTransacao() {
    if (!mudou) return;
    mudou = false;
    if (digitando) return;
    const indices = guardada?.map((posicao) => indiceAtual(doc, posicao) ?? 0);
    redesenhar(indices ? [indices[0]!, indices[1]!] : null);
  }

  function substituir(novo: string) {
    const selecao = lerSelecao(elemento);
    if (!selecao) return;
    const de = Math.min(...selecao);
    const ate = Math.max(...selecao);
    doc.transact(() => {
      if (ate > de) texto.delete(de, ate - de);
      if (novo) texto.insert(de, novo);
    }, ambiente.origem);
    selecionar(elemento, de + novo.length);
  }

  function digitou() {
    const letras = lerLetras(elemento);
    // O Chrome deixa um `<br>` sozinho ao apagar tudo.
    const sobrouBr = elemento.childNodes.length === 1 && elemento.firstChild instanceof HTMLBRElement;
    const novo = sobrouBr ? '' : textoDe(letras);
    const velho = texto.toString();
    const agora = lerSelecao(elemento);
    const intervalo = (s: [number, number]) => ({ index: Math.min(...s), length: Math.abs(s[1] - s[0]) });
    const pista = antes && agora ? { oldRange: intervalo(antes), newRange: intervalo(agora) } : agora?.[1];
    digitando = true;
    doc.transact(() => {
      let i = 0;
      for (const [tipo, trecho] of diff(velho, novo, pista)) {
        if (tipo === diff.DELETE) texto.delete(i, trecho.length);
        else {
          if (tipo === diff.INSERT) texto.insert(i, trecho);
          i += trecho.length;
        }
      }
    }, ambiente.origem);
    digitando = false;
    antes = null;
    if (!soltar) conferir();
  }

  const eventos: { [K in keyof HTMLElementEventMap]?: (evento: HTMLElementEventMap[K]) => void } = {
    input: digitou,
    beforeinput(evento) {
      antes = lerSelecao(elemento);
      const tipo = evento.inputType;
      if (evento.isComposing || tipo === 'insertCompositionText') return;
      if (tipo === 'insertParagraph' || tipo === 'insertLineBreak') substituir('\n');
      else if (tipo === 'historyUndo') ambiente.desfazer();
      else if (tipo === 'historyRedo') ambiente.refazer();
      else if (!tipo.startsWith('format') && tipo !== 'insertFromDrop') return;
      evento.preventDefault();
    },
    keydown(evento) {
      const tecla = evento.key.toLowerCase();
      if (!(evento.ctrlKey || evento.metaKey) || evento.altKey || (tecla !== 'z' && tecla !== 'y')) return;
      evento.preventDefault();
      if (tecla === 'y' || evento.shiftKey) ambiente.refazer();
      else ambiente.desfazer();
    },
    paste(evento) {
      evento.preventDefault();
      substituir((evento.clipboardData?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n'));
    },
    compositionstart() {
      soltar ??= ambiente.segurar();
    },
    compositionend() {
      // O `input` final da composição pode vir depois deste evento.
      setTimeout(encerrarComposicao);
    },
    blur: () => encerrarComposicao(),
  };

  function encerrarComposicao() {
    if (!soltar) return;
    const liberar = soltar;
    soltar = null;
    conferir();
    liberar();
  }

  for (const [nome, ouvinte] of Object.entries(eventos)) elemento.addEventListener(nome, ouvinte as EventListener);
  texto.observe(marcar);
  faixas.observe(marcar);
  doc.on('beforeTransaction', guardarSelecao);
  doc.on('afterTransaction', depoisDaTransacao);
  camposLigados.set(elemento, {
    ancorar(range) {
      const de = ancorar(texto, indiceDoPonto(elemento, range.startContainer, range.startOffset));
      const ate = ancorar(texto, indiceDoPonto(elemento, range.endContainer, range.endOffset), -1);
      return {
        pintar(tipo, valor) {
          const a = indiceAtual(doc, de);
          const b = indiceAtual(doc, ate);
          if (a === null || b === null) return;
          doc.transact(() => pintar(campo, tipo, valor, a, b), ambiente.origem);
        },
      };
    },
  });
  redesenhar(null);

  return {
    destroy() {
      soltar?.();
      soltar = null;
      for (const [nome, ouvinte] of Object.entries(eventos))
        elemento.removeEventListener(nome, ouvinte as EventListener);
      texto.unobserve(marcar);
      faixas.unobserve(marcar);
      doc.off('beforeTransaction', guardarSelecao);
      doc.off('afterTransaction', depoisDaTransacao);
      camposLigados.delete(elemento);
    },
  };
}
