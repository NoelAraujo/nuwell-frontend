import { limitar } from './geometria';
import type { DadosObjeto3d } from './modelo';
import type { RotuloProjetado } from './cena';

type Rotulo = DadosObjeto3d['rotulos'][number];

/** Lado maior do poster gerado, em pixels. */
const LADO_DO_POSTER = 1200;
const TAMANHO_MINIMO_DA_FONTE = 12;
const FONTE_BASE_EM_PX = 14;
const ESPACAMENTO_DE_LINHA = 1.3;
/** A caixa do rótulo ocupa no máximo 40% da largura (ou 24 corpos de fonte). */
const FRACAO_MAXIMA_DA_LARGURA = 0.4;
const CORPOS_MAXIMOS_POR_LINHA = 24;

/** Tamanho do poster para a proporção pedida (largura/altura): o lado maior fica em 1200 px. */
export function dimensoesDoPoster(proporcao: number): { largura: number; altura: number } {
  return proporcao >= 1
    ? { largura: LADO_DO_POSTER, altura: LADO_DO_POSTER / proporcao }
    : { largura: LADO_DO_POSTER * proporcao, altura: LADO_DO_POSTER };
}

function quebrarEmLinhas(ctx: CanvasRenderingContext2D, texto: string, larguraMaxima: number): string[] {
  const linhas: string[] = [];
  let linha = '';
  for (const palavra of texto.split(/\s+/)) {
    if (linha && ctx.measureText(`${linha} ${palavra}`).width > larguraMaxima) {
      linhas.push(linha);
      linha = palavra;
    } else linha += `${linha ? ' ' : ''}${palavra}`;
  }
  linhas.push(linha);
  return linhas;
}

/**
 * Cópia do quadro desenhado com os rótulos visíveis por cima (a linha até o ponto no modelo e a caixa com o texto),
 * com as cores e a fonte do bloco. O quadro original não é alterado.
 */
export function copiarComRotulos(
  origem: HTMLCanvasElement,
  host: HTMLElement,
  larguraDoBloco: number,
  rotulos: Rotulo[],
  projetados: RotuloProjetado[],
): HTMLCanvasElement {
  const copia = document.createElement('canvas');
  copia.width = origem.width;
  copia.height = origem.height;
  const ctx = copia.getContext('2d')!;
  ctx.drawImage(origem, 0, 0);

  const estilo = getComputedStyle(host);
  const tinta = estilo.getPropertyValue('--ink').trim() || '#20242a',
    papel = estilo.getPropertyValue('--panel').trim() || '#fff';
  const escalaDoTexto =
    (parseFloat(estilo.getPropertyValue('--deck-content-scale')) || 1) *
    (parseFloat(estilo.getPropertyValue('--deck-slide-content-scale')) || 1);
  const pxPorCss = copia.width / Math.max(1, larguraDoBloco);
  // O mesmo teto do rótulo vivo (`Rotulo3d.svelte`): max(10px, 8cqmin).
  const teto = Math.max(10 * pxPorCss, Math.min(copia.width, copia.height) * 0.08);
  const corpo = Math.max(TAMANHO_MINIMO_DA_FONTE, Math.min(teto, pxPorCss * FONTE_BASE_EM_PX * escalaDoTexto));
  ctx.font = `500 ${corpo}px ${estilo.fontFamily}`;
  ctx.textBaseline = 'top';

  for (const rotulo of rotulos) {
    const ponto = projetados.find((p) => p.id === rotulo.id);
    if (!ponto?.visivel) continue;
    const larguraMaxima = Math.min(copia.width * FRACAO_MAXIMA_DA_LARGURA, corpo * CORPOS_MAXIMOS_POR_LINHA);
    const linhas = quebrarEmLinhas(ctx, rotulo.texto, larguraMaxima);
    const larguraDaCaixa = Math.min(larguraMaxima, Math.max(...linhas.map((l) => ctx.measureText(l).width))) + corpo;
    const alturaDaCaixa = linhas.length * corpo * ESPACAMENTO_DE_LINHA + corpo;
    const x = limitar(rotulo.caixa.x * copia.width, 0, Math.max(0, copia.width - larguraDaCaixa));
    const y = limitar(rotulo.caixa.y * copia.height, 0, Math.max(0, copia.height - alturaDaCaixa));

    ctx.strokeStyle = tinta;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ponto.x * copia.width, ponto.y * copia.height);
    ctx.lineTo(x, y + alturaDaCaixa / 2);
    ctx.stroke();
    ctx.fillStyle = papel;
    ctx.fillRect(x, y, larguraDaCaixa, alturaDaCaixa);
    ctx.fillStyle = tinta;
    linhas.forEach((linha, i) =>
      ctx.fillText(linha, x + corpo / 2, y + corpo / 2 + i * corpo * ESPACAMENTO_DE_LINHA, larguraMaxima),
    );
  }
  return copia;
}
