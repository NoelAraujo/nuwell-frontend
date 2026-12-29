/**
 * Importador puro de apresentações Markdown para o formato de deck NDJSON do frontend.
 * Converte slides separados por `---`/`--` (ou seções `##` com atividades) em blocos nativos
 * e decompõe diretivas `:::quiz`, `:::pool`/`:::poll`/`:::enquete` e `:::open-response` no modelo
 * híbrido: blocos de apoio (`figura`/TikZ, `equacao`, `tabela`, `codigo`, `texto`) no mesmo slide
 * vinculados em `referencias` do bloco `atividade`.
 */
import { validar, type Deck } from '../deck/ndjson.ts';
import { idLivre } from '../deck/editar.ts';
import { PADROES_TIMELINE } from '../blocos/timeline/modelo.ts';
import type { Block, Slide } from '../types.ts';
import {
  converterInlineMarkdownParaDeck,
  parsearBlocoAtividadeMarkdown,
  segmentarConteudoMarkdown,
  segmentoParaBloco,
} from '../blocos/atividade/parserMarkdown.ts';
import {
  DIRETIVA_COMPARACAO,
  DIRETIVA_DINAMICO,
  DIRETIVA_DISPOSITIVO,
  DIRETIVA_OBJETO3D,
  DIRETIVA_VAZADO,
  parsearDiretivaComparacao,
  parsearDiretivaDinamico,
  parsearDiretivaDispositivo,
  parsearDiretivaObjeto3d,
  parsearDiretivaVazado,
} from './diretivasMarkdown.ts';

export type DiagnosticoMarkdown = { nivel: 'aviso' | 'erro'; mensagem: string; arquivo?: string; linha?: number };

export interface OpcoesMarkdown {
  filename?: string;
  idioma?: 'pt-BR' | 'en-US';
  /** Conteúdo dos arquivos do pacote, por caminho relativo, para resolver `source:` de `:::table`. */
  files?: Record<string, string>;
  /**
   * Resolvedor de `<!-- @include caminho.md -->`. Recebe o caminho como escrito e devolve o
   * texto do arquivo (ou `undefined` quando não existe). Sem ele, `files` é usado como resolvedor.
   */
  incluir?: (caminho: string) => string | undefined;
}

export interface ResultadoMarkdown {
  deck: Deck;
  diagnosticos: DiagnosticoMarkdown[];
}

const normalizar = (texto: string) => String(texto || '').replace(/\r\n?/g, '\n');
const DIRETIVA_ATIVIDADE =
  /^:::\s*(quiz|pool|poll|enquete|votacao|open-response|resposta-aberta|graph-sequence|sequencia-grafo|atividade)(?:\s+.*)?$/i;
const DIRETIVA_HEADER = /^:::\s*(header|head)\s*$/i;
const DIRETIVA_INDICADOR = /^:::\s*(indicador|metric)\s*$/i;
const DIRETIVA_CAIXA = /^:::\s*(caixa|box|alerta|alert|exemplo|example)(?:\s+(.*))?$/i;
const DIRETIVA_TIMELINE = /^:::\s*(timeline|linha-do-tempo)(?:\s+(.*))?$/i;
const DIRETIVA_COLUNAS = /^:::\s*(colunas|columns)\s*$/i;
const DIRETIVA_TABELA = /^:::\s*(tabela|table)(?:\s+(.*))?$/i;
const SEPARADOR_TABELA_PIPE = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*)?$/;
const FECHAMENTO_DIRETIVA = /^:::\s*(?:end)?\s*$/i;

/**
 * Consome o corpo de uma diretiva `:::nome` até a linha de fechamento `:::`.
 * `proximo` já aponta para a linha seguinte ao fechamento e `fechada` é falso
 * quando o documento acaba antes dele (diretiva ainda em digitação).
 */
function lerCorpoDiretiva(
  linhas: readonly string[],
  inicio: number,
): { corpo: string[]; proximo: number; fechada: boolean } {
  const corpo: string[] = [];
  let i = inicio + 1;
  while (i < linhas.length && !FECHAMENTO_DIRETIVA.test(linhas[i]!.trim())) {
    corpo.push(linhas[i]!);
    i += 1;
  }
  const fechada = i < linhas.length;
  return { corpo, proximo: fechada ? i + 1 : i, fechada };
}

