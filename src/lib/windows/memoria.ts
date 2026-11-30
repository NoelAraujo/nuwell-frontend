/**
 * O que fica lembrado de uma janela flutuante, separado por DURAÇÃO:
 *
 * - GEOMETRIA (x, y, largura, altura) é preferência: mora no `localStorage` e
 *   sobrevive a fechar o navegador — o mesmo recorte do `overlay-pos:` do
 *   nuwell-frontend (`BaseDraggableOverlay.tsx`), que é a solução funcional de
 *   referência deste projeto.
 * - JANELAS ABERTAS + VISÃO (a aba ativa, por exemplo) é sessão: mora no
 *   `sessionStorage`, sobrevive ao F5 e morre quando a aba fecha. Reabrir a
 *   mesma janela numa sessão nova é decisão de quem usa, não memória.
 *
 * Módulo PURO: recebe e devolve TEXTO. Quem fala com o navegador é
 * `armazenamento.ts`; quem guarda o estado vivo é `janelas.svelte.ts`.
 *
 * Toda leitura é tolerante a lixo: JSON velho, versão antiga ou campo faltando
 * caem no estado vazio em vez de derrubar o editor.
 */

import type { Retangulo } from './retangulo';

/** Sobe quando o formato mudar de forma incompatível: o que for de outra versão é ignorado. */
export const VERSAO = 1;

const PREFIXO = 'nuwell-novo-frontend';

export const chaveDaMemoria = (id: string) => `${PREFIXO}:janela:${id}`;
export const chaveDaSessao = `${PREFIXO}:sessao`;

export interface MemoriaGravada {
  versao: number;
  geometria: Retangulo | null;
  /**
   * Visão lembrada como preferência — só nas janelas que pedem `lembrarVisao`
   * (as configurações gerais reabrem na última categoria, mesmo após o F5).
   */
  visao?: Record<string, unknown>;
}

export interface JanelaDaSessao {
  id: string;
  visao: Record<string, unknown>;
}

export interface SessaoGravada {
  versao: number;
  abertas: JanelaDaSessao[];
}

const memoriaVazia = (): MemoriaGravada => ({ versao: VERSAO, geometria: null });
const sessaoVazia = (): SessaoGravada => ({ versao: VERSAO, abertas: [] });

const ehObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

/**
 * Aceita só o que tem os quatro números finitos. A validação mora aqui, e não
 * em `retangulo.ts`, porque é a PORTARIA do que vem gravado: geometria
 * corrompida vira "nunca foi arrastada", e o módulo de geometria continua só
 * com a matemática (e sem dependências de runtime, o que o mantém testável).
 */
export function ehRetangulo(valor: unknown): valor is Retangulo {
  if (!ehObjeto(valor)) return false;
  return (['x', 'y', 'largura', 'altura'] as const).every(
    (chave) => typeof valor[chave] === 'number' && Number.isFinite(valor[chave]),
  );
}

function comoJson(texto: string | null): unknown {
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

export function lerMemoria(texto: string | null): MemoriaGravada {
  const bruto = comoJson(texto);
  if (!ehObjeto(bruto) || bruto.versao !== VERSAO) return memoriaVazia();
  const memoria: MemoriaGravada = { versao: VERSAO, geometria: ehRetangulo(bruto.geometria) ? bruto.geometria : null };
  if (ehObjeto(bruto.visao)) memoria.visao = { ...bruto.visao };
  return memoria;
}

export function escreverMemoria(geometria: Retangulo | null, visao?: Record<string, unknown>): string {
  const gravada: MemoriaGravada = { versao: VERSAO, geometria };
  if (visao) gravada.visao = visao;
  return JSON.stringify(gravada);
}

export function lerSessao(texto: string | null): SessaoGravada {
  const bruto = comoJson(texto);
  if (!ehObjeto(bruto) || bruto.versao !== VERSAO || !Array.isArray(bruto.abertas)) return sessaoVazia();
  const abertas: JanelaDaSessao[] = [];
  for (const item of bruto.abertas) {
    if (!ehObjeto(item) || typeof item.id !== 'string' || item.id.length === 0) continue;
    abertas.push({ id: item.id, visao: ehObjeto(item.visao) ? { ...item.visao } : {} });
  }
  return { versao: VERSAO, abertas };
}

export function escreverSessao(abertas: readonly JanelaDaSessao[]): string {
  const gravada: SessaoGravada = { versao: VERSAO, abertas: [...abertas] };
  return JSON.stringify(gravada);
}

/** A entrada da sessão para uma janela, ou `null` se ela não estava aberta. */
export function janelaDaSessao(sessao: SessaoGravada, id: string): JanelaDaSessao | null {
  return sessao.abertas.find((janela) => janela.id === id) ?? null;
}
