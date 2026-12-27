// Resolvedor compartilhado de diretivas Nuwell (`:::quiz`, `:::poll`,
// `:::open-response`, `:::caixa`, `:::indicador`, `:::timeline`, `:::comparacao`,
// `:::dinamico`, `:::dispositivo`, `:::vazado`, `:::objeto3d`, etc.) para
// importadores que não são Markdown puro (.pptx, .odp, .reveal.html, .org).

import type { Block } from '../types.ts';
import type { DiagnosticoImportacao } from './pacote.ts';
import { idLivre } from '../deck/editar.ts';
import { converterMarkdown } from './markdown.ts';

const ABERTURA_DIRETIVA =
  /^:::\s*(?:quiz|pool|poll|enquete|votacao|open-response|resposta-aberta|graph-sequence|sequencia-grafo|atividade|indicador|metric|caixa|box|alerta|alert|exemplo|example|timeline|linha-do-tempo|comparacao|compara[cç][aã]o|comparison|compare|dinamico|din[aâ]mico|fundo-dinamico|dynamic|dynamic-bg|dynamic-background|dispositivo|device|mockup|vazado|texto-vazado|cutout|cutout-text|objeto3d|objeto-3d|object3d|object-3d|3d)(?:\s+.*)?$/i;

const FECHAMENTO_DIRETIVA = /^:::\s*(?:end)?\s*$/i;
const CHECKBOX_SEM_HIFEN = /^\[([ xX]?)\]\s+(.+)$/;

interface LinhaBloco {
  texto: string;
  deLista: boolean;
  ordenada: boolean;
}

function blocoTemAberturaDiretiva(bloco: Block): boolean {
  if (bloco.type === 'texto') {
    return bloco.data.texto.split(/\r?\n/).some((l) => ABERTURA_DIRETIVA.test(l.trim()));
  }
  if (bloco.type === 'lista') {
    const itens = bloco.data.itens ?? [];
    return itens.some((item) => item.split(/\r?\n/).some((l) => ABERTURA_DIRETIVA.test(l.trim())));
  }
  return false;
}

function extrairLinhasBloco(bloco: Extract<Block, { type: 'texto' | 'lista' }>): LinhaBloco[] {
  if (bloco.type === 'texto') {
    return bloco.data.texto
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((texto) => ({
        texto,
        deLista: false,
        ordenada: false,
      }));
  }
  const ordenada = Boolean(bloco.data.ordenada);
  const linhas: LinhaBloco[] = [];
  for (const item of bloco.data.itens ?? []) {
    for (const parte of item.replace(/\r\n?/g, '\n').split('\n')) {
      linhas.push({ texto: parte, deLista: true, ordenada });
    }
  }
  return linhas;
}

function emitirLinhasNormais(linhas: LinhaBloco[], destino: Block[]): void {
  let listaAtual: { itens: string[]; ordenada: boolean } | null = null;
  const fecharLista = () => {
    if (!listaAtual || !listaAtual.itens.length) return;
    destino.push({
      id: '',
      type: 'lista',
      data: {
        titulo: '',
        itens: listaAtual.itens,
        ...(listaAtual.ordenada ? { ordenada: true } : {}),
      },
    });
    listaAtual = null;
  };

  for (const l of linhas) {
    const trim = l.texto.trim();
    if (!trim) continue;
    if (l.deLista) {
      if (!listaAtual || listaAtual.ordenada !== l.ordenada) {
        fecharLista();
        listaAtual = { itens: [], ordenada: l.ordenada };
      }
      listaAtual.itens.push(trim);
    } else {
      fecharLista();
      destino.push({ id: '', type: 'texto', data: { texto: trim } });
    }
  }
  fecharLista();
}

function normalizarLinhaDiretiva(linha: LinhaBloco, cabecalhoDiretiva: string): string {
  const trim = linha.texto.trim();
  if (!trim) return '';
  if (CHECKBOX_SEM_HIFEN.test(trim)) {
    return `- ${trim}`;
  }
  if (linha.deLista && /^:::\s*(?:timeline|linha-do-tempo)\b/i.test(cabecalhoDiretiva) && !/^[-*]\s+/.test(trim)) {
    return `- ${trim}`;
  }
  return linha.texto;
}

