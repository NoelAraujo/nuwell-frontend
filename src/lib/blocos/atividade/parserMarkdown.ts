import type { Block } from '../../types.ts';
import { idLivre } from '../../deck/editar.ts';
import { parseMathText } from '../../math/mathText.ts';
import {
  LIMITES_ATIVIDADE,
  criarDadosAtividade,
  temOpcoes,
  validarDadosAtividade,
  type DadosAtividade,
  type ModalidadeAtividade,
} from './modelo.ts';

export interface OpcoesParseAtividadeMarkdown {
  /** IDs de blocos já existentes no slide para evitar colisão ao gerar novos blocos de apoio. */
  idsUsados?: readonly string[];
  idioma?: 'pt-BR' | 'en-US';
}

export interface ResultadoParseAtividadeMarkdown {
  ok: true;
  /** Dados prontos para o bloco `atividade` (`pergunta`, `opcoes`/`indiceCorreto` ou `permiteImagem`, e `referencias`). */
  dados: DadosAtividade;
  /** Blocos extraídos do corpo do Markdown (figuras, TikZ, equações, tabelas, códigos, textos de apoio) na ordem de leitura. */
  blocosApoio: Block[];
}

export type RetornoParseAtividadeMarkdown = ResultadoParseAtividadeMarkdown | { ok: false; erro: string };

const normalizarQuebras = (texto: string) => String(texto || '').replace(/\r\n?/g, '\n');

/**
 * Converte marcação inline de Markdown (`**negrito**`) fora de fórmulas `$...$` para `\textbf{...}`,
 * que é renderizado nativamente tanto pelo `MathText` no slide quanto pelo `EnunciadoAluno` no `/join`.
 */
export function converterInlineMarkdownParaDeck(texto: string): string {
  return parseMathText(texto)
    .map((parte) => {
      if (parte.latex !== undefined) return parte.text;
      return parte.text.replace(/\*\*([^*\n{}]+)\*\*/g, '\\textbf{$1}').replace(/`([^`\n]+)`/g, '$1');
    })
    .join('');
}

const ABERTURA_DIRETIVA = /^:::\s*(quiz|pool|poll|enquete|votacao|open-response|resposta-aberta|graph-sequence|sequencia-grafo|atividade)(?:\s+.*)?$/i;
const OPCAO_CHECKBOX = /^(?:[-*•]\s*)?\[([ xX]?)\]\s+(.+)$/;
const SEPARADOR_TABELA = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*)?$/;
const IMAGEM_MARKDOWN = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/;
const INDICIO_FOTO_RESPOSTA = /\b(?:foto|imagem|fotografia|papel|caderno|photo|image|picture)\b/i;

function modalidadeDaDiretiva(nome: string): ModalidadeAtividade | null {
  const limpo = nome.toLowerCase();
  if (limpo === 'quiz') return 'quiz';
  if (limpo === 'pool' || limpo === 'poll' || limpo === 'enquete' || limpo === 'votacao') return 'votacao';
  if (limpo === 'open-response' || limpo === 'resposta-aberta') return 'resposta-aberta';
  if (limpo === 'graph-sequence' || limpo === 'sequencia-grafo') return 'sequencia-grafo';
  return null;
}

function dividirLinhaTabela(linha: string): string[] {
  const limpa = linha.trim().replace(/^\|/, '').replace(/\|$/, '');
  return limpa.split('|').map((celula) => converterInlineMarkdownParaDeck(celula.trim()));
}

function ehLinhaTabela(linha: string): boolean {
  const t = linha.trim();
  return t.includes('|') && !t.startsWith('```') && !t.startsWith('$$');
}

function extrairLegendaTikz(codigoTikz: string): string {
  const nodes = [...codigoTikz.matchAll(/\\node(?:\s*\[[^\]]*\])?\s*at\s*\([^)]*\)\s*\{([^{}]+)\}\s*;/g)];
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const candidato = nodes[i]![1]!.trim();
    if (candidato.length >= 6 && !/^\$[^$]+\$$/.test(candidato)) {
      return candidato;
    }
  }
  return '';
}

