import type { ContribuicaoBloco, NivelAlertaEntropia, ResultadoEntropiaSlide } from '../deck/entropia/index';
import { armazenamentoLocal } from '../windows/armazenamento';

const CHAVE_ESCALA_POPOVER = 'nuwell-novo-frontend:entropy-popover-scale';
export const ESCALA_MIN = 0.9;
export const ESCALA_MAX = 1.6;
export const ESCALA_PASSO = 0.1;

/** Lê recursivamente as propriedades reativas sem serializar nem clonar o slide. */
export function rastrearProfundo(valor: unknown): void {
  if (!valor || typeof valor !== 'object') return;
  if (Array.isArray(valor)) {
    for (let i = 0; i < valor.length; i++) rastrearProfundo(valor[i]);
    return;
  }
  for (const chave in valor as Record<string, unknown>) {
    rastrearProfundo((valor as Record<string, unknown>)[chave]);
  }
}

export function normalizarEscalaPopover(valor: number): number {
  if (!Number.isFinite(valor)) return 1;
  const arredondado = Math.round(valor * 10) / 10;
  return Math.max(ESCALA_MIN, Math.min(ESCALA_MAX, arredondado));
}

export function lerEscalaPopover(): number {
  try {
    const bruto = armazenamentoLocal().ler(CHAVE_ESCALA_POPOVER);
    return normalizarEscalaPopover(bruto ? Number(bruto) : 1);
  } catch {
    return 1;
  }
}

export function salvarEscalaPopover(escala: number): void {
  try {
    armazenamentoLocal().gravar(CHAVE_ESCALA_POPOVER, String(escala));
  } catch {
    // ignora armazenamento indisponível
  }
}

export function resolverUrlImagem(caminho: string, nomeProjeto: string): string {
  const bruto = caminho.trim();
  if (!bruto) return '';
  if (/^(?:https?:|data:|blob:|\/)/i.test(bruto)) return bruto;
  if (nomeProjeto && bruto.startsWith('imagens/')) {
    return `/api/projetos/${encodeURIComponent(nomeProjeto)}/imagens/${encodeURIComponent(bruto.slice('imagens/'.length))}`;
  }
  return bruto;
}

/** Rótulo por nível: o mapa é total, então um nível novo quebra o build em vez de cair no "Bom". */
const ROTULOS_NIVEL: Record<NivelAlertaEntropia, readonly [textoPt: string, textoEn: string]> = {
  simples: ['Sem foco visual', 'Plain slide'],
  ok: ['Bom', 'Good'],
  atencao: ['Atenção', 'Watch'],
  'red-flag': ['Red flag', 'Red flag'],
};

export function rotuloDoNivel(nivel: NivelAlertaEntropia, pt: boolean): string {
  const [textoPt, textoEn] = ROTULOS_NIVEL[nivel];
  return pt ? textoPt : textoEn;
}

/** Rótulo do maior contribuinte por tipo de bloco; tipos sem entrada caem no texto genérico. */
const ROTULOS_CONTRIBUINTE: Partial<Record<ContribuicaoBloco['tipo'], readonly [textoPt: string, textoEn: string]>> = {
  texto: ['Texto longo', 'Long text'],
  lista: ['Lista longa', 'Long list'],
  tabela: ['Tabela densa', 'Dense table'],
  codigo: ['Código longo', 'Long code'],
  equacao: ['Equação densa', 'Dense math'],
  figura: ['Imagem complexa', 'Busy visual'],
  timeline: ['Linha do tempo densa', 'Dense timeline'],
};
const PERCENTUAL_MINIMO_DO_CONTRIBUINTE = 30;

export function descreverMotivoCurto(resultado: ResultadoEntropiaSlide, pt: boolean): string {
  if (resultado.nivel === 'ok') return pt ? 'Leve' : 'Light';
  if (resultado.nivel === 'simples') return pt ? 'Sem foco visual' : 'Plain slide';
  const principal = resultado.contribuintes[0];
  if (principal && principal.percentual >= PERCENTUAL_MINIMO_DO_CONTRIBUINTE) {
    if (/contraste?\s+\d/i.test(principal.detalhe)) {
      return `${pt ? 'Contraste baixo' : 'Low contrast'} (${principal.percentual}%)`;
    }
    const rotulo = ROTULOS_CONTRIBUINTE[principal.tipo];
    if (rotulo) return `${pt ? rotulo[0] : rotulo[1]} (${principal.percentual}%)`;
  }
  if (resultado.componentes.estrutura >= 50 || resultado.componentes.conflito >= 25) {
    return pt ? 'Muitos elementos' : 'Too many blocks';
  }
  return resultado.nivel === 'red-flag'
    ? pt
      ? 'Slide sobrecarregado'
      : 'Overloaded slide'
    : pt
      ? 'Slide denso'
      : 'Dense slide';
}
