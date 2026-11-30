import type { CapturarMidia } from './enunciado';
import {
  LIMITE_LADO_FOTO_ALUNO,
  LIMITE_PIXELS_FOTO_ALUNO,
  QUALIDADE_WEBP_FOTO_ALUNO,
  temAssinaturaDeImagemValida,
  validarImagemRespostaAberta,
} from './formatacao';

/** Maior lado da imagem embutida e as reduções tentadas, da maior para a menor. */
const LADO_MAXIMO = 1600;
const ESCALAS = [1, 0.75, 0.55, 0.4, 0.28];
/** Faixa de qualidade da busca com perda; abaixo do piso a imagem fica ruim demais para valer a pena. */
const QUALIDADE_PISO = 0.35;
const QUALIDADE_TETO = 0.92;
const PASSOS_DA_BUSCA = 5;

type Origem = { fonte: CanvasImageSource; largura: number; altura: number };

function lerComoDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(String(leitor.result));
    leitor.onerror = () => rejeitar(leitor.error);
    leitor.readAsDataURL(blob);
  });
}

const paraBlob = (quadro: HTMLCanvasElement, tipo: string, qualidade?: number) =>
  new Promise<Blob | null>((resolver) => quadro.toBlob(resolver, tipo, qualidade));

/** Codifica e devolve a URL `data:` só se o navegador realmente produziu o formato pedido (o Safari cai para PNG no WebP). */
async function codificar(quadro: HTMLCanvasElement, tipo: string, qualidade?: number): Promise<string | null> {
  const blob = await paraBlob(quadro, tipo, qualidade);
  return blob && blob.type === tipo ? lerComoDataUrl(blob) : null;
}

function desenhar(origem: Origem, escala: number): HTMLCanvasElement | null {
  const fator = Math.min(1, LADO_MAXIMO / Math.max(origem.largura, origem.altura)) * escala;
  const quadro = document.createElement('canvas');
  quadro.width = Math.max(1, Math.round(origem.largura * fator));
  quadro.height = Math.max(1, Math.round(origem.altura * fator));
  const contexto = quadro.getContext('2d');
  if (!contexto) return null;
  // Fundo branco: o aluno pode estar no tema escuro e traço preto sobre transparência sumiria.
  contexto.fillStyle = '#fff';
  contexto.fillRect(0, 0, quadro.width, quadro.height);
  contexto.drawImage(origem.fonte, 0, 0, quadro.width, quadro.height);
  return quadro;
}

/**
 * A maior e melhor imagem que cabe em `orcamento` caracteres. Em cada tamanho tenta primeiro WebP SEM perda (qualidade 1: perfeito para
 * gráficos e traços, e menor que o JPEG nesses casos); se não couber, busca a maior qualidade com perda que caiba; só então reduz o
 * tamanho. Sem WebP no navegador, usa JPEG pela mesma busca.
 */
export async function melhorImagemQueCabe(origem: Origem, orcamento: number): Promise<string | null> {
  for (const escala of ESCALAS) {
    const quadro = desenhar(origem, escala);
    if (!quadro) return null;
    const semPerda = await codificar(quadro, 'image/webp', 1);
    const tipo = semPerda ? 'image/webp' : 'image/jpeg';
    if (semPerda && semPerda.length <= orcamento) return semPerda;
    let melhor: string | null;
    let piso = QUALIDADE_PISO;
    let teto = QUALIDADE_TETO;
    const base = await codificar(quadro, tipo, piso);
    if (!base || base.length > orcamento) continue; // nem na pior qualidade coube: reduz o tamanho
    melhor = base;
    for (let passo = 0; passo < PASSOS_DA_BUSCA; passo += 1) {
      const meio = (piso + teto) / 2;
      const tentativa = await codificar(quadro, tipo, meio);
      if (tentativa && tentativa.length <= orcamento) {
        melhor = tentativa;
        piso = meio;
      } else teto = meio;
    }
    return melhor;
  }
  return null;
}

function carregarImagem(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolver) => {
    const imagem = new Image();
    imagem.onload = () => resolver(imagem);
    imagem.onerror = () => resolver(null);
    imagem.src = url;
  });
}

/**
 * Pega a mídia do bloco `figura` do que já está desenhado no slide: a imagem ou o SVG do TikZ/Mermaid. O aluno não alcança o servidor do
 * editor, então a mídia viaja dentro do próprio enunciado, reduzida até caber no orçamento. SVG que já cabe segue como está (vetorial);
 * o que não cabe é rasterizado. Sem o bloco na tela, devolve `null` (vira só legenda).
 */
