/**
 * Autoria por token para o rascunho de código.
 *
 * O texto continua sendo a fonte da verdade no `textarea`; este módulo só
 * calcula, para cada unidade UTF-16 do texto, quem foi o último autor observado
 * daquele token. O destaque visual é derivado das marcas pelo componente
 * `EditorCodigoAutoria.svelte`.
 *
 * Regras:
 * - a primeira leitura de um documento nunca inventa autoria histórica;
 * - tokens inalterados preservam a marca anterior;
 * - tokens novos/alterados recebem o autor da edição confirmada;
 * - eventos de assumir/devolver sem mudança de texto não alteram as marcas;
 * - trocar de aluno reinicia o estado, sem herdar marcas do documento anterior.
 *
 * O servidor ainda não persiste autoria. Portanto, ao recarregar um documento
 * cujo texto mudou fora dos eventos observados nesta sessão, o controlador
 * reinicia as marcas em vez de atribuir as diferenças a alguém.
 */

/** Mesmo teto do mockup: acima disso, só prefixo/sufixo são alinhados. */
export const LIMITE_LCS_AUTORIA = 40_000;

export type AutorCodigo = 'student' | 'teacher';
export type MarcaAutoria = AutorCodigo | null;
export type MarcasAutoria = MarcaAutoria[];

export interface EstadoAutoria {
  iniciado: boolean;
  texto: string;
  marcas: MarcasAutoria;
  editor: AutorCodigo | null;
}

export interface DocumentoAutoria {
  codigo: string;
  editor: AutorCodigo;
}

export interface TrechoAutoria {
  texto: string;
  autor: MarcaAutoria;
  inicio: number;
  fim: number;
}

type TipoToken = 'quebra' | 'espaco' | 'numero' | 'id' | 'ponto' | 'outro';

interface Token {
  texto: string;
  tipo: TipoToken;
  inicio: number;
  fim: number;
}

