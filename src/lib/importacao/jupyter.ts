// Importador de Jupyter Notebook (`.ipynb`) → Deck Nuwell (`deck.ndjson` v3).
//
// Células Markdown reaproveitam `converterMarkdown`; células de código viram
// blocos `codigo` (com execução habilitada); outputs de imagem (PNG/JPEG/SVG)
// são extraídos como binários para `projetos/<nome>/imagens/`.

import type { Block, Slide } from '../types.ts';
import type { DiagnosticoImportacao } from './pacote.ts';
import { converterMarkdown } from './markdown.ts';
import {
  base64ParaBytes,
  criarBlocoFigura,
  extensaoDoMimeImagem,
  extrairPrimeiroTitulo,
  montarResultadoImportacao,
  montarSlideEmColuna,
  resultadoErroImportacao,
  tituloDoArquivo,
  type ResultadoImportacao,
} from './comum.ts';

interface NotebookOutput {
  output_type?: string;
  text?: string | string[];
  data?: Record<string, string | string[]>;
}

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
    language_info?: { name?: string };
  };
}

interface EstadoImagensNotebook {
  contador: number;
  assetsExtraidos: Record<string, Uint8Array>;
}

const MIMES_SAIDA_IMAGEM = ['image/png', 'image/jpeg', 'image/svg+xml'] as const;
const LIMITE_SAIDA_TEXTO = 1500;

function unirLinhas(valor: string | string[] | undefined): string {
  if (!valor) return '';
  return Array.isArray(valor) ? valor.join('') : String(valor);
}

function normalizarLinguagemKernel(nb: NotebookJson): string {
  const bruta = (
    nb.metadata?.kernelspec?.language ??
    nb.metadata?.language_info?.name ??
    nb.metadata?.kernelspec?.name ??
    'python'
  ).toLowerCase();
  if (bruta.includes('python')) return 'python';
  if (bruta.includes('javascript') || bruta === 'js' || bruta === 'node') return 'javascript';
  if (bruta.includes('typescript') || bruta === 'ts') return 'typescript';
  if (bruta === 'r' || bruta.includes('ir')) return 'r';
  if (bruta.includes('cpp') || bruta.includes('c++')) return 'cpp';
  if (bruta === 'c') return 'c';
  if (bruta.includes('julia')) return 'julia';
  return bruta.replace(/[^a-z0-9+#-]/g, '') || 'python';
}

function extrairImagemOutput(data: Record<string, string | string[]>, estado: EstadoImagensNotebook): Block | null {
  for (const mime of MIMES_SAIDA_IMAGEM) {
    const bruto = data[mime];
    if (!bruto) continue;
    const ext = extensaoDoMimeImagem(mime);
    if (!ext) continue;
    const raw = unirLinhas(bruto);
    let bytes: Uint8Array;
    try {
      bytes = mime === 'image/svg+xml' ? new TextEncoder().encode(raw) : base64ParaBytes(raw);
    } catch {
      continue;
    }
    if (!bytes.byteLength) continue;
    estado.contador += 1;
    const caminho = `ipynb-output-${estado.contador}.${ext}`;
    estado.assetsExtraidos[caminho] = bytes;
    return criarBlocoFigura({
      imagem: caminho,
      alt: `Saída gráfica ${estado.contador}`,
    });
  }
  return null;
}

function processarOutputsCelula(outputs: NotebookOutput[] | undefined, estadoImagens: EstadoImagensNotebook): Block[] {
  const blocos: Block[] = [];
  for (const out of outputs ?? []) {
    if (out.data) {
      const imagem = extrairImagemOutput(out.data, estadoImagens);
      if (imagem) {
        blocos.push(imagem);
        continue;
      }
      if (out.data['text/plain']) {
        const plain = unirLinhas(out.data['text/plain']).trim();
        if (plain && !plain.startsWith('<') && plain.length <= LIMITE_SAIDA_TEXTO) {
          blocos.push({ id: '', type: 'codigo', data: { codigo: plain, linguagem: 'text' } });
        }
      }
    } else if (out.output_type === 'stream' && out.text) {
      const stream = unirLinhas(out.text).trim();
      if (stream && stream.length <= LIMITE_SAIDA_TEXTO) {
        blocos.push({ id: '', type: 'codigo', data: { codigo: stream, linguagem: 'text' } });
      }
    }
  }
  return blocos;
}

export function converterJupyter(conteudo: string, opcoes: { filename?: string } = {}): ResultadoImportacao {
  const filename = opcoes.filename ?? 'notebook.ipynb';
  const diagnosticos: DiagnosticoImportacao[] = [];

  let nb: NotebookJson;
  try {
    nb = JSON.parse(conteudo) as NotebookJson;
  } catch {
    return resultadoErroImportacao(filename, 'O arquivo .ipynb não contém um JSON válido.');
  }

  const cells = Array.isArray(nb.cells) ? nb.cells : [];
  if (!cells.length) {
    return resultadoErroImportacao(filename, 'O notebook não possui células.');
  }

  const linguagem = normalizarLinguagemKernel(nb);
  const slides: Slide[] = [];
  let blocosAtuais: Block[] = [];
  let notasAtuais: string[] = [];
  const estadoImagens: EstadoImagensNotebook = { contador: 0, assetsExtraidos: {} };

  function fecharSlide() {
    if (!blocosAtuais.length) return;
    const blocosComIds = blocosAtuais.map((b, idx) => ({ ...b, id: `b${idx + 1}` })) as Block[];
    slides.push(
      montarSlideEmColuna({
        id: slides.length + 1,
        blocos: blocosComIds,
        notas: notasAtuais.join('\n\n'),
      }),
    );
    blocosAtuais = [];
    notasAtuais = [];
  }

  for (const cell of cells) {
    const slideType = cell.metadata?.slideshow?.slide_type;
    if (slideType === 'skip') continue;

    const texto = unirLinhas(cell.source).trim();
    if (slideType === 'notes') {
      if (texto) notasAtuais.push(texto);
      continue;
    }

    if (slideType === 'slide' || slideType === 'subslide') {
      fecharSlide();
    }

    if (cell.cell_type === 'markdown') {
      if (!texto) continue;
      if (/^#{1,2}\s+/.test(texto) && blocosAtuais.length > 0) {
        fecharSlide();
      }
      const mdRes = converterMarkdown(texto, { filename });
      for (const diag of mdRes.diagnosticos) {
        if (diag.nivel === 'aviso') diagnosticos.push(diag);
      }
      for (let i = 0; i < mdRes.deck.slides.length; i++) {
        if (i > 0) fecharSlide();
        blocosAtuais.push(...mdRes.deck.slides[i]!.blocks);
      }
      continue;
    }

    if (cell.cell_type === 'code') {
      if (!texto && !cell.outputs?.length) continue;
      if (blocosAtuais.some((b) => b.type === 'codigo') && !slideType) {
        fecharSlide();
      }
      if (texto) {
        blocosAtuais.push({
          id: '',
          type: 'codigo',
          data: { codigo: texto, linguagem, executar: true },
        });
      }
      blocosAtuais.push(...processarOutputsCelula(cell.outputs, estadoImagens));
    }
  }

  fecharSlide();

  const titulo = nb.metadata?.title?.trim() || extrairPrimeiroTitulo(slides) || tituloDoArquivo(filename);
  return montarResultadoImportacao({
    titulo,
    slides,
    diagnosticos,
    assetsExtraidos: estadoImagens.assetsExtraidos,
  });
}