type SegmentoBruto =
  | { tipo: 'titulo'; nivel: number; texto: string }
  | { tipo: 'paragrafo'; texto: string }
  | { tipo: 'equacao'; latex: string }
  | { tipo: 'figura'; imagem: string; alt: string; legenda: string; fonte?: string }
  | { tipo: 'tikz'; tikz: string; legenda: string }
  | { tipo: 'mermaid'; mermaid: string; legenda: string }
  | { tipo: 'codigo'; linguagem: string; codigo: string }
  | { tipo: 'tabela'; cabecalhos: string[]; linhas: string[][] }
  | { tipo: 'citacao'; texto: string }
  | { tipo: 'lista'; ordenada: boolean; itens: string[] };

/**
 * Interpreta o corpo de uma diretiva `:::figure` / `:::tikz` / `:::pgfplots` já sem as linhas de abertura e fechamento.
 * Devolve `null` quando não há o que desenhar (figura sem imagem, TikZ sem código).
 */
function segmentoDaDiretiva(tipo: string, corpo: readonly string[]): SegmentoBruto | null {
  if (tipo === 'figure') {
    let imgAlt = '';
    let imgSrc = '';
    let fonte = '';
    const legLinhas: string[] = [];
    for (const l of corpo) {
      const lt = l.trim();
      if (!lt) continue;
      const mImg = IMAGEM_MARKDOWN.exec(lt);
      if (mImg && !imgSrc) {
        imgAlt = mImg[1]!.trim();
        imgSrc = mImg[2]!.trim();
        if (mImg[3]?.trim()) legLinhas.push(mImg[3].trim());
        continue;
      }
      const mFonte = /^(?:Fonte|Source)\s*:\s*(.+)$/i.exec(lt);
      if (mFonte) {
        fonte = mFonte[1]!.trim();
        continue;
      }
      legLinhas.push(lt);
    }
    if (!imgSrc) return null;
    const legenda = converterInlineMarkdownParaDeck(legLinhas.join(' ').trim());
    return {
      tipo: 'figura',
      imagem: imgSrc,
      alt: imgAlt || legenda || 'Figura',
      legenda: legenda || imgAlt,
      ...(fonte ? { fonte } : {}),
    };
  }
  const codigo = corpo
    .join('\n')
    .trim()
    .replace(/^```\s*(?:tikz|pgfplots|mermaid)?\s*\n([\s\S]*?)\n```\s*$/i, '$1')
    .trim();
  if (!codigo) return null;
  if (tipo === 'mermaid')
    return {
      tipo: 'mermaid',
      mermaid: codigo
        .replace(/^```+\s*mermaid\s*\n?/i, '')
        .replace(/\n?```+\s*$/i, '')
        .trim(),
      legenda: '',
    };
  return { tipo: 'tikz', tikz: codigo, legenda: extrairLegendaTikz(codigo) };
}

/**
 * Quebra uma sequência de linhas de Markdown (sem as opções `- [x]`) em segmentos estruturados
 * na ordem exata de leitura: parágrafos, equações `$$...$$`, blocos ```tikz / código, figuras, tabelas, listas e citações.
 */
