import type { EstatisticasGlb } from './validarGlb';
export interface Capacidade3d {
  memoria?: number;
  nucleos?: number;
  economia?: boolean;
  conexao?: string;
  texturaMax?: number;
  renderizador?: string;
}

const BYTES_POR_MB = 1024 ** 2;
const BYTES_POR_GB = 1024 ** 3;
const MEMORIA_PADRAO_EM_GB = 4;
/** Estimativa grosseira: decodificado, o modelo ocupa cerca de 8x o arquivo; aviso a partir de 15% da memória informada. */
const EXPANSAO_NA_DECODIFICACAO = 8;
const FRACAO_DA_MEMORIA_PARA_AVISO = 0.15;
const NUCLEOS_DE_APARELHO_FRACO = 4;
const TRIANGULOS_EM_APARELHO_FRACO = 150_000;
const TRIANGULOS_EM_APARELHO_COMUM = 800_000;
const BYTES_PESADOS_PARA_REDE_LENTA = 2 * BYTES_POR_MB;
const CONEXAO_LENTA = /^(slow-)?2g$/;

export function medirAparelho(): Capacidade3d {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  return {
    memoria: nav.deviceMemory,
    nucleos: nav.hardwareConcurrency,
    economia: nav.connection?.saveData,
    conexao: nav.connection?.effectiveType,
  };
}

/** Heurísticas de aviso, jamais recusas de produto. */
export function avisosCapacidade(stats: EstatisticasGlb, aparelho: Capacidade3d): string[] {
  const motivos: string[] = [];
  const memoria = aparelho.memoria ?? MEMORIA_PADRAO_EM_GB;
  const aparelhoFraco = !!aparelho.nucleos && aparelho.nucleos <= NUCLEOS_DE_APARELHO_FRACO;
  const limiteDeTriangulos = aparelhoFraco ? TRIANGULOS_EM_APARELHO_FRACO : TRIANGULOS_EM_APARELHO_COMUM;
  const redeLenta = aparelho.economia || CONEXAO_LENTA.test(aparelho.conexao ?? '');

  if (stats.bytes * EXPANSAO_NA_DECODIFICACAO > memoria * BYTES_POR_GB * FRACAO_DA_MEMORIA_PARA_AVISO) {
    motivos.push(`arquivo de ${(stats.bytes / BYTES_POR_MB).toFixed(1)} MB e memória informada de ${memoria} GB`);
  }
  if (stats.triangulos > limiteDeTriangulos) motivos.push(`${stats.triangulos.toLocaleString('pt-BR')} triângulos`);
  if (stats.bytes > BYTES_PESADOS_PARA_REDE_LENTA && redeLenta) motivos.push('conexão lenta ou economia de dados');
  if (stats.texturaMaior && aparelho.texturaMax && stats.texturaMaior > aparelho.texturaMax) {
    motivos.push(`textura de ${stats.texturaMaior}px será reduzida ao máximo da GPU (${aparelho.texturaMax}px)`);
  }
  return motivos;
}
