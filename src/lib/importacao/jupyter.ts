// Importador de Jupyter Notebook (`.ipynb`) → Deck Nuwell (`deck.ndjson` v3).
//
// Divisão de slides (portada do adapter canônico):
// - Cada célula Markdown fecha um slide próprio, exceto a última célula Markdown
//   imediatamente anterior a uma célula de código, que é aglutinada como
//   título/explicação daquele slide de código (`mergeTextWithCode`).
// - Cada célula de código fecha o seu próprio slide (com texto aglutinado,
//   bloco `codigo` executável e outputs na ordem original).
// - Metadados RISE (`metadata.slideshow.slide_type`: `skip`, `notes`, `slide`,
//   `subslide`, `fragment`, `-`) continuam sendo respeitados quando presentes.

import type { Block, Slide } from '../types.ts';
import type { DiagnosticoImportacao } from './pacote.ts';
import { converterMarkdown } from './markdown.ts';
import {
  extrairPrimeiroTitulo,
  montarResultadoImportacao,
  montarSlideEmColuna,
  resultadoErroImportacao,
  tituloDoArquivo,
  type ResultadoImportacao,
} from './comum.ts';
import {
  processarOutputsCelula,
  unirLinhasNotebook,
  type EstadoImagensNotebook,
  type NotebookOutput,
} from './jupyterOutputs.ts';

interface NotebookCell {
  cell_type?: string;
  source?: string | string[];
  outputs?: NotebookOutput[];
  metadata?: {
    slideshow?: { slide_type?: string };
  };
}

interface NotebookJson {
  cells?: NotebookCell[];
  metadata?: {
    title?: string;
    kernelspec?: { language?: string; name?: string };
    language_info?: { name?: string; pygments_lexer?: string; file_extension?: string };
  };
}

interface MarkdownPendente {
  texto: string;
  subslide: boolean;
  notas: string[];
}