/** Divide um documento Markdown em partes de slide por `---` (principal) ou `--` (subslide) fora de blocos cercados ``` / ::: */
function dividirSlidesMarkdown(fonte: string): Array<{ texto: string; linhaInicial: number; subslide: boolean }> {
  const linhas = normalizar(fonte).split('\n');
  const partesBrutas: Array<{ linhas: string[]; linhaInicial: number; subslide: boolean }> = [];
  let atual: string[] = [];
  let linhaInicial = 1;
  let atualEhSubslide = false;
  let cercaCodigo: string | null = null;
  let dentroDiretiva = false;

  const descarregar = (proximaLinha: number, proximoEhSubslide: boolean) => {
    const texto = atual.join('\n').trim();
    if (texto) partesBrutas.push({ linhas: [...atual], linhaInicial, subslide: atualEhSubslide });
    atual = [];
    linhaInicial = proximaLinha;
    atualEhSubslide = proximoEhSubslide;
  };

  for (let i = 0; i < linhas.length; i += 1) {
    const linha = linhas[i]!;
    const t = linha.trim();
    const mFence = /^(`{3,}|~{3,})/.exec(t);
    if (mFence) {
      if (!cercaCodigo) cercaCodigo = mFence[1]!;
      else if (t.startsWith(cercaCodigo[0]!.repeat(cercaCodigo.length)) && t.replace(/[`~]/g, '') === '')
        cercaCodigo = null;
      atual.push(linha);
      continue;
    }
    if (!cercaCodigo) {
      if (!dentroDiretiva && /^:::\s*[a-zA-Z-]+/.test(t) && !/^:::\s*(?:end)?\s*$/i.test(t)) {
        dentroDiretiva = true;
        atual.push(linha);
        continue;
      }
      if (dentroDiretiva && /^:::\s*(?:end)?\s*$/i.test(t)) {
        dentroDiretiva = false;
        atual.push(linha);
        continue;
      }
      if (!dentroDiretiva && /^(?:---|--)\s*$/.test(t)) {
        descarregar(i + 2, /^--\s*$/.test(t));
        continue;
      }
    }
    atual.push(linha);
  }
  descarregar(linhas.length + 1, false);

  // Se uma mesma parte contém múltiplas seções `## ` e cada uma tem sua própria diretiva de atividade
  // (como em `exemplos-quiz.md`), subdivide nas fronteiras de `## ` para que cada tópico + atividade vire um slide limpo.
  const resultado: Array<{ texto: string; linhaInicial: number; subslide: boolean }> = [];
  for (const parte of partesBrutas) {
    const subPartes: Array<{ linhas: string[]; linha: number }> = [];
    let subAtual: string[] = [];
    let subLinha = parte.linhaInicial;
    let viuAtividadeNoSub = false;
    let cerca: string | null = null;
    for (let j = 0; j < parte.linhas.length; j += 1) {
      const l = parte.linhas[j]!;
      const lt = l.trim();
      const mf = /^(`{3,}|~{3,})/.exec(lt);
      if (mf) {
        if (!cerca) cerca = mf[1]!;
        else if (lt.startsWith(cerca[0]!.repeat(cerca.length))) cerca = null;
      }
      if (!cerca && DIRETIVA_ATIVIDADE.test(lt)) {
        viuAtividadeNoSub = true;
      }
      if (!cerca && /^##\s+/.test(lt) && viuAtividadeNoSub) {
        if (subAtual.join('\n').trim()) {
          subPartes.push({ linhas: subAtual, linha: subLinha });
        }
        subAtual = [l];
        subLinha = parte.linhaInicial + j;
        viuAtividadeNoSub = false;
        continue;
      }
      subAtual.push(l);
    }
    if (subAtual.join('\n').trim()) {
      subPartes.push({ linhas: subAtual, linha: subLinha });
    }
    for (const sub of subPartes) {
      resultado.push({ texto: sub.linhas.join('\n').trim(), linhaInicial: sub.linha, subslide: parte.subslide });
    }
  }

  return resultado;
}

function extrairMetadadosHeader(linhas: readonly string[]): { titulo?: string; autor?: string; instituicao?: string } {
  const meta: { titulo?: string; autor?: string; instituicao?: string } = {};
  for (const linha of linhas) {
    const m = /^([^:]+):\s*(.+)$/.exec(linha.trim());
    if (!m) continue;
    const chave = m[1]!.trim().toLowerCase();
    const valor = m[2]!.trim();
    if (/^t[ií]tulo$|^title$/i.test(chave)) meta.titulo = valor;
    else if (/^nome$|^name$|^autor$|^author$/i.test(chave)) meta.autor = valor;
    else if (/^institui[cç][aã]o$|^institution$|^instituicao$/i.test(chave)) meta.instituicao = valor;
  }
  return meta;
}

function extrairParesChaveValor(linhas: readonly string[]): Record<string, string> {
  const mapa: Record<string, string> = {};
  for (const linha of linhas) {
    const m = /^([^:]+):\s*(.+)$/.exec(linha.trim());
    if (!m) continue;
    mapa[m[1]!.trim().toLowerCase()] = m[2]!.trim();
  }
  return mapa;
}

/** Remove aspas simples ou duplas que envolvem um valor de configuração. */
function semAspas(valor: string): string {
  const limpo = String(valor ?? '').trim();
  if (limpo.length >= 2) {
    const primeiro = limpo[0]!;
    const ultimo = limpo[limpo.length - 1]!;
    if ((primeiro === '"' && ultimo === '"') || (primeiro === "'" && ultimo === "'")) {
      return limpo.slice(1, -1).trim();
    }
  }
  return limpo;
}

/** Normaliza um caminho relativo do pacote; `null` quando escapa da raiz ou é absoluto. */
function caminhoNoPacote(referencia: string, base = ''): string | null {
  const normalizado = String(referencia ?? '')
    .replaceAll('\\', '/')
    .replace(/^\.\//, '')
    .trim();
  if (!normalizado || normalizado.includes('\0') || normalizado.startsWith('/') || /^[A-Za-z]:/.test(normalizado)) {
    return null;
  }
  const partes: string[] = base ? base.replaceAll('\\', '/').split('/').filter(Boolean) : [];
  for (const parte of normalizado.split('/')) {
    if (!parte || parte === '.') continue;
    if (parte === '..') {
      if (!partes.length) return null;
      partes.pop();
      continue;
    }
    partes.push(parte);
  }
  return partes.join('/');
}

/** Procura o conteúdo do arquivo referenciado no mapa do pacote (caminho exato, relativo ou basename). */
function resolverArquivoDoPacote(
  referencia: string,
  filename: string | undefined,
  files: Record<string, string>,
): string | undefined {
  const alvo = String(referencia ?? '')
    .replaceAll('\\', '/')
    .replace(/^\.\//, '')
    .trim();
  if (!alvo) return undefined;
  if (files[alvo] !== undefined) return files[alvo];

  const base = filename?.includes('/') ? filename.slice(0, filename.lastIndexOf('/')) : '';
  const candidato = caminhoNoPacote(alvo, base);
  if (candidato && files[candidato] !== undefined) return files[candidato];

  const nome = alvo.split('/').pop();
  if (!nome) return undefined;
  const achados = Object.entries(files).filter(([chave]) => chave.split('/').pop() === nome);
  return achados.length ? achados[0]![1] : undefined;
}

const INCLUDE_MARKDOWN = /^[ \t]*<!--\s*@include\s+([^\s>]+)\s*-->[ \t]*$/;

/**
 * Expande `<!-- @include caminho.md -->` recursivamente. Cada inclusão carrega o caminho
 * canônico na pilha; um arquivo que já está na pilha vira aviso e a linha fica intacta.
 */
function expandirIncludesMarkdown(
  fonte: string,
  arquivo: string,
  opcoes: OpcoesMarkdown,
  avisar: (mensagem: string, nivel?: 'aviso' | 'erro', linha?: number) => void,
): string {
  const resolverInclude = (referencia: string, base: string): string | undefined =>
    opcoes.incluir?.(referencia) ??
    (opcoes.files ? resolverArquivoDoPacote(referencia, base, opcoes.files) : undefined);

  const expandir = (texto: string, arquivoAtual: string, pilha: ReadonlySet<string>, profundidade: number): string => {
    const base = arquivoAtual.includes('/') ? arquivoAtual.slice(0, arquivoAtual.lastIndexOf('/')) : '';
    const linhas = normalizar(texto).split('\n');
    const saida: string[] = [];
    let cerca: string | null = null;
    linhas.forEach((linha, indice) => {
      const cercaAberta = /^\s*(`{3,}|~{3,})/.exec(linha);
      if (cercaAberta) {
        if (!cerca) cerca = cercaAberta[1]![0]!;
        else if (linha.trim()[0] === cerca) cerca = null;
        saida.push(linha);
        return;
      }
      if (cerca) {
        saida.push(linha);
        return;
      }
      const m = INCLUDE_MARKDOWN.exec(linha);
      if (!m) {
        saida.push(linha);
        return;
      }
      const referencia = m[1]!;
      if (profundidade >= 12) {
        avisar(`Limite de includes aninhados atingido em ${referencia}.`, 'aviso', indice + 1);
        saida.push(linha);
        return;
      }
      const chave = caminhoNoPacote(referencia, base) ?? referencia.replaceAll('\\', '/');
      if (pilha.has(chave)) {
        avisar(`Include circular: ${referencia}.`, 'aviso', indice + 1);
        saida.push(linha);
        return;
      }
      const conteudo = resolverInclude(referencia, arquivoAtual);
      if (conteudo === undefined) {
        avisar(`Arquivo incluído não encontrado: ${referencia}.`, 'aviso', indice + 1);
        saida.push(linha);
        return;
      }
      const proximaPilha = new Set(pilha);
      proximaPilha.add(chave);
      saida.push(expandir(conteudo, chave, proximaPilha, profundidade + 1));
    });
    return saida.join('\n');
  };

  const raiz = arquivo.replaceAll('\\', '/');
  return expandir(fonte, raiz, new Set([raiz]), 0);
}

