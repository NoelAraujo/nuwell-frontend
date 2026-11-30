/**
 * Comodidades puras do editor Markdown do nuwell:
 * 1. Autocomplete de diretivas (`:::` ou `/`)
 * 2. Auto-fechamento de blocos (`:::tipo`, `$$`, ```` ``` ````) ao pressionar Enter
 * 3. Busca e substituição
 * 4. Atalhos de formatação (`**`, `*`, `$`, `` ` ``) e inserção rápida de slide
 * 5. Nomeação segura de imagens coladas/arrastadas
 */
import type { FaixaLinhasAtiva } from './sintaxeFonte.ts';

export interface TemplateDiretivaMarkdown {
  id: string;
  nomePt: string;
  nomeEn: string;
  descPt: string;
  descEn: string;
  tipo: string;
  palavras: string;
  antes: string;
  depois: string;
}

export const TEMPLATES_DIRETIVAS_MARKDOWN: readonly TemplateDiretivaMarkdown[] = [
  {
    id: 'timeline',
    nomePt: 'Timeline',
    nomeEn: 'Timeline',
    descPt: 'Linha do tempo com marcos',
    descEn: 'Timeline with milestones',
    tipo: 'timeline',
    palavras: 'timeline linha do tempo cronologia marcos',
    antes: ':::timeline\n- 1961 | ',
    depois: ' | Descrição do evento.\n- 1969 | Pouso na Lua | Apollo 11 chega à Lua.\n:::',
  },
  {
    id: 'caixa',
    nomePt: 'Caixa de destaque',
    nomeEn: 'Callout box',
    descPt: 'Bloco estilo Beamer (destaque/info/alerta)',
    descEn: 'Beamer-style box (highlight/info/alert)',
    tipo: 'caixa',
    palavras: 'caixa box destaque alerta info block',
    antes: ':::caixa destaque\ntitulo: ',
    depois: '\nTexto principal da caixa.\n:::',
  },
  {
    id: 'indicador',
    nomePt: 'Indicador (KPI)',
    nomeEn: 'Metric (KPI)',
    descPt: 'Número em destaque com unidade e legenda',
    descEn: 'Highlighted figure with unit and caption',
    tipo: 'indicador',
    palavras: 'indicador kpi metrica numero valor',
    antes: ':::indicador\nvalor: ',
    depois: '\nunidade: %\nlegenda: Descrição do indicador\n:::',
  },
  {
    id: 'equacao',
    nomePt: 'Equação LaTeX',
    nomeEn: 'LaTeX equation',
    descPt: 'Bloco matemático centralizado $$',
    descEn: 'Centered math block $$',
    tipo: 'equacao',
    palavras: 'equacao equation math formula latex',
    antes: '$$\n',
    depois: '\n$$',
  },
  {
    id: 'figura',
    nomePt: 'Figura',
    nomeEn: 'Figure',
    descPt: 'Imagem com legenda e texto alternativo',
    descEn: 'Image with caption and alt text',
    tipo: 'figura',
    palavras: 'figura figure imagem image foto',
    antes: ':::figura\nimagem: ',
    depois: '\nlegenda: Legenda da figura\n:::',
  },
  {
    id: 'comparacao',
    nomePt: 'Comparação',
    nomeEn: 'Comparison',
    descPt: 'Antes e depois interativo',
    descEn: 'Interactive before/after slider',
    tipo: 'comparacao',
    palavras: 'comparacao comparison antes depois slider',
    antes: ':::comparacao\ninicial: ',
    depois: ' | Antes\nrevelada: imagens/depois.png | Depois\n:::',
  },
  {
    id: 'codigo',
    nomePt: 'Código',
    nomeEn: 'Code block',
    descPt: 'Bloco de código com destaque de sintaxe',
    descEn: 'Syntax-highlighted code block',
    tipo: 'codigo',
    palavras: 'codigo code python javascript ts',
    antes: '```python\n',
    depois: '\n```',
  },
  {
    id: 'tabela',
    nomePt: 'Tabela',
    nomeEn: 'Table',
    descPt: 'Tabela Markdown estruturada',
    descEn: 'Structured Markdown table',
    tipo: 'tabela',
    palavras: 'tabela table dados colunas',
    antes: '| ',
    depois: ' | Coluna B |\n| --- | --- |\n| Valor 1 | Valor 2 |',
  },
  {
    id: 'citacao',
    nomePt: 'Citação',
    nomeEn: 'Quote',
    descPt: 'Citação em destaque com autoria',
    descEn: 'Highlighted quote with attribution',
    tipo: 'citacao',
    palavras: 'citacao quote frase autor',
    antes: '> ',
    depois: '\n> — Autor',
  },
  {
    id: 'relogio',
    nomePt: 'Relógio / Cronômetro',
    nomeEn: 'Clock / Timer',
    descPt: 'Cronômetro ou relógio no slide',
    descEn: 'Slide countdown timer or clock',
    tipo: 'indicador',
    palavras: 'relogio cronometro timer tempo',
    antes: ':::relogio\nmodo: cronometro\nduracao: ',
    depois: '\n:::',
  },
  {
    id: 'video',
    nomePt: 'Vídeo',
    nomeEn: 'Video',
    descPt: 'Vídeo incorporado com legenda',
    descEn: 'Embedded video with caption',
    tipo: 'figura',
    palavras: 'video youtube mp4',
    antes: ':::video\nurl: ',
    depois: '\nlegenda: Legenda do vídeo\n:::',
  },
  {
    id: 'slide',
    nomePt: 'Novo slide',
    nomeEn: 'New slide',
    descPt: 'Separador --- e título do próximo slide',
    descEn: 'Slide separator --- and heading',
    tipo: 'slide',
    palavras: 'slide novo separador pagina',
    antes: '---\n\n# ',
    depois: '\n',
  },
];

