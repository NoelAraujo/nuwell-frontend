import { LIMITES_ARTIGO, type LinhaArtigo } from '../../blocos/artigo/modelo';
import { linhasDoTexto, type ItemTextoPdf } from '../../blocos/artigo/texto';
import * as pdfjsDist from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsDist.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_DESTAQUES_ESTUDIO = 3;

interface PdfJsViewport {
  width: number;
  height: number;
  transform: number[];
}

interface PdfJsPage {
  getTextContent(): Promise<{ items: ItemTextoPdf[] }>;
  getViewport(params: { scale: number }): PdfJsViewport;
  render(params: { canvasContext: CanvasRenderingContext2D; viewport: PdfJsViewport }): { promise: Promise<void> };
}

interface PdfJsDocument {
  numPages: number;
  getPage(numero: number): Promise<PdfJsPage>;
  destroy?: () => Promise<void> | void;
}

interface PdfJsModule {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(src: { data: ArrayBuffer }): { promise: Promise<PdfJsDocument> };
}

async function carregarPdfJs(): Promise<PdfJsModule> {
  return pdfjsDist as unknown as PdfJsModule;
}

export function ehArquivoPdf(arquivo: File): boolean {
  return arquivo.type === 'application/pdf' || arquivo.name.toLowerCase().endsWith('.pdf');
}

export function novoIdArtigo(prefixo: string): string {
  const bruto =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 10);
  return `${prefixo}-${bruto}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
}

async function canvasParaBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (png && png.size > 0) return png;
  const webp = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.98));
  if (webp && webp.size > 0) return webp;
  throw new Error('Não foi possível codificar a página rasterizada.');
}

export interface PaginaRasterizada {
  blob: Blob;
  largura: number;
  altura: number;
  rotulo: string;
  linhas: LinhaArtigo[];
}

export async function rasterizarPdfParaBlobs(
  arquivo: File,
  opcoes: {
    maxPaginas?: number;
    larguraAlvo?: number;
    onProgresso?: (atual: number, total: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<PaginaRasterizada[]> {
  const pdfjs = await carregarPdfJs();
  opcoes.signal?.throwIfAborted();

  const dados = await arquivo.arrayBuffer();
  opcoes.signal?.throwIfAborted();

  const documento = await pdfjs.getDocument({ data: dados }).promise;
  const maxPaginas = Math.min(documento.numPages, opcoes.maxPaginas ?? LIMITES_ARTIGO.paginasMax);
  // 2480 px dá cerca de 300 dpi numa página A4; preserva texto pequeno e traços finos.
  const larguraAlvo = opcoes.larguraAlvo ?? 2480;
  const paginas: PaginaRasterizada[] = [];

  try {
    for (let numero = 1; numero <= maxPaginas; numero++) {
      opcoes.signal?.throwIfAborted();
      const pdfPagina = await documento.getPage(numero);
      const base = pdfPagina.getViewport({ scale: 1 });
      const escalaMax = Math.min(
        larguraAlvo / Math.max(1, base.width),
        LIMITES_ARTIGO.dimensaoMax / Math.max(1, base.width),
        LIMITES_ARTIGO.dimensaoMax / Math.max(1, base.height),
      );
      const viewport = pdfPagina.getViewport({ scale: Math.max(0.25, escalaMax) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Contexto 2D indisponível para rasterizar o PDF.');

      await pdfPagina.render({ canvasContext: ctx, viewport }).promise;
      const blob = await canvasParaBlob(canvas);
      // Sem texto legível a página continua valendo como imagem.
      const linhas = await pdfPagina
        .getTextContent()
        .then((texto) => linhasDoTexto(texto.items, base))
        .catch(() => []);
      paginas.push({
        linhas,
        blob,
        largura: canvas.width,
        altura: canvas.height,
        rotulo: `Página ${numero}`,
      });
      opcoes.onProgresso?.(numero, maxPaginas);
    }
  } finally {
    await documento.destroy?.();
  }

  return paginas;
}
