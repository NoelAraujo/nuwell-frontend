/**
 * Serializador puro `Deck → Markdown` nos modos `limpo` e `completo` (NDJSON).
 *
 * Gera o texto Markdown + `MapaMarkdown` com faixas de linhas exatas (1-based)
 * por slide e por bloco. Sem Svelte e sem DOM.
 */
import { tirarPadroesMovimento } from '../blocos/movimento/modelo.ts';
import { tirarPadroesArtigo } from '../blocos/artigo/modelo.ts';
import { tirarPadroesCena3d } from '../blocos/cena3d/modelo.ts';
import { tirarPadroesFormas } from '../blocos/formas/modelo.ts';
import {
  ESPACO_PADRAO_DOS_BLOCOS,
  MARGEM_PADRAO_DO_SLIDE,
  RAIO_PADRAO_DOS_BLOCOS,
  idDeSlide,
  tirarPadroes,
  type Deck,
} from '../deck/ndjson.ts';
import { ordenarBlocosVisualmente } from '../deck/layoutLivre.ts';
import { DEFAULT_SLIDE_HEIGHT_PX, DEFAULT_SLIDE_WIDTH_PX } from '../presentation/slideDimensions.ts';
import { parseMathText } from '../math/mathText.ts';
import { canonizarDocumentoAnotacoes } from '../math/annotations/document.ts';
import { normalizarEstiloTitulo } from '../blocos/titulo/ndjson.ts';
import { PADROES_TIMELINE } from '../blocos/timeline/modelo.ts';
import { criarDadosComparacao } from '../blocos/comparacao/modelo.ts';
import { criarDadosObjeto3d } from '../blocos/objeto3d/modelo.ts';
import { VISUAL_PADRAO_CAIXA } from '../blocos/caixa/visual.ts';
import type { ListItem } from '../importacao/beamer-estrutura.ts';
import type { Block, BlockAppearance, Slide } from '../types.ts';
import type {
  FaixaBloco,
  FaixaSlide,
  ModoMarkdown,
  OpcoesSerializacaoMarkdown,
  ResultadoSerializacao,
} from './tipos.ts';

const igualJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Converte marcação inline do Deck (`\textbf{...}`, `\emph{...}`, `\textit{...}`)
 * para Markdown (`**...**`, `*...*`), preservando `$...$` e demais comandos LaTeX.
 */