export interface GatilhoDiretiva {
  inicioSubstituicao: number;
  fimSubstituicao: number;
  filtro: string;
  gatilho: ':::' | '/';
  linha: number;
}

/** Detecta se o cursor está digitando um comando `:::` ou `/` no início de uma linha. */
export function detectarGatilhoDiretiva(texto: string, cursor: number): GatilhoDiretiva | null {
  const pos = Math.max(0, Math.min(cursor, texto.length));
  const inicioLinha = texto.lastIndexOf('\n', pos - 1) + 1;
  const antesCursor = texto.slice(inicioLinha, pos);
  const m = /^(\s*)(:::|\/)([a-zA-ZÀ-ÿ0-9_-]*)$/.exec(antesCursor);
  if (!m) return null;
  const linha = texto.slice(0, inicioLinha).split('\n').length;
  return {
    inicioSubstituicao: inicioLinha + m[1]!.length,
    fimSubstituicao: pos,
    filtro: m[3]!.toLowerCase(),
    gatilho: m[2]! as ':::' | '/',
    linha,
  };
}

export function filtrarTemplatesDiretiva(filtro: string): TemplateDiretivaMarkdown[] {
  const termo = filtro.trim().toLowerCase();
  if (!termo) return [...TEMPLATES_DIRETIVAS_MARKDOWN];
  return TEMPLATES_DIRETIVAS_MARKDOWN.filter(
    (item) =>
      item.id.includes(termo) ||
      item.nomePt.toLowerCase().includes(termo) ||
      item.nomeEn.toLowerCase().includes(termo) ||
      item.palavras.includes(termo),
  );
}

export function aplicarTemplateDiretiva(
  texto: string,
  gatilho: GatilhoDiretiva,
  template: TemplateDiretivaMarkdown,
): { texto: string; cursor: number } {
  const inserido = `${template.antes}${template.depois}`;
  const proximo = `${texto.slice(0, gatilho.inicioSubstituicao)}${inserido}${texto.slice(gatilho.fimSubstituicao)}`;
  return {
    texto: proximo,
    cursor: gatilho.inicioSubstituicao + template.antes.length,
  };
}

/**
 * Auto-fechamento ao pressionar Enter em linhas que abrem `:::tipo`, `$$` ou ```` ```lang ````.
 * Retorna `null` se o bloco já estiver fechado abaixo ou se a linha não for abertura.
 */