/**
 * Parser de CSV/TSV com aspas, aspas duplicadas e quebra de linha dentro do campo:
 * o mesmo subconjunto que o legado (`parseDelimitedRows`) e o backend produzem.
 */
function parsearLinhasDelimitadas(texto: string, separador: string): string[][] {
  const sep = String(separador || ',')[0] || ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let campo = '';
  let emAspas = false;
  const fonte = String(texto ?? '');

  for (let i = 0; i < fonte.length; i += 1) {
    const char = fonte[i]!;
    if (emAspas) {
      if (char === '"') {
        if (fonte[i + 1] === '"') {
          campo += '"';
          i += 1;
          continue;
        }
        emAspas = false;
        continue;
      }
      campo += char;
      continue;
    }
    if (char === '"' && campo === '') {
      emAspas = true;
      continue;
    }
    if (char === sep) {
      row.push(campo);
      campo = '';
      continue;
    }
    if (char === '\n') {
      row.push(campo);
      rows.push(row);
      row = [];
      campo = '';
      continue;
    }
    if (char === '\r') continue;
    campo += char;
  }
  row.push(campo);
  rows.push(row);

  return rows
    .map((celulas) => celulas.map((celula) => String(celula ?? '').trim()))
    .filter((celulas) => celulas.some((celula) => celula !== ''));
}

