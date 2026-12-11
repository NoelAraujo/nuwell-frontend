/**
 * PDF gerado no próprio navegador, sem servidor e sem a janela de impressão: cada página de
 * `#pdf-export-root` é desenhada como imagem (SVG com `foreignObject` → canvas → JPEG) e as imagens
 * viram um PDF de uma foto por página. O texto não fica selecionável; em troca o arquivo baixa
 * direto e sai igual em qualquer navegador que deixe ler o canvas (Safari não deixa: quem chama
 * cai na impressão).
 */
import { empacotarParaPdf } from './pdfDownload.ts';

/** Lado maior da imagem de cada página, em pixels: nítido para projetar e imprimir sem pesar demais. */
const LADO_MAIOR_PX = 2880;
const QUALIDADE_JPEG = 0.9;
const XHTML = 'http://www.w3.org/1999/xhtml';

export interface PaginaJpeg {
  jpeg: Uint8Array;
  /** Tamanho da imagem em pixels. */
  largura: number;
  altura: number;
}

export class PdfNoNavegadorIndisponivelError extends Error {
  constructor(message = 'O navegador não permite desenhar os slides como imagem') {
    super(message);
    this.name = 'PdfNoNavegadorIndisponivelError';
  }
}

/** Texto do PDF: ASCII vai direto; o resto em UTF-16BE com BOM, como a especificação pede. */
function textoPdf(texto: string): string {
  if (/^[\x20-\x7e]*$/.test(texto)) return `(${texto.replace(/[\\()]/g, '\\$&')})`;
  let hex = 'FEFF';
  for (let i = 0; i < texto.length; i++) hex += texto.charCodeAt(i).toString(16).padStart(4, '0');
  return `<${hex.toUpperCase()}>`;
}

/**
 * Monta um PDF com uma imagem JPEG ocupando cada página inteira. `larguraPt`/`alturaPt` é o tamanho
 * da folha em pontos (1 px CSS = 0,75 pt).
 */