function converterDiretiva(
  linhasDiretiva: string[],
  idsUsados: string[],
  opcoes: { filename?: string; diagnosticos?: DiagnosticoImportacao[] },
): Block[] {
  const fonte = linhasDiretiva.join('\n').trim();
  if (!fonte) return [];

  const mdRes = converterMarkdown(fonte, { filename: opcoes.filename });
  if (opcoes.diagnosticos) {
    for (const d of mdRes.diagnosticos) {
      opcoes.diagnosticos.push({
        nivel: d.nivel,
        mensagem: d.mensagem,
        arquivo: d.arquivo ?? opcoes.filename,
      });
    }
  }

  const gerados = mdRes.deck.slides.flatMap((s) => s.blocks);
  if (!gerados.length) return [];

  // Reatribui IDs em caso de colisão com blocos anteriores do mesmo slide,
  // mantendo `referencias` dos blocos `atividade` coerentes.
  const mapaIds = new Map<string, string>();
  const renomeados = gerados.map((bloco) => {
    const idOriginal = bloco.id || bloco.type;
    let idFinal = idOriginal;
    if (idsUsados.includes(idFinal)) {
      const prefixo = idOriginal.replace(/-\d+$/, '') || bloco.type;
      idFinal = idLivre(idsUsados, prefixo);
    }
    idsUsados.push(idFinal);
    mapaIds.set(idOriginal, idFinal);
    return { ...bloco, id: idFinal } as Block;
  });

  for (const bloco of renomeados) {
    if (bloco.type === 'atividade' && Array.isArray(bloco.data.referencias)) {
      bloco.data = {
        ...bloco.data,
        referencias: bloco.data.referencias.map((ref) => mapaIds.get(ref) ?? ref),
      };
    }
  }

  return renomeados;
}

/**
 * Detecta diretivas Nuwell (`:::quiz`, `:::poll`, `:::open-response`, `:::caixa`,
 * `:::indicador`, `:::timeline`, etc.) em blocos de texto/lista já extraídos por
 * importadores como PPTX, ODP, Reveal.js e Org-mode, convertendo-as em blocos
 * nativos (como `atividade` + blocos de apoio).
 *
 * Quando nenhum bloco contém diretiva `:::`, devolve o array original intacto.
 */
export function resolverDiretivasEmBlocos(
  blocos: Block[],
  opcoes: { filename?: string; diagnosticos?: DiagnosticoImportacao[] } = {},
): Block[] {
  if (!blocos.some(blocoTemAberturaDiretiva)) return blocos;

  const saida: Block[] = [];
  const idsUsados: string[] = blocos.map((b) => b.id).filter(Boolean);
  let dentroDiretiva = false;
  let cabecalhoAtual = '';
  let linhasDiretiva: string[] = [];
  let linhasNormais: LinhaBloco[] = [];

  const descarregarNormais = () => {
    if (!linhasNormais.length) return;
    emitirLinhasNormais(linhasNormais, saida);
    linhasNormais = [];
  };

  const descarregarDiretiva = () => {
    if (!linhasDiretiva.length) return;
    saida.push(...converterDiretiva(linhasDiretiva, idsUsados, opcoes));
    linhasDiretiva = [];
    cabecalhoAtual = '';
    dentroDiretiva = false;
  };

  for (const bloco of blocos) {
    if (bloco.type !== 'texto' && bloco.type !== 'lista') {
      descarregarNormais();
      if (dentroDiretiva) descarregarDiretiva();
      saida.push(bloco);
      continue;
    }

    const linhas = extrairLinhasBloco(bloco);
    for (const linha of linhas) {
      const trim = linha.texto.trim();
      if (!dentroDiretiva) {
        if (ABERTURA_DIRETIVA.test(trim)) {
          descarregarNormais();
          dentroDiretiva = true;
          cabecalhoAtual = trim;
          linhasDiretiva = [trim];
        } else {
          linhasNormais.push(linha);
        }
      } else if (FECHAMENTO_DIRETIVA.test(trim)) {
        linhasDiretiva.push(':::');
        descarregarDiretiva();
      } else {
        linhasDiretiva.push(normalizarLinhaDiretiva(linha, cabecalhoAtual));
      }
    }
    if (!dentroDiretiva) descarregarNormais();
  }

  descarregarNormais();
  if (dentroDiretiva) descarregarDiretiva();

  return saida;
}
