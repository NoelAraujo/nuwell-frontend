// Importador de LibreOffice Impress (`.odp` OpenDocument) → Deck Nuwell.
//
// Puro, usa `fflate.unzipSync`: lê `content.xml`, extrai cada `<draw:page>`,
// frames de título/subtítulo/texto/listas, tabelas (`table:table`), imagens
// (`draw:image` → `Pictures/*`) e notas do apresentador (`presentation:notes`).

import { strFromU8, unzipSync } from 'fflate';
import type { Block, Slide } from '../types.ts';
import type { DiagnosticoImportacao } from './pacote.ts';
import {
  criarBlocoFigura,
  decodificarEntidades,
  ehExtensaoImagemSuportada,
  extensaoDoCaminho,
  extrairPrimeiroTitulo,
  montarResultadoImportacao,
  montarSlideEmColuna,
  normalizarMatrizTabela,
  resultadoErroImportacao,
  tituloDoArquivo,
  type ResultadoImportacao,
} from './comum.ts';
import { resolverDiretivasEmBlocos } from './diretivasEmBlocos.ts';

interface ContextoOdp {
  filename: string;
  contadorImagens: number;
  assetsExtraidos: Record<string, Uint8Array>;
  diagnosticos: DiagnosticoImportacao[];
}

const CLASSES_FRAME_IGNORADAS = new Set(['page-number', 'footer', 'date-time']);
const LIMITE_REPETICAO_COLUNAS = 20;

function limparXmlTexto(xml: string): string {
  return decodificarEntidades(
    xml
      .replace(/<text:line-break\s*\/?>/gi, '\n')
      .replace(/<text:tab\s*\/?>/gi, ' ')
      .replace(/<text:s(?:\s+text:c="(\d+)")?\s*\/?>/gi, (_, c: string) => ' '.repeat(Math.max(1, Number(c) || 1)))
      .replace(/<[^>]+>/g, '')
      .replace(/[ \t]+/g, ' ')
      .trim(),
  );
}

function extrairParagrafosOdp(xml: string): string[] {
  const paragrafos: string[] = [];
  for (const m of xml.matchAll(/<text:p\b[^>]*>([\s\S]*?)<\/text:p>/gi)) {
    const t = limparXmlTexto(m[1]!);
    if (t) paragrafos.push(t);
  }
  return paragrafos;
}

function extrairTabelaOdp(tblXml: string): { cabecalhos: string[]; linhas: string[][] } | null {
  const matriz: string[][] = [];
  for (const rowMatch of tblXml.matchAll(/<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/gi)) {
    const linha: string[] = [];
    for (const cellMatch of rowMatch[1]!.matchAll(/<table:table-cell\b([^>]*)>([\s\S]*?)<\/table:table-cell>/gi)) {
      const attrs = cellMatch[1]!;
      const rep = Number(/table:number-columns-repeated="(\d+)"/i.exec(attrs)?.[1] ?? 1);
      const texto = extrairParagrafosOdp(cellMatch[2]!).join(' ');
      const vezes = Math.min(rep, LIMITE_REPETICAO_COLUNAS);
      for (let i = 0; i < vezes; i++) linha.push(texto);
    }
    // Remove células vazias repetidas no final da linha (comum no LibreOffice).
    while (linha.length > 1 && !linha[linha.length - 1]) linha.pop();
    if (linha.some(Boolean)) matriz.push(linha);
  }
  return normalizarMatrizTabela(matriz);
}

function extrairNotasPaginaOdp(pageXml: string): { xmlSemNotas: string; notas: string } {
  let notas = '';
  const xmlSemNotas = pageXml.replace(
    /<presentation:notes\b[^>]*>([\s\S]*?)<\/presentation:notes>/gi,
    (_, corpoNotas: string) => {
      const linhas = extrairParagrafosOdp(corpoNotas).filter((t) => !/^\d+$/.test(t));
      if (linhas.length) notas = linhas.join('\n');
      return '';
    },
  );
  return { xmlSemNotas, notas };
}