/** Detecta o separador do CSV (tab, ponto e vírgula ou vírgula), ignorando o que está entre aspas. */
function detectarSeparadorDelimitado(texto: string): string {
  const primeiraLinha =
    String(texto ?? '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .find((linha) => linha.trim()) ?? '';
  let foraDeAspas = '';
  let emAspas = false;
  for (let i = 0; i < primeiraLinha.length; i += 1) {
    const char = primeiraLinha[i]!;
    if (char === '"') {
      if (emAspas && primeiraLinha[i + 1] === '"') {
        i += 1;
        continue;
      }
      emAspas = !emAspas;
      continue;
    }
    if (!emAspas) foraDeAspas += char;
  }
  if (foraDeAspas.includes('\t')) return '\t';
  const pontoVirgula = (foraDeAspas.match(/;/g) ?? []).length;
  const virgula = (foraDeAspas.match(/,/g) ?? []).length;
  return pontoVirgula > virgula ? ';' : ',';
}

/** Divide uma linha de tabela GFM preservando `\|` dentro da célula. */
function dividirLinhaTabelaPipe(linha: string): string[] {
  const limpa = linha
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '');
  const celulas: string[] = [];
  let atual = '';
  for (let i = 0; i < limpa.length; i += 1) {
    if (limpa[i] === '\\' && limpa[i + 1] === '|') {
      atual += '|';
      i += 1;
    } else if (limpa[i] === '|') {
      celulas.push(atual);
      atual = '';
    } else {
      atual += limpa[i]!;
    }
  }
  celulas.push(atual);
  return celulas.map((celula) => converterInlineMarkdownParaDeck(celula.trim()));
}

/** Interpreta o conteúdo de um `:::table` (pipe GFM ou CSV/TSV) como dados de tabela. */
function parsearTabelaDoConteudo(texto: string): { cabecalhos: string[]; linhas: string[][] } | null {
  const bruto = String(texto ?? '').replace(/\r\n?/g, '\n');
  const linhasPipe = bruto
    .split('\n')
    .map((linha) => linha.trim())
    .filter(Boolean);
  if (linhasPipe.length >= 2 && SEPARADOR_TABELA_PIPE.test(linhasPipe[1]!)) {
    const cabecalhos = dividirLinhaTabelaPipe(linhasPipe[0]!);
    const linhas: string[][] = [];
    for (let i = 2; i < linhasPipe.length; i += 1) {
      if (!linhasPipe[i]!.includes('|')) break;
      const celulas = dividirLinhaTabelaPipe(linhasPipe[i]!);
      while (celulas.length < cabecalhos.length) celulas.push('');
      linhas.push(celulas.slice(0, cabecalhos.length));
    }
    return { cabecalhos, linhas };
  }

  const rows = parsearLinhasDelimitadas(bruto, detectarSeparadorDelimitado(bruto));
  if (!rows.length) return null;
  const cabecalhos = rows[0]!.map((celula) => celula.trim());
  const linhas = rows.slice(1).map((linha) => {
    const celulas = linha.map((celula) => celula.trim());
    while (celulas.length < cabecalhos.length) celulas.push('');
    return celulas.slice(0, cabecalhos.length);
  });
  return { cabecalhos, linhas };
}

interface ConfigTabela {
  titulo: string;
  source: string;
  conteudo: string;
}

