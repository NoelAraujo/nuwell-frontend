import { conferir } from '../conferirEsquema.ts';
import { ESQUEMA_DADOS_ARTIGO } from './esquema.ts';
import { PADROES_ARTIGO } from './constantes.ts';

export {
  DISPOSITIVOS_ARTIGO,
  ENTORNOS_ARTIGO,
  ESTILOS_DESTAQUE_ARTIGO,
  LIMITES_ARTIGO,
  PADROES_ARTIGO,
  PADRAO_ID_ARTIGO,
  PADRAO_IMAGEM_ARTIGO,
} from './constantes.ts';

/** Contrato persistente do bloco Artigo. Puro: sem DOM, Svelte ou estado de reprodução. */

export type EstiloDestaqueArtigo = 'lente' | 'marcador' | 'recortado' | 'dossie';

export type DispositivoArtigo = 'nenhum' | 'celular' | 'tablet' | 'tablet-paisagem' | 'notebook';

export type EntornoArtigo =
  | 'transparente'
  | 'claro'
  | 'nogueira'
  | 'escuro'
  | 'laboratorio'
  | 'editorial'
  | 'engenharia'
  | 'cartografia'
  | 'pesquisador'
  | 'eletronica'
  | 'historia'
  | 'quimica'
  | 'arquitetura';

export interface PaginaArtigo {
  id: string;
  /** Referência relativa em `imagens/` do projeto ou URL da API do projeto. */
  imagem: string;
  largura?: number;
  altura?: number;
  rotulo?: string;
  /** Texto do PDF linha a linha, na ordem de leitura; ausente em páginas vindas de imagem. */
  linhas?: LinhaArtigo[];
}

/** Uma linha de texto e o retângulo dela, normalizado (0 a 1) como `AreaArtigo`. */
export interface LinhaArtigo {
  t: string;
  x: number;
  y: number;
  l: number;
  a: number;
}

/** Retângulo normalizado (0 a 1) relativo às dimensões da página. */
export interface AreaArtigo {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

export interface DestaqueArtigo {
  id: string;
  /** ID de uma página em `paginas`. */
  pagina: string;
  /** Ordem de apresentação (1-indexed); quando omitido, usa a posição na lista. */
  ordem?: number;
  area: AreaArtigo;
  /** Frase curta mostrada enquanto o destaque está em foco. */
  legenda?: string;
}

export interface DadosArtigo {
  titulo?: string;
  paginas: PaginaArtigo[];
  destaques: DestaqueArtigo[];
  estilo: EstiloDestaqueArtigo;
  entorno: EntornoArtigo;
  dispositivo: DispositivoArtigo;
  zoom: number;
  desfoque: number;
  porEtapas: boolean;
  passoInicial: number;
}

export function criarDadosArtigo(): DadosArtigo {
  return {
    paginas: [],
    destaques: [],
    estilo: PADROES_ARTIGO.estilo,
    entorno: PADROES_ARTIGO.entorno,
    dispositivo: PADROES_ARTIGO.dispositivo,
    zoom: PADROES_ARTIGO.zoom,
    desfoque: PADROES_ARTIGO.desfoque,
    porEtapas: PADROES_ARTIGO.porEtapas,
    passoInicial: PADROES_ARTIGO.passoInicial,
  };
}

export function completarDadosArtigo(dados: Record<string, unknown>): DadosArtigo {
  const paginas = Array.isArray(dados.paginas)
    ? (dados.paginas as PaginaArtigo[]).map((p) => ({ ...p }))
    : [];
  const destaques = Array.isArray(dados.destaques)
    ? (dados.destaques as DestaqueArtigo[]).map((d) => ({
        ...d,
        area: d?.area && typeof d.area === 'object' ? { ...d.area } : d?.area,
      }))
    : [];
  return {
    ...PADROES_ARTIGO,
    ...dados,
    paginas,
    destaques,
  } as DadosArtigo;
}

export function tirarPadroesArtigo(dados: Record<string, unknown>): Record<string, unknown> {
  const compacto = { ...dados };
  if (compacto.titulo === '') delete compacto.titulo;
  for (const [chave, padrao] of Object.entries(PADROES_ARTIGO)) {
    if (compacto[chave] === padrao) delete compacto[chave];
  }
  return compacto;
}

/** Devolve os destaques na ordem de apresentação (`ordem` crescente, preservando a ordem original em empates). */
export function ordenarDestaquesArtigo(destaques: readonly DestaqueArtigo[]): DestaqueArtigo[] {
  return destaques
    .map((destaque, indice) => ({ destaque, indice }))
    .sort((a, b) => (a.destaque.ordem ?? a.indice + 1) - (b.destaque.ordem ?? b.indice + 1) || a.indice - b.indice)
    .map((item) => item.destaque);
}

export function validarDadosArtigo(valor: unknown): string | null {
  const erro = conferir(valor, ESQUEMA_DADOS_ARTIGO, 'artigo');
  if (erro) return erro;
  const d = completarDadosArtigo(valor as Record<string, unknown>);
  const idsPaginas = new Set<string>();
  for (const [i, p] of d.paginas.entries()) {
    if (idsPaginas.has(p.id)) return `artigo.paginas[${i}]: id repetido "${p.id}".`;
    idsPaginas.add(p.id);
  }
  const idsDestaques = new Set<string>();
  for (const [i, dest] of d.destaques.entries()) {
    if (idsDestaques.has(dest.id)) return `artigo.destaques[${i}]: id repetido "${dest.id}".`;
    idsDestaques.add(dest.id);
    if (!idsPaginas.has(dest.pagina)) return `artigo.destaques[${i}].pagina: página inexistente "${dest.pagina}".`;
    if (dest.area.x + dest.area.largura > 1.0001 || dest.area.y + dest.area.altura > 1.0001) {
      return `artigo.destaques[${i}].area: retângulo ultrapassa os limites [0, 1] da página.`;
    }
  }
  if (d.passoInicial > d.destaques.length) {
    return 'artigo.passoInicial: passo inicial maior que a quantidade de destaques.';
  }
  return null;
}
