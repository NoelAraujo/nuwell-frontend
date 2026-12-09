import type { Block } from '../../types.ts';
import {
  formatarNumeroCurto,
  interpolarPaleta,
  parseCssColor,
  pickAccessibleTextColor,
  resolverStopsPaleta,
  rgbParaCss,
} from './heatmap.ts';
import type { GraficoTabela, LinhaReferenciaGrafico } from './modelo.ts';

export interface SerieResolvida {
  coluna: number;
  nome: string;
  cor: string;
}

export interface ResultadoGraficoSvg {
  svg: string;
  series: SerieResolvida[];
  vazio: boolean;
  motivoVazio?: string;
}

/** Opções do bloco mais o idioma de quem está vendo, que decide o formato dos números. */
type GraficoDesenhado = GraficoTabela & { locale: string };

interface RegistroPlot {
  origIdx: number;
  rotulo: string;
  xNum: number;
  xFallback: number;
  valores: number[];
  destacada: boolean;
}

const CORES_PADRAO = ['#2563eb', '#0f766e', '#ea580c', '#7c3aed', '#db2777', '#0891b2'];

function esc(valor: unknown): string {
  return String(valor ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

function truncarRotulo(texto: string, max: number): string {
  return texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;
}

function quebrarLinhasRotulo(texto: string, maxPorLinha = 22): string[] {
  const bruto = texto.replace(/\\n/g, '\n');
  const partes = bruto.includes('\n') ? bruto.split('\n') : bruto.includes(' | ') ? bruto.split(' | ') : [bruto];
  return partes
    .map((p) => truncarRotulo(p.trim(), maxPorLinha))
    .filter(Boolean)
    .slice(0, 3);
}

function formatarValorGrafico(valor: number, grafico: GraficoDesenhado, paraEixo = false): string {
  const sufixo = grafico.sufixoValor ?? '';
  if (!paraEixo && grafico.casasDecimais !== undefined) {
    return `${valor.toLocaleString(grafico.locale, {
      minimumFractionDigits: grafico.casasDecimais,
      maximumFractionDigits: grafico.casasDecimais,
    })}${sufixo}`;
  }
  if (paraEixo && Number.isInteger(Math.round(valor * 1e6) / 1e6)) {
    return `${Math.round(valor).toLocaleString(grafico.locale)}${sufixo}`;
  }
  return `${formatarNumeroCurto(valor, grafico.locale)}${sufixo}`;
}

function dashDaLinhaReferencia(estilo: LinhaReferenciaGrafico['estilo']): string {
  if (estilo === 'tracejada') return ' stroke-dasharray="5 4"';
  if (estilo === 'pontilhada') return ' stroke-dasharray="2 3"';
  return '';
}

function renderLinhasReferenciaHorizontal(
  refs: readonly LinhaReferenciaGrafico[],
  left: number,
  right: number,
  bottom: number,
  mapY: (v: number) => number,
): string {
  if (!refs.length) return '';

  const linhasSvg = refs
    .map((ref) => {
      const y = mapY(ref.valor);
      const cor = esc(ref.cor || '#64748b');
      const espessura = ref.espessura ?? 1.8;
      const dash = dashDaLinhaReferencia(ref.estilo);
      return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${right}" y2="${y.toFixed(1)}" stroke="${cor}" stroke-width="${espessura}"${dash}/>`;
    })
    .join('');

  // Posiciona os rótulos na margem direita resolvendo colisões verticais (ex.: 83,98% e 82,8%).
  const lineH = 14.5;
  const itens = refs
    .map((ref, idx) => {
      const linhasTexto = quebrarLinhasRotulo(ref.rotulo, 32);
      const altura = Math.max(lineH, linhasTexto.length * lineH);
      return {
        idx,
        ref,
        linhasTexto,
        altura,
        yAlvo: mapY(ref.valor),
        yTopo: mapY(ref.valor) - altura / 2,
      };
    })
    .filter((item) => item.linhasTexto.length > 0)
    .sort((a, b) => a.yAlvo - b.yAlvo);

  const folga = 4;
  // Passada para baixo: garante distância mínima entre rótulos consecutivos.
  for (let i = 1; i < itens.length; i += 1) {
    const prev = itens[i - 1]!;
    const cur = itens[i]!;
    const minTopo = prev.yTopo + prev.altura + folga;
    if (cur.yTopo < minTopo) cur.yTopo = minTopo;
  }
  // Se passou da base, empurra de volta para cima respeitando a folga.
  if (itens.length > 0) {
    const ultimo = itens[itens.length - 1]!;
    const excesso = ultimo.yTopo + ultimo.altura - (bottom + 6);
    if (excesso > 0) {
      ultimo.yTopo -= excesso;
      for (let i = itens.length - 2; i >= 0; i -= 1) {
        const cur = itens[i]!;
        const next = itens[i + 1]!;
        const maxTopo = next.yTopo - folga - cur.altura;
        if (cur.yTopo > maxTopo) cur.yTopo = maxTopo;
      }
    }
    const primeiro = itens[0]!;
    if (primeiro.yTopo < 4) {
      primeiro.yTopo = 4;
      for (let i = 1; i < itens.length; i += 1) {
        const prev = itens[i - 1]!;
        const cur = itens[i]!;
        const minTopo = prev.yTopo + prev.altura + folga;
        if (cur.yTopo < minTopo) cur.yTopo = minTopo;
      }
    }
  }

  const xTexto = right + 10;
  const rotulosSvg = itens
    .map((item) => {
      const peso = item.ref.negrito ? '700' : '500';
      const corTexto = item.ref.negrito ? '#0f172a' : '#334155';
      const tspans = item.linhasTexto
        .map(
          (linha, lIdx) =>
            `<tspan x="${xTexto.toFixed(1)}" dy="${lIdx === 0 ? '0' : String(lineH)}">${esc(linha)}</tspan>`,
        )
        .join('');
      const yBase = item.yTopo + 11.5;
      return `<text x="${xTexto.toFixed(1)}" y="${yBase.toFixed(1)}" text-anchor="start" fill="${corTexto}" style="fill:${corTexto}" font-weight="${peso}" font-size="12">${tspans}</text>`;
    })
    .join('');

  return `${linhasSvg}${rotulosSvg}`;
}

function minMaxIterativo(valores: number[], incluirZero: boolean): { min: number; max: number } {
  let min = incluirZero ? 0 : Infinity;
  let max = incluirZero ? 0 : -Infinity;
  for (const v of valores) {
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
  return { min, max };
}

/**
 * Limites do eixo de valores: o que o usuário fixou vale, desde que sobre um intervalo.
 * Mínimo >= máximo (ou mínimo acima de todos os dados) volta ao automático.
 */
function limitesDoEixo(valores: number[], grafico: GraficoTabela): { min: number; max: number } {
  const auto = minMaxIterativo(valores, true);
  const min = grafico.eixoYMin ?? auto.min;
  const max = grafico.eixoYMax ?? auto.max;
  return min < max ? { min, max } : auto;
}

function limitar(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Corta a polilinha no intervalo do eixo: cada trecho devolvido está inteiro dentro dele. */
function recortarPolilinha(
  pontos: ReadonlyArray<{ x: number; v: number }>,
  min: number,
  max: number,
): { x: number; v: number }[][] {
  if (pontos.length < 2) return [];
  const trechos: { x: number; v: number }[][] = [];
  let atual: { x: number; v: number }[] = [];
  for (let i = 1; i < pontos.length; i += 1) {
    const a = pontos[i - 1]!;
    const b = pontos[i]!;
    const dv = b.v - a.v;
    let t0 = 0;
    let t1 = 1;
    if (dv === 0) {
      if (a.v < min || a.v > max) t1 = -1;
    } else {
      const ta = (min - a.v) / dv;
      const tb = (max - a.v) / dv;
      t0 = Math.max(0, Math.min(ta, tb));
      t1 = Math.min(1, Math.max(ta, tb));
    }
    if (t0 > t1) {
      if (atual.length) trechos.push(atual);
      atual = [];
      continue;
    }
    const em = (t: number) => ({ x: a.x + (b.x - a.x) * t, v: a.v + dv * t });
    if (t0 > 0 && atual.length) {
      trechos.push(atual);
      atual = [];
    }
    if (!atual.length) atual.push(em(t0));
    atual.push(em(t1));
    if (t1 < 1) {
      trechos.push(atual);
      atual = [];
    }
  }
  if (atual.length) trechos.push(atual);
  return trechos;
}

/** Rótulos das linhas verticais ficam acima do plot, em tantas faixas quantas as colisões pedirem. */
function distribuirRotulosVerticais(
  refs: readonly LinhaReferenciaGrafico[],
  mapX: (v: number) => number,
  largura: number,
): { ref: LinhaReferenciaGrafico; texto: string; x: number; faixa: number }[] {
  const fimDaFaixa: number[] = [];
  return refs
    .map((ref) => ({ ref, texto: quebrarLinhasRotulo(ref.rotulo, 32).join(' ') }))
    .filter((item) => item.texto)
    .sort((a, b) => mapX(a.ref.valor) - mapX(b.ref.valor))
    .map((item) => {
      const meia = (item.texto.length * 6.4) / 2;
      const x = limitar(mapX(item.ref.valor), meia + 2, largura - meia - 2);
      let faixa = fimDaFaixa.findIndex((fim) => fim + 6 <= x - meia);
      if (faixa < 0) faixa = fimDaFaixa.length;
      fimDaFaixa[faixa] = x + meia;
      return { ...item, x, faixa };
    });
}

/** Amostra `quantidade` cores seguras em `rgb(r, g, b)` para uso direto em atributos SVG. */
function amostrarCores(paletaKey: string | undefined, corUnica: string | undefined, quantidade: number): string[] {
  if (quantidade <= 0) return [];
  const corSegura = corUnica ? parseCssColor(corUnica) : null;
  if (quantidade === 1 && corSegura && !paletaKey) return [rgbParaCss(corSegura)];

  if (!paletaKey) {
    return Array.from({ length: quantidade }, (_, i) =>
      i === 0 && corSegura ? rgbParaCss(corSegura) : CORES_PADRAO[i % CORES_PADRAO.length]!,
    );
  }

  const stops = resolverStopsPaleta(paletaKey, corSegura ? rgbParaCss(corSegura) : undefined);
  return Array.from({ length: quantidade }, (_, i) => {
    const t = quantidade === 1 ? 0 : i / (quantidade - 1);
    return rgbParaCss(interpolarPaleta(stops, t));
  });
}

/** Resolve quais colunas numéricas serão plotadas como séries (sem duplicatas). */
export function resolverSeriesGrafico(
  cabecalhos: string[],
  grafico: GraficoTabela,
  colunasNumericas: number[],
): SerieResolvida[] {
  if (!cabecalhos.length) return [];
  const colunaX = grafico.colunaX ?? 0;
  const selecionadas = grafico.series?.length
    ? grafico.series
    : grafico.serie !== undefined
      ? [grafico.serie]
      : colunasNumericas.filter((c) => c !== colunaX).slice(0, 1);

  const validas = [...new Set(selecionadas.filter((c) => c >= 0 && c < cabecalhos.length))];
  const finais = validas.length ? validas : cabecalhos.length > 1 ? [1] : [0];

  const cores = amostrarCores(grafico.paleta, grafico.cor, finais.length);
  return finais.map((col, idx) => ({
    coluna: col,
    nome: cabecalhos[col]?.trim() || `Coluna ${col + 1}`,
    cor: cores[idx] ?? CORES_PADRAO[idx % CORES_PADRAO.length]!,
  }));
}

function envolverSvg(conteudo: string, tituloAria: string, w = 560, h = 300): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" class="tbl-chart-svg" style="width:100%;height:auto;max-width:100%;display:block;flex:none" role="img" aria-label="${tituloAria}" font-family="system-ui, -apple-system, sans-serif" font-size="13"><title>${tituloAria}</title>${conteudo}</svg>`;
}

function estadoVazio(msg: string, tituloAria: string, series: SerieResolvida[]): ResultadoGraficoSvg {
  return {
    svg: envolverSvg(`<text x="280" y="150" text-anchor="middle" fill="#64748b">${esc(msg)}</text>`, tituloAria),
    series,
    vazio: true,
    motivoVazio: msg,
  };
}

function renderPizza(
  registros: RegistroPlot[],
  grafico: GraficoDesenhado,
  tituloAria: string,
  series: SerieResolvida[],
): ResultadoGraficoSvg {
  const fatiasRaw = registros
    .map((r) => ({ rotulo: r.rotulo, valor: r.valores[0] ?? NaN, destacada: r.destacada }))
    .filter((f) => Number.isFinite(f.valor));
  if (fatiasRaw.some((f) => f.valor < 0) || fatiasRaw.every((f) => f.valor === 0)) {
    return estadoVazio('Gráfico de pizza exige valores positivos.', tituloAria, series);
  }
  const total = fatiasRaw.reduce((acc, f) => acc + f.valor, 0);
  const coresPizza = amostrarCores(grafico.paleta, grafico.cor, fatiasRaw.length);
  const comLegenda = grafico.legenda !== false;
  const w = comLegenda ? 520 : 320;
  const h = 290;
  const cx = comLegenda ? 155 : 160;
  const cy = 145;
  const raio = 122;
  let angulo = -Math.PI / 2;

  const temDestaques = fatiasRaw.some((f) => f.destacada);
  const fatiasSvg = fatiasRaw
    .map((item, idx) => {
      const corFatia = esc(coresPizza[idx] ?? CORES_PADRAO[idx % CORES_PADRAO.length]!);
      const rgbFatia = parseCssColor(corFatia);
      const corTextoFatia = rgbFatia ? pickAccessibleTextColor(rgbFatia) : '#ffffff';
      const opacidade = temDestaques && !item.destacada ? 0.32 : 1;
      const frac = item.valor / total;
      const proximo = angulo + frac * Math.PI * 2;
      const meioAng = (angulo + proximo) / 2;
      const pct = `${Math.round(frac * 100)}%`;
      const path =
        frac > 0.999999
          ? `<circle cx="${cx}" cy="${cy}" r="${raio}" fill="${corFatia}" stroke="#ffffff" stroke-width="2"/>`
          : `<path d="M${cx} ${cy}L${(cx + raio * Math.cos(angulo)).toFixed(2)} ${(cy + raio * Math.sin(angulo)).toFixed(2)}A${raio} ${raio} 0 ${proximo - angulo > Math.PI ? 1 : 0} 1 ${(cx + raio * Math.cos(proximo)).toFixed(2)} ${(cy + raio * Math.sin(proximo)).toFixed(2)}Z" fill="${corFatia}" stroke="#ffffff" stroke-width="1.8"/>`;
      const textoPct =
        frac >= 0.06
          ? `<text x="${(cx + raio * 0.64 * Math.cos(meioAng)).toFixed(1)}" y="${(cy + raio * 0.64 * Math.sin(meioAng) + 4.5).toFixed(1)}" text-anchor="middle" fill="${corTextoFatia}" style="fill:${corTextoFatia}" font-weight="700" font-size="12.5">${pct}</text>`
          : '';
      angulo = proximo;
      return `<g opacity="${opacidade}"><title>${esc(item.rotulo)}: ${esc(formatarNumeroCurto(item.valor, grafico.locale))} (${pct})</title>${path}${textoPct}</g>`;
    })
    .join('');

  const legendaSvg = !comLegenda
    ? ''
    : fatiasRaw
        .slice(0, 10)
        .map((item, idx) => {
          const step = Math.min(26, Math.max(20, 230 / Math.max(1, fatiasRaw.length)));
          const ly = Math.max(38, cy - (Math.min(10, fatiasRaw.length) * step) / 2 + 12) + idx * step;
          const corFatia = esc(coresPizza[idx] ?? CORES_PADRAO[idx % CORES_PADRAO.length]!);
          const opacidade = temDestaques && !item.destacada ? 0.42 : 1;
          const nome = truncarRotulo(item.rotulo, 18);
          return `<g opacity="${opacidade}"><rect x="302" y="${(ly - 10).toFixed(1)}" width="12" height="12" rx="3" fill="${corFatia}"/><text x="322" y="${ly.toFixed(1)}" fill="#334155" style="fill:#334155" font-weight="${item.destacada ? '700' : '500'}" font-size="12.5">${esc(nome)} (${esc(formatarNumeroCurto(item.valor, grafico.locale))})</text></g>`;
        })
        .join('');

  return { svg: envolverSvg(`${fatiasSvg}${legendaSvg}`, tituloAria, w, h), series, vazio: false };
}

function renderBarrasHorizontais(
  registros: RegistroPlot[],
  grafico: GraficoDesenhado,
  tituloAria: string,
  series: SerieResolvida[],
  temDestaques: boolean,
): ResultadoGraficoSvg {
  let maxRotuloLen = 4;
  for (const r of registros) {
    const len = Math.min(16, r.rotulo.length);
    if (len > maxRotuloLen) maxRotuloLen = len;
  }
  const w = 560;
  const h = 300;
  const left = Math.max(58, Math.min(126, Math.round(maxRotuloLen * 7.6 + 16)));
  const sufixoLen = (grafico.sufixoValor ?? '').length;
  const right = grafico.mostrarValores ? w - 42 - sufixoLen * 7 : w - 16;
  const refsTodas = grafico.linhasReferencia ?? [];
  const { min, max } = limitesDoEixo(
    [...registros.flatMap((r) => r.valores), ...refsTodas.map((r) => r.valor)],
    grafico,
  );
  const span = max - min || 1;
  const plotW = right - left;
  const mapX = (v: number) => left + ((v - min) / span) * plotW;
  const refs = refsTodas.filter((r) => r.valor >= min && r.valor <= max);
  const rotulosRef = distribuirRotulosVerticais(refs, mapX, w);
  const faixas = Math.max(0, ...rotulosRef.map((r) => r.faixa + 1));
  const top = 12 + faixas * 14;
  const bottom = grafico.eixos === false ? h - 12 : h - 28;
  const plotH = bottom - top;
  const baseZero = mapX(limitar(0, min, max));

  const grade =
    grafico.eixos === false
      ? ''
      : [0, 0.25, 0.5, 0.75, 1]
          .map((p) => {
            const v = min + span * p;
            const gx = mapX(v);
            return `<line x1="${gx.toFixed(1)}" y1="${top}" x2="${gx.toFixed(1)}" y2="${bottom}" stroke="#e2e8f0" stroke-dasharray="3 3"/><text x="${gx.toFixed(1)}" y="${bottom + 18}" text-anchor="middle" fill="#64748b" font-size="11.5">${esc(formatarValorGrafico(v, grafico, true))}</text>`;
          })
          .join('') +
        `<line x1="${baseZero.toFixed(1)}" y1="${top}" x2="${baseZero.toFixed(1)}" y2="${bottom}" stroke="#94a3b8"/>`;

  const grupoH = plotH / registros.length;
  const barPad = Math.min(8, grupoH * 0.14);
  const barH = Math.max(6, (grupoH - barPad * 2) / series.length);

  const barras = registros
    .map((r, rIdx) => {
      const opacidade = temDestaques && !r.destacada && !grafico.corDestaque ? 0.3 : 1;
      const gy = top + rIdx * grupoH;
      const rotuloCurto = truncarRotulo(r.rotulo, 16);
      const labelY = gy + grupoH / 2 + 4.5;
      const rotuloEl = `<text x="${left - 10}" y="${labelY.toFixed(1)}" text-anchor="end" fill="${r.destacada ? '#0f172a' : '#475569'}" opacity="${opacidade}" font-weight="${r.destacada ? '700' : '500'}" font-size="12.5">${esc(rotuloCurto)}</text>`;
      const rects = r.valores
        .map((v, sIdx) => {
          if (!Number.isFinite(v)) return '';
          const s = series[sIdx]!;
          const cor = esc(r.destacada && grafico.corDestaque ? grafico.corDestaque : s.cor);
          const xVal = mapX(limitar(v, min, max));
          const rx = Math.min(xVal, baseZero);
          // Valor fora do eixo, do lado da base, não ganha o toco mínimo: não há o que desenhar.
          const rw = v < min || v > max ? Math.abs(xVal - baseZero) : Math.max(2, Math.abs(xVal - baseZero));
          const textoValor = formatarValorGrafico(v, grafico);
          const ry = gy + barPad + sIdx * barH;
          const valText = grafico.mostrarValores
            ? `<text x="${(v >= 0 ? rx + rw + 6 : rx - 6).toFixed(1)}" y="${(ry + barH / 2 + 4).toFixed(1)}" text-anchor="${v >= 0 ? 'start' : 'end'}" fill="#334155" style="fill:#334155" font-size="11.5">${esc(textoValor)}</text>`
            : '';
          return `<g opacity="${opacidade}"><title>${esc(r.rotulo)} · ${esc(s.nome)}: ${esc(textoValor)}</title><rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${Math.max(4, barH - 2).toFixed(1)}" rx="3" fill="${cor}"/>${valText}</g>`;
        })
        .join('');
      return rotuloEl + rects;
    })
    .join('');

  const refsSvg =
    refs
      .map((ref) => {
        const x = mapX(ref.valor).toFixed(1);
        return `<line x1="${x}" y1="${top}" x2="${x}" y2="${bottom}" stroke="${esc(ref.cor || '#64748b')}" stroke-width="${ref.espessura ?? 1.8}"${dashDaLinhaReferencia(ref.estilo)}/>`;
      })
      .join('') +
    rotulosRef
      .map(({ ref, texto, x, faixa }) => {
        const corTexto = ref.negrito ? '#0f172a' : '#334155';
        return `<text x="${x.toFixed(1)}" y="${12 + faixa * 14}" text-anchor="middle" fill="${corTexto}" style="fill:${corTexto}" font-weight="${ref.negrito ? '700' : '500'}" font-size="12">${esc(texto)}</text>`;
      })
      .join('');

  return { svg: envolverSvg(`${grade}${barras}${refsSvg}`, tituloAria, w, h), series, vazio: false };
}

function renderCartesiano(
  registros: RegistroPlot[],
  grafico: GraficoDesenhado,
  tituloAria: string,
  series: SerieResolvida[],
  temDestaques: boolean,
): ResultadoGraficoSvg {
  const refs = grafico.linhasReferencia ?? [];
  const temAnotacoesDireita = refs.some((r) => r.rotulo.trim().length > 0);
  const w = temAnotacoesDireita ? 740 : 560;
  const h = 320;

  const todosValores = [...registros.flatMap((r) => r.valores), ...refs.map((r) => r.valor)];
  const { min: minY, max: maxY } = limitesDoEixo(todosValores, grafico);
  const dentroDoEixo = (v: number) => v >= minY && v <= maxY;
  const spanY = maxY - minY || 1;

  const maxYLabelLen = Math.max(
    formatarValorGrafico(minY, grafico, true).length,
    formatarValorGrafico(maxY, grafico, true).length,
    2,
  );
  const maxLinhasX = Math.max(1, ...registros.map((r) => quebrarLinhasRotulo(r.rotulo, 18).length));
  const left = grafico.eixos === false ? 18 : Math.max(44, Math.min(80, Math.round(maxYLabelLen * 7.8 + 14)));
  const right = temAnotacoesDireita ? w - 196 : w - 16;
  const top = grafico.mostrarValores && grafico.posicaoValores !== 'dentro' ? 24 : 18;
  const bottom = h - (24 + maxLinhasX * 14);
  const plotW = right - left;
  const plotH = bottom - top;
  const mapY = (v: number) => bottom - ((v - minY) / spanY) * plotH;
  const baseY = mapY(Math.max(minY, Math.min(maxY, 0)));

  const passosGrade = minY === 0 && maxY === 100 ? [0, 0.2, 0.4, 0.6, 0.8, 1] : [0, 0.25, 0.5, 0.75, 1];
  const gradeY =
    grafico.eixos === false
      ? ''
      : passosGrade
          .map((p) => {
            const v = minY + spanY * p;
            const gy = mapY(v);
            return `<line x1="${left}" y1="${gy.toFixed(1)}" x2="${right}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3 3"/><text x="${left - 8}" y="${(gy + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="11.5">${esc(formatarValorGrafico(v, grafico, true))}</text>`;
          })
          .join('') +
        `<line x1="${left}" y1="${baseY.toFixed(1)}" x2="${right}" y2="${baseY.toFixed(1)}" stroke="#94a3b8"/>`;

  const refsSvg = renderLinhasReferenciaHorizontal(
    refs.filter((r) => dentroDoEixo(r.valor)),
    left,
    right,
    bottom,
    mapY,
  );

  if (grafico.tipo === 'dispersao') {
    const xs = registros.map((r) => (Number.isFinite(r.xNum) ? r.xNum : r.xFallback));
    const { min: minX, max: maxX } = minMaxIterativo(xs, false);
    const spanX = maxX - minX || 1;
    const mapX = (v: number) => left + ((v - minX) / spanX) * plotW;

    const gradeX =
      grafico.eixos === false
        ? ''
        : [0, 0.25, 0.5, 0.75, 1]
            .map((p) => {
              const v = minX + spanX * p;
              const gx = mapX(v);
              return `<line x1="${gx.toFixed(1)}" y1="${top}" x2="${gx.toFixed(1)}" y2="${bottom}" stroke="#f1f5f9"/><text x="${gx.toFixed(1)}" y="${bottom + 20}" text-anchor="middle" fill="#64748b" font-size="11.5">${esc(formatarNumeroCurto(v, grafico.locale))}</text>`;
            })
            .join('');

    const pontos = series
      .map((s, sIdx) => {
        const cor = esc(s.cor);
        return registros
          .map((r) => {
            const yVal = r.valores[sIdx];
            if (!Number.isFinite(yVal) || !dentroDoEixo(yVal!)) return '';
            const xVal = Number.isFinite(r.xNum) ? r.xNum : r.xFallback;
            const corPonto = r.destacada && grafico.corDestaque ? esc(grafico.corDestaque) : cor;
            const opacidade = temDestaques && !r.destacada && !grafico.corDestaque ? 0.28 : 0.92;
            return `<g opacity="${opacidade}"><title>${esc(r.rotulo)} · ${esc(s.nome)} (${esc(formatarNumeroCurto(xVal, grafico.locale))}, ${esc(formatarValorGrafico(yVal!, grafico))})</title><circle cx="${mapX(xVal).toFixed(1)}" cy="${mapY(yVal!).toFixed(1)}" r="${r.destacada ? 7.5 : 5.5}" fill="${corPonto}" stroke="#ffffff" stroke-width="1.5"/></g>`;
          })
          .join('');
      })
      .join('');

    return { svg: envolverSvg(`${gradeY}${gradeX}${pontos}${refsSvg}`, tituloAria, w, h), series, vazio: false };
  }

  // Suporta separação visual extra antes de categorias escolhidas (ex.: "Semente 42 (simulação)").
  const separarSet = new Set(grafico.separarAntesDe ?? []);
  const folgaGrupo = 0.55;
  const posicoes: number[] = [];
  let cursorSlot = 0;
  for (let i = 0; i < registros.length; i += 1) {
    if (i > 0 && separarSet.has(registros[i]!.origIdx)) cursorSlot += folgaGrupo;
    posicoes.push(cursorSlot + 0.5);
    cursorSlot += 1;
  }
  const totalSlots = Math.max(1, cursorSlot);
  const passo = plotW / totalSlots;
  const xCentro = (i: number) => left + passo * posicoes[i]!;

  const rotulosX = registros
    .map((r, i) => {
      const linhasRotulo = quebrarLinhasRotulo(r.rotulo, 18);
      const cx = xCentro(i).toFixed(1);
      const cor = r.destacada && !grafico.corDestaque ? '#0f172a' : '#475569';
      const peso = r.destacada && !grafico.corDestaque ? '700' : '500';
      const tspans = linhasRotulo
        .map((linha, lIdx) => `<tspan x="${cx}" dy="${lIdx === 0 ? '0' : '14'}">${esc(linha)}</tspan>`)
        .join('');
      return `<text x="${cx}" y="${bottom + 18}" text-anchor="middle" fill="${cor}" font-weight="${peso}" font-size="12">${tspans}</text>`;
    })
    .join('');

  if (grafico.tipo === 'linhas') {
    const linhasSvg = series
      .map((s, sIdx) => {
        const cor = esc(s.cor);
        const pontosValidos = registros
          .map((r, i) => ({ r, i, v: r.valores[sIdx] }))
          .filter((p): p is { r: RegistroPlot; i: number; v: number } => Number.isFinite(p.v));
        if (!pontosValidos.length) return '';
        const poly = recortarPolilinha(
          pontosValidos.map((p) => ({ x: xCentro(p.i), v: p.v })),
          minY,
          maxY,
        )
          .map(
            (trecho) =>
              `<polyline points="${trecho.map((p) => `${p.x.toFixed(1)},${mapY(p.v).toFixed(1)}`).join(' ')}" fill="none" stroke="${cor}" stroke-opacity="${temDestaques && !grafico.corDestaque ? 0.55 : 1}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`,
          )
          .join('');
        const marcadores = pontosValidos
          .filter((p) => dentroDoEixo(p.v))
          .map((p) => {
            const cx = xCentro(p.i);
            const cy = mapY(p.v);
            const corPonto = p.r.destacada && grafico.corDestaque ? esc(grafico.corDestaque) : cor;
            const opacidade = temDestaques && !p.r.destacada && !grafico.corDestaque ? 0.3 : 1;
            const label = grafico.mostrarValores
              ? `<text x="${cx.toFixed(1)}" y="${(cy - 10).toFixed(1)}" text-anchor="middle" fill="#334155" style="fill:#334155" font-size="11.5" font-weight="600">${esc(formatarValorGrafico(p.v, grafico))}</text>`
              : '';
            return `<g opacity="${opacidade}"><title>${esc(p.r.rotulo)} · ${esc(s.nome)}: ${esc(formatarValorGrafico(p.v, grafico))}</title><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${p.r.destacada ? 6.5 : 4.5}" fill="${corPonto}" stroke="#ffffff" stroke-width="1.6"/>${label}</g>`;
          })
          .join('');
        return poly + marcadores;
      })
      .join('');
    return { svg: envolverSvg(`${gradeY}${linhasSvg}${refsSvg}${rotulosX}`, tituloAria, w, h), series, vazio: false };
  }

  const larguraGrupo = Math.min(passo * 0.72, Math.max(44, passo * 0.64));
  const larguraBar = Math.max(8, larguraGrupo / series.length);
  const barrasSvg = registros
    .map((r, i) => {
      const opacidade = temDestaques && !r.destacada && !grafico.corDestaque ? 0.3 : 1;
      const inicioX = xCentro(i) - (larguraBar * series.length) / 2;
      return r.valores
        .map((v, sIdx) => {
          if (!Number.isFinite(v)) return '';
          const s = series[sIdx]!;
          const corRaw = r.destacada && grafico.corDestaque ? grafico.corDestaque : s.cor;
          const cor = esc(corRaw);
          const bx = inicioX + sIdx * larguraBar;
          const vy = mapY(limitar(v, minY, maxY));
          const by = Math.min(vy, baseY);
          const bh = dentroDoEixo(v) ? Math.max(2, Math.abs(vy - baseY)) : Math.abs(vy - baseY);
          const textoValor = formatarValorGrafico(v, grafico);
          let valText = '';
          if (grafico.mostrarValores) {
            const dentro = grafico.posicaoValores === 'dentro' && bh >= 24 && larguraBar >= 28;
            if (dentro) {
              const rgb = parseCssColor(corRaw);
              const corTexto = rgb ? pickAccessibleTextColor(rgb) : '#ffffff';
              valText = `<text x="${(bx + larguraBar / 2).toFixed(1)}" y="${(by + bh / 2 + 4.5).toFixed(1)}" text-anchor="middle" fill="${corTexto}" style="fill:${corTexto}" font-size="12" font-weight="700">${esc(textoValor)}</text>`;
            } else {
              valText = `<text x="${(bx + larguraBar / 2).toFixed(1)}" y="${(v >= 0 ? by - 6 : by + bh + 13).toFixed(1)}" text-anchor="middle" fill="#334155" style="fill:#334155" font-size="11.5" font-weight="600">${esc(textoValor)}</text>`;
            }
          }
          return `<g opacity="${opacidade}"><title>${esc(r.rotulo)} · ${esc(s.nome)}: ${esc(textoValor)}</title><rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${Math.max(4, larguraBar - 3).toFixed(1)}" height="${bh.toFixed(1)}" rx="2.5" fill="${cor}"/>${valText}</g>`;
        })
        .join('');
    })
    .join('');

  return { svg: envolverSvg(`${gradeY}${barrasSvg}${refsSvg}${rotulosX}`, tituloAria, w, h), series, vazio: false };
}

/** Gera SVG vetorial multi-série com aproveitamento compacto do viewBox. */
export function gerarGraficoTabelaSvg(params: {
  cabecalhos: string[];
  linhas: string[][];
  grafico: GraficoTabela;
  colunasNumericas: number[];
  destaques?: number[];
  indicesVisiveis?: number[];
  parseNumero: (valor: unknown) => number;
  locale?: string;
}): ResultadoGraficoSvg {
  const { cabecalhos, linhas, colunasNumericas, parseNumero } = params;
  const grafico: GraficoDesenhado = { ...params.grafico, locale: params.locale ?? 'pt-BR' };
  const destaques = new Set(params.destaques ?? []);
  const indices = params.indicesVisiveis ?? linhas.map((_, i) => i);
  const colunaX = cabecalhos.length ? Math.max(0, Math.min(cabecalhos.length - 1, grafico.colunaX ?? 0)) : 0;
  const series = resolverSeriesGrafico(cabecalhos, grafico, colunasNumericas);
  const tituloAria = esc(grafico.titulo?.trim() || series.map((s) => s.nome).join(', ') || 'Gráfico');

  if (!indices.length || !series.length) {
    return estadoVazio('Sem dados disponíveis para gerar o gráfico.', tituloAria, series);
  }

  const registros: RegistroPlot[] = indices.map((origIdx, pos) => ({
    origIdx,
    rotulo: String(linhas[origIdx]?.[colunaX] ?? `Linha ${origIdx + 1}`).trim() || `Linha ${origIdx + 1}`,
    xNum: parseNumero(linhas[origIdx]?.[colunaX]),
    xFallback: pos + 1,
    valores: series.map((s) => parseNumero(linhas[origIdx]?.[s.coluna])),
    destacada: destaques.has(origIdx),
  }));

  if (!registros.some((r) => r.valores.some((v) => Number.isFinite(v)))) {
    return estadoVazio('As séries selecionadas não contêm valores numéricos.', tituloAria, series);
  }

  const temDestaques = registros.some((r) => r.destacada);
  if (grafico.tipo === 'pizza') return renderPizza(registros, grafico, tituloAria, series);
  if (grafico.tipo === 'barras-horizontais')
    return renderBarrasHorizontais(registros, grafico, tituloAria, series, temDestaques);
  return renderCartesiano(registros, grafico, tituloAria, series, temDestaques);
}

/** Constrói um bloco `figura` persistente (SVG em data URI) pronto para inserir ao lado no slide. */
export function criarBlocoFiguraDoGrafico(params: {
  id: string;
  svg: string;
  titulo?: string;
  fonte?: string;
  altFallback?: string;
}): Extract<Block, { type: 'figura' }> {
  const bytes = new TextEncoder().encode(params.svg);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  const legenda = params.titulo?.trim() || params.altFallback?.trim() || 'Gráfico da tabela';
  return {
    id: params.id,
    type: 'figura',
    data: {
      tipo: 'imagem',
      imagem: `data:image/svg+xml;base64,${b64}`,
      alt: legenda,
      legenda,
      ...(params.fonte?.trim() ? { fonte: params.fonte.trim() } : {}),
      estiloLegenda: 'academica',
    },
  };
}