function normalizarNomeLinguagem(valor: unknown): string {
  const bruto = String(valor ?? '')
    .trim()
    .toLowerCase();
  if (!bruto) return '';
  const limpo = bruto
    .replace(/^language-/, '')
    .replace(/^\./, '')
    .replace(/[^a-z0-9#+-]/g, '');
  if (!limpo) return '';
  if (limpo.includes('python') || limpo === 'py' || limpo.startsWith('ipython')) return 'python';
  if (limpo.includes('javascript') || limpo === 'js' || limpo.startsWith('node')) return 'javascript';
  if (limpo.includes('typescript') || limpo === 'ts') return 'typescript';
  if (limpo.includes('bash') || limpo === 'sh' || limpo.includes('shell')) return 'bash';
  if (limpo === 'r' || limpo.includes('ir')) return 'r';
  if (limpo.includes('cpp') || limpo.includes('c++')) return 'cpp';
  if (limpo === 'c') return 'c';
  if (limpo.includes('julia') || limpo === 'jl') return 'julia';
  return limpo;
}

function detectarLinguagemKernel(nb: NotebookJson): string {
  const candidatos = [
    nb.metadata?.language_info?.name,
    nb.metadata?.kernelspec?.language,
    nb.metadata?.kernelspec?.name,
    nb.metadata?.language_info?.pygments_lexer,
    nb.metadata?.language_info?.file_extension,
  ];
  for (const candidato of candidatos) {
    const normalizada = normalizarNomeLinguagem(candidato);
    if (normalizada) return normalizada;
  }
  return 'python';
}

function anexarNota(existente: string | undefined, nova: string): string {
  const atual = (existente ?? '').trim();
  return atual ? `${atual}\n\n${nova}` : nova;
}

export function converterJupyter(
  conteudo: string,
  opcoes: { filename?: string; mergeTextWithCode?: boolean } = {},
): ResultadoImportacao {
  const filename = opcoes.filename ?? 'notebook.ipynb';
  const mergeTextWithCode = opcoes.mergeTextWithCode !== false;
  const diagnosticos: DiagnosticoImportacao[] = [];

  let nb: NotebookJson;
  try {
    nb = JSON.parse(conteudo.replace(/^\uFEFF/, '')) as NotebookJson;
  } catch {
    return resultadoErroImportacao(filename, 'O arquivo .ipynb não contém um JSON válido.');
  }

  const cells = Array.isArray(nb.cells) ? nb.cells : [];
  if (!cells.length) {
    return resultadoErroImportacao(filename, 'O notebook não possui células.');
  }

  const linguagem = detectarLinguagemKernel(nb);
  const slides: Slide[] = [];
  const estadoImagens: EstadoImagensNotebook = { contador: 0, assetsExtraidos: {} };
  let markdownPendente: MarkdownPendente | null = null;

  function emitirSlide(blocos: Block[], opcoesSlide: { notas?: string; subslide?: boolean } = {}): void {
    if (!blocos.length) return;
    const blocosComIds = blocos.map((b, idx) => ({ ...b, id: `b${idx + 1}` })) as Block[];
    const slide = montarSlideEmColuna({
      id: slides.length + 1,
      blocos: blocosComIds,
      notas: opcoesSlide.notas,
    });
    if (opcoesSlide.subslide) slide.subslide = true;
    slides.push(slide);
  }

  function converterTextoMarkdown(texto: string): Slide[] {
    const mdRes = converterMarkdown(texto, { filename });
    for (const diag of mdRes.diagnosticos) {
      if (diag.nivel === 'aviso') diagnosticos.push(diag);
    }
    return mdRes.deck.slides;
  }

  function esvaziarMarkdownPendente(): void {
    if (!markdownPendente) return;
    const pendente = markdownPendente;
    markdownPendente = null;
    const mdSlides = converterTextoMarkdown(pendente.texto);
    const notasTexto = pendente.notas.join('\n\n');
    mdSlides.forEach((mdSlide, idx) => {
      emitirSlide(mdSlide.blocks, {
        notas: idx === mdSlides.length - 1 ? anexarNota(mdSlide.notes, notasTexto) : mdSlide.notes,
        subslide: Boolean(mdSlide.subslide || (idx === 0 && pendente.subslide)),
      });
    });
  }

  function anexarBlocosAoUltimoSlide(blocos: Block[], notasExtra = ''): void {
    const ultimo = slides[slides.length - 1];
    if (!ultimo) {
      emitirSlide(blocos, { notas: notasExtra });
      return;
    }
    const base = ultimo.blocks.length;
    const comIds = blocos.map((b, idx) => ({ ...b, id: `b${base + idx + 1}` })) as Block[];
    ultimo.blocks.push(...comIds);
    if (notasExtra) ultimo.notes = anexarNota(ultimo.notes, notasExtra);
  }

  for (const cell of cells) {
    const slideType = cell.metadata?.slideshow?.slide_type;
    if (slideType === 'skip') continue;

    const texto = unirLinhasNotebook(cell.source).replace(/\r\n/g, '\n').trim();
    if (slideType === 'notes') {
      if (!texto) continue;
      if (markdownPendente) {
        markdownPendente.notas.push(texto);
      } else if (slides.length > 0) {
        const ultimo = slides[slides.length - 1]!;
        ultimo.notes = anexarNota(ultimo.notes, texto);
      }
      continue;
    }

    const continuarSlide = slideType === 'fragment' || slideType === '-';

    if (cell.cell_type === 'markdown') {
      // Célula vazia não quebra a aglutinação (`texto`, vazia, `código` segue junto).
      if (!texto) continue;

      if (continuarSlide) {
        if (markdownPendente) {
          markdownPendente.texto = `${markdownPendente.texto}\n\n${texto}`;
        } else {
          const mdSlides = converterTextoMarkdown(texto);
          mdSlides.forEach((mdSlide, idx) => {
            if (idx === 0 && slides.length > 0) {
              anexarBlocosAoUltimoSlide(mdSlide.blocks, mdSlide.notes ?? '');
            } else {
              emitirSlide(mdSlide.blocks, { notas: mdSlide.notes, subslide: mdSlide.subslide });
            }
          });
        }
        continue;
      }

      esvaziarMarkdownPendente();
      if (!mergeTextWithCode) {
        const mdSlides = converterTextoMarkdown(texto);
        mdSlides.forEach((mdSlide, idx) => {
          emitirSlide(mdSlide.blocks, {
            notas: mdSlide.notes,
            subslide: Boolean(mdSlide.subslide || (idx === 0 && slideType === 'subslide')),
          });
        });
        continue;
      }

      markdownPendente = {
        texto,
        subslide: slideType === 'subslide',
        notas: [],
      };
      continue;
    }

    if (cell.cell_type === 'code') {
      const blocosCodigo: Block[] = [];
      if (texto) {
        blocosCodigo.push({
          id: '',
          type: 'codigo',
          data: { codigo: texto, linguagem, executar: true },
        });
      }
      blocosCodigo.push(...processarOutputsCelula(cell.outputs, estadoImagens));

      // Se o autor marcou explicitamente `slide`/`subslide` na célula de código,
      // ela inicia um slide novo e não absorve o markdown anterior.
      if (slideType === 'slide' || slideType === 'subslide') {
        esvaziarMarkdownPendente();
      }

      const pendente = mergeTextWithCode ? markdownPendente : null;
      markdownPendente = null;

      if (!blocosCodigo.length && !pendente) continue;

      if (continuarSlide && !pendente && slides.length > 0) {
        anexarBlocosAoUltimoSlide(blocosCodigo);
        continue;
      }

      if (pendente) {
        const mdSlides = converterTextoMarkdown(pendente.texto);
        const notasTexto = pendente.notas.join('\n\n');
        if (mdSlides.length === 0) {
          emitirSlide(blocosCodigo, {
            notas: notasTexto,
            subslide: pendente.subslide || slideType === 'subslide',
          });
        } else {
          mdSlides.forEach((mdSlide, idx) => {
            const ehUltimo = idx === mdSlides.length - 1;
            const blocos = ehUltimo ? [...mdSlide.blocks, ...blocosCodigo] : mdSlide.blocks;
            emitirSlide(blocos, {
              notas: ehUltimo ? anexarNota(mdSlide.notes, notasTexto) : mdSlide.notes,
              subslide: Boolean(mdSlide.subslide || (idx === 0 && pendente.subslide)),
            });
          });
        }
      } else {
        emitirSlide(blocosCodigo, { subslide: slideType === 'subslide' });
      }
    }
  }

  // Texto no fim do notebook, sem código depois, vira seu próprio slide.
  esvaziarMarkdownPendente();

  const titulo = nb.metadata?.title?.trim() || extrairPrimeiroTitulo(slides) || tituloDoArquivo(filename);
  return montarResultadoImportacao({
    titulo,
    slides,
    diagnosticos,
    assetsExtraidos: estadoImagens.assetsExtraidos,
  });
}
