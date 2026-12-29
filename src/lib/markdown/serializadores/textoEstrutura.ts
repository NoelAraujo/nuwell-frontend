import { VISUAL_PADRAO_CAIXA } from '../../blocos/caixa/visual.ts';
import type { ListItem } from '../../importacao/beamer-estrutura.ts';
import type { ModoMarkdown } from '../tipos.ts';
import {
  converterInlineDeckParaMarkdown,
  emUmaLinha,
  finalizarDiretiva,
  temQuebra,
  type SerializadorBloco,
} from './comuns.ts';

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

export const serializarTitulo: SerializadorBloco<'titulo'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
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
  return finalizarDiretiva(linhas, extras);
};

export const serializarTexto: SerializadorBloco<'texto'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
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
  return finalizarDiretiva(linhas, extras);
};

export const serializarLista: SerializadorBloco<'lista'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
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
  return finalizarDiretiva(linhas, extras);
};

export const serializarCitacao: SerializadorBloco<'citacao'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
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
  return finalizarDiretiva(linhas, extras);
};

export const serializarIndicador: SerializadorBloco<'indicador'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const linhas = [completo ? `:::indicador #${bloco.id}` : ':::indicador'];
  const extras: Record<string, unknown> = {};
  if (completo) anexarCabecalhoComum(linhas, extras);
  linhas.push(`valor: ${converterInlineDeckParaMarkdown(d.valor ?? '', modo)}`);
  if (d.unidade) linhas.push(`unidade: ${d.unidade.trim()}`);
  if (d.legenda) linhas.push(`legenda: ${converterInlineDeckParaMarkdown(d.legenda, modo)}`);
  return finalizarDiretiva(linhas, extras, completo);
};

export const serializarCaixa: SerializadorBloco<'caixa'> = (bloco, { modo, completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const tag = d.estilo === 'alerta' ? 'alerta' : d.estilo === 'exemplo' ? 'exemplo' : 'caixa';
  const tituloMd = emUmaLinha(converterInlineDeckParaMarkdown(d.titulo ?? '', modo));
  let textoMd = converterInlineDeckParaMarkdown(d.texto ?? '', modo);
  if (!completo && !textoMd && d.conteudo?.length) {
    textoMd = d.conteudo
      .map((parte) => {
        if (parte.tipo === 'equacao') return `$$\n${parte.latex}\n$$`;
        if (parte.tipo === 'lista')
          return parte.estrutura.map((it) => `- ${converterInlineDeckParaMarkdown(it.texto ?? '', modo)}`).join('\n');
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
  return finalizarDiretiva(linhas, extras);
};

export const serializarFonte: SerializadorBloco<'fonte'> = (bloco, { completo, anexarCabecalhoComum }) => {
  const d = bloco.data;
  const linhas = [completo ? `:::fonte #${bloco.id}` : `:::fonte ${d.formato || 'latex'}`];
  const extras: Record<string, unknown> = {};
  if (completo) {
    anexarCabecalhoComum(linhas, extras);
    if (d.motivo) linhas.push(`motivo: ${d.motivo}`);
    if (linhas.length > 1) linhas.push('');
  }
  if (d.codigo) linhas.push(...d.codigo.split('\n'));
  return finalizarDiretiva(linhas, extras, completo);
};
