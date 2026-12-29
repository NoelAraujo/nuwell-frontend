import type { DispositivoArtigo, EntornoArtigo, EstiloDestaqueArtigo } from './modelo.ts';

export const DISPOSITIVOS_ARTIGO: readonly DispositivoArtigo[] = [
  'nenhum',
  'celular',
  'tablet',
  'tablet-paisagem',
  'notebook',
];

export const ESTILOS_DESTAQUE_ARTIGO: readonly EstiloDestaqueArtigo[] = [
  'lente',
  'marcador',
  'recortado',
  'dossie',
];

export const ENTORNOS_ARTIGO: readonly EntornoArtigo[] = [
  'transparente',
  'claro',
  'nogueira',
  'escuro',
  'laboratorio',
  'editorial',
  'engenharia',
  'cartografia',
  'pesquisador',
  'eletronica',
  'historia',
  'quimica',
  'arquitetura',
];

export const LIMITES_ARTIGO = {
  titulo: 200,
  rotuloPagina: 80,
  paginasMax: 60,
  destaquesMax: 60,
  imagem: 2048,
  legenda: 160,
  linhasPorPagina: 600,
  textoLinha: 300,
  dimensaoMin: 1,
  dimensaoMax: 16384,
  zoomMin: 0.5,
  zoomMax: 2.5,
  desfoqueMin: 0,
  desfoqueMax: 20,
} as const;

export const PADROES_ARTIGO = {
  estilo: 'lente' as EstiloDestaqueArtigo,
  entorno: 'transparente' as EntornoArtigo,
  dispositivo: 'nenhum' as DispositivoArtigo,
  zoom: 1,
  desfoque: 5,
  porEtapas: true,
  passoInicial: 0,
} as const;

export const PADRAO_ID_ARTIGO = '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$';
export const PADRAO_IMAGEM_ARTIGO =
  '^(?:|(?:imagens/|/api/projetos/[a-z0-9][a-z0-9-]{0,59}/imagens/)[a-zA-Z0-9][a-zA-Z0-9._-]*\\.(?:[pP][nN][gG]|[jJ][pP][gG]|[jJ][pP][eE][gG]|[wW][eE][bB][pP]|[gG][iI][fF]|[aA][vV][iI][fF]))$';