/** Lê `<título>`, opções `chave=valor` do cabeçalho e `title:`/`source:` do corpo da diretiva. */
function extrairConfigTabela(resto: string, corpo: readonly string[]): ConfigTabela {
  const config: ConfigTabela = { titulo: '', source: '', conteudo: '' };
  const cabecalho = String(resto ?? '').trim();
  const consumidos: Array<[number, number]> = [];
  const opcao = /([a-zA-Z][a-zA-Z0-9_-]*)\s*=\s*("[^"]*"|'[^']*'|\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = opcao.exec(cabecalho)) !== null) {
    const chave = match[1]!.toLowerCase();
    const valor = semAspas(match[2]!);
    consumidos.push([match.index, match.index + match[0].length]);
    if (['title', 'titulo', 'nome', 'name'].includes(chave) && !config.titulo) config.titulo = valor;
    if (['source', 'src', 'arquivo', 'file', 'csv'].includes(chave) && !config.source) config.source = valor;
  }
  let semOpcoes = cabecalho;
  for (const [inicio, fim] of consumidos) {
    semOpcoes = semOpcoes.slice(0, inicio) + ' '.repeat(fim - inicio) + semOpcoes.slice(fim);
  }
  const restante = semOpcoes.trim().replace(/\s+/g, ' ');
  if (!config.titulo && restante) config.titulo = restante;

  const conteudo: string[] = [];
  for (const linha of corpo) {
    const trimmed = linha.trim();
    if (!trimmed) {
      conteudo.push(linha);
      continue;
    }
    const chaveValor = /^(title|titulo|nome|source|src|arquivo|file|csv)\s*:\s*(.+)$/i.exec(trimmed);
    if (!chaveValor) {
      conteudo.push(linha);
      continue;
    }
    const chave = chaveValor[1]!.toLowerCase();
    const valor = semAspas(chaveValor[2]!);
    if (['title', 'titulo', 'nome'].includes(chave) && !config.titulo) config.titulo = valor;
    if (['source', 'src', 'arquivo', 'file', 'csv'].includes(chave) && !config.source) config.source = valor;
  }

  const texto = conteudo.join('\n').trim();
  if (!config.source && texto && !texto.includes('\n') && /\.(csv|tsv)$/i.test(texto)) {
    config.source = semAspas(texto);
    config.conteudo = '';
  } else {
    config.conteudo = texto;
  }
  return config;
}

function pesoLinhaMarkdown(idsLinha: readonly string[], blocos: readonly Block[]): number {
  let maior = 0.25;
  for (const id of new Set(idsLinha)) {
    const b = blocos.find((item) => item.id === id);
    if (!b) continue;
    let peso: number;
    switch (b.type) {
      case 'titulo':
        peso = b.data.subtitulo ? 0.34 : 0.22;
        break;
      case 'texto': {
        const palavras = (b.data.texto ?? '').trim().split(/\s+/).filter(Boolean).length;
        peso = palavras <= 22 ? 0.28 : palavras <= 55 ? 0.52 : 0.95;
        break;
      }
      case 'indicador':
      case 'citacao':
        peso = 0.36;
        break;
      case 'caixa': {
        const palavras = (b.data.texto ?? '').trim().split(/\s+/).filter(Boolean).length;
        peso = palavras <= 25 ? 0.38 : 0.62;
        break;
      }
      case 'equacao':
        peso = 0.48;
        break;
      case 'lista': {
        const n = b.data.itens?.length ?? 1;
        peso = Math.min(1.1, 0.35 + n * 0.14);
        break;
      }
      case 'tabela':
      case 'codigo':
      case 'figura':
      case 'timeline':
      case 'atividade':
      case 'comparacao':
      case 'objeto3d':
      case 'dispositivo':
      case 'dinamico':
      case 'vazado':
        peso = 1.45;
        break;
      default:
        peso = 0.7;
    }
    if (peso > maior) maior = peso;
  }
  return Number(maior.toFixed(2));
}