function extrairImagemFrameOdp(
  corpo: string,
  hrefBruto: string,
  arquivos: Record<string, Uint8Array>,
  indiceSlide: number,
  ctx: ContextoOdp,
): Block | null {
  const href = hrefBruto.replace(/^\.\//, '');
  const imgBytes = arquivos[href];
  if (!imgBytes?.byteLength) return null;

  const ext = extensaoDoCaminho(href);
  if (!ehExtensaoImagemSuportada(ext)) {
    ctx.diagnosticos.push({
      nivel: 'aviso',
      mensagem: `Imagem em formato "${ext || 'desconhecido'}" ignorada no slide ${indiceSlide}.`,
      arquivo: ctx.filename,
    });
    return null;
  }

  ctx.contadorImagens += 1;
  const nomeAsset = `odp-img-${ctx.contadorImagens}.${ext}`;
  ctx.assetsExtraidos[nomeAsset] = imgBytes;
  const alt = /<svg:title>([\s\S]*?)<\/svg:title>/i.exec(corpo)?.[1];
  return criarBlocoFigura({
    imagem: nomeAsset,
    alt: alt ? limparXmlTexto(alt) : `Imagem ${ctx.contadorImagens}`,
  });
}

function extrairBlocosPaginaOdp(
  xmlSemNotas: string,
  arquivos: Record<string, Uint8Array>,
  indiceSlide: number,
  ctx: ContextoOdp,
): Block[] {
  const blocos: Block[] = [];
  let blocoTitulo: Extract<Block, { type: 'titulo' }> | null = null;

  for (const frameMatch of xmlSemNotas.matchAll(/<draw:frame\b([^>]*)>([\s\S]*?)<\/draw:frame>/gi)) {
    const attrs = frameMatch[1]!;
    const corpo = frameMatch[2]!;
    const pClass = /presentation:class="([^"]+)"/i.exec(attrs)?.[1]?.toLowerCase() ?? '';
    if (CLASSES_FRAME_IGNORADAS.has(pClass)) continue;

    const tblMatch = /<table:table\b[^>]*>([\s\S]*?)<\/table:table>/i.exec(corpo);
    if (tblMatch) {
      const tab = extrairTabelaOdp(tblMatch[1]!);
      if (tab) blocos.push({ id: '', type: 'tabela', data: tab });
      continue;
    }

    const imgMatch = /<draw:image\b[^>]*\bxlink:href="([^"]+)"[^>]*\/?>/i.exec(corpo);
    if (imgMatch) {
      const figura = extrairImagemFrameOdp(corpo, imgMatch[1]!, arquivos, indiceSlide, ctx);
      if (figura) blocos.push(figura);
      continue;
    }

    const boxMatch = /<draw:text-box\b[^>]*>([\s\S]*?)<\/draw:text-box>/i.exec(corpo);
    if (!boxMatch) continue;
    const boxXml = boxMatch[1]!;

    if (pClass === 'title') {
      const txt = extrairParagrafosOdp(boxXml).join(' ');
      if (txt) {
        if (!blocoTitulo) {
          blocoTitulo = { id: '', type: 'titulo', data: { titulo: txt, subtitulo: '' } };
          blocos.push(blocoTitulo);
        } else {
          blocos.push({ id: '', type: 'texto', data: { texto: txt } });
        }
      }
      continue;
    }

    if (pClass === 'subtitle' && blocoTitulo && !blocoTitulo.data.subtitulo) {
      const txt = extrairParagrafosOdp(boxXml).join(' ');
      if (txt) blocoTitulo.data.subtitulo = txt;
      continue;
    }

    const blocosCaixa: Block[] = [];
    const padraoCaixa = /<text:list\b[^>]*>([\s\S]*?)<\/text:list>|<text:p\b[^>]*>([\s\S]*?)<\/text:p>/gi;
    const temListaNaCaixa = /<text:list\b/i.test(boxXml);

    if (temListaNaCaixa) {
      for (const m of boxXml.matchAll(padraoCaixa)) {
        if (m[1] !== undefined) {
          const itens: string[] = [];
          for (const li of m[1].matchAll(/<text:list-item\b[^>]*>([\s\S]*?)<\/text:list-item>/gi)) {
            const t = extrairParagrafosOdp(li[1]!).join('\n');
            if (t) itens.push(t);
          }
          if (itens.length) {
            blocosCaixa.push({ id: '', type: 'lista', data: { titulo: '', itens } });
          }
        } else if (m[2] !== undefined) {
          const t = limparXmlTexto(m[2]);
          if (t) blocosCaixa.push({ id: '', type: 'texto', data: { texto: t } });
        }
      }
      if (blocosCaixa.length) {
        blocos.push(...blocosCaixa);
        continue;
      }
    }

    const paragrafos = extrairParagrafosOdp(boxXml);
    if (!paragrafos.length) continue;
    if (pClass === 'outline' && paragrafos.length > 1) {
      blocos.push({ id: '', type: 'lista', data: { titulo: '', itens: paragrafos } });
    } else {
      for (const p of paragrafos) {
        blocos.push({ id: '', type: 'texto', data: { texto: p } });
      }
    }
  }

  return blocos;
}

export function converterOdp(
  zipBytes: Uint8Array,
  opcoes: { filename?: string; arquivos?: Record<string, Uint8Array> } = {},
): ResultadoImportacao {
  const filename = opcoes.filename ?? 'apresentacao.odp';

  // O importador do navegador já descompacta pelo `zipSeguro` (limite real) e
  // entrega as entradas aqui; o serviço local continua usando `unzipSync`.
  let arquivos: Record<string, Uint8Array>;
  if (opcoes.arquivos) {
    arquivos = opcoes.arquivos;
  } else {
    try {
      arquivos = unzipSync(zipBytes);
    } catch {
      return resultadoErroImportacao(filename, 'O arquivo .odp não é um pacote ZIP válido.');
    }
  }

  const contentBytes = arquivos['content.xml'];
  if (!contentBytes) {
    return resultadoErroImportacao(filename, 'O arquivo .odp não contém content.xml.');
  }

  const contentXml = strFromU8(contentBytes);
  const paginas = [...contentXml.matchAll(/<draw:page\b[^>]*>([\s\S]*?)<\/draw:page>/gi)];
  if (!paginas.length) {
    return resultadoErroImportacao(filename, 'Nenhum slide (<draw:page>) encontrado no arquivo .odp.');
  }

  const ctx: ContextoOdp = {
    filename,
    contadorImagens: 0,
    assetsExtraidos: {},
    diagnosticos: [],
  };
  const slides: Slide[] = [];

  for (const pagMatch of paginas) {
    const { xmlSemNotas, notas } = extrairNotasPaginaOdp(pagMatch[1]!);
    const blocos = resolverDiretivasEmBlocos(extrairBlocosPaginaOdp(xmlSemNotas, arquivos, slides.length + 1, ctx), {
      filename,
      diagnosticos: ctx.diagnosticos,
    });
    if (blocos.length) {
      slides.push(montarSlideEmColuna({ id: slides.length + 1, blocos, notas }));
    }
  }

  const titulo = extrairPrimeiroTitulo(slides) || tituloDoArquivo(filename);
  return montarResultadoImportacao({
    titulo,
    slides,
    diagnosticos: ctx.diagnosticos,
    assetsExtraidos: ctx.assetsExtraidos,
  });
}