export function segmentarConteudoMarkdown(linhas: readonly string[]): SegmentoBruto[] {
  const segmentos: SegmentoBruto[] = [];
  let paragrafoAtual: string[] = [];

  const fecharParagrafo = () => {
    if (!paragrafoAtual.length) return;
    const texto = converterInlineMarkdownParaDeck(paragrafoAtual.join('\n').trim());
    paragrafoAtual = [];
    if (texto) segmentos.push({ tipo: 'paragrafo', texto });
  };

  let i = 0;
  while (i < linhas.length) {
    const linha = linhas[i]!;
    const trimmed = linha.trim();

    if (!trimmed) {
      fecharParagrafo();
      i += 1;
      continue;
    }

    // 1. Diretiva :::figure ... ::: ou :::tikz / :::mermaid ... ::: aninhada/vizinha
    const mDir = /^:::\s*(figure|tikz|pgfplots|mermaid)(?:\s+.*)?$/i.exec(trimmed);
    if (mDir) {
      fecharParagrafo();
      const tipoDir = mDir[1]!.toLowerCase();
      const corpo: string[] = [];
      i += 1;
      while (i < linhas.length && !/^:::\s*$/.test(linhas[i]!.trim())) {
        corpo.push(linhas[i]!);
        i += 1;
      }
      if (i < linhas.length) i += 1;
      const segmento = segmentoDaDiretiva(tipoDir, corpo);
      if (segmento) segmentos.push(segmento);
      continue;
    }

    // 2. Bloco de código cercado ```lang ... ``` ou ~~~lang ... ~~~
    const mFence = /^(`{3,}|~{3,})\s*([a-zA-Z0-9_-]*)\s*$/.exec(trimmed);
    if (mFence) {
      fecharParagrafo();
      const cerca = mFence[1]!;
      const lang = (mFence[2] || '').toLowerCase();
      const corpo: string[] = [];
      i += 1;
      while (
        i < linhas.length &&
        !(linhas[i]!.trim().startsWith(cerca[0]!.repeat(cerca.length)) && linhas[i]!.trim().replace(/[`~]/g, '') === '')
      ) {
        corpo.push(linhas[i]!);
        i += 1;
      }
      if (i < linhas.length) i += 1;
      const codigo = corpo.join('\n').trim();
      if (codigo) {
        if (lang === 'mermaid') {
          segmentos.push({ tipo: 'mermaid', mermaid: codigo, legenda: '' });
        } else if (lang === 'tikz' || lang === 'pgfplots' || /\\begin\{tikzpicture\}/.test(codigo)) {
          segmentos.push({ tipo: 'tikz', tikz: codigo, legenda: extrairLegendaTikz(codigo) });
        } else {
          segmentos.push({ tipo: 'codigo', linguagem: lang || 'plaintext', codigo });
        }
      }
      continue;
    }

    // 3. Equação de exibição $$ ... $$ (em linha única ou múltiplas linhas) ou \[ ... \]
    if (trimmed.startsWith('$$') || trimmed.startsWith('\\[')) {
      fecharParagrafo();
      const delimitadorFecho = trimmed.startsWith('$$') ? '$$' : '\\]';
      const semAbertura = trimmed.slice(2).trim();
      if (semAbertura.endsWith(delimitadorFecho) && semAbertura.length > 2) {
        const latex = semAbertura.slice(0, -2).trim();
        if (latex) segmentos.push({ tipo: 'equacao', latex });
        i += 1;
        continue;
      }
      const corpoEq: string[] = semAbertura ? [semAbertura] : [];
      i += 1;
      while (i < linhas.length) {
        const lEq = linhas[i]!.trim();
        if (lEq.endsWith(delimitadorFecho)) {
          const antes = lEq.slice(0, -2).trim();
          if (antes) corpoEq.push(antes);
          i += 1;
          break;
        }
        corpoEq.push(linhas[i]!);
        i += 1;
      }
      const latex = corpoEq.join('\n').trim();
      if (latex) segmentos.push({ tipo: 'equacao', latex });
      continue;
    }

    // 4. Imagem Markdown isolada na linha: ![alt](src "legenda")
    const mImagem = IMAGEM_MARKDOWN.exec(trimmed);
    if (mImagem) {
      fecharParagrafo();
      const alt = mImagem[1]!.trim();
      const src = mImagem[2]!.trim();
      const tituloImg = (mImagem[3] ?? '').trim();
      const figura: Extract<SegmentoBruto, { tipo: 'figura' }> = {
        tipo: 'figura',
        imagem: src,
        alt: alt || tituloImg || 'Figura',
        legenda: converterInlineMarkdownParaDeck(tituloImg || alt),
      };
      i += 1;
      const mFonte = i < linhas.length ? /^(?:Fonte|Source)\s*:\s*(.+)$/i.exec(linhas[i]!.trim()) : null;
      if (mFonte) {
        figura.fonte = converterInlineMarkdownParaDeck(mFonte[1]!.trim());
        i += 1;
      }
      segmentos.push(figura);
      continue;
    }

    // 5. Tabela Markdown (cabeçalho |...| seguido de linha separadora |---|---|)
    if (ehLinhaTabela(trimmed) && i + 1 < linhas.length && SEPARADOR_TABELA.test(linhas[i + 1]!.trim())) {
      fecharParagrafo();
      const cabecalhos = dividirLinhaTabela(trimmed);
      i += 2; // pula cabeçalho e separador
      const linhasTabela: string[][] = [];
      while (i < linhas.length && ehLinhaTabela(linhas[i]!)) {
        const celulas = dividirLinhaTabela(linhas[i]!);
        while (celulas.length < cabecalhos.length) celulas.push('');
        linhasTabela.push(celulas.slice(0, cabecalhos.length));
        i += 1;
      }
      if (cabecalhos.length && linhasTabela.length) {
        segmentos.push({ tipo: 'tabela', cabecalhos, linhas: linhasTabela });
      }
      continue;
    }

    // 6. Título Markdown (#, ##, ###)
    const mTitulo = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (mTitulo) {
      fecharParagrafo();
      segmentos.push({
        tipo: 'titulo',
        nivel: mTitulo[1]!.length,
        texto: converterInlineMarkdownParaDeck(mTitulo[2]!.trim()),
      });
      i += 1;
      continue;
    }

    // 7. Citação (> ...)
    if (trimmed.startsWith('>')) {
      fecharParagrafo();
      const citLinhas: string[] = [];
      while (i < linhas.length && linhas[i]!.trim().startsWith('>')) {
        citLinhas.push(linhas[i]!.trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const textoCit = converterInlineMarkdownParaDeck(citLinhas.join('\n').trim());
      if (textoCit) segmentos.push({ tipo: 'citacao', texto: textoCit });
      continue;
    }

    // 8. Lista comum (- item, * item, 1. item) que NÃO seja checkbox (- [ ] / - [x])
    const mListaNaoOrdenada = /^[-*]\s+(.+)$/.exec(trimmed);
    const mListaOrdenada = /^\d+\.\s+(.+)$/.exec(trimmed);
    if ((mListaNaoOrdenada || mListaOrdenada) && !OPCAO_CHECKBOX.test(trimmed)) {
      fecharParagrafo();
      const ordenada = Boolean(mListaOrdenada);
      const itens: string[] = [];
      while (i < linhas.length) {
        const lt = linhas[i]!.trim();
        if (!lt || OPCAO_CHECKBOX.test(lt)) break;
        const mItem = ordenada ? /^\d+\.\s+(.+)$/.exec(lt) : /^[-*]\s+(.+)$/.exec(lt);
        if (!mItem) break;
        itens.push(converterInlineMarkdownParaDeck(mItem[1]!.trim()));
        i += 1;
      }
      if (itens.length) segmentos.push({ tipo: 'lista', ordenada, itens });
      continue;
    }

    // 9. Linha de parágrafo comum (com possível imagem inline no meio da linha)
    const mImgInline = /^(.*?)!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)(.*)$/.exec(trimmed);
    if (mImgInline && (mImgInline[1]!.trim() || mImgInline[5]!.trim())) {
      const antes = mImgInline[1]!.trim();
      const depois = mImgInline[5]!.trim();
      if (antes) paragrafoAtual.push(antes);
      fecharParagrafo();
      const alt = mImgInline[2]!.trim();
      const src = mImgInline[3]!.trim();
      const leg = (mImgInline[4] ?? '').trim();
      segmentos.push({
        tipo: 'figura',
        imagem: src,
        alt: alt || leg || 'Figura',
        legenda: converterInlineMarkdownParaDeck(leg || alt),
      });
      if (depois) paragrafoAtual.push(depois);
      i += 1;
      continue;
    }

    paragrafoAtual.push(linha);
    i += 1;
  }

  fecharParagrafo();
  return segmentos;
}

