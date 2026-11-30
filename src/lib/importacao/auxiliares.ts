// Importadores auxiliares: Org-mode (`.org`), arquivos de código-fonte avulsos
// e imagens avulsas → Deck Nuwell (`deck.ndjson` v3).

import type { Block, Slide } from '../types.ts';
import type { DiagnosticoImportacao } from './pacote.ts';
import {
  criarBlocoFigura,
  ehExtensaoImagemSuportada,
  extensaoDoCaminho,
  montarSlideEmColuna,
  normalizarMatrizTabela,
  tituloDoArquivo,
  type ResultadoImportacao,
} from './comum.ts';
import { resolverDiretivasEmBlocos } from './diretivasEmBlocos.ts';

const EXTENSOES_CODIGO: Readonly<Record<string, string>> = {
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  java: 'java',
  cs: 'csharp',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  php: 'php',
  r: 'r',
  f90: 'fortran',
  f95: 'fortran',
  m: 'matlab',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
};

const REGEX_ITEM_LISTA_ORG = /^(?:[-+*]|\d+[.)])\s+/;

export function linguagemDoArquivoCodigo(filename: string): string | null {
  const ext = extensaoDoCaminho(filename);
  return ext ? (EXTENSOES_CODIGO[ext] ?? null) : null;
}

/** Converte um ou mais arquivos de código-fonte avulsos em slides com bloco `codigo`. */
export function converterCodigoAvulso(arquivos: Array<{ nome: string; conteudo: string }>): ResultadoImportacao {
  const slides: Slide[] = [];
  for (const arq of arquivos) {
    const linguagem = linguagemDoArquivoCodigo(arq.nome) ?? 'text';
    const titulo = arq.nome.split(/[\\/]/).pop() ?? arq.nome;
    slides.push(
      montarSlideEmColuna({
        id: slides.length + 1,
        blocos: [
          { id: 'b1', type: 'titulo', data: { titulo, subtitulo: linguagem.toUpperCase() } },
          {
            id: 'b2',
            type: 'codigo',
            data: { codigo: arq.conteudo.replace(/\r\n?/g, '\n').trimEnd(), linguagem, executar: true },
          },
        ],
      }),
    );
  }
  const tituloDeck = arquivos.length === 1 ? tituloDoArquivo(arquivos[0]!.nome) : 'Código-fonte importado';
  return { deck: { titulo: tituloDeck, slides }, diagnosticos: [] };
}

/** Converte uma ou mais imagens avulsas em slides de figura. */
export function converterImagensAvulsas(arquivos: Array<{ nome: string }>): ResultadoImportacao {
  const slides: Slide[] = arquivos.map((arq, idx) => {
    const legenda = tituloDoArquivo(arq.nome);
    return montarSlideEmColuna({
      id: idx + 1,
      categoria: legenda,
      blocos: [criarBlocoFigura({ id: 'b1', imagem: arq.nome, alt: legenda, legenda })],
    });
  });
  const tituloDeck = arquivos.length === 1 ? tituloDoArquivo(arquivos[0]!.nome) : 'Galeria de imagens';
  return { deck: { titulo: tituloDeck, slides }, diagnosticos: [] };
}

function lerBlocoDelimitado(
  linhas: string[],
  inicio: number,
  fimRegex: RegExp,
): { corpo: string[]; proximoIndice: number } {
  const corpo: string[] = [];
  let i = inicio + 1;
  while (i < linhas.length && !fimRegex.test(linhas[i]!.trim())) {
    corpo.push(linhas[i]!);
    i++;
  }
  return { corpo, proximoIndice: i + 1 };
}