const REGRAS_TOKEN: ReadonlyArray<readonly [TipoToken, RegExp]> = [
  ['quebra', /\r\n|\r|\n/y],
  ['espaco', /[^\S\r\n]+/uy],
  ['numero', /(?:0[xX][0-9a-fA-F]+|0[bB][01]+|0[oO][0-7]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)/uy],
  ['id', /[$_\p{ID_Start}][$_\u200c\u200d\p{ID_Continue}]*/uy],
  ['ponto', /[{}()[\];,.:?!+\-*/%=<>!&|^~@#]/uy],
];

const ESPACO = /^\s$/u;

export function criarEstadoAutoria(): EstadoAutoria {
  return { iniciado: false, texto: '', marcas: [], editor: null };
}

/** Inicia uma sessão sem autoria conhecida (GET inicial ou reset de aluno). */
export function iniciarAutoria(
  estado: EstadoAutoria,
  codigo: string,
  editor: AutorCodigo | null = null,
): EstadoAutoria {
  estado.iniciado = true;
  estado.texto = codigo;
  estado.marcas = new Array<MarcaAutoria>(codigo.length).fill(null);
  estado.editor = editor;
  return estado;
}

/** Descarta texto, marcas e editor; a próxima leitura começa sem autoria. */
export function resetarAutoria(estado: EstadoAutoria): EstadoAutoria {
  estado.iniciado = false;
  estado.texto = '';
  estado.marcas = [];
  estado.editor = null;
  return estado;
}

/**
 * Atualiza as marcas durante a digitação local. É opcional em relação ao
 * documento confirmado, mas mantém o overlay alinhado enquanto o PATCH está no
 * debounce. A confirmação posterior reusa as mesmas marcas quando o texto é o
 * mesmo.
 */
export function registrarDigitacaoAutoria(
  estado: EstadoAutoria,
  novoCodigo: string,
  autor: AutorCodigo,
): EstadoAutoria {
  if (!estado.iniciado) return iniciarAutoria(estado, novoCodigo);
  if (novoCodigo === estado.texto) return estado;
  estado.marcas = transferirAutoria(estado.texto, novoCodigo, estado.marcas, autor);
  estado.texto = novoCodigo;
  return estado;
}

/**
 * Registra uma versão confirmada (PATCH ou evento realtime).
 *
 * `autor` deve vir da operação local quando conhecido (ex.: o professor
 * devolvendo o controle com uma última correção). Para eventos remotos, o autor
 * é inferido: na troca de editor (assumir/devolver), quem editou antes da troca
 * é o editor anterior; caso contrário, é o editor do novo documento.
 */
export function registrarDocumentoAutoria(
  estado: EstadoAutoria,
  documento: DocumentoAutoria,
  autor?: AutorCodigo,
): EstadoAutoria {
  if (!estado.iniciado) {
    return iniciarAutoria(estado, documento.codigo, documento.editor);
  }

  if (documento.codigo !== estado.texto) {
    const quem = autor ?? inferirAutor(estado.editor, documento.editor);
    estado.marcas = transferirAutoria(estado.texto, documento.codigo, estado.marcas, quem);
    estado.texto = documento.codigo;
  }

  // Metadados (assumir/devolver/entrega) atualizam o editor sem tocar nas
  // marcas quando o código é o mesmo.
  estado.editor = documento.editor;
  return estado;
}

/** Atualiza somente o editor conhecido, preservando marcas e texto locais. */
export function registrarEditorAutoria(estado: EstadoAutoria, editor: AutorCodigo): EstadoAutoria {
  estado.editor = editor;
  return estado;
}

/**
 * Transfere a autoria de `antes` para `depois` unidade UTF-16 a unidade.
 * Tokens que não mudaram mantêm a marca; tokens novos ou alterados recebem
 * `autor`. O retorno sempre tem o tamanho de `depois`.
 */
export function transferirAutoria(
  antes: string,
  depois: string,
  marcas: readonly MarcaAutoria[],
  autor: AutorCodigo,
): MarcasAutoria {
  const textoAntes = String(antes ?? '');
  const textoDepois = String(depois ?? '');
  const marcasAntes = Array.isArray(marcas) ? marcas : [];

  if (textoAntes === textoDepois) {
    return Array.from({ length: textoDepois.length }, (_, indice) => marcasAntes[indice] ?? null);
  }

  const tokensAntes = tokensDe(textoAntes);
  const tokensDepois = tokensDe(textoDepois);
  const origem = new Int32Array(tokensDepois.length).fill(-1);

  for (const [indiceAntes, indiceDepois] of alinharTokens(tokensAntes, tokensDepois)) {
    origem[indiceDepois] = indiceAntes;
  }

  const resultado = new Array<MarcaAutoria>(textoDepois.length);
  for (let indiceDepois = 0; indiceDepois < tokensDepois.length; indiceDepois += 1) {
    const token = tokensDepois[indiceDepois];
    const indiceAntes = origem[indiceDepois];
    for (let deslocamento = 0; deslocamento < token.texto.length; deslocamento += 1) {
      const marca = indiceAntes < 0 ? autor : (marcasAntes[tokensAntes[indiceAntes].inicio + deslocamento] ?? null);
      resultado[token.inicio + deslocamento] = marca;
    }
  }
  return resultado;
}

/**
 * Divide o texto em trechos contíguos por autor para o overlay. Espaços e
 * quebras de linha nunca viram `<mark>` — o destaque localiza o token, não a
 * linha inteira.
 */
export function trechosDeAutoria(texto: string, marcas: readonly MarcaAutoria[]): TrechoAutoria[] {
  const trechos: TrechoAutoria[] = [];
  let inicio = 0;

  while (inicio < texto.length) {
    const autor = marcas[inicio] ?? null;
    const marcavel = autor !== null && !ESPACO.test(texto[inicio]);
    let fim = inicio + 1;
    while (fim < texto.length) {
      const marcaAtual = marcas[fim] ?? null;
      const atualMarcavel = marcaAtual !== null && !ESPACO.test(texto[fim]);
      if (atualMarcavel !== marcavel || marcaAtual !== autor) break;
      fim += 1;
    }
    trechos.push({
      texto: texto.slice(inicio, fim),
      autor: marcavel ? autor : null,
      inicio,
      fim,
    });
    inicio = fim;
  }

  return trechos;
}

/** Valor de `data-autor` usado pelo CSS e pelos testes. */
export function chaveAutor(autor: AutorCodigo): 'professor' | 'aluno' {
  return autor === 'teacher' ? 'professor' : 'aluno';
}

/** Rótulo visível da legenda compacta. */
export function rotuloAutor(autor: AutorCodigo): 'Professor' | 'Aluno' {
  return autor === 'teacher' ? 'Professor' : 'Aluno';
}

function inferirAutor(anterior: AutorCodigo | null, novo: AutorCodigo): AutorCodigo {
  return anterior && anterior !== novo ? anterior : novo;
}

function tokensDe(texto: string): Token[] {
  const tokens: Token[] = [];
  let indice = 0;

  while (indice < texto.length) {
    let achou = false;
    for (const [tipo, regra] of REGRAS_TOKEN) {
      regra.lastIndex = indice;
      const resultado = regra.exec(texto);
      if (resultado && resultado[0].length > 0) {
        tokens.push({
          texto: resultado[0],
          tipo,
          inicio: indice,
          fim: indice + resultado[0].length,
        });
        indice += resultado[0].length;
        achou = true;
        break;
      }
    }
    if (achou) continue;

    const codigo = texto.codePointAt(indice);
    const unidade = codigo === undefined ? texto[indice] : String.fromCodePoint(codigo);
    tokens.push({
      texto: unidade,
      tipo: 'outro',
      inicio: indice,
      fim: indice + unidade.length,
    });
    indice += unidade.length;
  }

  return tokens;
}

function alinharTokens(antes: Token[], depois: Token[]): Array<[number, number]> {
  let inicio = 0;
  while (inicio < antes.length && inicio < depois.length && antes[inicio].texto === depois[inicio].texto) {
    inicio += 1;
  }

  let fimAntes = antes.length;
  let fimDepois = depois.length;
  while (fimAntes > inicio && fimDepois > inicio && antes[fimAntes - 1].texto === depois[fimDepois - 1].texto) {
    fimAntes -= 1;
    fimDepois -= 1;
  }

  const pares: Array<[number, number]> = [];
  for (let indice = 0; indice < inicio; indice += 1) pares.push([indice, indice]);
  if (fimAntes > inicio && fimDepois > inicio) {
    pares.push(...lcsPequeno(antes, depois, inicio, inicio, fimAntes, fimDepois));
  }
  for (let deslocamento = 0; fimAntes + deslocamento < antes.length; deslocamento += 1) {
    pares.push([fimAntes + deslocamento, fimDepois + deslocamento]);
  }
  return pares;
}

function lcsPequeno(
  antes: Token[],
  depois: Token[],
  inicioAntes: number,
  inicioDepois: number,
  fimAntes: number,
  fimDepois: number,
): Array<[number, number]> {
  const linhas = fimAntes - inicioAntes;
  const colunas = fimDepois - inicioDepois;
  if (linhas < 1 || colunas < 1 || linhas * colunas > LIMITE_LCS_AUTORIA) return [];

  const largura = colunas + 1;
  const tabela = new Uint32Array((linhas + 1) * largura);

  for (let i = linhas - 1; i >= 0; i -= 1) {
    for (let j = colunas - 1; j >= 0; j -= 1) {
      const posicao = i * largura + j;
      if (antes[inicioAntes + i].texto === depois[inicioDepois + j].texto) {
        tabela[posicao] = tabela[(i + 1) * largura + j + 1] + 1;
      } else {
        tabela[posicao] = Math.max(tabela[(i + 1) * largura + j], tabela[i * largura + j + 1]);
      }
    }
  }

  const pares: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < linhas && j < colunas) {
    if (antes[inicioAntes + i].texto === depois[inicioDepois + j].texto) {
      pares.push([inicioAntes + i, inicioDepois + j]);
      i += 1;
      j += 1;
    } else if (tabela[(i + 1) * largura + j] >= tabela[i * largura + j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return pares;
}