/** Converte um segmento estruturado em um `Block` do deck com ID único no slide. */
export function segmentoParaBloco(segmento: SegmentoBruto, usados: string[]): Block {
  /** `idLivre` só olha o que já existe: o id novo precisa entrar em `usados` antes do próximo segmento. */
  const reservarId = (prefixo: string): string => {
    const id = idLivre(usados, prefixo);
    usados.push(id);
    return id;
  };
  switch (segmento.tipo) {
    case 'titulo': {
      const id = reservarId('titulo');
      return { id, type: 'titulo', data: { titulo: segmento.texto, subtitulo: '', semSubtitulo: true } };
    }
    case 'paragrafo': {
      const id = reservarId('apoio');
      return { id, type: 'texto', data: { texto: segmento.texto } };
    }
    case 'equacao': {
      const id = reservarId('equacao');
      return { id, type: 'equacao', data: { latex: segmento.latex, legenda: '' } };
    }
    case 'figura': {
      const id = reservarId('figura');
      return {
        id,
        type: 'figura',
        data: {
          tipo: 'imagem',
          imagem: segmento.imagem,
          alt: segmento.alt || 'Figura',
          legenda: segmento.legenda || '',
          ...(segmento.fonte
            ? { fonte: segmento.fonte, estiloLegenda: 'academica' as const }
            : segmento.legenda
              ? { estiloLegenda: 'simples' as const }
              : {}),
        },
      };
    }
    case 'tikz': {
      const id = reservarId('figura');
      return {
        id,
        type: 'figura',
        data: {
          tipo: 'imagem',
          imagem: '',
          alt: segmento.legenda || 'Diagrama TikZ',
          legenda: segmento.legenda || '',
          tikz: segmento.tikz,
          ...(segmento.legenda ? { estiloLegenda: 'simples' as const } : {}),
        },
      };
    }
    case 'mermaid': {
      const id = reservarId('figura');
      return {
        id,
        type: 'figura',
        data: {
          tipo: 'imagem',
          imagem: '',
          alt: segmento.legenda || 'Diagrama Mermaid',
          legenda: segmento.legenda || '',
          mermaid: segmento.mermaid,
          ...(segmento.legenda ? { estiloLegenda: 'simples' as const } : {}),
        },
      };
    }
    case 'codigo': {
      const id = reservarId('codigo');
      return { id, type: 'codigo', data: { linguagem: segmento.linguagem, codigo: segmento.codigo } };
    }
    case 'tabela': {
      const id = reservarId('tabela');
      return { id, type: 'tabela', data: { cabecalhos: segmento.cabecalhos, linhas: segmento.linhas } };
    }
    case 'citacao': {
      const id = reservarId('citacao');
      return { id, type: 'citacao', data: { texto: segmento.texto, fonte: '' } };
    }
    case 'lista': {
      const id = reservarId('lista');
      return {
        id,
        type: 'lista',
        data: {
          titulo: '',
          itens: segmento.itens,
          ordenada: segmento.ordenada,
          estrutura: segmento.itens.map((texto) => ({ texto })),
        },
      };
    }
  }
}

