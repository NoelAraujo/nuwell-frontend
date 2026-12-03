/**
 * Parser estendido `Markdown → estrutura intermediária` (Modo Limpo e Modo Completo).
 *
 * Reaproveita os parsers de diretivas e atividade existentes, adiciona suporte a
 * `:::deck`, `:::slide`, `#block-id`, `aparencia`, sub-blocos `json`/`ndjson`,
 * listas aninhadas e diagnósticos localizados sem lançar exceção durante digitação.
 *
 * Puro (sem Svelte, sem DOM).
 */
import { VAZIO } from '../deck/grade.ts';
import {
  FECHAMENTO_DIRETIVA,
  parsearAberturaDiretiva,
  parsearDiretivaDeck,
  parsearDiretivaSlide,
} from './diretivas.ts';
import { parsearDiretivaBloco } from './diretiva-bloco.ts';
import { parsearLinhasNativas } from './linhas-nativas.ts';
import { ABERTURA_CERCA, ehFechamentoCerca, normalizarQuebras } from './texto.ts';
import type {
  BlocoParseado,
  CabecalhoParseado,
  DiagnosticoMarkdown,
  OpcoesParseMarkdown,
  ResultadoParseMarkdown,
  SlideParseado,
} from './tipos.ts';

export { converterInlineEstendido } from './texto.ts';

/**
 * Faz o parse estendido de um documento Markdown (Modo Limpo ou Modo Completo).
 * Nunca lança exceção: qualquer sintaxe incompleta ou inválida gera diagnósticos localizados.
 */
