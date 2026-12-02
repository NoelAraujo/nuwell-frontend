/**
 * Geração dos slides do lote de código-fonte.
 *
 * Módulo puro (sem DOM): a janela em lote usa as mesmas regras para a prévia da
 * contagem e para a inserção final, e o Dashboard aproveita o mesmo resultado
 * para criar uma apresentação inteira.
 */

import { montarSlideEmColuna } from '../../importacao/comum.ts';
import type { Block, Slide } from '../../types.ts';
import type { ConfigAtividadesCodigo, DadosCodigo } from './modelo.ts';
import { aparenciaDoTema } from './temas.ts';
import { rotuloDaLinguagem } from './codigoExtensoes.ts';

export type ModoLoteCodigo = 'arquivo' | 'marcador' | 'duplo';

/** Regras escolhidas na coluna direita da janela em lote. */
export interface RegrasLoteCodigo {
  modo: ModoLoteCodigo;
  /** Título pelo nome do arquivo (limpa prefixo numérico/extensão) ou nome exato. */
  tituloDoNome: boolean;
  /** Mostra a linguagem como subtítulo do bloco de título. */
  mostrarLinguagem: boolean;
  /** `executar` do bloco de código (execução permitida). */
  executar: boolean;
  numeracao: boolean;
  quebraDeLinha: boolean;
  /** Marca `compacto` quando o trecho passa de 20 linhas. */
  compactoAcimaDe20: boolean;
  tema: string;
  atividades?: ConfigAtividadesCodigo;
}

/** Arquivo já lido e com o título que aparece no slide. */
export interface ItemCodigoLote {
  nome: string;
  codigo: string;
  linguagem: string;
  titulo: string;
}

/** Limite de linhas a partir do qual a prévia avisa que o slide ficou pesado. */
export const AVISO_LINHAS_CODIGO = 25;

/** Limite de linhas para o modo compacto automático. */
export const LINHAS_MODO_COMPACTO = 20;

