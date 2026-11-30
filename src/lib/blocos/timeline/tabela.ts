import { validarDadosTimeline, type EventoTimeline } from './modelo.ts';

export type FormatoTabelaTimeline = 'markdown' | 'csv' | 'tsv' | 'linhas';

const CABECALHO_QUANDO = /^(quando|data|ano|date|year)$/i;
const CABECALHO_TITULO = /^(t[ií]tulo|evento|title|event|name)$/i;
const SEPARADOR_MD = /^:?-{2,}:?$/;

function splitPipe(linha: string): string[] {
  const limpa = linha.trim().replace(/^\|/, '').replace(/\|$/, '');
  const celulas: string[] = [];
  let atual = '';
  for (let i = 0; i < limpa.length; i++) {
    const ch = limpa[i]!;
    if (ch === '\\' && limpa[i + 1] === '|') {
      atual += '|';
      i++;
    } else if (ch === '|') {
      celulas.push(atual.trim());
      atual = '';
    } else {
      atual += ch;
    }
  }
  celulas.push(atual.trim());
  return celulas;
}

function parseCsvLine(linha: string, delim: string): string[] {
  const celulas: string[] = [];
  let atual = '';
  let emAspas = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i]!;
    if (emAspas) {
      if (ch === '"' && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else if (ch === '"') {
        emAspas = false;
      } else {
        atual += ch;
      }
    } else if (ch === '"') {
      emAspas = true;
    } else if (ch === delim) {
      celulas.push(atual.trim());
      atual = '';
    } else {
      atual += ch;
    }
  }
  celulas.push(atual.trim());
  return celulas;
}

function escolherDelimitadorCsv(linhas: readonly string[]): ',' | ';' {
  let virgulas = 0;
  let pontoVirgulas = 0;
  for (const linha of linhas) {
    let emAspas = false;
    for (let i = 0; i < linha.length; i++) {
      const ch = linha[i]!;
      if (ch === '"') emAspas = !emAspas;
      else if (!emAspas && ch === ',') virgulas++;
      else if (!emAspas && ch === ';') pontoVirgulas++;
    }
  }
  return pontoVirgulas > virgulas ? ';' : ',';
}

export function parseEventosTabela(
  texto: string,
  idioma: 'pt-BR' | 'en-US' = 'pt-BR',
): { ok: true; eventos: EventoTimeline[]; formato: FormatoTabelaTimeline } | { ok: false; erro: string } {
  const en = idioma === 'en-US';
  const brutas = texto
    .split(/\r?\n/)
    .map((linha, indice) => ({ linha, numero: indice + 1 }))
    .filter((item) => item.linha.trim());
  if (!brutas.length) {
    return {
      ok: false,
      erro: en
        ? 'Paste a Markdown table, CSV, or lines separated by |.'
        : 'Cole uma tabela Markdown, CSV ou linhas separadas por |.',
    };
  }

  const temPipe = brutas.some((item) => item.linha.includes('|'));
  const temTab = !temPipe && brutas.some((item) => item.linha.includes('\t'));
  const formato: FormatoTabelaTimeline = temPipe
    ? brutas.some(
        (item) => item.linha.trim().startsWith('|') || splitPipe(item.linha).every((c) => SEPARADOR_MD.test(c)),
      )
      ? 'markdown'
      : 'linhas'
    : temTab
      ? 'tsv'
      : 'csv';
  const delimCsv = formato === 'csv' ? escolherDelimitadorCsv(brutas.map((b) => b.linha)) : ',';

  const linhas = brutas
    .map((item) => ({
      numero: item.numero,
      celulas:
        formato === 'markdown' || formato === 'linhas'
          ? splitPipe(item.linha)
          : formato === 'tsv'
            ? item.linha.split('\t').map((c) => c.trim())
            : parseCsvLine(item.linha, delimCsv),
    }))
    .filter(
      (item) => !(formato === 'markdown' && item.celulas.length > 0 && item.celulas.every((c) => SEPARADOR_MD.test(c))),
    );

  if (
    linhas.length > 1 &&
    CABECALHO_QUANDO.test(linhas[0]!.celulas[0] ?? '') &&
    CABECALHO_TITULO.test(linhas[0]!.celulas[1] ?? '')
  ) {
    linhas.shift();
  }

  const eventos: EventoTimeline[] = [];
  for (const { numero, celulas } of linhas) {
    const [quando = '', titulo = '', textoCol = '', valorCol = ''] = celulas;
    if (!quando || !titulo) {
      return {
        ok: false,
        erro: en ? `Line ${numero}: date and title are required.` : `Linha ${numero}: data e título são obrigatórios.`,
      };
    }
    const valorNum = valorCol !== '' ? Number(valorCol) : undefined;
    if (valorCol !== '' && !Number.isFinite(valorNum)) {
      return {
        ok: false,
        erro: en
          ? `Line ${numero}: numeric value "${valorCol}" is invalid.`
          : `Linha ${numero}: valor numérico "${valorCol}" inválido.`,
      };
    }
    const item: EventoTimeline = {
      quando,
      titulo,
      ...(textoCol ? { texto: textoCol } : {}),
      ...(valorNum !== undefined ? { valor: valorNum } : {}),
    };
    const falha = validarDadosTimeline({ eventos: [item] });
    if (falha) {
      return { ok: false, erro: `${en ? 'Line' : 'Linha'} ${numero}: ${falha}` };
    }
    eventos.push(item);
  }

  if (!eventos.length) {
    return {
      ok: false,
      erro: en ? 'No valid events found in the pasted table.' : 'Nenhum evento válido encontrado na tabela colada.',
    };
  }
  return { ok: true, eventos, formato };
}