/**
 * Escolhe qual parágrafo do enunciado fica como `pergunta` própria do bloco `atividade`,
 * mantendo todos os outros parágrafos e blocos ricos (figura, TikZ, equação, tabela, código, lista)
 * como `blocosApoio` do slide vinculados em `referencias`.
 */
function separarPerguntaEBlocosDeApoio(
  segmentos: readonly SegmentoBruto[],
  usados: string[],
  idioma: 'pt-BR' | 'en-US',
): { titulo?: string; pergunta: string; blocosApoio: Block[] } {
  const restantes = [...segmentos];
  let titulo: string | undefined;

  const primeiro: SegmentoBruto | undefined = restantes[0];
  if (primeiro?.tipo === 'titulo') {
    restantes.shift();
    titulo = primeiro.texto.slice(0, LIMITES_ATIVIDADE.titulo);
  }

  // Se o primeiro parágrafo é curto, sem ponto de interrogação e seguido por outro parágrafo + blocos,
  // e não havia `# título`, ele funciona como título/cabeçalho se houver mais parágrafos adiante.
  const indicesParagrafos = restantes
    .map((seg, idx) => (seg.tipo === 'paragrafo' ? idx : -1))
    .filter((idx) => idx >= 0);

  /** Texto do segmento em `indice`; vazio quando ele não é parágrafo. */
  const textoDoParagrafo = (indice: number): string => {
    const seg: SegmentoBruto | undefined = restantes[indice];
    return seg?.tipo === 'paragrafo' ? seg.texto : '';
  };

  let indicePergunta = -1;
  if (indicesParagrafos.length === 1) {
    indicePergunta = indicesParagrafos[0]!;
  } else if (indicesParagrafos.length > 1) {
    // Prefere o último parágrafo que contenha '?' ou um verbo de comando/pergunta; senão o último parágrafo.
    const comInterrogacao = [...indicesParagrafos].reverse().find((idx) => textoDoParagrafo(idx).includes('?'));
    indicePergunta = comInterrogacao ?? indicesParagrafos.at(-1)!;
  }

  // Se o último elemento é uma lista curta de instruções ("Você pode responder de duas formas: - ... - ...")
  // logo após o parágrafo de pergunta na resposta aberta, incorpora ao texto da pergunta para não ficar solta.
  let pergunta = '';
  const ignorarIndices = new Set<number>();
  if (indicePergunta >= 0) {
    pergunta = textoDoParagrafo(indicePergunta);
    ignorarIndices.add(indicePergunta);
    const proximo = restantes[indicePergunta + 1];
    if (proximo?.tipo === 'lista' && indicePergunta + 1 === restantes.length - 1) {
      pergunta = `${pergunta}\n${proximo.itens.map((item) => `• ${item}`).join('\n')}`;
      ignorarIndices.add(indicePergunta + 1);
    }
  }

  const blocosApoio: Block[] = [];
  for (let idx = 0; idx < restantes.length; idx += 1) {
    if (ignorarIndices.has(idx)) continue;
    blocosApoio.push(segmentoParaBloco(restantes[idx]!, usados));
  }

  if (!pergunta.trim()) {
    pergunta = idioma === 'en-US' ? 'Answer based on the statement.' : 'Responda com base no enunciado.';
  }

  return {
    ...(titulo ? { titulo } : {}),
    pergunta: pergunta.slice(0, LIMITES_ATIVIDADE.pergunta),
    blocosApoio,
  };
}