export const capturarMidiaDoDom: CapturarMidia = async (bloco, orcamento) => {
  if (typeof document === 'undefined') return null;
  // Onde o bloco está desenhado agora: apresentação aberta, depois o palco; as miniaturas não servem (imagens pequenas e preguiçosas).
  const seletor = `[data-block="${CSS.escape(bloco.id)}"]:not([hidden])`;
  const raiz =
    ['#presentation-dialog[open]', '#main-preview']
      .map((escopo) => document.querySelector<HTMLElement>(`${escopo} ${seletor}`))
      .find(Boolean) ?? null;
  if (!raiz) return null;

  const imagem = raiz.querySelector('img');
  if (imagem instanceof HTMLImageElement) {
    if (!imagem.complete) await imagem.decode().catch(() => undefined);
    if (!imagem.naturalWidth) return null;
    return melhorImagemQueCabe(
      { fonte: imagem, largura: imagem.naturalWidth, altura: imagem.naturalHeight },
      orcamento,
    );
  }

  const svg = raiz.querySelector('svg');
  if (svg) {
    const copia = svg.cloneNode(true) as SVGElement;
    for (const perigoso of copia.querySelectorAll('script, foreignObject, iframe, object, embed, a')) perigoso.remove();
    for (const no of [copia, ...copia.querySelectorAll('*')]) {
      for (const attr of [...no.attributes]) {
        if (
          /^on/i.test(attr.name) ||
          ((attr.name === 'href' || attr.name === 'xlink:href') &&
            /^\s*(?:javascript|data|vbscript):/i.test(attr.value))
        ) {
          no.removeAttribute(attr.name);
        }
      }
    }
    if (!copia.getAttribute('xmlns')) copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const caixa = svg.getBoundingClientRect();
    if (caixa.width && caixa.height) {
      copia.setAttribute('width', String(Math.round(caixa.width)));
      copia.setAttribute('height', String(Math.round(caixa.height)));
    }
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copia)).replace(/'/g, '%27')}`;
    if (url.length <= orcamento) return url;
    const desenhado = await carregarImagem(url);
    if (!desenhado?.naturalWidth) return null;
    return melhorImagemQueCabe(
      { fonte: desenhado, largura: desenhado.naturalWidth, altura: desenhado.naturalHeight },
      orcamento,
    );
  }
  return null;
};

/**
 * Valida a assinatura binária (magic bytes), protege contra decompression bombs (limite de 25 MP),
 * redimensiona para até 1600px e recodifica a foto do aluno para WebP via `<canvas>`.
 * Além de economizar largura de banda no backend, a recodificação descarta metadados EXIF (GPS) e payloads ocultos.
 */
export async function compactarFotoAlunoParaWebp(arquivo: File): Promise<File> {
  const erroBasico = validarImagemRespostaAberta(arquivo);
  if (erroBasico) throw new Error(erroBasico);

  const cabecalho = new Uint8Array(await arquivo.slice(0, 12).arrayBuffer());
  if (!temAssinaturaDeImagemValida(cabecalho)) {
    throw new Error('O arquivo selecionado não possui assinatura de imagem válida.');
  }

  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return arquivo;
  }

  const urlTemporaria = URL.createObjectURL(arquivo);
  try {
    const img = await carregarImagem(urlTemporaria);
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      throw new Error('Não foi possível decodificar a imagem selecionada.');
    }
    if (img.naturalWidth * img.naturalHeight > LIMITE_PIXELS_FOTO_ALUNO) {
      throw new Error('A resolução da imagem excede o limite de segurança (25 MP).');
    }

    const fator = Math.min(1, LIMITE_LADO_FOTO_ALUNO / Math.max(img.naturalWidth, img.naturalHeight));
    const quadro = document.createElement('canvas');
    quadro.width = Math.max(1, Math.round(img.naturalWidth * fator));
    quadro.height = Math.max(1, Math.round(img.naturalHeight * fator));
    const contexto = quadro.getContext('2d');
    if (!contexto) return arquivo;

    contexto.drawImage(img, 0, 0, quadro.width, quadro.height);
    const blobWebp = await paraBlob(quadro, 'image/webp', QUALIDADE_WEBP_FOTO_ALUNO);
    const blobFinal =
      blobWebp && blobWebp.type === 'image/webp'
        ? blobWebp
        : await paraBlob(quadro, 'image/jpeg', QUALIDADE_WEBP_FOTO_ALUNO);

    if (!blobFinal || blobFinal.size <= 0) return arquivo;
    const baseNome = (arquivo.name || 'foto').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'foto';
    const extensao = blobFinal.type === 'image/webp' ? 'webp' : 'jpg';
    return new File([blobFinal], `${baseNome}.${extensao}`, {
      type: blobFinal.type,
      lastModified: Date.now(),
    });
  } finally {
    URL.revokeObjectURL(urlTemporaria);
  }
}