export function montarPdfDeImagens(
  paginas: readonly PaginaJpeg[],
  folha: { larguraPt: number; alturaPt: number },
  titulo = '',
): Blob {
  const codificador = new TextEncoder();
  const partes: Uint8Array[] = [];
  const posicoes: number[] = [];
  let tamanho = 0;
  const escrever = (parte: string | Uint8Array) => {
    const bytes = typeof parte === 'string' ? codificador.encode(parte) : parte;
    partes.push(bytes);
    tamanho += bytes.length;
  };
  const objeto = (numero: number, corpo: string | (() => void)) => {
    posicoes[numero] = tamanho;
    escrever(`${numero} 0 obj\n`);
    if (typeof corpo === 'string') escrever(corpo);
    else corpo();
    escrever('\nendobj\n');
  };

  const w = +folha.larguraPt.toFixed(2);
  const h = +folha.alturaPt.toFixed(2);
  // 1 catálogo, 2 árvore de páginas, 3 informações; depois 3 objetos por página (página, conteúdo, imagem).
  const primeiro = (i: number) => 4 + i * 3;
  escrever('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  objeto(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objeto(
    2,
    `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${primeiro(i)} 0 R`).join(' ')}] >>`,
  );
  objeto(3, `<< /Title ${textoPdf(titulo)} /Producer (Nuwell) >>`);
  paginas.forEach((pagina, i) => {
    const n = primeiro(i);
    const desenho = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    objeto(
      n,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`,
    );
    objeto(n + 1, `<< /Length ${desenho.length} >>\nstream\n${desenho}\nendstream`);
    objeto(n + 2, () => {
      escrever(
        `<< /Type /XObject /Subtype /Image /Width ${pagina.largura} /Height ${pagina.altura} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pagina.jpeg.length} >>\nstream\n`,
      );
      escrever(pagina.jpeg);
      escrever('\nendstream');
    });
  });

  const total = primeiro(paginas.length);
  const inicioXref = tamanho;
  escrever(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) escrever(`${String(posicoes[i]).padStart(10, '0')} 00000 n \n`);
  escrever(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`);
  return new Blob(partes as BlobPart[], { type: 'application/pdf' });
}

/**
 * Variáveis e atributos que o documento do editor põe em `<html>`/`<body>`: dentro da imagem SVG não
 * há `<html>`, então vão para o involucro da página (tema, cor de destaque, fonte herdada).
 */
function heranca(involucro: HTMLElement) {
  for (const origem of [document.documentElement, document.body]) {
    for (const atributo of origem.attributes) {
      if (atributo.name.startsWith('data-')) involucro.setAttribute(atributo.name, atributo.value);
    }
  }
  const computado = getComputedStyle(document.body);
  const declaracoes: string[] = [];
  for (let i = 0; i < computado.length; i++) {
    const nome = computado.item(i);
    if (nome.startsWith('--')) declaracoes.push(`${nome}:${computado.getPropertyValue(nome)}`);
  }
  for (const nome of ['font-family', 'font-size', 'color', 'font-kerning', 'font-feature-settings']) {
    declaracoes.push(`${nome}:${computado.getPropertyValue(nome)}`);
  }
  // A altura de linha vem calculada em px; herdada assim, um bloco de fonte maior teria linhas
  // sobrepostas. Vai como proporção, como o `body` a declara.
  const linha = parseFloat(computado.lineHeight) / parseFloat(computado.fontSize);
  declaracoes.push(`line-height:${Number.isFinite(linha) ? +linha.toFixed(4) : 'normal'}`);
  return declaracoes.join(';');
}

function carregarImagem(endereco: string): Promise<HTMLImageElement> {
  return new Promise((ok, falha) => {
    const imagem = new Image();
    imagem.decoding = 'sync';
    imagem.onload = () => ok(imagem);
    imagem.onerror = () => falha(new PdfNoNavegadorIndisponivelError('O navegador não desenhou o slide'));
    imagem.src = endereco;
  });
}

function jpegDoCanvas(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((ok, falha) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob) return falha(new PdfNoNavegadorIndisponivelError());
          void blob.arrayBuffer().then((buffer) => ok(new Uint8Array(buffer)), falha);
        },
        'image/jpeg',
        QUALIDADE_JPEG,
      );
    } catch {
      // Canvas "contaminado": o navegador não deixa ler o que desenhou a partir do SVG.
      falha(new PdfNoNavegadorIndisponivelError());
    }
  });
}

export interface OpcoesPdfNoNavegador {
  /** Tamanho de cada página em px CSS. */
  largura: number;
  altura: number;
  titulo: string;
  aoProgredir?: (feitas: number, total: number) => void;
}

/** Desenha as páginas de `raiz` (`.pdf-export-page`) e devolve o PDF. */
export async function gerarPdfNoNavegador(raiz: HTMLElement, opcoes: OpcoesPdfNoNavegador): Promise<Blob> {
  const { largura, altura } = opcoes;
  const { css, copia } = await empacotarParaPdf(raiz, { impressaoComoTela: true });
  const paginas = Array.from(copia.children).filter((filho): filho is HTMLElement => filho instanceof HTMLElement);
  const total = paginas.length;
  opcoes.aoProgredir?.(0, total);

  // O involucro faz o papel de `#pdf-export-root` na impressão: mesmo id (as regras de papel valem)
  // e as mesmas variáveis em linha (`--pdf-page-width`, `--deck-content-scale`…).
  const involucro = document.createElementNS(XHTML, 'div') as HTMLElement;
  involucro.id = 'pdf-export-root';
  involucro.setAttribute('style', `${heranca(involucro)};${raiz.getAttribute('style') ?? ''};margin:0;padding:0`);
  const estilo = document.createElementNS(XHTML, 'style');
  estilo.textContent = css.join('\n');
  involucro.append(estilo);

  const escala = Math.min(2, Math.max(1, LADO_MAIOR_PX / Math.max(largura, altura)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(largura * escala);
  canvas.height = Math.round(altura * escala);
  const contexto = canvas.getContext('2d');
  if (!contexto) throw new PdfNoNavegadorIndisponivelError();
  const serializador = new XMLSerializer();
  const saida: PaginaJpeg[] = [];

  for (const [indice, pagina] of paginas.entries()) {
    involucro.append(pagina);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${largura} ${altura}">` +
      `<foreignObject x="0" y="0" width="${largura}" height="${altura}">${serializador.serializeToString(involucro)}</foreignObject></svg>`;
    pagina.remove();
    const imagem = await carregarImagem(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    contexto.fillStyle = '#ffffff';
    contexto.fillRect(0, 0, canvas.width, canvas.height);
    contexto.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    saida.push({ jpeg: await jpegDoCanvas(canvas), largura: canvas.width, altura: canvas.height });
    opcoes.aoProgredir?.(indice + 1, total);
    // Devolve a vez à página entre um slide e outro (o contador anda e a aba não congela).
    await new Promise((ok) => setTimeout(ok, 0));
  }

  return montarPdfDeImagens(saida, { larguraPt: largura * 0.75, alturaPt: altura * 0.75 }, opcoes.titulo);
}