export function converterMarkdown(fonte: string, opcoes: OpcoesMarkdown = {}): ResultadoMarkdown {
  const diagnosticos: DiagnosticoMarkdown[] = [];
  const arquivo = opcoes.filename ?? 'apresentacao.md';
  const idioma = opcoes.idioma ?? 'pt-BR';
  const avisar = (mensagem: string, nivel: 'aviso' | 'erro' = 'aviso', linha?: number) =>
    diagnosticos.push({ nivel, mensagem, arquivo, ...(linha !== undefined ? { linha } : {}) });

  const textoNormalizado = expandirIncludesMarkdown(fonte, arquivo, opcoes, avisar);
  let tituloDeck = '';
  const mPrimeiroH1 = /^#\s+(.+)$/m.exec(textoNormalizado);
  if (mPrimeiroH1) {
    tituloDeck = converterInlineMarkdownParaDeck(mPrimeiroH1[1]!.trim());
  }
  if (!tituloDeck) {
    tituloDeck =
      arquivo
        .replace(/\.(?:md|markdown)$/i, '')
        .replace(/[-_]+/g, ' ')
        .trim() || 'Apresentação';
  }

  const partes = dividirSlidesMarkdown(textoNormalizado);
  const slides: Slide[] = [];
  let metadadosDeck: Deck['metadados'] | undefined;

  function finalizarSlideMarkdown(
    parte: (typeof partes)[number],
    blocosSlide: Block[],
    categoriaSlide: string,
    colunasSlide: number,
  ) {
    if (!blocosSlide.length) return;

    const idSlide = slides.length + 1;
    const temTituloNoSlide = blocosSlide.some((b) => b.type === 'titulo');
    const categoriaFinal = categoriaSlide || (temTituloNoSlide ? '' : `${tituloDeck} · ${idSlide}`);
    let areas: string[][];
    let colunasGrade: number[];
    let layoutSlide: Slide['layout'] = 'stack';
    if (colunasSlide === 2 && blocosSlide.length >= 2) {
      layoutSlide = 'columns';
      colunasGrade = [1, 1];
      areas = [];
      let idxBloco = 0;
      if (blocosSlide[0]?.type === 'titulo') {
        areas.push([blocosSlide[0].id, blocosSlide[0].id]);
        idxBloco = 1;
      }
      while (idxBloco < blocosSlide.length) {
        const esq = blocosSlide[idxBloco]!.id;
        const dir = blocosSlide[idxBloco + 1]?.id ?? esq;
        areas.push([esq, dir]);
        idxBloco += 2;
      }
    } else {
      colunasGrade = [1];
      areas = blocosSlide.map((b) => [b.id]);
    }

    slides.push({
      id: idSlide,
      origem: { arquivo, linha: parte.linhaInicial },
      layout: layoutSlide,
      ...(parte.subslide && slides.length > 0 ? { subslide: true } : {}),
      square: false,
      category: categoriaFinal || `Slide ${idSlide}`,
      number: String(idSlide).padStart(2, '0'),
      footer: '',
      blocks: blocosSlide,
      grid: {
        colunas: colunasGrade,
        linhas: areas.map((linhaAreas) => pesoLinhaMarkdown(linhaAreas, blocosSlide)),
        areas,
      },
    });
  }

  function converterParteMarkdown(parte: (typeof partes)[number]) {
    const linhas = parte.texto.split('\n');
    const usados: string[] = [];
    const blocosSlide: Block[] = [];
    let bufferFora: string[] = [];
    let categoriaSlide = '';

    const descarregarFora = () => {
      if (!bufferFora.length) return;
      const segmentos = segmentarConteudoMarkdown(bufferFora);
      bufferFora = [];
      for (const seg of segmentos) {
        if (seg.tipo === 'titulo') {
          if (!categoriaSlide) categoriaSlide = seg.texto.slice(0, 80);
          // Se era o `# Título da Aula` seguido de `## Subtítulo`, guarda o H1 como título do deck/categoria.
          if (seg.nivel === 1 && segmentos.some((outro) => outro !== seg && outro.tipo === 'titulo')) {
            tituloDeck = seg.texto;
            continue;
          }
        }
        blocosSlide.push(segmentoParaBloco(seg, usados));
      }
    };

    let i = 0;
    let cercaCodigo: string | null = null;
    let colunasSlide = 1;
    while (i < linhas.length) {
      const linha = linhas[i]!;
      const linhaAtualNum = parte.linhaInicial + i;
      const t = linha.trim();
      const mf = /^(`{3,}|~{3,})/.exec(t);
      if (mf) {
        if (!cercaCodigo) cercaCodigo = mf[1]!;
        else if (t.startsWith(cercaCodigo[0]!.repeat(cercaCodigo.length))) cercaCodigo = null;
        bufferFora.push(linha);
        i += 1;
        continue;
      }

      if (!cercaCodigo && DIRETIVA_HEADER.test(t)) {
        descarregarFora();
        const { corpo: corpoHeader, proximo, fechada } = lerCorpoDiretiva(linhas, i);
        i = proximo;
        if (!fechada) avisar('Diretiva :::header sem fechamento :::.', 'aviso', linhaAtualNum);
        const meta = extrairMetadadosHeader(corpoHeader);
        if (meta.titulo) tituloDeck = meta.titulo;
        if (meta.autor || meta.instituicao) {
          metadadosDeck = {
            ...(metadadosDeck ?? {}),
            ...(meta.autor ? { autor: meta.autor } : {}),
            ...(meta.instituicao ? { instituicao: meta.instituicao } : {}),
          };
        }
        continue;
      }

      if (!cercaCodigo && DIRETIVA_INDICADOR.test(t)) {
        descarregarFora();
        const { corpo, proximo, fechada } = lerCorpoDiretiva(linhas, i);
        i = proximo;
        if (!fechada) avisar('Diretiva :::indicador sem fechamento :::.', 'aviso', linhaAtualNum);
        const kv = extrairParesChaveValor(corpo);
        const valorBruto = (kv.valor ?? kv.value ?? '0').trim();
        const valorFormatado =
          !valorBruto.includes('$') && /\\[a-zA-Z]+/.test(valorBruto)
            ? `$${valorBruto}$`
            : converterInlineMarkdownParaDeck(valorBruto);
        const unidadeBruta = (kv.unidade ?? kv.unit ?? '').trim();
        const unidadeFormatada = !unidadeBruta ? '' : /^[%°º'"]/.test(unidadeBruta) ? unidadeBruta : ` ${unidadeBruta}`;
        const idInd = idLivre(usados, 'indicador');
        usados.push(idInd);
        blocosSlide.push({
          id: idInd,
          type: 'indicador',
          data: {
            valor: valorFormatado,
            unidade: unidadeFormatada,
            legenda: converterInlineMarkdownParaDeck(kv.legenda ?? kv.caption ?? kv.label ?? ''),
          },
        });
        continue;
      }

      if (!cercaCodigo && DIRETIVA_CAIXA.test(t)) {
        descarregarFora();
        const mCaixa = DIRETIVA_CAIXA.exec(t)!;
        const tipoCaixa = mCaixa[1]!.toLowerCase();
        const tituloLinha = (mCaixa[2] ?? '').trim();
        const estilo =
          tipoCaixa === 'alerta' || tipoCaixa === 'alert'
            ? 'alerta'
            : tipoCaixa === 'exemplo' || tipoCaixa === 'example'
              ? 'exemplo'
              : 'normal';
        const { corpo, proximo, fechada } = lerCorpoDiretiva(linhas, i);
        i = proximo;
        if (!fechada) avisar('Diretiva :::caixa sem fechamento :::.', 'aviso', linhaAtualNum);
        const idCaixa = idLivre(usados, 'caixa');
        usados.push(idCaixa);
        blocosSlide.push({
          id: idCaixa,
          type: 'caixa',
          data: {
            titulo: converterInlineMarkdownParaDeck(tituloLinha),
            texto: converterInlineMarkdownParaDeck(corpo.join('\n').trim()),
            estilo,
          },
        });
        continue;
      }

      if (!cercaCodigo && DIRETIVA_TIMELINE.test(t)) {
        descarregarFora();
        const { corpo, proximo, fechada } = lerCorpoDiretiva(linhas, i);
        i = proximo;
        if (!fechada) avisar('Diretiva :::timeline sem fechamento :::.', 'aviso', linhaAtualNum);
        const eventos = corpo
          .map((l) => l.trim().replace(/^[-*]\s+/, ''))
          .filter(Boolean)
          .map((item, idx) => {
            const partesItem = item.split('|').map((s) => s.trim());
            const textoEvento = converterInlineMarkdownParaDeck(partesItem[2] || '');
            return {
              quando: partesItem[0] || String(idx + 1),
              titulo: converterInlineMarkdownParaDeck(partesItem[1] || partesItem[0] || ''),
              ...(textoEvento ? { texto: textoEvento } : {}),
            };
          });
        if (eventos.length) {
          const idTl = idLivre(usados, 'timeline');
          usados.push(idTl);
          blocosSlide.push({
            id: idTl,
            type: 'timeline',
            data: {
              ...PADROES_TIMELINE,
              eventos,
            },
          });
        }
        continue;
      }

      if (!cercaCodigo && DIRETIVA_COMPARACAO.test(t)) {
        descarregarFora();
        const { corpo, proximo, fechada } = lerCorpoDiretiva(linhas, i);
        i = proximo;
        if (!fechada) avisar('Diretiva :::comparacao/:::comparison sem fechamento :::.', 'aviso', linhaAtualNum);
        const idCmp = idLivre(usados, 'comparacao');
        usados.push(idCmp);
        blocosSlide.push({
          id: idCmp,
          type: 'comparacao',
          data: parsearDiretivaComparacao(corpo),
        });
        continue;
      }

      if (!cercaCodigo && DIRETIVA_DINAMICO.test(t)) {
        descarregarFora();
        const { corpo, proximo, fechada } = lerCorpoDiretiva(linhas, i);
        i = proximo;
        if (!fechada) avisar('Diretiva :::dinamico/:::dynamic sem fechamento :::.', 'aviso', linhaAtualNum);
        const idDin = idLivre(usados, 'dinamico');
        usados.push(idDin);
        blocosSlide.push({
          id: idDin,
          type: 'dinamico',
          data: parsearDiretivaDinamico(corpo, idioma),
        });
        continue;
      }

      if (!cercaCodigo && DIRETIVA_DISPOSITIVO.test(t)) {
        descarregarFora();
        const { corpo, proximo, fechada } = lerCorpoDiretiva(linhas, i);
        i = proximo;
        if (!fechada) avisar('Diretiva :::dispositivo/:::device sem fechamento :::.', 'aviso', linhaAtualNum);
        const idDisp = idLivre(usados, 'dispositivo');
        usados.push(idDisp);
        blocosSlide.push({
          id: idDisp,
          type: 'dispositivo',
          data: parsearDiretivaDispositivo(corpo),
        });
        continue;
      }

      if (!cercaCodigo && DIRETIVA_VAZADO.test(t)) {
        descarregarFora();
        const { corpo, proximo, fechada } = lerCorpoDiretiva(linhas, i);
        i = proximo;
        if (!fechada) avisar('Diretiva :::vazado/:::cutout sem fechamento :::.', 'aviso', linhaAtualNum);
        const idVaz = idLivre(usados, 'vazado');
        usados.push(idVaz);
        blocosSlide.push({
          id: idVaz,
          type: 'vazado',
          data: parsearDiretivaVazado(corpo, idioma),
        });
        continue;
      }

      if (!cercaCodigo && DIRETIVA_OBJETO3D.test(t)) {
        descarregarFora();
        const { corpo, proximo, fechada } = lerCorpoDiretiva(linhas, i);
        i = proximo;
        if (!fechada) avisar('Diretiva :::objeto3d/:::object3d sem fechamento :::.', 'aviso', linhaAtualNum);
        const id3d = idLivre(usados, 'objeto3d');
        usados.push(id3d);
        blocosSlide.push({
          id: id3d,
          type: 'objeto3d',
          data: parsearDiretivaObjeto3d(corpo),
        });
        continue;
      }

      if (!cercaCodigo && DIRETIVA_COLUNAS.test(t)) {
        descarregarFora();
        colunasSlide = 2;
        i += 1;
        continue;
      }
      if (!cercaCodigo && colunasSlide > 1 && /^:::\s*(?:end)?\s*$/i.test(t)) {
        descarregarFora();
        i += 1;
        continue;
      }

      if (!cercaCodigo && DIRETIVA_TABELA.test(t)) {
        const abertura = DIRETIVA_TABELA.exec(t)!;
        const { corpo, proximo, fechada } = lerCorpoDiretiva(linhas, i);
        const config = extrairConfigTabela(abertura[2] ?? '', corpo);

        if (config.source) {
          const conteudoArquivo = resolverArquivoDoPacote(config.source, arquivo, opcoes.files ?? {});
          if (conteudoArquivo !== undefined) {
            const dados = parsearTabelaDoConteudo(conteudoArquivo);
            if (dados) {
              descarregarFora();
              const idTabela = idLivre(usados, 'tabela');
              usados.push(idTabela);
              blocosSlide.push({ id: idTabela, type: 'tabela', data: dados });
              if (!fechada) avisar('Diretiva :::table sem fechamento :::.', 'aviso', linhaAtualNum);
              i = proximo;
              continue;
            }
            avisar(`Tabela CSV vazia ou inválida: ${config.source}.`, 'aviso', linhaAtualNum);
          } else {
            avisar(`Tabela referenciada não encontrada: ${config.source}.`, 'aviso', linhaAtualNum);
          }
        }

        // Sem `source:` resolvido, mantém o comportamento anterior: o texto da diretiva
        // segue para o segmentador (a tabela pipe interna continua sendo reconhecida).
        bufferFora.push(linha, ...corpo, ...(fechada ? [':::'] : []));
        i = proximo;
        continue;
      }

      if (!cercaCodigo && DIRETIVA_ATIVIDADE.test(t)) {
        descarregarFora();
        const linhasDiretiva: string[] = [linha];
        i += 1;
        while (i < linhas.length && !/^:::\s*(?:end)?\s*$/i.test(linhas[i]!.trim())) {
          linhasDiretiva.push(linhas[i]!);
          i += 1;
        }
        if (i < linhas.length) {
          linhasDiretiva.push(linhas[i]!);
          i += 1;
        } else {
          avisar('Diretiva de atividade sem fechamento :::.', 'aviso', linhaAtualNum);
        }

        const parseada = parsearBlocoAtividadeMarkdown(linhasDiretiva.join('\n'), {
          idsUsados: usados,
          idioma,
        });
        if (!parseada.ok) {
          avisar(`Diretiva de atividade inválida na linha ${linhaAtualNum}: ${parseada.erro}`, 'aviso', linhaAtualNum);
          const idFallback = idLivre(usados, 'apoio');
          usados.push(idFallback);
          blocosSlide.push({ id: idFallback, type: 'texto', data: { texto: linhasDiretiva.join('\n') } });
          continue;
        }

        for (const apoio of parseada.blocosApoio) {
          if (!usados.includes(apoio.id)) usados.push(apoio.id);
          blocosSlide.push(apoio);
        }
        const idAtividade = idLivre(usados, 'atividade');
        usados.push(idAtividade);
        blocosSlide.push({
          id: idAtividade,
          type: 'atividade',
          data: parseada.dados,
        });
        continue;
      }

      bufferFora.push(linha);
      i += 1;
    }

    descarregarFora();
    finalizarSlideMarkdown(parte, blocosSlide, categoriaSlide, colunasSlide);
  }

  partes.forEach(converterParteMarkdown);

  const deck: Deck = {
    titulo: tituloDeck,
    ...(metadadosDeck ? { metadados: metadadosDeck } : {}),
    slides,
  };

  if (!deck.slides.length) {
    avisar('Nenhum slide Markdown encontrado.', 'erro');
  } else {
    const validacao = validar(deck);
    for (const erro of validacao.erros) {
      avisar(`Documento convertido inválido: ${erro}`, 'erro');
    }
  }

  return { deck, diagnosticos };
}
