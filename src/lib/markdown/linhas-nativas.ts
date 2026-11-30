/**
 * Parser de linhas Markdown nativas (fora de diretivas `:::`): cercas de código,
 * equações, títulos, listas, tabelas, imagens e parágrafos.
 */
import {
  ABERTURA_CERCA,
  IMAGEM_MARKDOWN,
  SEPARADOR_TABELA,
  converterInlineEstendido,
  dividirLinhaTabela,
  ehFechamentoCerca,
  ehLinhaTabela,
  parsearListaAninhada,
} from './texto.ts';
import type { BlocoParseado } from './tipos.ts';

/** Parseia linhas Markdown nativas (fora de diretivas `:::`) com rastreamento exato de linhas. */
export function parsearLinhasNativas(
  linhas: readonly string[],
  linhaBase: number,
  erros: (msg: string, linha: number) => void,
): BlocoParseado[] {
  const blocos: BlocoParseado[] = [];
  let i = 0;

  while (i < linhas.length) {
    const linha = linhas[i]!;
    const t = linha.trim();
    if (!t) {
      i += 1;
      continue;
    }

    const linhaAtual = linhaBase + i;

    // 1. Bloco de código cercado
    const mf = ABERTURA_CERCA.exec(t);
    if (mf) {
      const cerca = mf[1]!;
      const lang = (mf[2] ?? '').toLowerCase();
      const corpo: string[] = [];
      i += 1;
      let fechou = false;
      while (i < linhas.length) {
        if (ehFechamentoCerca(linhas[i]!.trim(), cerca)) {
          fechou = true;
          i += 1;
          break;
        }
        corpo.push(linhas[i]!);
        i += 1;
      }
      if (!fechou) {
        erros(`Bloco de código ${cerca}${lang} sem fechamento.`, linhaAtual);
        break;
      }
      const linhaFim = linhaBase + i - 1;
      const codigo = corpo.join('\n');
      if (lang === 'mermaid') {
        blocos.push({
          type: 'figura',
          data: { tipo: 'imagem', imagem: '', alt: 'Diagrama Mermaid', legenda: '', mermaid: codigo.trim() },
          modoDiretiva: false,
          linhaInicio: linhaAtual,
          linhaFim,
        });
      } else if (lang === 'tikz' || lang === 'pgfplots') {
        blocos.push({
          type: 'figura',
          data: { tipo: 'imagem', imagem: '', alt: 'Diagrama TikZ', legenda: '', tikz: codigo },
          modoDiretiva: false,
          linhaInicio: linhaAtual,
          linhaFim,
        });
      } else {
        blocos.push({
          type: 'codigo',
          data: { linguagem: lang, codigo },
          modoDiretiva: false,
          linhaInicio: linhaAtual,
          linhaFim,
        });
      }
      continue;
    }

    // 2. Equação $$ ... $$
    if (t.startsWith('$$')) {
      const semAbertura = t.slice(2).trim();
      let latex: string;
      if (semAbertura.endsWith('$$') && semAbertura.length >= 2) {
        latex = semAbertura.slice(0, -2).trim();
        i += 1;
      } else {
        const corpoEq: string[] = semAbertura ? [semAbertura] : [];
        i += 1;
        let fechou = false;
        while (i < linhas.length) {
          const lt = linhas[i]!.trim();
          if (lt.endsWith('$$')) {
            const antes = lt.slice(0, -2).trim();
            if (antes) corpoEq.push(antes);
            fechou = true;
            i += 1;
            break;
          }
          corpoEq.push(linhas[i]!);
          i += 1;
        }
        if (!fechou) {
          erros('Bloco de equação $$ sem fechamento.', linhaAtual);
          break;
        }
        latex = corpoEq.join('\n').trim();
      }
      let legenda = '';
      if (i < linhas.length) {
        const prox = linhas[i]!.trim();
        const mLeg = /^\*([^*]+)\*$/.exec(prox);
        if (mLeg) {
          legenda = converterInlineEstendido(mLeg[1]!.trim());
          i += 1;
        }
      }
      blocos.push({
        type: 'equacao',
        data: { latex, legenda },
        modoDiretiva: false,
        linhaInicio: linhaAtual,
        linhaFim: linhaBase + i - 1,
      });
      continue;
    }

    // 3. Imagem ![alt](src "legenda")
    const mImg = IMAGEM_MARKDOWN.exec(t);
    if (mImg) {
      const alt = mImg[1]!.replace(/\\\]/g, ']').trim();
      const imagem = mImg[2]!.trim();
      const legendaRaw = (mImg[3] ?? '').replace(/\\"/g, '"').trim();
      let fonte = '';
      i += 1;
      if (i < linhas.length) {
        const mFonte = /^(?:Fonte|Source)\s*:\s*(.+)$/i.exec(linhas[i]!.trim());
        if (mFonte) {
          fonte = converterInlineEstendido(mFonte[1]!.trim());
          i += 1;
        }
      }
      blocos.push({
        type: 'figura',
        data: {
          tipo: 'imagem',
          imagem,
          alt,
          legenda: converterInlineEstendido(legendaRaw),
          ...(fonte ? { fonte, estiloLegenda: 'academica' } : {}),
        },
        modoDiretiva: false,
        linhaInicio: linhaAtual,
        linhaFim: linhaBase + i - 1,
      });
      continue;
    }

    // 4. Tabela GFM
    if (ehLinhaTabela(t) && i + 1 < linhas.length && SEPARADOR_TABELA.test(linhas[i + 1]!.trim())) {
      const cabecalhos = dividirLinhaTabela(t);
      i += 2;
      const linhasTab: string[][] = [];
      while (i < linhas.length && ehLinhaTabela(linhas[i]!)) {
        const cels = dividirLinhaTabela(linhas[i]!);
        while (cels.length < cabecalhos.length) cels.push('');
        linhasTab.push(cels.slice(0, cabecalhos.length));
        i += 1;
      }
      blocos.push({
        type: 'tabela',
        data: { cabecalhos, linhas: linhasTab },
        modoDiretiva: false,
        linhaInicio: linhaAtual,
        linhaFim: linhaBase + i - 1,
      });
      continue;
    }

    // 5. Título (# ... opcional subtítulo na linha seguinte sem linha em branco)
    const mTit = /^(#{1,6})\s+(.+)$/.exec(t);
    if (mTit) {
      const titulo = converterInlineEstendido(mTit[2]!.trim());
      let subtitulo = '';
      i += 1;
      if (i < linhas.length) {
        const prox = linhas[i]!.trim();
        if (
          prox &&
          !prox.startsWith('#') &&
          !prox.startsWith('>') &&
          !prox.startsWith('$$') &&
          !ABERTURA_CERCA.test(prox) &&
          !IMAGEM_MARKDOWN.test(prox) &&
          !/^([-*]|\d+\.)\s+/.test(prox)
        ) {
          subtitulo = converterInlineEstendido(prox);
          i += 1;
        }
      }
      blocos.push({
        type: 'titulo',
        data: { titulo, subtitulo, ...(!subtitulo ? { semSubtitulo: true } : {}) },
        modoDiretiva: false,
        linhaInicio: linhaAtual,
        linhaFim: linhaBase + i - 1,
      });
      continue;
    }

    // 6. Citação (> ... e opcional > — fonte)
    if (t.startsWith('>')) {
      const citLinhas: string[] = [];
      while (i < linhas.length && linhas[i]!.trim().startsWith('>')) {
        citLinhas.push(linhas[i]!.trim().replace(/^>\s?/, ''));
        i += 1;
      }
      let fonte = '';
      if (citLinhas.length > 1) {
        const mFonte = /^(?:—|--)\s*(.+)$/.exec(citLinhas[citLinhas.length - 1]!.trim());
        if (mFonte) {
          fonte = converterInlineEstendido(mFonte[1]!.trim());
          citLinhas.pop();
        }
      }
      blocos.push({
        type: 'citacao',
        data: { texto: converterInlineEstendido(citLinhas.join('\n').trim()), fonte },
        modoDiretiva: false,
        linhaInicio: linhaAtual,
        linhaFim: linhaBase + i - 1,
      });
      continue;
    }

    // 7. Lista com título opcional (**Título**\n- item) ou lista direta (- / 1.)
    const mTitLista = /^\*\*([^*]+)\*\*$/.exec(t);
    const proxEhLista = i + 1 < linhas.length && /^\s*(?:[-*]|\d+\.)\s+/.test(linhas[i + 1]!);
    if ((mTitLista && proxEhLista) || /^\s*(?:[-*]|\d+\.)\s+/.test(linha)) {
      let tituloLista = '';
      if (mTitLista && proxEhLista) {
        tituloLista = converterInlineEstendido(mTitLista[1]!.trim());
        i += 1;
      }
      const linhasLista: string[] = [];
      while (i < linhas.length && /^\s*(?:[-*]|\d+\.)\s+/.test(linhas[i]!)) {
        linhasLista.push(linhas[i]!);
        i += 1;
      }
      const parsed = parsearListaAninhada(linhasLista);
      blocos.push({
        type: 'lista',
        data: {
          titulo: tituloLista,
          itens: parsed.itens,
          ...(parsed.ordenada ? { ordenada: true } : {}),
          ...(parsed.estrutura.length ? { estrutura: parsed.estrutura } : {}),
        },
        modoDiretiva: false,
        linhaInicio: linhaAtual,
        linhaFim: linhaBase + i - 1,
      });
      continue;
    }

    // 8. Parágrafo (`texto`)
    const parag: string[] = [];
    while (i < linhas.length) {
      const l = linhas[i]!;
      const lt = l.trim();
      if (
        !lt ||
        ABERTURA_CERCA.test(lt) ||
        lt.startsWith('$$') ||
        lt.startsWith('#') ||
        lt.startsWith('>') ||
        IMAGEM_MARKDOWN.test(lt) ||
        /^\s*(?:[-*]|\d+\.)\s+/.test(l) ||
        (ehLinhaTabela(lt) && i + 1 < linhas.length && SEPARADOR_TABELA.test(linhas[i + 1]!.trim()))
      ) {
        break;
      }
      parag.push(l);
      i += 1;
    }
    if (parag.length) {
      blocos.push({
        type: 'texto',
        data: { texto: converterInlineEstendido(parag.join('\n').trim()) },
        modoDiretiva: false,
        linhaInicio: linhaAtual,
        linhaFim: linhaBase + i - 1,
      });
    } else {
      i += 1;
    }
  }

  return blocos;
}