export function autoFecharAoEnter(texto: string, cursor: number): { texto: string; cursor: number } | null {
  const pos = Math.max(0, Math.min(cursor, texto.length));
  const inicioLinha = texto.lastIndexOf('\n', pos - 1) + 1;
  const fimLinhaBruto = texto.indexOf('\n', pos);
  const fimLinha = fimLinhaBruto < 0 ? texto.length : fimLinhaBruto;
  // Só auto-fecha se o cursor estiver no fim da linha de abertura
  if (pos !== fimLinha) return null;

  const linhaAtual = texto.slice(inicioLinha, fimLinha);
  const t = linhaAtual.trim();
  const indent = /^(\s*)/.exec(linhaAtual)?.[1] ?? '';
  const restoDepois = texto.slice(fimLinha + 1);
  const linhasDepois = restoDepois.split('\n');

  // 1. Diretiva :::tipo
  if (/^:::\s*(?:(?:bloco|block)\s+)?[a-zA-ZÀ-ÿ0-9_-]+/i.test(t) && !/^:::\s*(?:end)?\s*$/i.test(t)) {
    // Verifica se já existe um ::: fechando antes de outro ::: ou ---
    let jaFechada = false;
    for (const l of linhasDepois) {
      const lt = l.trim();
      if (/^:::\s*(?:end)?\s*$/i.test(lt)) {
        jaFechada = true;
        break;
      }
      if (/^(?:---|--)\s*$/.test(lt) || lt.startsWith(':::')) break;
    }
    if (jaFechada) return null;
    const inserido = `\n${indent}\n${indent}:::`;
    return {
      texto: `${texto.slice(0, pos)}${inserido}${texto.slice(pos)}`,
      cursor: pos + 1 + indent.length,
    };
  }

  // 2. Bloco matemático $$
  if (t === '$$') {
    let jaFechada = false;
    for (const l of linhasDepois) {
      const lt = l.trim();
      if (lt === '$$') {
        jaFechada = true;
        break;
      }
      if (/^(?:---|--)\s*$/.test(lt)) break;
    }
    if (jaFechada) return null;
    const inserido = `\n${indent}\n${indent}$$`;
    return {
      texto: `${texto.slice(0, pos)}${inserido}${texto.slice(pos)}`,
      cursor: pos + 1 + indent.length,
    };
  }

  // 3. Bloco cercado ``` ou ~~~
  const mCerca = /^(`{3,}|~{3,})/.exec(t);
  if (mCerca) {
    const marca = mCerca[1]!;
    let jaFechada = false;
    for (const l of linhasDepois) {
      if (l.trim() === marca) {
        jaFechada = true;
        break;
      }
    }
    if (jaFechada) return null;
    const inserido = `\n${indent}\n${indent}${marca}`;
    return {
      texto: `${texto.slice(0, pos)}${inserido}${texto.slice(pos)}`,
      cursor: pos + 1 + indent.length,
    };
  }

  return null;
}

/** Envolve a seleção com delimitadores inline (`**`, `*`, `$`, `` ` ``). */
export function envolverSelecaoMarkdown(
  texto: string,
  inicio: number,
  fim: number,
  antes: string,
  depois = antes,
): { texto: string; selecaoInicio: number; selecaoFim: number } {
  const selecionado = texto.slice(inicio, fim);
  const proximo = `${texto.slice(0, inicio)}${antes}${selecionado}${depois}${texto.slice(fim)}`;
  return {
    texto: proximo,
    selecaoInicio: inicio + antes.length,
    selecaoFim: inicio + antes.length + selecionado.length,
  };
}

/** Insere um novo slide (`---` + `# `) logo abaixo do slide onde está o cursor. */
export function inserirNovoSlideAbaixo(
  texto: string,
  cursor: number,
  faixas: readonly FaixaLinhasAtiva[],
): { texto: string; cursor: number } {
  const linhas = texto.split('\n');
  const linhaCursor = texto.slice(0, cursor).split('\n').length;
  const faixaAtual = faixas.find((f) => linhaCursor >= f.inicio && linhaCursor <= f.fim);
  const linhaFim = faixaAtual ? faixaAtual.fim : linhas.length;

  let posInsercao = 0;
  for (let i = 0; i < linhaFim && i < linhas.length; i += 1) {
    posInsercao += linhas[i]!.length + (i < linhaFim - 1 ? 1 : 0);
  }
  const bloco = '\n\n---\n\n# ';
  const proximo = `${texto.slice(0, posInsercao)}${bloco}${texto.slice(posInsercao)}`;
  return {
    texto: proximo,
    cursor: posInsercao + bloco.length,
  };
}

/** Gera um nome de arquivo seguro para imagem colada ou arrastada no editor Markdown. */
export function nomeArquivoImagemColada(mimeType: string, nomeOriginal?: string): string {
  const extDeMime: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
    'image/avif': 'avif',
  };
  const extOriginal = nomeOriginal?.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  const ext = extDeMime[mimeType.toLowerCase()] ?? extOriginal ?? 'png';
  const base =
    (nomeOriginal ?? 'imagem')
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28) || 'imagem';
  const sufixo = Date.now().toString(36).slice(-5);
  return `${base}-${sufixo}.${ext}`;
}
