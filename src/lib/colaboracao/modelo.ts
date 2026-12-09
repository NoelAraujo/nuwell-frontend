// Um texto compartilhado: `Y.Text` com o texto visível e uma lista de faixas ancoradas.
// Onde duas faixas do mesmo tipo se sobrepõem, a posterior na lista vence.
import diff from 'fast-diff';
import * as Y from 'yjs';
import { fonteDasLetras, letrasDaFonte, normalizar, textoDe, type Letra } from './marcacao';
import type { TipoDePintura } from './registro.svelte';

interface Faixa {
  tipo: TipoDePintura;
  valor: string | null;
  de: Uint8Array;
  ate: Uint8Array;
}

export interface Campo {
  texto: Y.Text;
  faixas: Y.Array<Faixa>;
}

/** Nó de texto dentro do documento: `n` identifica, `t` é o texto, `f` as faixas, `r` aceita cor. */
export type NoDeTexto = Y.Map<unknown>;

export const ehNoDeTexto = (valor: unknown): valor is NoDeTexto => valor instanceof Y.Map && valor.has('t');
export const campoDoNo = (no: NoDeTexto): Campo => ({
  texto: no.get('t') as Y.Text,
  faixas: no.get('f') as Y.Array<Faixa>,
});

/** Preenche um mapa já ligado ao documento como nó de texto. */
export function criarNoDeTexto(no: NoDeTexto, fonte: string, rico: boolean): void {
  no.set('n', Math.random().toString(36).slice(2, 10));
  no.set('r', rico);
  no.set('t', new Y.Text());
  no.set('f', new Y.Array<Faixa>());
  escreverTexto(no, fonte);
}

/** Posição presa à letra seguinte (`assoc` 0) ou à anterior (-1). */
export const ancorar = (texto: Y.Text, indice: number, assoc = 0): Y.RelativePosition =>
  Y.createRelativePositionFromTypeIndex(texto, indice, assoc);

export function indiceAtual(doc: Y.Doc, posicao: Y.RelativePosition): number | null {
  return Y.createAbsolutePositionFromRelativePosition(posicao, doc)?.index ?? null;
}

export function pintar({ texto, faixas }: Campo, tipo: TipoDePintura, valor: string | null, de: number, ate: number) {
  if (de >= ate) return;
  faixas.push([
    {
      tipo,
      valor,
      de: Y.encodeRelativePosition(ancorar(texto, de)),
      ate: Y.encodeRelativePosition(ancorar(texto, ate, -1)),
    },
  ]);
}

const valorValido = (valor: unknown) =>
  valor === null || (typeof valor === 'string' && /^[^{}\\\n<>"';]{1,80}$/.test(valor));

export function letrasDoCampo({ texto, faixas }: Campo): Letra[] {
  const doc = texto.doc!;
  const letras: Letra[] = texto
    .toString()
    .split('')
    .map((ch) => ({ ch, cor: null, marca: null }));
  if (!faixas.length) return letras;
  for (const faixa of faixas.toArray()) {
    // As faixas vêm de outras pessoas: o que não tiver a forma esperada é ignorado.
    if ((faixa?.tipo !== 'cor' && faixa?.tipo !== 'marca') || !valorValido(faixa.valor)) continue;
    let de: number | null;
    let ate: number | null;
    try {
      de = indiceAtual(doc, Y.decodeRelativePosition(faixa.de));
      ate = indiceAtual(doc, Y.decodeRelativePosition(faixa.ate));
    } catch {
      continue;
    }
    if (de === null || ate === null) continue;
    for (let i = de; i < ate && i < letras.length; i++) letras[i]![faixa.tipo] = faixa.valor;
  }
  return normalizar(letras);
}

export function lerTexto(no: NoDeTexto): string {
  const campo = campoDoNo(no);
  return no.get('r') ? fonteDasLetras(letrasDoCampo(campo)) : campo.texto.toString();
}

/** Leva o nó até `fonte` mexendo só no que difere (diferença de verdade, nunca apagar e reescrever). */
export function escreverTexto(no: NoDeTexto, fonte: string): void {
  const campo = campoDoNo(no);
  const rico = Boolean(no.get('r'));
  const alvo = rico ? letrasDaFonte(fonte) : null;
  const novo = alvo ? textoDe(alvo) : fonte;
  let i = 0;
  for (const [tipo, trecho] of diff(campo.texto.toString(), novo)) {
    if (tipo === diff.DELETE) campo.texto.delete(i, trecho.length);
    else {
      if (tipo === diff.INSERT) campo.texto.insert(i, trecho);
      i += trecho.length;
    }
  }
  if (!alvo) return;
  const atual = letrasDoCampo(campo);
  for (const tipo of ['cor', 'marca'] as const) {
    let de = -1;
    for (let k = 0; k <= alvo.length; k++) {
      const muda = k < alvo.length && atual[k]![tipo] !== alvo[k]![tipo];
      if (de >= 0 && (!muda || alvo[k]![tipo] !== alvo[de]![tipo])) {
        pintar(campo, tipo, alvo[de]![tipo], de, k);
        de = -1;
      }
      if (muda && de < 0) de = k;
    }
  }
}

/** Duas fontes que desenham o mesmo texto com as mesmas cores. */
export const mesmaFonte = (a: string, b: string): boolean =>
  a === b || JSON.stringify(letrasDaFonte(a)) === JSON.stringify(letrasDaFonte(b));