/**
 * Faz o parse de um bloco `:::quiz`, `:::pool`/`:::poll`/`:::enquete`, `:::open-response`
 * (ou conteúdo Markdown de atividade colado no estúdio) para o modelo híbrido:
 * - Cria blocos nativos do slide (`figura`/TikZ, `equacao`, `tabela`, `codigo`, `texto`, `lista`, `citacao`) em `blocosApoio`.
 * - Retorna `dados: DadosAtividade` com `referencias` apontando para os IDs de `blocosApoio` na ordem de leitura.
 */
export function parsearBlocoAtividadeMarkdown(
  markdown: string,
  opcoes: OpcoesParseAtividadeMarkdown = {},
): RetornoParseAtividadeMarkdown {
  const idioma = opcoes.idioma ?? 'pt-BR';
  const en = idioma === 'en-US';
  const fonte = normalizarQuebras(markdown).trim();
  if (!fonte) {
    return { ok: false, erro: en ? 'Paste the activity Markdown.' : 'Cole o Markdown da atividade.' };
  }

  const linhas = fonte.split('\n');
  let modalidadeDeclarada: ModalidadeAtividade | null = null;
  let inicio = 0;
  let fim = linhas.length;

  const mAbertura = ABERTURA_DIRETIVA.exec(linhas[0]!.trim());
  if (mAbertura) {
    modalidadeDeclarada = modalidadeDaDiretiva(mAbertura[1]!);
    inicio = 1;
    if (fim > inicio && /^:::\s*(?:end)?\s*$/i.test(linhas[fim - 1]!.trim())) {
      fim -= 1;
    }
  }

  const corpoLinhas = linhas.slice(inicio, fim);
  const linhasEnunciado: string[] = [];
  const alternativas: Array<{ texto: string; correta: boolean }> = [];
  let emCercaCodigo: string | null = null;

  for (const linha of corpoLinhas) {
    const t = linha.trim();
    const mFence = /^(`{3,}|~{3,})/.exec(t);
    if (mFence) {
      if (!emCercaCodigo) emCercaCodigo = mFence[1]!;
      else if (t.startsWith(emCercaCodigo[0]!.repeat(emCercaCodigo.length))) emCercaCodigo = null;
      linhasEnunciado.push(linha);
      continue;
    }
    if (!emCercaCodigo && modalidadeDeclarada !== 'resposta-aberta') {
      const mOpcao = OPCAO_CHECKBOX.exec(t);
      if (mOpcao) {
        const marca = (mOpcao[1] ?? '').toLowerCase();
        const textoOpcao = converterInlineMarkdownParaDeck(mOpcao[2]!.trim()).slice(0, LIMITES_ATIVIDADE.opcao);
        if (textoOpcao) {
          alternativas.push({ texto: textoOpcao, correta: marca === 'x' });
        }
        continue;
      }
    }
    linhasEnunciado.push(linha);
  }

  const modalidade: ModalidadeAtividade =
    modalidadeDeclarada ??
    (alternativas.length >= 2 ? (alternativas.some((a) => a.correta) ? 'quiz' : 'votacao') : 'resposta-aberta');

  if (temOpcoes(modalidade) && alternativas.length < LIMITES_ATIVIDADE.opcoes.min) {
    return {
      ok: false,
      erro: en
        ? `A ${modalidade === 'quiz' ? 'quiz' : 'poll'} needs at least ${LIMITES_ATIVIDADE.opcoes.min} options formatted as "- [ ] Option" or "- [x] Correct option".`
        : `Um${modalidade === 'quiz' ? ' quiz' : 'a votação'} precisa de pelo menos ${LIMITES_ATIVIDADE.opcoes.min} alternativas no formato "- [ ] Opção" ou "- [x] Opção correta".`,
    };
  }

  const usados = [...(opcoes.idsUsados ?? [])];
  const segmentos = segmentarConteudoMarkdown(linhasEnunciado);
  if (!segmentos.length && !alternativas.length) {
    return {
      ok: false,
      erro: en ? 'The activity Markdown has no content.' : 'O Markdown da atividade não possui conteúdo.',
    };
  }

  const { titulo, pergunta, blocosApoio } = separarPerguntaEBlocosDeApoio(segmentos, usados, idioma);
  const referencias = blocosApoio.map((bloco) => bloco.id);
  const base = criarDadosAtividade(modalidade, idioma);

  let dados: DadosAtividade;
  if (temOpcoes(modalidade)) {
    const fatiaOpcoes = alternativas.slice(0, LIMITES_ATIVIDADE.opcoes.max);
    const textosOpcoes = fatiaOpcoes.map((a) => a.texto);
    const indiceMarcado = fatiaOpcoes.findIndex((a) => a.correta);
    dados = {
      ...base,
      modalidade,
      ...(titulo ? { titulo } : {}),
      pergunta,
      ...(referencias.length ? { referencias } : {}),
      opcoes: textosOpcoes,
      ...(modalidade === 'quiz' ? { indiceCorreto: indiceMarcado >= 0 ? indiceMarcado : 0 } : {}),
    };
    if (modalidade === 'votacao') delete dados.indiceCorreto;
  } else if (modalidade === 'sequencia-grafo') {
    dados = {
      modalidade,
      ...(titulo ? { titulo } : {}),
      pergunta,
      ...(referencias.length ? { referencias } : {}),
    };
  } else {
    const pedeFoto = INDICIO_FOTO_RESPOSTA.test(fonte);
    dados = {
      modalidade: 'resposta-aberta',
      ...(titulo ? { titulo } : {}),
      pergunta,
      ...(referencias.length ? { referencias } : {}),
      permiteTexto: true,
      permiteImagem: pedeFoto,
    };
  }

  const erroValidacao = validarDadosAtividade(dados);
  if (erroValidacao) {
    return { ok: false, erro: erroValidacao };
  }

  return { ok: true, dados, blocosApoio };
}