export function converterInlineDeckParaMarkdown(texto: string, modo: ModoMarkdown = 'limpo'): string {
  if (!texto) return '';
  const converterTrecho = (trecho: string): string =>
    parseMathText(trecho)
      .map((parte) => {
        if (parte.latex !== undefined) return parte.text;
        let t = parte.text.replace(/\\textbf\{([^{}\n]+)\}/g, '**$1**').replace(/\\emph\{([^{}\n]+)\}/g, '*$1*');
        if (modo === 'limpo') {
          t = t.replace(/\\textit\{([^{}\n]+)\}/g, '*$1*');
        }
        return t;
      })
      .join('');

  // Código inline fica literal: converter `\textit`/`\textbf` dentro de crases
  // alteraria o texto na ida e volta do Modo Limpo.
  const saida: string[] = [];
  let ultimo = 0;
  for (const match of texto.matchAll(/(`+[^`\n]*`+)/g)) {
    const inicio = match.index!;
    if (inicio > ultimo) saida.push(converterTrecho(texto.slice(ultimo, inicio)));
    saida.push(match[0]);
    ultimo = inicio + match[0].length;
  }
  if (ultimo < texto.length) saida.push(converterTrecho(texto.slice(ultimo)));
  return saida.join('');
}

/**
 * No modo limpo, um bloco `texto` pode conter uma citação Markdown (`>`). Todas as
 * linhas seguintes pertencem à mesma citação e precisam do prefixo — inclusive as
 * vazias, que viram `>` — para a reimportação não fragmentar nem perder o texto.
 */
function serializarTextoLimpo(textoMd: string): string[] {
  let emCitacao = false;
  return textoMd.split('\n').map((linha) => {
    if (linha.trimStart().startsWith('>')) {
      emCitacao = true;
      return linha;
    }
    if (!emCitacao) return linha;
    return linha.trim() === '' ? '>' : `> ${linha}`;
  });
}

/** Campos de `:::dinamico` que vão e voltam pelo sub-bloco `json`. */
export const CAMPOS_JSON_DINAMICO = [
  'cores',
  'tela',
  'voo',
  'constelacoes',
  'fotoCeleste',
  'animarSemFoco',
  'alinhamentoVertical',
  'escalaTitulo',
  'escalaSubtitulo',
  'tituloVisivel',
  'subtituloVisivel',
] as const;

/** Escolhe uma cerca de crases que não colide com o conteúdo. */
function cercaSegura(conteudo: string, minimo = 3): string {
  let tamanho = minimo;
  while (conteudo.includes('`'.repeat(tamanho))) tamanho += 1;
  return '`'.repeat(tamanho);
}

/** Escapa célula para tabela GFM. */
function escaparCelulaTabela(texto: string, modo: ModoMarkdown): string {
  return converterInlineDeckParaMarkdown(texto, modo).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

/**
 * `true` quando o valor não cabe numa linha `chave: valor`; nesse caso quem chama
 * o move para o sub-bloco `json`/`ndjson` em vez de emitir a chave.
 */
function temQuebra(valor: string): boolean {
  return valor.includes('\n') || valor.includes('\r');
}

/** Emite linhas de aparência de bloco (exceto `titulo`, que vai no `json` se presente). */
function linhasAparencia(aparencia?: BlockAppearance): { linhas: string[]; tituloEstilo?: Record<string, unknown> } {
  if (!aparencia) return { linhas: [] };
  const linhas: string[] = [];
  if (aparencia.corTexto) linhas.push(`corTexto: ${aparencia.corTexto}`);
  if (aparencia.corSecundaria) linhas.push(`corSecundaria: ${aparencia.corSecundaria}`);
  if (aparencia.corFundo) linhas.push(`corFundo: ${aparencia.corFundo}`);
  if (aparencia.borda) linhas.push(`borda: ${aparencia.borda}`);
  if (aparencia.alinhamento) linhas.push(`alinhamento: ${aparencia.alinhamento}`);
  if (aparencia.alinhamentoVertical) linhas.push(`alinhamentoVerticalBloco: ${aparencia.alinhamentoVertical}`);
  if (aparencia.espaco !== undefined) linhas.push(`espaco: ${aparencia.espaco}`);
  let tituloEstilo: Record<string, unknown> | undefined;
  if (aparencia.titulo) {
    const norm = normalizarEstiloTitulo(aparencia.titulo);
    if (norm && Object.keys(norm).length) tituloEstilo = norm as Record<string, unknown>;
  }
  return { linhas, tituloEstilo };
}

/** Emite bloco cercado `json` (ou `ndjson` para `codigo`) quando há extras profundos. */
function blocoJsonExtras(extras: Record<string, unknown>, tag: 'json' | 'ndjson' = 'json'): string[] {
  const chaves = Object.keys(extras).filter((k) => extras[k] !== undefined);
  if (!chaves.length) return [];
  const limpo: Record<string, unknown> = {};
  for (const k of chaves) limpo[k] = extras[k];
  const json = JSON.stringify(limpo, null, 2);
  const cerca = cercaSegura(json, 3);
  return [`${cerca}${tag}`, ...json.split('\n'), cerca];
}

/** Serializa `ListItem[]` aninhado em linhas Markdown (`- ` / `1. `). */
function serializarEstruturaLista(
  itens: readonly ListItem[],
  ordenada: boolean,
  modo: ModoMarkdown,
  nivel = 0,
): string[] {
  const indent = '  '.repeat(nivel);
  const saida: string[] = [];
  itens.forEach((item, idx) => {
    const prefixo = ordenada ? `${idx + 1}. ` : '- ';
    const texto = converterInlineDeckParaMarkdown(item.texto ?? '', modo).replace(/\r?\n/g, ' ');
    saida.push(`${indent}${prefixo}${texto}`);
    if (item.filhos?.length) {
      saida.push(...serializarEstruturaLista(item.filhos, Boolean(item.ordenadaFilhos), modo, nivel + 1));
    }
  });
  return saida;
}

function estruturaPrecisaJson(itens?: readonly ListItem[]): boolean {
  if (!itens?.length) return false;
  for (const item of itens) {
    if (item.rotulo !== undefined || item.solucao !== undefined) return true;
    if (temQuebra(item.texto ?? '')) return true;
    if (item.filhos?.length && estruturaPrecisaJson(item.filhos)) return true;
  }
  return false;
}

/** Cabeçalho e `# Título` ocupam uma linha; a reconciliação devolve as quebras. */
export function emUmaLinha(texto: string): string {
  return texto.trim().replace(/\s*\r?\n\s*/g, ' ');
}

/** Serializa cabeçalho do deck (`:::header` no Limpo, `:::deck` no Completo). */
function serializarCabecalho(deck: Deck, modo: ModoMarkdown): string[] {
  if (modo === 'limpo') {
    const autor = deck.metadados?.autor?.trim();
    const instituicao = deck.metadados?.instituicao?.trim();
    const primeiroSlide = deck.slides[0];
    const primeiroBloco = primeiroSlide ? ordenarBlocosVisualmente(primeiroSlide).visiveis[0] : undefined;
    const primeiroEhMesmoTitulo =
      primeiroBloco?.type === 'titulo' && (primeiroBloco.data.titulo ?? '').trim() === (deck.titulo ?? '').trim();

    if (!autor && !instituicao && (!deck.titulo?.trim() || primeiroEhMesmoTitulo)) {
      return [];
    }
    const linhas = [':::header'];
    if (deck.titulo?.trim()) linhas.push(`titulo: ${converterInlineDeckParaMarkdown(emUmaLinha(deck.titulo), modo)}`);
    if (autor) linhas.push(`autor: ${autor}`);
    if (instituicao) linhas.push(`instituicao: ${instituicao}`);
    linhas.push(':::');
    return linhas;
  }

  // Modo Completo: `:::deck` com todos os campos não-padrão
  const linhas = [':::deck'];
  linhas.push(`titulo: ${emUmaLinha(deck.titulo ?? '')}`);
  const meta = deck.metadados;
  if (meta?.autor) linhas.push(`autor: ${meta.autor}`);
  if (meta?.instituicao) linhas.push(`instituicao: ${meta.instituicao}`);
  if (meta?.data) linhas.push(`data: ${meta.data}`);
  if (meta?.assunto) linhas.push(`assunto: ${meta.assunto}`);
  if (meta?.idioma) linhas.push(`idioma: ${meta.idioma}`);

  const tamanhoPadrao =
    !deck.slideSize ||
    (deck.slideSize.widthPx === DEFAULT_SLIDE_WIDTH_PX && deck.slideSize.heightPx === DEFAULT_SLIDE_HEIGHT_PX);
  if (!tamanhoPadrao && deck.slideSize) {
    linhas.push(`largura: ${deck.slideSize.widthPx}`);
    linhas.push(`altura: ${deck.slideSize.heightPx}`);
  }

  if (deck.aparencia) {
    if (deck.aparencia.raio !== undefined && deck.aparencia.raio !== RAIO_PADRAO_DOS_BLOCOS) {
      linhas.push(`raio: ${deck.aparencia.raio}`);
    }
    if (deck.aparencia.espaco !== undefined && deck.aparencia.espaco !== ESPACO_PADRAO_DOS_BLOCOS) {
      linhas.push(`espaco: ${deck.aparencia.espaco}`);
    }
    if (deck.aparencia.margem !== undefined && deck.aparencia.margem !== MARGEM_PADRAO_DO_SLIDE) {
      linhas.push(`margem: ${deck.aparencia.margem}`);
    }
  }

  const extras: Record<string, unknown> = {};
  if (meta?.referencias && Object.keys(meta.referencias).length) {
    extras.referencias = meta.referencias;
  }
  const blocoJson = blocoJsonExtras(extras);
  if (blocoJson.length) {
    linhas.push('');
    linhas.push(...blocoJson);
  }
  linhas.push(':::');
  return linhas;
}

/** Serializa a diretiva `:::slide sNNNNNNN` do Modo Completo. */
function serializarDiretivaSlide(slide: Slide): string[] {
  const linhas = [`:::slide ${idDeSlide(slide.id)}`];
  linhas.push(`layout: ${slide.layout}`);
  if (slide.category !== '') linhas.push(`categoria: ${slide.category}`);
  if (slide.footer !== '') linhas.push(`rodape: ${slide.footer}`);
  if (slide.credit !== undefined) linhas.push(`credito: ${slide.credit}`);
  if (slide.spacing !== undefined) linhas.push(`espacamento: ${slide.spacing}`);
  if (slide.contentScale !== undefined) linhas.push(`escalaTexto: ${slide.contentScale}`);
  if (slide.square) linhas.push(`cantosRetos: true`);
  if (slide.semRotulos) linhas.push(`semRotulos: true`);
  if (slide.autoFragment !== undefined) linhas.push(`fragmentacaoAutomatica: ${slide.autoFragment}`);
  if (slide.hidden !== undefined) linhas.push(`oculto: ${slide.hidden}`);
  if (slide.marked !== undefined) linhas.push(`marcado: ${slide.marked}`);
  if (slide.subslide) linhas.push(`subslide: true`);
  if (slide.motion?.transition) {
    const { transition, speed } = slide.motion.transition;
    linhas.push(speed !== 1 ? `transicao: ${transition} ${speed}` : `transicao: ${transition}`);
  }
  if (slide.secao !== undefined) linhas.push(`secao: ${slide.secao}`);
  if (slide.subsecao !== undefined) linhas.push(`subsecao: ${slide.subsecao}`);

  const extras: Record<string, unknown> = {};
  if (slide.notes !== undefined) {
    if (temQuebra(slide.notes)) extras.notas = slide.notes;
    else linhas.push(`notas: ${slide.notes}`);
  }
  if (slide.grid.colunas.length) linhas.push(`colunas: ${slide.grid.colunas.join(', ')}`);
  if (slide.grid.linhas.length) linhas.push(`linhas: ${slide.grid.linhas.join(', ')}`);
  if (slide.grid.rolagem) linhas.push(`rolagem: true`);
  if (slide.grid.areas.length) {
    linhas.push('areas:');
    for (const linhaArea of slide.grid.areas) {
      linhas.push(`  ${linhaArea.join(' ')}`);
    }
  }
  if (slide.grid.vagas !== undefined) extras.vagas = slide.grid.vagas;
  if (slide.referencias !== undefined) extras.referencias = slide.referencias;
  if (slide.origem !== undefined) extras.origem = slide.origem;
  if (slide.fundo !== undefined) extras.fundo = slide.fundo;
  if (slide.motion?.animation !== undefined) extras.animacao = slide.motion.animation;

  const blocoJson = blocoJsonExtras(extras);
  if (blocoJson.length) {
    linhas.push('');
    linhas.push(...blocoJson);
  }
  linhas.push(':::');
  return linhas;
}

/** Serializa um bloco em linhas Markdown conforme o modo (`limpo` ou `completo`). */
function serializarBloco(bloco: Block, modo: ModoMarkdown, oculto: boolean): string[] {
  const completo = modo === 'completo';
  const { linhas: apLinhas, tituloEstilo } = completo
    ? linhasAparencia(bloco.aparencia)
    : { linhas: [], tituloEstilo: undefined };
  const anexarCabecalhoComum = (linhas: string[], extras: Record<string, unknown>) => {
    if (oculto) linhas.push('oculto: true');
    linhas.push(...apLinhas);
    if (tituloEstilo) extras.aparenciaTitulo = tituloEstilo;
  };

  switch (bloco.type) {
    case 'titulo': {
      const d = bloco.data;
      const tituloMd = converterInlineDeckParaMarkdown(d.titulo ?? '', modo);
      const subMd = converterInlineDeckParaMarkdown(d.subtitulo ?? '', modo);
      if (!completo) {
        const out = [`# ${emUmaLinha(tituloMd).replace(/^#{1,6}\s+/, '')}`];
        if (subMd && !d.semSubtitulo) out.push(emUmaLinha(subMd));
        return out;
      }
      const linhas = [`:::titulo #${bloco.id}`];
      const extras: Record<string, unknown> = {};
      anexarCabecalhoComum(linhas, extras);
      if (d.semSubtitulo) linhas.push('semSubtitulo: true');
      if (d.tipoVisual) linhas.push(`tipoVisual: ${d.tipoVisual}`);
      if (d.descricao !== undefined) {
        if (temQuebra(d.descricao)) extras.descricao = d.descricao;
        else linhas.push(`descricao: ${d.descricao}`);
      }
      if (temQuebra(tituloMd)) extras.titulo = d.titulo;
      else linhas.push(`titulo: ${tituloMd}`);
      if (subMd) {
        if (temQuebra(subMd)) extras.subtitulo = d.subtitulo;
        else linhas.push(`subtitulo: ${subMd}`);
      }
      if (d.formatacao && (d.formatacao.titulo?.length || d.formatacao.subtitulo?.length)) {
        extras.formatacao = d.formatacao;
      }
      const bj = blocoJsonExtras(extras);
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'texto': {
      const textoMd = converterInlineDeckParaMarkdown(bloco.data.texto ?? '', modo);
      if (!completo) {
        // Vários parágrafos soltos viriam de volta como vários blocos.
        const emParagrafos = /\n[ \t]*\n/.test(textoMd.trim()) && !/^\s*>/m.test(textoMd);
        return emParagrafos ? [':::texto', ...textoMd.split('\n'), ':::'] : serializarTextoLimpo(textoMd);
      }
      const linhas = [`:::texto #${bloco.id}`];
      const extras: Record<string, unknown> = {};
      anexarCabecalhoComum(linhas, extras);
      if (bloco.data.negrito !== undefined) extras.negrito = bloco.data.negrito;
      if (bloco.data.italico !== undefined) extras.italico = bloco.data.italico;
      if (linhas.length > 1) linhas.push('');
      if (textoMd) linhas.push(...textoMd.split('\n'));
      const bj = blocoJsonExtras(extras);
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'lista': {
      const d = bloco.data;
      const ordenada = Boolean(d.ordenada);
      const linhasItens = d.estrutura?.length
        ? serializarEstruturaLista(d.estrutura, ordenada, modo)
        : (d.itens ?? []).map(
            (item, idx) => `${ordenada ? `${idx + 1}. ` : '- '}${converterInlineDeckParaMarkdown(item, modo)}`,
          );
      if (!completo) {
        const out: string[] = [];
        if (d.titulo?.trim()) out.push(`**${converterInlineDeckParaMarkdown(d.titulo.trim(), modo)}**`);
        out.push(...linhasItens);
        return out.length ? out : ['- '];
      }
      const linhas = [`:::lista #${bloco.id}`];
      const extras: Record<string, unknown> = {};
      anexarCabecalhoComum(linhas, extras);
      if (d.titulo) linhas.push(`titulo: ${converterInlineDeckParaMarkdown(d.titulo, modo)}`);
      if (d.ordenada) linhas.push('ordenada: true');
      if (d.tamanhoTitulo) linhas.push(`tamanhoTitulo: ${d.tamanhoTitulo}`);
      if (d.estiloNumero) linhas.push(`estiloNumero: ${d.estiloNumero}`);
      if (d.inicio !== undefined) linhas.push(`inicio: ${d.inicio}`);
      if (d.marcador) linhas.push(`marcador: ${d.marcador}`);
      if (d.corMarcador) linhas.push(`corMarcador: ${d.corMarcador}`);
      if (d.espacoTitulo !== undefined) linhas.push(`espacoTitulo: ${d.espacoTitulo}`);
      if (d.colunas !== undefined) linhas.push(`colunas: ${d.colunas}`);
      if (d.disposicao) linhas.push(`disposicao: ${d.disposicao}`);
      if (d.separador) linhas.push(`separador: ${d.separador}`);
      if (d.solucoes) linhas.push(`solucoes: ${d.solucoes}`);
      if (linhas.length > 1 && linhasItens.length) linhas.push('');
      linhas.push(...linhasItens);
      if (estruturaPrecisaJson(d.estrutura)) extras.estrutura = d.estrutura;
      const bj = blocoJsonExtras(extras);
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'equacao': {
      const d = bloco.data;
      const latex =
        d.latex ??
        (d.numerador !== undefined
          ? `\\frac{${d.numerador ?? ''}}{${d.denominador ?? ''}}${d.resultado ? ` = ${d.resultado}` : ''}`
          : '');
      if (!completo) {
        const out = ['$$', ...latex.split('\n'), '$$'];
        if (d.legenda?.trim()) out.push(`*${converterInlineDeckParaMarkdown(d.legenda.trim(), modo)}*`);
        return out;
      }
      const linhas = [`:::equacao #${bloco.id}`];
      const extras: Record<string, unknown> = {};
      anexarCabecalhoComum(linhas, extras);
      if (d.legenda) linhas.push(`legenda: ${converterInlineDeckParaMarkdown(d.legenda, modo)}`);
      if (d.modoEscrita) linhas.push(`modoEscrita: ${d.modoEscrita}`);
      if (d.tamanho !== undefined) linhas.push(`tamanho: ${d.tamanho}`);
      if (d.alinhamento) linhas.push(`alinhamento: ${d.alinhamento}`);
      if (d.alinhamentoVertical) linhas.push(`alinhamentoVertical: ${d.alinhamentoVertical}`);
      if (d.cor) linhas.push(`cor: ${d.cor}`);
      if (d.label) linhas.push(`label: ${d.label}`);
      if (d.numerada) linhas.push('numerada: true');
      if (d.anotacoes !== undefined) {
        if (temQuebra(d.anotacoes)) extras.anotacoes = d.anotacoes;
        else linhas.push(`anotacoes: ${d.anotacoes}`);
      }
      if (d.linhasVisiveis !== undefined) linhas.push(`linhasVisiveis: ${d.linhasVisiveis}`);
      if (d.matriz !== undefined) extras.matriz = d.matriz;
      if (d.vetor !== undefined) extras.vetor = d.vetor;
      if (d.funcao !== undefined) linhas.push(`funcao: ${d.funcao}`);
      if (d.chute !== undefined) linhas.push(`chute: ${d.chute}`);
      if (d.iteracoes !== undefined) linhas.push(`iteracoes: ${d.iteracoes}`);
      if (d.amortecer !== undefined) linhas.push(`amortecer: ${d.amortecer}`);
      if (d.latex === undefined) {
        if (d.numerador !== undefined) extras.numerador = d.numerador;
        if (d.denominador !== undefined) extras.denominador = d.denominador;
        if (d.resultado !== undefined) extras.resultado = d.resultado;
      }
      if (d.anotacoesEquacao) extras.anotacoesEquacao = canonizarDocumentoAnotacoes(d.anotacoesEquacao);
      if (d.grafico) extras.grafico = d.grafico;
      if (d.heatmap) extras.heatmap = d.heatmap;
      if (linhas.length > 1) linhas.push('');
      linhas.push('$$', ...latex.split('\n'), '$$');
      const bj = blocoJsonExtras(extras);
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'codigo': {
      const d = bloco.data;
      const corpo = d.codigo ?? '';
      const cerca = cercaSegura(corpo, 3);
      const blocoCodigo = [`${cerca}${d.linguagem ?? ''}`, ...(corpo ? corpo.split('\n') : []), cerca];
      if (!completo) return blocoCodigo;

      const enxuto = tirarPadroes('codigo', { ...d });
      const linhas = [`:::codigo #${bloco.id}`];
      const extras: Record<string, unknown> = {};
      anexarCabecalhoComum(linhas, extras);
      if (enxuto.titulo) linhas.push(`titulo: ${String(enxuto.titulo)}`);
      if (enxuto.numeracao !== undefined) linhas.push(`numeracao: ${String(enxuto.numeracao)}`);
      if (enxuto.quebraDeLinha !== undefined) linhas.push(`quebraDeLinha: ${String(enxuto.quebraDeLinha)}`);
      if (enxuto.compacto !== undefined) linhas.push(`compacto: ${String(enxuto.compacto)}`);
      if (enxuto.executar !== undefined) linhas.push(`executar: ${String(enxuto.executar)}`);
      if (Array.isArray(enxuto.linhasDestacadas) && enxuto.linhasDestacadas.length) {
        linhas.push(`linhasDestacadas: ${enxuto.linhasDestacadas.join(', ')}`);
      }
      if (enxuto.atividades) extras.atividades = enxuto.atividades;
      if (linhas.length > 1) linhas.push('');
      linhas.push(...blocoCodigo);
      const bj = blocoJsonExtras(extras, 'ndjson');
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'tabela': {
      const d = bloco.data;
      const cab = (d.cabecalhos ?? []).map((c) => escaparCelulaTabela(c, modo));
      const numCols = Math.max(cab.length, ...(d.linhas ?? []).map((l) => l.length), 1);
      const cabNorm = Array.from({ length: numCols }, (_, i) => cab[i] ?? '');
      const tabelaLinhas = [
        `| ${cabNorm.join(' | ')} |`,
        `| ${cabNorm.map(() => '---').join(' | ')} |`,
        ...(d.linhas ?? []).map((linha) => {
          const cels = Array.from({ length: numCols }, (_, i) => escaparCelulaTabela(linha[i] ?? '', modo));
          return `| ${cels.join(' | ')} |`;
        }),
      ];
      if (!completo) return tabelaLinhas;

      const enxuto = tirarPadroes('tabela', { ...d });
      const linhas = [`:::tabela #${bloco.id}`];
      const extras: Record<string, unknown> = {};
      anexarCabecalhoComum(linhas, extras);
      if (Array.isArray(enxuto.destaques) && enxuto.destaques.length) {
        linhas.push(`destaques: ${enxuto.destaques.join(', ')}`);
      }
      if (enxuto.estilo) extras.estilo = enxuto.estilo;
      if (enxuto.mapaCalor) extras.mapaCalor = enxuto.mapaCalor;
      if (enxuto.grafico) extras.grafico = enxuto.grafico;
      if (linhas.length > 1) linhas.push('');
      linhas.push(...tabelaLinhas);
      const bj = blocoJsonExtras(extras);
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'citacao': {
      const d = bloco.data;
      const textoMd = converterInlineDeckParaMarkdown(d.texto ?? '', modo);
      const fonteMd = converterInlineDeckParaMarkdown(d.fonte ?? '', modo);
      if (!completo) {
        const out = textoMd.split('\n').map((l) => `> ${l}`);
        if (fonteMd.trim()) out.push(`> — ${fonteMd.trim()}`);
        return out;
      }
      const linhas = [`:::citacao #${bloco.id}`];
      const extras: Record<string, unknown> = {};
      anexarCabecalhoComum(linhas, extras);
      if (fonteMd) linhas.push(`fonte: ${fonteMd}`);
      if (linhas.length > 1) linhas.push('');
      linhas.push(...textoMd.split('\n').map((l) => `> ${l}`));
      const bj = blocoJsonExtras(extras);
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'figura': {
      const d = bloco.data;
      if (!completo) {
        if (d.mermaid) {
          const cerca = cercaSegura(d.mermaid, 3);
          return [`${cerca}mermaid`, ...d.mermaid.split('\n'), cerca];
        }
        if (d.tikz) {
          return [':::tikz', ...d.tikz.split('\n'), ':::'];
        }
        const alt = (d.alt ?? '').replace(/\]/g, '\\]');
        const img = d.imagem ?? '';
        const leg = converterInlineDeckParaMarkdown(d.legenda ?? '', modo).replace(/"/g, '\\"');
        const linhas = [leg && leg !== alt ? `![${alt}](${img} "${leg}")` : `![${alt}](${img})`];
        const fonte = converterInlineDeckParaMarkdown(d.fonte ?? '', modo).trim();
        if (fonte) linhas.push(`Fonte: ${fonte}`);
        return linhas;
      }
      const enxuto = tirarPadroes('figura', { ...d });
      const linhas = [`:::figura #${bloco.id}`];
      const extras: Record<string, unknown> = {};
      anexarCabecalhoComum(linhas, extras);
      if (enxuto.imagem) linhas.push(`imagem: ${String(enxuto.imagem)}`);
      if (enxuto.alt) linhas.push(`alt: ${String(enxuto.alt)}`);
      if (enxuto.legenda) linhas.push(`legenda: ${converterInlineDeckParaMarkdown(String(enxuto.legenda), modo)}`);
      if (enxuto.estiloLegenda) linhas.push(`estiloLegenda: ${String(enxuto.estiloLegenda)}`);
      if (enxuto.posicaoLegenda) linhas.push(`posicaoLegenda: ${String(enxuto.posicaoLegenda)}`);
      if (enxuto.fundoLegenda) linhas.push(`fundoLegenda: ${String(enxuto.fundoLegenda)}`);
      if (enxuto.contrasteAutomaticoLegenda !== undefined)
        linhas.push(`contrasteAutomaticoLegenda: ${String(enxuto.contrasteAutomaticoLegenda)}`);
      if (enxuto.veuLegenda !== undefined) linhas.push(`veuLegenda: ${String(enxuto.veuLegenda)}`);
      if (enxuto.rotuloLegenda !== undefined) linhas.push(`rotuloLegenda: ${String(enxuto.rotuloLegenda)}`);
      if (enxuto.fonte) linhas.push(`fonte: ${String(enxuto.fonte)}`);
      if (enxuto.sangria !== undefined) linhas.push(`sangria: ${String(enxuto.sangria)}`);
      if (enxuto.rotulosSangria !== undefined) linhas.push(`rotulosSangria: ${String(enxuto.rotulosSangria)}`);
      if (enxuto.ampliacaoImagem !== undefined) linhas.push(`ampliacaoImagem: ${String(enxuto.ampliacaoImagem)}`);
      if (enxuto.escalaImagem !== undefined) linhas.push(`escalaImagem: ${String(enxuto.escalaImagem)}`);
      if (enxuto.tikzMotor) linhas.push(`tikzMotor: ${String(enxuto.tikzMotor)}`);
      if (Array.isArray(enxuto.tikzBibliotecas) && enxuto.tikzBibliotecas.length) {
        linhas.push(`tikzBibliotecas: ${enxuto.tikzBibliotecas.join(', ')}`);
      }
      if (enxuto.opcoesLatex) linhas.push(`opcoesLatex: ${String(enxuto.opcoesLatex)}`);
      if (enxuto.focoImagem) extras.focoImagem = enxuto.focoImagem;
      if (enxuto.figuraModelo) extras.figuraModelo = enxuto.figuraModelo;
      if (enxuto.edicaoFigura) extras.edicaoFigura = enxuto.edicaoFigura;
      if (d.tikz) {
        const cerca = cercaSegura(d.tikz, 3);
        linhas.push('', `${cerca}tikz`, ...d.tikz.split('\n'), cerca);
      }
      if (d.mermaid) {
        const cerca = cercaSegura(d.mermaid, 3);
        linhas.push('', `${cerca}mermaid`, ...d.mermaid.split('\n'), cerca);
      }
      const bj = blocoJsonExtras(extras);
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'indicador': {
      const d = bloco.data;
      const linhas = [completo ? `:::indicador #${bloco.id}` : ':::indicador'];
      const extras: Record<string, unknown> = {};
      if (completo) anexarCabecalhoComum(linhas, extras);
      linhas.push(`valor: ${converterInlineDeckParaMarkdown(d.valor ?? '', modo)}`);
      if (d.unidade) linhas.push(`unidade: ${d.unidade.trim()}`);
      if (d.legenda) linhas.push(`legenda: ${converterInlineDeckParaMarkdown(d.legenda, modo)}`);
      const bj = completo ? blocoJsonExtras(extras) : [];
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'caixa': {
      const d = bloco.data;
      const tag = d.estilo === 'alerta' ? 'alerta' : d.estilo === 'exemplo' ? 'exemplo' : 'caixa';
      const tituloMd = emUmaLinha(converterInlineDeckParaMarkdown(d.titulo ?? '', modo));
      let textoMd = converterInlineDeckParaMarkdown(d.texto ?? '', modo);
      if (!completo && !textoMd && d.conteudo?.length) {
        textoMd = d.conteudo
          .map((parte) => {
            if (parte.tipo === 'equacao') return `$$\n${parte.latex}\n$$`;
            if (parte.tipo === 'lista')
              return parte.estrutura
                .map((it) => `- ${converterInlineDeckParaMarkdown(it.texto ?? '', modo)}`)
                .join('\n');
            return converterInlineDeckParaMarkdown(parte.texto ?? '', modo);
          })
          .filter(Boolean)
          .join('\n\n');
      }
      if (!completo) {
        const cab = tituloMd ? `:::${tag} ${tituloMd}` : `:::${tag}`;
        const out = [cab];
        if (textoMd) out.push(...textoMd.split('\n'));
        out.push(':::');
        return out;
      }
      const linhas = [`:::${tag} #${bloco.id}`];
      const extras: Record<string, unknown> = {};
      anexarCabecalhoComum(linhas, extras);
      if (tituloMd) linhas.push(`titulo: ${tituloMd}`);
      if (d.visual && d.visual !== VISUAL_PADRAO_CAIXA) linhas.push(`visual: ${d.visual}`);
      if (d.conteudo?.length) extras.conteudo = d.conteudo;
      if (linhas.length > 1 && textoMd) linhas.push('');
      if (textoMd) linhas.push(...textoMd.split('\n'));
      const bj = blocoJsonExtras(extras);
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'cena3d': {
      const linhas = [completo ? `:::cena3d #${bloco.id}` : ':::cena3d'];
      const extras: Record<string, unknown> = { cena: tirarPadroesCena3d({ ...bloco.data }) };
      if (completo) anexarCabecalhoComum(linhas, extras);
      return [...linhas, '', ...blocoJsonExtras(extras), ':::'];
    }
    case 'grafos': {
      const linhas = [completo ? `:::grafos #${bloco.id}` : ':::grafos'];
      const extras: Record<string, unknown> = { cena: bloco.data };
      if (completo) anexarCabecalhoComum(linhas, extras);
      return [...linhas, '', ...blocoJsonExtras(extras), ':::'];
    }
    case 'artigo': {
      // Páginas e destaques vão inteiros em JSON: não há forma textual para eles.
      const linhas = [completo ? `:::artigo #${bloco.id}` : ':::artigo'];
      const extras: Record<string, unknown> = { dados: tirarPadroesArtigo({ ...bloco.data }) };
      if (completo) anexarCabecalhoComum(linhas, extras);
      return [...linhas, '', ...blocoJsonExtras(extras), ':::'];
    }
    case 'formas': {
      // A cena inteira vai em JSON: não há forma textual para contornos e passos.
      const linhas = [completo ? `:::formas #${bloco.id}` : ':::formas'];
      const extras: Record<string, unknown> = { cena: tirarPadroesFormas({ ...bloco.data }) };
      if (completo) anexarCabecalhoComum(linhas, extras);
      linhas.push('');
      linhas.push(...blocoJsonExtras(extras));
      linhas.push(':::');
      return linhas;
    }
    case 'movimento': {
      const linhas = [completo ? `:::movimento #${bloco.id}` : ':::movimento'];
      const extras: Record<string, unknown> = { cena: tirarPadroesMovimento({ ...bloco.data }) };
      if (completo) anexarCabecalhoComum(linhas, extras);
      return [...linhas, '', ...blocoJsonExtras(extras), ':::'];
    }

    case 'relogio': {
      const d = bloco.data;
      const linhas = [completo ? `:::relogio #${bloco.id}` : ':::relogio'];
      const extras: Record<string, unknown> = {};
      if (completo) anexarCabecalhoComum(linhas, extras);
      linhas.push(`modo: ${d.modo}`);
      if (d.titulo?.trim()) linhas.push(`titulo: ${d.titulo.trim()}`);
      if (d.modo === 'cronometro' && d.duracaoSegundos) linhas.push(`duracaoSegundos: ${d.duracaoSegundos}`);
      if (d.mostrarSegundos === false) linhas.push('mostrarSegundos: false');
      if (d.mostrarData) linhas.push('mostrarData: true');
      if (d.formato12h) linhas.push('formato12h: true');
      const bj = blocoJsonExtras(extras);
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'video': {
      const d = bloco.data;
      const linhas = [completo ? `:::video #${bloco.id}` : ':::video'];
      const extras: Record<string, unknown> = {};
      if (completo) anexarCabecalhoComum(linhas, extras);
      if (d.url?.trim()) linhas.push(`url: ${d.url.trim()}`);
      if (d.legenda?.trim()) linhas.push(`legenda: ${d.legenda.trim()}`);
      if (d.poster?.trim()) linhas.push(`poster: ${d.poster.trim()}`);
      if (d.loop) linhas.push('loop: true');
      if (d.mudo) linhas.push('mudo: true');
      const bj = blocoJsonExtras(extras);
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'timeline': {
      const d = bloco.data;
      const linhas = [completo ? `:::timeline #${bloco.id}` : ':::timeline'];
      const extras: Record<string, unknown> = {};
      if (completo) {
        anexarCabecalhoComum(linhas, extras);
        if (d.linha) linhas.push(`linha: ${d.linha}`);
        if (d.visaoLinha && d.visaoLinha !== 'trechos') linhas.push(`visaoLinha: ${d.visaoLinha}`);
        if (d.transicao && d.transicao !== 'deslizar') linhas.push(`transicao: ${d.transicao}`);
        for (const campo of [
          'orientacao',
          'escala',
          'detalhe',
          'marcador',
          'estilo',
          'cor',
          'destaque',
          'revelacao',
        ] as const) {
          if (d[campo] !== undefined && d[campo] !== PADROES_TIMELINE[campo]) {
            linhas.push(`${campo}: ${String(d[campo])}`);
          }
        }
      }
      const eventos = d.eventos ?? [];
      const precisaJsonEventos =
        completo &&
        eventos.some(
          (ev) =>
            ev.imagem !== undefined ||
            ev.alt !== undefined ||
            ev.valor !== undefined ||
            (ev.quando ?? '').includes('|') ||
            (ev.titulo ?? '').includes('|') ||
            (ev.texto ?? '').includes('|') ||
            temQuebra(ev.quando ?? '') ||
            temQuebra(ev.titulo ?? '') ||
            temQuebra(ev.texto ?? ''),
        );
      if (precisaJsonEventos) {
        extras.eventos = eventos;
      } else {
        if (completo && linhas.length > 1 && eventos.length) linhas.push('');
        for (const ev of eventos) {
          const partes = [ev.quando ?? '', converterInlineDeckParaMarkdown(ev.titulo ?? '', modo)];
          if (ev.texto) partes.push(converterInlineDeckParaMarkdown(ev.texto, modo));
          linhas.push(`- ${partes.join(' | ')}`);
        }
      }
      const bj = completo ? blocoJsonExtras(extras) : [];
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'comparacao': {
      const d = bloco.data;
      const padrao = criarDadosComparacao();
      const linhas = [completo ? `:::comparacao #${bloco.id}` : ':::comparacao'];
      const extras: Record<string, unknown> = {};
      if (completo) anexarCabecalhoComum(linhas, extras);
      if (d.inicial.imagem) linhas.push(`inicial: ${d.inicial.imagem}`);
      if (d.revelada.imagem) linhas.push(`revelada: ${d.revelada.imagem}`);
      if (d.inicial.nome && (!completo || d.inicial.nome !== padrao.inicial.nome))
        linhas.push(`nome-inicial: ${d.inicial.nome}`);
      if (d.revelada.nome && (!completo || d.revelada.nome !== padrao.revelada.nome))
        linhas.push(`nome-revelada: ${d.revelada.nome}`);
      if (d.inicial.descricao) linhas.push(`descricao-inicial: ${d.inicial.descricao}`);
      if (d.revelada.descricao) linhas.push(`descricao-revelada: ${d.revelada.descricao}`);
      if (completo && d.inicial.credito) linhas.push(`credito-inicial: ${d.inicial.credito}`);
      if (completo && d.revelada.credito) linhas.push(`credito-revelada: ${d.revelada.credito}`);
      if (d.revelacao.direcao !== padrao.revelacao.direcao) linhas.push(`direcao: ${d.revelacao.direcao}`);
      if (d.revelacao.posicaoInicial !== padrao.revelacao.posicaoInicial)
        linhas.push(`posicao: ${d.revelacao.posicaoInicial}`);
      if (d.revelacao.modo !== padrao.revelacao.modo) linhas.push(`modo: ${d.revelacao.modo}`);
      if (d.revelacao.duracao !== padrao.revelacao.duracao) linhas.push(`duracao: ${d.revelacao.duracao}`);
      if (completo) {
        if (!igualJson(d.inicial.transformacao, padrao.inicial.transformacao))
          extras.transformacaoInicial = d.inicial.transformacao;
        if (!igualJson(d.revelada.transformacao, padrao.revelada.transformacao))
          extras.transformacaoRevelada = d.revelada.transformacao;
        if (d.anotacoes?.length) extras.anotacoes = d.anotacoes;
      }
      const bj = completo ? blocoJsonExtras(extras) : [];
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'dinamico': {
      const d = bloco.data;
      const enxuto = tirarPadroes('dinamico', { ...d });
      const linhas = [completo ? `:::dinamico #${bloco.id}` : ':::dinamico'];
      const extras: Record<string, unknown> = {};
      if (completo) anexarCabecalhoComum(linhas, extras);
      if (d.titulo) linhas.push(`titulo: ${converterInlineDeckParaMarkdown(d.titulo, modo)}`);
      if (d.subtitulo) linhas.push(`subtitulo: ${converterInlineDeckParaMarkdown(d.subtitulo, modo)}`);
      if (enxuto.estilo) linhas.push(`estilo: ${String(enxuto.estilo)}`);
      if (enxuto.paleta) linhas.push(`paleta: ${String(enxuto.paleta)}`);
      if (enxuto.alinhamento) linhas.push(`alinhamento: ${String(enxuto.alinhamento)}`);
      if (completo) {
        if (enxuto.velocidade !== undefined) linhas.push(`velocidade: ${String(enxuto.velocidade)}`);
        if (enxuto.animacao !== undefined) linhas.push(`animacao: ${String(enxuto.animacao)}`);
        if (enxuto.suavidade !== undefined) linhas.push(`suavidade: ${String(enxuto.suavidade)}`);
        if (enxuto.grao !== undefined) linhas.push(`grao: ${String(enxuto.grao)}`);
        if (enxuto.corTexto) linhas.push(`corTexto: ${String(enxuto.corTexto)}`);
        for (const k of CAMPOS_JSON_DINAMICO) if (enxuto[k] !== undefined) extras[k] = enxuto[k];
      }
      const bj = completo ? blocoJsonExtras(extras) : [];
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'dispositivo': {
      const d = bloco.data;
      const enxuto = tirarPadroes('dispositivo', { ...d });
      const linhas = [completo ? `:::dispositivo #${bloco.id}` : ':::dispositivo'];
      const extras: Record<string, unknown> = {};
      if (completo) anexarCabecalhoComum(linhas, extras);
      if (enxuto.aparelho) linhas.push(`aparelho: ${String(enxuto.aparelho)}`);
      if (enxuto.orientacao) linhas.push(`orientacao: ${String(enxuto.orientacao)}`);
      if (enxuto.cor) linhas.push(`cor: ${String(enxuto.cor)}`);
      if (enxuto.fundo) linhas.push(`fundo: ${String(enxuto.fundo)}`);
      if (d.telas.principal.imagem) linhas.push(`imagem: ${d.telas.principal.imagem}`);
      if (d.telas.principal.alt) linhas.push(`alt: ${d.telas.principal.alt}`);
      if (d.telas.secundaria?.imagem) linhas.push(`imagem-secundaria: ${d.telas.secundaria.imagem}`);
      if (completo) {
        if (enxuto.tamanho !== undefined) linhas.push(`tamanho: ${String(enxuto.tamanho)}`);
        if (enxuto.reflexo !== undefined) linhas.push(`reflexo: ${String(enxuto.reflexo)}`);
        if (enxuto.sombra !== undefined) linhas.push(`sombra: ${String(enxuto.sombra)}`);
        if (enxuto.sangria !== undefined) linhas.push(`sangria: ${String(enxuto.sangria)}`);
        if (enxuto.rotulosSangria !== undefined) linhas.push(`rotulosSangria: ${String(enxuto.rotulosSangria)}`);
        const pose = enxuto.pose as Record<string, unknown> | undefined;
        if (pose?.rotacao !== undefined) linhas.push(`rotacao: ${String(pose.rotacao)}`);
        if (pose?.inclinacao !== undefined) linhas.push(`inclinacao: ${String(pose.inclinacao)}`);
        if (pose?.abertura !== undefined) linhas.push(`abertura: ${String(pose.abertura)}`);
        if (enxuto.deslocamento) extras.deslocamento = enxuto.deslocamento;
        if (enxuto.comportamento) extras.comportamento = enxuto.comportamento;
        if (enxuto.poster) extras.poster = enxuto.poster;
        if (
          d.telas.principal.ajuste !== 'preencher' ||
          (d.telas.secundaria && (d.telas.secundaria.alt || d.telas.secundaria.ajuste !== 'preencher'))
        ) {
          extras.telas = d.telas;
        }
      }
      const bj = completo ? blocoJsonExtras(extras) : [];
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'vazado': {
      const d = bloco.data;
      const enxuto = tirarPadroes('vazado', { ...d });
      const linhas = [completo ? `:::vazado #${bloco.id}` : ':::vazado'];
      const extras: Record<string, unknown> = {};
      if (completo) anexarCabecalhoComum(linhas, extras);
      if (d.texto) {
        if (temQuebra(d.texto)) extras.texto = d.texto;
        else linhas.push(`texto: ${d.texto}`);
      }
      if (!completo) {
        linhas.push(`fundo: ${d.fundo.tipo}`);
        if (d.fundo.tipo === 'cor') linhas.push(`cor: ${d.fundo.cor}`);
        else if (d.fundo.tipo === 'imagem' && d.fundo.imagem) linhas.push(`imagem: ${d.fundo.imagem}`);
        else if (d.fundo.tipo === 'gradiente') {
          linhas.push(`gradiente-inicio: ${d.fundo.gradiente.inicio}`);
          linhas.push(`gradiente-fim: ${d.fundo.gradiente.fim}`);
        }
        if (d.visual.alinhamento !== 'centro') linhas.push(`alinhamento: ${d.visual.alinhamento}`);
      } else {
        for (const campo of ['fundo', 'visual', 'veu', 'efeitos', 'movimento', 'tela'] as const) {
          if (enxuto[campo] !== undefined) extras[campo] = enxuto[campo];
        }
      }
      const bj = completo ? blocoJsonExtras(extras) : [];
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'objeto3d': {
      const d = bloco.data;
      const padrao = criarDadosObjeto3d();
      const linhas = [completo ? `:::objeto3d #${bloco.id}` : ':::objeto3d'];
      const extras: Record<string, unknown> = {};
      if (completo) anexarCabecalhoComum(linhas, extras);
      if (d.modelo.arquivo) linhas.push(`arquivo: ${d.modelo.arquivo}`);
      if (d.modelo.nome) linhas.push(`nome: ${d.modelo.nome}`);
      if (d.modelo.escala !== padrao.modelo.escala) linhas.push(`escala: ${d.modelo.escala}`);
      if (d.credito.autor) linhas.push(`autor: ${d.credito.autor}`);
      if (d.credito.licenca) linhas.push(`licenca: ${d.credito.licenca}`);
      if (d.credito.fonte) linhas.push(`fonte: ${d.credito.fonte}`);
      if (d.luz.predefinicao !== padrao.luz.predefinicao) linhas.push(`luz: ${d.luz.predefinicao}`);
      if (d.fundo.tipo !== padrao.fundo.tipo) linhas.push(`fundo: ${d.fundo.tipo}`);
      if (d.rotacao.modo !== padrao.rotacao.modo) linhas.push(`rotacao: ${d.rotacao.modo}`);
      if (completo) {
        if (
          !igualJson(d.modelo.orientacao, padrao.modelo.orientacao) ||
          !igualJson(d.modelo.pivo, padrao.modelo.pivo)
        ) {
          extras.modelo = { orientacao: d.modelo.orientacao, pivo: d.modelo.pivo };
        }
        if (d.credito.exigeAtribuicao) extras.exigeAtribuicao = true;
        if (!igualJson(d.camera, padrao.camera)) extras.camera = d.camera;
        if (d.luz.intensidade !== padrao.luz.intensidade || d.luz.sombraContato !== padrao.luz.sombraContato)
          extras.luz = d.luz;
        if (d.fundo.cor !== padrao.fundo.cor) extras.fundo = d.fundo;
        if (!igualJson(d.animacao, padrao.animacao)) extras.animacao = d.animacao;
        if (
          d.rotacao.eixo !== padrao.rotacao.eixo ||
          d.rotacao.velocidade !== padrao.rotacao.velocidade ||
          d.rotacao.pausarAoInteragir !== padrao.rotacao.pausarAoInteragir
        ) {
          extras.rotacao = d.rotacao;
        }
        if (d.rotulos?.length) extras.rotulos = d.rotulos;
        if (d.poster) extras.poster = d.poster;
      }
      const bj = completo ? blocoJsonExtras(extras) : [];
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'atividade': {
      const d = bloco.data;
      const tag = {
        quiz: 'quiz',
        votacao: 'poll',
        'resposta-aberta': 'open-response',
        'sequencia-grafo': 'graph-sequence',
      }[d.modalidade];
      const linhas = [completo ? `:::${tag} #${bloco.id}` : `:::${tag}`];
      const extras: Record<string, unknown> = {};
      if (completo) {
        anexarCabecalhoComum(linhas, extras);
        if (d.titulo) linhas.push(`titulo: ${converterInlineDeckParaMarkdown(d.titulo, modo)}`);
        if (d.referencias?.length) linhas.push(`referencias: ${d.referencias.join(', ')}`);
        if (d.gabarito?.length) linhas.push(`gabarito: ${d.gabarito.join(', ')}`);
        if (d.permiteTexto === false) linhas.push('permiteTexto: false');
        if (d.permiteImagem === true) linhas.push('permiteImagem: true');
        if (d.maxCaracteres !== undefined) linhas.push(`maxCaracteres: ${d.maxCaracteres}`);
        if (d.durationSeconds !== undefined) linhas.push(`durationSeconds: ${d.durationSeconds}`);
        if (d.maxStudents !== undefined) linhas.push(`maxStudents: ${d.maxStudents}`);
        if (linhas.length > 1) linhas.push('');
      } else if (d.titulo) {
        linhas.push(`# ${converterInlineDeckParaMarkdown(d.titulo, modo)}`, '');
      }
      if (d.pergunta) {
        linhas.push(...converterInlineDeckParaMarkdown(d.pergunta, modo).split('\n'));
      }
      if (d.opcoes?.length) {
        if (d.pergunta) linhas.push('');
        d.opcoes.forEach((op, idx) => {
          const marcada = d.modalidade === 'quiz' && d.indiceCorreto === idx ? 'x' : ' ';
          linhas.push(`- [${marcada}] ${converterInlineDeckParaMarkdown(op, modo)}`);
        });
      }
      const bj = completo ? blocoJsonExtras(extras) : [];
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }

    case 'fonte': {
      const d = bloco.data;
      const linhas = [completo ? `:::fonte #${bloco.id}` : `:::fonte ${d.formato || 'latex'}`];
      const extras: Record<string, unknown> = {};
      if (completo) {
        anexarCabecalhoComum(linhas, extras);
        if (d.motivo) linhas.push(`motivo: ${d.motivo}`);
        if (linhas.length > 1) linhas.push('');
      }
      if (d.codigo) linhas.push(...d.codigo.split('\n'));
      const bj = completo ? blocoJsonExtras(extras) : [];
      if (bj.length) {
        linhas.push('');
        linhas.push(...bj);
      }
      linhas.push(':::');
      return linhas;
    }
  }
}

/**
 * Serializa um `Deck` completo para Markdown (`limpo` ou `completo`)
 * e devolve o `MapaMarkdown` com as faixas de linhas exatas (1-based).
 */
export function deckParaMarkdown(deck: Deck, opcoes: OpcoesSerializacaoMarkdown = {}): ResultadoSerializacao {
  const modo: ModoMarkdown = opcoes.modo ?? 'limpo';
  const linhasSaida: string[] = [];
  const faixasSlides: FaixaSlide[] = [];

  const adicionarLinhas = (novas: readonly string[]): { inicio: number; fim: number } => {
    const inicio = linhasSaida.length + 1;
    linhasSaida.push(...novas);
    const fim = linhasSaida.length;
    return { inicio, fim };
  };

  const cabecalho = serializarCabecalho(deck, modo);
  if (cabecalho.length) {
    adicionarLinhas(cabecalho);
  }

  deck.slides.forEach((slide, indiceSlide) => {
    if (indiceSlide > 0) {
      linhasSaida.push('', '---', '');
    } else if (linhasSaida.length > 0) {
      linhasSaida.push('');
    }

    const slideLinhaInicio = linhasSaida.length + 1;
    const blocosFaixa: FaixaBloco[] = [];

    const { visiveis, ocultos: ocultosSlide } = ordenarBlocosVisualmente(slide);

    if (modo === 'completo') {
      adicionarLinhas(serializarDiretivaSlide(slide));
    } else if (deck.slides.length > 1 && !visiveis.length) {
      // Sem marca, o slide vazio sumiria na volta e deslocaria os seguintes.
      adicionarLinhas([':::slide', ':::']);
    }

    const ocultos = modo === 'completo' ? ocultosSlide : [];

    const listaOrdenada: Array<{ bloco: Block; oculto: boolean }> = [
      ...visiveis.map((bloco) => ({ bloco, oculto: false })),
      ...ocultos.map((bloco) => ({ bloco, oculto: true })),
    ];

    listaOrdenada.forEach(({ bloco, oculto }, idxBloco) => {
      if (idxBloco > 0 || modo === 'completo') {
        if (linhasSaida.length >= slideLinhaInicio) linhasSaida.push('');
      }
      const linhasBloco = serializarBloco(bloco, modo, oculto);
      const { inicio, fim } = adicionarLinhas(linhasBloco);
      blocosFaixa.push({
        slideId: slide.id,
        blockId: bloco.id,
        tipo: bloco.type,
        linhaInicio: inicio,
        linhaFim: fim,
      });
    });

    const slideLinhaFim = Math.max(slideLinhaInicio, linhasSaida.length);
    faixasSlides.push({
      slideId: slide.id,
      linhaInicio: slideLinhaInicio,
      linhaFim: slideLinhaFim,
      blocos: blocosFaixa,
    });
  });

  return {
    texto: linhasSaida.join('\n') + (linhasSaida.length ? '\n' : ''),
    mapa: { slides: faixasSlides },
  };
}
