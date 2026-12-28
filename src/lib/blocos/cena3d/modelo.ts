import { CENAS } from '../../cenas3d/indice.ts';
import { disciplinaDe } from '../../cenas3d/prefixos.ts';
import type { IdDisciplina, MontagemCena, ResumoCena } from '../../cenas3d/tipos.ts';
import { conferir } from '../conferirEsquema.ts';
import { ESQUEMA_DADOS_CENA3D } from './esquema.ts';

/**
 * Cena 3D didática. Com `cena`, o slide acompanha a cena pronta do catálogo (e as melhorias dela);
 * `montagem` é a cópia própria do professor e, quando existe, vale no lugar da cena.
 */
export interface DadosCena3d {
  cena: string;
  montagem?: MontagemCena;
  /** Cena completa do editor de formas 3D; quando existe, o slide a mostra com o próprio mockup. */
  estudio?: Record<string, unknown>;
  titulo: string;
  /** Etapa mostrada ao chegar no slide. */
  etapa: number;
  /** Cada avanço da apresentação mostra a próxima etapa. */
  porEtapas: boolean;
  /** Mostra o cartão explicativo da etapa. */
  notas: boolean;
  /** Permite girar a cena durante a apresentação. */
  girar: boolean;
  /** Duração da passagem entre etapas, em ms. */
  transicao: number;
}

const padroes = { cena: '', titulo: '', etapa: 0, porEtapas: true, notas: true, girar: true, transicao: 1050 } as const;
export const CENA_INICIAL = 'opt-cena-mach-zehnder';
const porId = new Map(CENAS.map((c) => [c.id, c]));

export const criarDadosCena3d = (cena = CENA_INICIAL): DadosCena3d => ({ ...padroes, cena });

export const completarDadosCena3d = (d: Record<string, unknown>): DadosCena3d => ({ ...padroes, ...d }) as DadosCena3d;

export function tirarPadroesCena3d(d: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(d).filter(([chave, valor]) => padroes[chave as keyof typeof padroes] !== valor),
  );
}

export const resumoDaCena = (id: string): ResumoCena | undefined => porId.get(id);

/** Nomes das etapas sem baixar o catálogo: serve para contar cliques, listar e descrever o bloco. */
export const nomesDasEtapas = (d: Pick<DadosCena3d, 'cena' | 'montagem'>): string[] =>
  d.montagem ? d.montagem.etapas.map((e) => e.nome) : (resumoDaCena(d.cena)?.etapas ?? []);

export const tituloDaCena3d = (d: DadosCena3d): string => d.titulo || resumoDaCena(d.cena)?.nome || 'Cena 3D';

/** O que baixar antes de desenhar. */
export function disciplinasDe(d: Pick<DadosCena3d, 'cena' | 'montagem'>): IdDisciplina[] {
  const ids = d.montagem ? d.montagem.pecas.map((p) => p.peca) : [d.cena];
  return [...new Set(ids.map(disciplinaDe).filter((id) => id !== undefined))];
}

export function validarDadosCena3d(valor: unknown): string | null {
  const erro = conferir(valor, ESQUEMA_DADOS_CENA3D, 'cena3d');
  if (erro) return erro;
  const d = completarDadosCena3d(valor as Record<string, unknown>);
  if (d.montagem) return validarMontagem(d.montagem) ?? validarEtapa(d);
  if (d.cena && !resumoDaCena(d.cena)) return `cena3d.cena: cena desconhecida "${d.cena}".`;
  return validarEtapa(d);
}

function validarEtapa(d: DadosCena3d): string | null {
  const total = nomesDasEtapas(d).length;
  return d.etapa < Math.max(1, total) ? null : `cena3d.etapa: a cena tem ${total} etapas.`;
}

function validarMontagem({ pecas, marcas, etapas }: MontagemCena): string | null {
  const onde = 'cena3d.montagem';
  const ids = new Set(pecas.map((p) => p.id));
  if (ids.size !== pecas.length) return `${onde}.pecas: IDs repetidos.`;
  if (!etapas.length) return `${onde}.etapas: precisa ter pelo menos uma etapa.`;
  for (const [i, m] of marcas.entries()) {
    if (m.ancoras.length < (m.tipo === 'pin' ? 1 : 2)) return `${onde}.marcas[${i}]: faltam âncoras.`;
    if (m.ancoras.some((a) => !ids.has(a.peca) || a.ponto.length !== 3))
      return `${onde}.marcas[${i}]: âncora inválida.`;
    if (m.tipo === 'fluxo' && (m.ancoras.length !== 2 || !fluxoCompleto(m)))
      return `${onde}.marcas[${i}]: fluxo incompleto.`;
  }
  for (const [i, e] of etapas.entries()) {
    const citadas = [...(e.foco ?? []), ...Object.keys(e.params ?? {})];
    if (citadas.some((id) => !ids.has(id))) return `${onde}.etapas[${i}]: peça inexistente.`;
    if (!Object.values(e.params ?? {}).every(ehMapaDeValores)) return `${onde}.etapas[${i}].params: valor inválido.`;
  }
  return pecas.every((p) => ehMapaDeValores(p.params ?? {})) ? null : `${onde}.pecas: parâmetro inválido.`;
}

const fluxoCompleto = (m: object) =>
  ['efeito', 'largura', 'densidade', 'velocidade', 'idaEVolta'].every((campo) => campo in m);

/** Cabe o código de um gráfico; o mesmo valor está em `valores_de_cena3d_validos` (nuwell.py). */
const LIMITE_DO_TEXTO = 4000;
const ehMapaDeValores = (valor: unknown): boolean =>
  valor !== null &&
  typeof valor === 'object' &&
  !Array.isArray(valor) &&
  Object.values(valor).every(
    (v) => typeof v === 'boolean' || Number.isFinite(v) || (typeof v === 'string' && v.length <= LIMITE_DO_TEXTO),
  );