const MARCADOR_DE_TITULO = /^\s*(?:#|\/\/|--)\s*---\s*(.+?)\s*$/;

/** Conta as linhas de um trecho (um trecho vazio ainda ocupa uma linha). */
export function contarLinhasCodigo(codigo: string): number {
  return codigo ? codigo.split('\n').length : 0;
}

/**
 * Título "humano" a partir do nome do arquivo:
 * `slide-2-python.py` → `Python`. Remove prefixo numérico e extensão e troca
 * separadores por espaço.
 */
export function tituloDoNomeDoArquivo(nomeArquivo: string): string {
  const base = (nomeArquivo.split(/[\\/]/).pop() ?? nomeArquivo).replace(/\.[^.]+$/, '');
  const semPrefixo = base
    .replace(/^(?:slide|aula|page|pagina|página)[\s._-]*\d+[\s._-]+/i, '')
    .replace(/^\d+[\s._-]+/, '');
  const texto = semPrefixo.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!texto) return base;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Divide o código pelos marcadores `# --- Título`, `// --- Título` e `-- --- Título`. */
export function dividirCodigoPorMarcador(codigo: string): Array<{ titulo: string; codigo: string }> {
  const linhas = codigo.replace(/\r\n?/g, '\n').split('\n');
  const segmentos: Array<{ titulo: string; codigo: string }> = [];
  let titulo = '';
  let corpo: string[] = [];
  let encontrouMarcador = false;

  const fechar = () => {
    const texto = corpo.join('\n').replace(/^\n+|\n+$/g, '');
    if (texto.trim()) segmentos.push({ titulo, codigo: texto });
    corpo = [];
  };

  for (const linha of linhas) {
    const marcador = MARCADOR_DE_TITULO.exec(linha);
    if (!marcador) {
      corpo.push(linha);
      continue;
    }
    fechar();
    titulo = marcador[1]!.trim();
    encontrouMarcador = true;
  }
  fechar();

  return encontrouMarcador ? segmentos : [{ titulo: '', codigo: codigo.replace(/^\n+|\n+$/g, '') }];
}

function dadosDoBloco(codigo: string, linguagem: string, regras: RegrasLoteCodigo): DadosCodigo {
  const linhas = contarLinhasCodigo(codigo);
  const atividades = regras.atividades;
  const temAtividades = atividades !== undefined && Object.keys(atividades).length > 0;
  return {
    codigo: codigo.replace(/\r\n?/g, '\n').replace(/\s+$/, ''),
    linguagem: linguagem || 'plaintext',
    ...(regras.executar ? {} : { executar: false }),
    ...(regras.numeracao && { numeracao: true }),
    ...(regras.quebraDeLinha && { quebraDeLinha: true }),
    ...(regras.compactoAcimaDe20 && linhas > LINHAS_MODO_COMPACTO && { compacto: true }),
    ...(temAtividades && { atividades: { ...atividades } }),
  };
}

function blocoDeCodigo(id: string, codigo: string, linguagem: string, regras: RegrasLoteCodigo): Block {
  const aparencia = regras.tema && regras.tema !== 'default' ? aparenciaDoTema(regras.tema) : undefined;
  return {
    id,
    type: 'codigo',
    data: dadosDoBloco(codigo, linguagem, regras),
    ...(aparencia && { aparencia }),
  };
}

function blocoDeTitulo(id: string, titulo: string, linguagem: string, regras: RegrasLoteCodigo): Block {
  return {
    id,
    type: 'titulo',
    data: {
      titulo,
      subtitulo: regras.mostrarLinguagem ? rotuloDaLinguagem(linguagem) : '',
    },
  };
}

function slideDeUmArquivo(
  indice: number,
  item: ItemCodigoLote,
  titulo: string,
  codigo: string,
  regras: RegrasLoteCodigo,
): Slide {
  const blocos: Block[] = [];
  if (titulo.trim()) blocos.push(blocoDeTitulo('titulo', titulo.trim(), item.linguagem, regras));
  blocos.push(blocoDeCodigo(blocos.length ? 'codigo' : 'b1', codigo, item.linguagem, regras));
  return montarSlideEmColuna({ id: indice + 1, blocos });
}

function slideDeDoisArquivos(
  indice: number,
  esquerda: ItemCodigoLote | undefined,
  direita: ItemCodigoLote | undefined,
  regras: RegrasLoteCodigo,
): Slide {
  const blocos: Block[] = [];
  const areaTitulos: string[] = [];
  const areaCodigos: string[] = [];
  const colunas = [esquerda, direita];

  colunas.forEach((item, coluna) => {
    if (!item) {
      areaTitulos.push('.');
      areaCodigos.push('.');
      return;
    }
    const titulo = item.titulo.trim();
    if (titulo) {
      const id = `titulo${coluna + 1}`;
      blocos.push(blocoDeTitulo(id, titulo, item.linguagem, regras));
      areaTitulos.push(id);
    } else {
      areaTitulos.push('.');
    }
    const idCodigo = `codigo${coluna + 1}`;
    blocos.push(blocoDeCodigo(idCodigo, item.codigo, item.linguagem, regras));
    areaCodigos.push(idCodigo);
  });

  const temTitulo = areaTitulos.some((area) => area !== '.');
  return {
    id: indice + 1,
    layout: 'columns',
    square: false,
    category: '',
    number: '',
    footer: '',
    credit: '',
    blocks: blocos,
    grid: temTitulo
      ? { colunas: [1, 1], linhas: [0.2, 1], areas: [areaTitulos, areaCodigos] }
      : { colunas: [1, 1], linhas: [1], areas: [areaCodigos] },
  };
}

/**
 * Gera os slides do lote na ordem atual dos itens.
 *
 * Os ids devolvidos são provisórios (1..N): quem insere no editor troca pelos
 * ids livres do deck. Nos modos `arquivo` e `marcador` cada slide leva um bloco
 * de título (quando há título) e o bloco de código; em `duplo` os arquivos são
 * pareados lado a lado numa grade de duas colunas.
 */
export function gerarSlidesCodigo(itens: readonly ItemCodigoLote[], regras: RegrasLoteCodigo): Slide[] {
  if (!itens.length) return [];
  if (regras.modo === 'duplo') {
    const slides: Slide[] = [];
    for (let i = 0; i < itens.length; i += 2) {
      slides.push(slideDeDoisArquivos(slides.length, itens[i], itens[i + 1], regras));
    }
    return slides;
  }

  const slides: Slide[] = [];
  for (const item of itens) {
    const trechos =
      regras.modo === 'marcador' ? dividirCodigoPorMarcador(item.codigo) : [{ titulo: '', codigo: item.codigo }];
    for (const trecho of trechos) {
      const titulo = trecho.titulo || item.titulo;
      slides.push(slideDeUmArquivo(slides.length, item, titulo, trecho.codigo, regras));
    }
  }
  return slides;
}