export function parsearMarkdownEstendido(fonte: string, opcoes: OpcoesParseMarkdown = {}): ResultadoParseMarkdown {
  const diagnosticos: DiagnosticoMarkdown[] = [];
  const arquivo = opcoes.arquivo;
  const idioma = opcoes.idioma ?? 'pt-BR';

  const erro = (mensagem: string, linha?: number) => {
    diagnosticos.push({
      nivel: 'erro',
      mensagem,
      ...(arquivo ? { arquivo } : {}),
      ...(linha !== undefined ? { linha } : {}),
    });
  };

  const linhas = normalizarQuebras(fonte).split('\n');
  // Dividir em slides por `---` fora de cercas ``` / ~~~, $$ e diretivas :::
  const partesBrutas: Array<{ linhas: string[]; linhaInicial: number }> = [];
  let atual: string[] = [];
  let linhaInicialParte = 1;
  let cercaAtiva: { marca: string; linha: number } | null = null;
  let mathAtiva: { linha: number } | null = null;
  let diretivaAtiva: { nome: string; linha: number } | null = null;

  for (let i = 0; i < linhas.length; i += 1) {
    const linha = linhas[i]!;
    const linhaNum = i + 1;
    const t = linha.trim();

    if (cercaAtiva) {
      if (ehFechamentoCerca(t, cercaAtiva.marca)) cercaAtiva = null;
      atual.push(linha);
      continue;
    }

    const mf = ABERTURA_CERCA.exec(t);
    if (mf) {
      cercaAtiva = { marca: mf[1]!, linha: linhaNum };
      atual.push(linha);
      continue;
    }

    if (mathAtiva) {
      if (t.endsWith('$$')) mathAtiva = null;
      atual.push(linha);
      continue;
    }

    if (!diretivaAtiva && t.startsWith('$$')) {
      const resto = t.slice(2).trim();
      if (!(resto.endsWith('$$') && resto.length >= 2)) {
        mathAtiva = { linha: linhaNum };
      }
      atual.push(linha);
      continue;
    }

    if (diretivaAtiva) {
      if (FECHAMENTO_DIRETIVA.test(t)) diretivaAtiva = null;
      atual.push(linha);
      continue;
    }

    if (t.startsWith(':::') && !FECHAMENTO_DIRETIVA.test(t)) {
      diretivaAtiva = { nome: t.slice(3).trim().split(/\s+/)[0] || '', linha: linhaNum };
      atual.push(linha);
      continue;
    }

    if (/^(?:---|--)\s*$/.test(t)) {
      partesBrutas.push({ linhas: atual, linhaInicial: linhaInicialParte });
      atual = [];
      linhaInicialParte = linhaNum + 1;
      continue;
    }

    atual.push(linha);
  }
  partesBrutas.push({ linhas: atual, linhaInicial: linhaInicialParte });

  if (cercaAtiva) erro(`Bloco cercado ${cercaAtiva.marca} aberto sem fechamento.`, cercaAtiva.linha);
  if (mathAtiva) erro('Bloco de equação $$ aberto sem fechamento.', mathAtiva.linha);
  if (diretivaAtiva) erro(`Diretiva :::${diretivaAtiva.nome} aberta sem fechamento :::.`, diretivaAtiva.linha);

  let cabecalho: CabecalhoParseado = { completo: false, explicito: false, linhaInicio: 1, linhaFim: 1 };
  const slides: SlideParseado[] = [];

  for (const parte of partesBrutas) {
    const linhasParte = parte.linhas;
    let slideMeta: Partial<SlideParseado> = { temDiretivaSlide: false };
    const blocosSlide: BlocoParseado[] = [];
    let bufferNativo: string[] = [];
    let inicioBuffer = parte.linhaInicial;

    const descarregarNativo = () => {
      if (!bufferNativo.length) return;
      if (bufferNativo.some((l) => l.trim() !== '')) {
        blocosSlide.push(...parsearLinhasNativas(bufferNativo, inicioBuffer, erro));
      }
      bufferNativo = [];
    };

    let i = 0;
    let cercaLocal: string | null = null;
    while (i < linhasParte.length) {
      const linha = linhasParte[i]!;
      const linhaNum = parte.linhaInicial + i;
      const t = linha.trim();

      if (cercaLocal) {
        if (ehFechamentoCerca(t, cercaLocal)) cercaLocal = null;
        bufferNativo.push(linha);
        i += 1;
        continue;
      }

      const mf = ABERTURA_CERCA.exec(t);
      if (mf) {
        if (!bufferNativo.length) inicioBuffer = linhaNum;
        cercaLocal = mf[1]!;
        bufferNativo.push(linha);
        i += 1;
        continue;
      }

      if (t.startsWith(':::') && !FECHAMENTO_DIRETIVA.test(t)) {
        descarregarNativo();
        const abertura = parsearAberturaDiretiva(t, linhaNum, erro);
        const corpoDir: string[] = [];
        const inicioDir = linhaNum;
        i += 1;
        let cercaInterna: string | null = null;
        while (i < linhasParte.length) {
          const ld = linhasParte[i]!;
          const ldt = ld.trim();
          if (cercaInterna) {
            if (ehFechamentoCerca(ldt, cercaInterna)) cercaInterna = null;
            corpoDir.push(ld);
            i += 1;
            continue;
          }
          const mfi = ABERTURA_CERCA.exec(ldt);
          if (mfi) {
            cercaInterna = mfi[1]!;
            corpoDir.push(ld);
            i += 1;
            continue;
          }
          if (FECHAMENTO_DIRETIVA.test(ldt)) {
            i += 1;
            break;
          }
          corpoDir.push(ld);
          i += 1;
        }
        const fimDir = parte.linhaInicial + i - 1;

        if (abertura) {
          if (abertura.nome === 'deck' || abertura.nome === 'header' || abertura.nome === 'head') {
            cabecalho = parsearDiretivaDeck(abertura.nome, corpoDir, inicioDir, fimDir, erro);
          } else if (abertura.nome === 'slide') {
            slideMeta = parsearDiretivaSlide(abertura.resto, corpoDir, inicioDir, erro);
          } else {
            blocosSlide.push(...parsearDiretivaBloco(abertura, corpoDir, inicioDir, fimDir, idioma, erro));
          }
        }
        continue;
      }

      if (!bufferNativo.length) inicioBuffer = linhaNum;
      bufferNativo.push(linha);
      i += 1;
    }

    descarregarNativo();

    // Ignora parte vazia que só tinha `:::deck` / `:::header` sem conteúdo de slide
    if (!slideMeta.temDiretivaSlide && blocosSlide.length === 0) {
      continue;
    }

    // Valida referências de IDs na grade explícita
    if (slideMeta.grid) {
      const idsDeclarados = new Set(blocosSlide.map((b) => b.idExplicito).filter((id): id is string => Boolean(id)));
      if (idsDeclarados.size > 0 || blocosSlide.length === 0) {
        const vistosErro = new Set<string>();
        for (const linhaArea of slideMeta.grid.areas) {
          for (const nomeArea of linhaArea) {
            if (nomeArea !== VAZIO && !idsDeclarados.has(nomeArea) && !vistosErro.has(nomeArea)) {
              vistosErro.add(nomeArea);
              erro(`Grade em :::slide referencia bloco inexistente "${nomeArea}".`, parte.linhaInicial);
            }
          }
        }
      }
    }

    const linhaInicioSlide = blocosSlide.length
      ? Math.min(parte.linhaInicial, blocosSlide[0]!.linhaInicio)
      : parte.linhaInicial;
    const linhaFimSlide = blocosSlide.length
      ? Math.max(parte.linhaInicial + linhasParte.length - 1, blocosSlide[blocosSlide.length - 1]!.linhaFim)
      : parte.linhaInicial + Math.max(0, linhasParte.length - 1);

    slides.push({
      ...slideMeta,
      temDiretivaSlide: Boolean(slideMeta.temDiretivaSlide),
      blocos: blocosSlide,
      linhaInicio: linhaInicioSlide,
      linhaFim: linhaFimSlide,
    });
  }

  // Documento vazio (ou apenas cabeçalho): representa um único slide em branco pronto para receber conteúdo.
  if (slides.length === 0 && diagnosticos.length === 0) {
    slides.push({
      temDiretivaSlide: false,
      blocos: [],
      linhaInicio: 1,
      linhaFim: 1,
    });
  }

  return {
    ok: !diagnosticos.some((d) => d.nivel === 'erro'),
    cabecalho,
    slides,
    diagnosticos,
  };
}