/** Importador de Org-mode (`.org`): headings `*`, listas, `#+BEGIN_SRC`, `#+BEGIN_QUOTE`, tabelas e `[[file:...]]`. */
export function converterOrg(conteudo: string, opcoes: { filename?: string } = {}): ResultadoImportacao {
  const filename = opcoes.filename ?? 'apresentacao.org';
  const linhas = conteudo.replace(/\r\n?/g, '\n').split('\n');

  let tituloDeck = '';
  const slides: Slide[] = [];
  let blocos: Block[] = [];
  const diagnosticos: DiagnosticoImportacao[] = [];

  const fecharSlide = () => {
    if (!blocos.length) return;
    const resolvidos = resolverDiretivasEmBlocos(blocos, { filename, diagnosticos });
    if (resolvidos.length) {
      slides.push(montarSlideEmColuna({ id: slides.length + 1, blocos: resolvidos }));
    }
    blocos = [];
  };

  let i = 0;
  while (i < linhas.length) {
    const trim = linhas[i]!.trim();

    if (!trim || trim.startsWith('# ')) {
      i++;
      continue;
    }

    const titleMatch = /^#\+TITLE:\s*(.+)$/i.exec(trim);
    if (titleMatch) {
      tituloDeck = titleMatch[1]!.trim();
      i++;
      continue;
    }

    if (/^#\+BEGIN_SRC\b/i.test(trim)) {
      const lang =
        trim
          .replace(/^#\+BEGIN_SRC\s*/i, '')
          .split(/\s+/)[0]
          ?.toLowerCase() ?? '';
      const { corpo, proximoIndice } = lerBlocoDelimitado(linhas, i, /^#\+END_SRC\b/i);
      blocos.push({ id: '', type: 'codigo', data: { codigo: corpo.join('\n').trimEnd(), linguagem: lang } });
      i = proximoIndice;
      continue;
    }

    if (/^#\+BEGIN_QUOTE\b/i.test(trim)) {
      const { corpo, proximoIndice } = lerBlocoDelimitado(linhas, i, /^#\+END_QUOTE\b/i);
      const txt = corpo
        .map((l) => l.trim())
        .filter(Boolean)
        .join('\n');
      if (txt) blocos.push({ id: '', type: 'citacao', data: { texto: txt, fonte: '' } });
      i = proximoIndice;
      continue;
    }

    if (trim.startsWith('#+')) {
      i++;
      continue;
    }

    const headMatch = /^(\*+)\s+(.+)$/.exec(trim);
    if (headMatch) {
      const nivel = headMatch[1]!.length;
      const texto = headMatch[2]!.trim();
      if (nivel === 1 && blocos.length > 0) fecharSlide();
      const ultimo = blocos[blocos.length - 1];
      if (nivel > 1 && ultimo && ultimo.type === 'titulo' && !ultimo.data.subtitulo) {
        ultimo.data.subtitulo = texto;
      } else {
        blocos.push({ id: '', type: 'titulo', data: { titulo: texto, subtitulo: '' } });
      }
      i++;
      continue;
    }

    // Tabela Org (`| a | b |`)
    if (trim.startsWith('|') && trim.endsWith('|')) {
      const linhasTab: string[][] = [];
      while (i < linhas.length && linhas[i]!.trim().startsWith('|')) {
        const l = linhas[i]!.trim();
        if (!/^\|[-+]+\|$/.test(l)) {
          linhasTab.push(
            l
              .slice(1, -1)
              .split('|')
              .map((c) => c.trim()),
          );
        }
        i++;
      }
      const tab = normalizarMatrizTabela(linhasTab);
      if (tab) blocos.push({ id: '', type: 'tabela', data: tab });
      continue;
    }

    // Lista (`- item` ou `1. item`)
    if (REGEX_ITEM_LISTA_ORG.test(trim)) {
      const ordenada = /^\d+[.)]\s+/.test(trim);
      const itens: string[] = [];
      while (i < linhas.length && REGEX_ITEM_LISTA_ORG.test(linhas[i]!.trim())) {
        itens.push(linhas[i]!.trim().replace(REGEX_ITEM_LISTA_ORG, '').trim());
        i++;
      }
      if (itens.length) {
        blocos.push({
          id: '',
          type: 'lista',
          data: { titulo: '', itens, ...(ordenada ? { ordenada: true } : {}) },
        });
      }
      continue;
    }

    // Link de imagem `[[file:caminho.png]]`
    const imgMatch = /^\[\[(?:file:)?([^\]\s]+)(?:\]\[([^\]]+))?\]\]$/i.exec(trim);
    if (imgMatch && ehExtensaoImagemSuportada(extensaoDoCaminho(imgMatch[1]!))) {
      const caminho = imgMatch[1]!;
      const legenda = imgMatch[2]?.trim() ?? '';
      blocos.push(
        criarBlocoFigura({
          imagem: caminho,
          alt: legenda || tituloDoArquivo(caminho),
          legenda,
        }),
      );
      i++;
      continue;
    }

    // Equação display `$$...$$`
    const eqMatch = /^\$\$([\s\S]+)\$\$$/.exec(trim);
    if (eqMatch) {
      blocos.push({ id: '', type: 'equacao', data: { latex: eqMatch[1]!.trim(), legenda: '' } });
      i++;
      continue;
    }

    // Parágrafo de texto
    blocos.push({ id: '', type: 'texto', data: { texto: trim } });
    i++;
  }

  fecharSlide();

  return {
    deck: { titulo: tituloDeck || tituloDoArquivo(filename), slides },
    diagnosticos,
  };
}
