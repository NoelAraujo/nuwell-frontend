import type { Block } from '../../types.ts';
import {
  formatarNumeroCurto,
  interpolarPaleta,
  parseCssColor,
  pickAccessibleTextColor,
  resolverStopsPaleta,
  rgbParaCss,
} from './heatmap.ts';
import type { GraficoTabela } from './modelo.ts';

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
  grafico: GraficoTabela,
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
      return `<g opacity="${opacidade}"><title>${esc(item.rotulo)}: ${esc(formatarNumeroCurto(item.valor))} (${pct})</title>${path}${textoPct}</g>`;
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
          return `<g opacity="${opacidade}"><rect x="302" y="${(ly - 10).toFixed(1)}" width="12" height="12" rx="3" fill="${corFatia}"/><text x="322" y="${ly.toFixed(1)}" fill="#334155" style="fill:#334155" font-weight="${item.destacada ? '700' : '500'}" font-size="12.5">${esc(nome)} (${esc(formatarNumeroCurto(item.valor))})</text></g>`;
        })
        .join('');

  return { svg: envolverSvg(`${fatiasSvg}${legendaSvg}`, tituloAria, w, h), series, vazio: false };
}

function renderBarrasHorizontais(
  registros: RegistroPlot[],
  grafico: GraficoTabela,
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
  const right = grafico.mostrarValores ? w - 42 : w - 16;
  const top = 12;
  const bottom = grafico.eixos === false ? h - 12 : h - 28;
  const plotW = right - left;
  const plotH = bottom - top;
  const { min, max } = minMaxIterativo(
    registros.flatMap((r) => r.valores),
    true,
  );
  const span = max - min || 1;
  const mapX = (v: number) => left + ((v - min) / span) * plotW;
  const baseZero = mapX(0);

  const grade =
    grafico.eixos === false
      ? ''
      : [0, 0.25, 0.5, 0.75, 1]
          .map((p) => {
            const v = min + span * p;
            const gx = mapX(v);
            return `<line x1="${gx.toFixed(1)}" y1="${top}" x2="${gx.toFixed(1)}" y2="${bottom}" stroke="#e2e8f0" stroke-dasharray="3 3"/><text x="${gx.toFixed(1)}" y="${bottom + 18}" text-anchor="middle" fill="#64748b" font-size="11.5">${esc(formatarNumeroCurto(v))}</text>`;
          })
          .join('') +
        `<line x1="${baseZero.toFixed(1)}" y1="${top}" x2="${baseZero.toFixed(1)}" y2="${bottom}" stroke="#94a3b8"/>`;

  const grupoH = plotH / registros.length;
  const barPad = Math.min(8, grupoH * 0.14);
  const barH = Math.max(6, (grupoH - barPad * 2) / series.length);

  const barras = registros
    .map((r, rIdx) => {
      const opacidade = temDestaques && !r.destacada ? 0.3 : 1;
      const gy = top + rIdx * grupoH;
      const rotuloCurto = truncarRotulo(r.rotulo, 16);
      const labelY = gy + grupoH / 2 + 4.5;
      const rotuloEl = `<text x="${left - 10}" y="${labelY.toFixed(1)}" text-anchor="end" fill="${r.destacada ? '#0f172a' : '#475569'}" opacity="${opacidade}" font-weight="${r.destacada ? '700' : '500'}" font-size="12.5">${esc(rotuloCurto)}</text>`;
      const rects = r.valores
        .map((v, sIdx) => {
          if (!Number.isFinite(v)) return '';
          const s = series[sIdx]!;
          const cor = esc(s.cor);
          const xVal = mapX(v);
          const rx = Math.min(xVal, baseZero);
          const rw = Math.max(2, Math.abs(xVal - baseZero));
          const ry = gy + barPad + sIdx * barH;
          const valText = grafico.mostrarValores
            ? `<text x="${(v >= 0 ? rx + rw + 6 : rx - 6).toFixed(1)}" y="${(ry + barH / 2 + 4).toFixed(1)}" text-anchor="${v >= 0 ? 'start' : 'end'}" fill="#334155" style="fill:#334155" font-size="11.5">${esc(formatarNumeroCurto(v))}</text>`
            : '';
          return `<g opacity="${opacidade}"><title>${esc(r.rotulo)} · ${esc(s.nome)}: ${esc(formatarNumeroCurto(v))}</title><rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${Math.max(4, barH - 2).toFixed(1)}" rx="3" fill="${cor}"/>${valText}</g>`;
        })
        .join('');
      return rotuloEl + rects;
    })
    .join('');

  return { svg: envolverSvg(`${grade}${barras}`, tituloAria, w, h), series, vazio: false };
}

function renderCartesiano(
  registros: RegistroPlot[],
  grafico: GraficoTabela,
  tituloAria: string,
  series: SerieResolvida[],
  temDestaques: boolean,
): ResultadoGraficoSvg {
  const w = 560;
  const h = 300;
  const { min: minY, max: maxY } = minMaxIterativo(
    registros.flatMap((r) => r.valores),
    true,
  );
  const spanY = maxY - minY || 1;
  const maxYLabelLen = Math.max(formatarNumeroCurto(minY).length, formatarNumeroCurto(maxY).length, 2);
  const left = grafico.eixos === false ? 18 : Math.max(40, Math.min(72, Math.round(maxYLabelLen * 7.5 + 14)));
  const right = w - 16;
  const top = grafico.mostrarValores ? 24 : 14;
  const bottom = h - 30;
  const plotW = right - left;
  const plotH = bottom - top;
  const mapY = (v: number) => bottom - ((v - minY) / spanY) * plotH;
  const baseY = mapY(0);

  const gradeY =
    grafico.eixos === false
      ? ''
      : [0, 0.25, 0.5, 0.75, 1]
          .map((p) => {
            const v = minY + spanY * p;
            const gy = mapY(v);
            return `<line x1="${left}" y1="${gy.toFixed(1)}" x2="${right}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3 3"/><text x="${left - 8}" y="${(gy + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="11.5">${esc(formatarNumeroCurto(v))}</text>`;
          })
          .join('') +
        `<line x1="${left}" y1="${baseY.toFixed(1)}" x2="${right}" y2="${baseY.toFixed(1)}" stroke="#94a3b8"/>`;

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
              return `<line x1="${gx.toFixed(1)}" y1="${top}" x2="${gx.toFixed(1)}" y2="${bottom}" stroke="#f1f5f9"/><text x="${gx.toFixed(1)}" y="${bottom + 20}" text-anchor="middle" fill="#64748b" font-size="11.5">${esc(formatarNumeroCurto(v))}</text>`;
            })
            .join('');

    const pontos = series
      .map((s, sIdx) => {
        const cor = esc(s.cor);
        return registros
          .map((r) => {
            const yVal = r.valores[sIdx];
            if (!Number.isFinite(yVal)) return '';
            const xVal = Number.isFinite(r.xNum) ? r.xNum : r.xFallback;
            const opacidade = temDestaques && !r.destacada ? 0.28 : 0.92;
            return `<g opacity="${opacidade}"><title>${esc(r.rotulo)} · ${esc(s.nome)} (${esc(formatarNumeroCurto(xVal))}, ${esc(formatarNumeroCurto(yVal!))})</title><circle cx="${mapX(xVal).toFixed(1)}" cy="${mapY(yVal!).toFixed(1)}" r="${r.destacada ? 7.5 : 5.5}" fill="${cor}" stroke="#ffffff" stroke-width="1.5"/></g>`;
          })
          .join('');
      })
      .join('');

    return { svg: envolverSvg(`${gradeY}${gradeX}${pontos}`, tituloAria, w, h), series, vazio: false };
  }

  const passo = plotW / registros.length;
  const xCentro = (i: number) => left + passo * (i + 0.5);
  const rotulosX = registros
    .map(
      (r, i) =>
        `<text x="${xCentro(i).toFixed(1)}" y="${bottom + 20}" text-anchor="middle" fill="${r.destacada ? '#0f172a' : '#475569'}" font-weight="${r.destacada ? '700' : '500'}" font-size="12.5">${esc(truncarRotulo(r.rotulo, 14))}</text>`,
    )
    .join('');

  if (grafico.tipo === 'linhas') {
    const linhasSvg = series
      .map((s, sIdx) => {
        const cor = esc(s.cor);
        const pontosValidos = registros
          .map((r, i) => ({ r, i, v: r.valores[sIdx] }))
          .filter((p): p is { r: RegistroPlot; i: number; v: number } => Number.isFinite(p.v));
        if (!pontosValidos.length) return '';
        const poly = `<polyline points="${pontosValidos.map((p) => `${xCentro(p.i).toFixed(1)},${mapY(p.v).toFixed(1)}`).join(' ')}" fill="none" stroke="${cor}" stroke-opacity="${temDestaques ? 0.55 : 1}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
        const marcadores = pontosValidos
          .map((p) => {
            const cx = xCentro(p.i);
            const cy = mapY(p.v);
            const opacidade = temDestaques && !p.r.destacada ? 0.3 : 1;
            const label = grafico.mostrarValores
              ? `<text x="${cx.toFixed(1)}" y="${(cy - 10).toFixed(1)}" text-anchor="middle" fill="#334155" style="fill:#334155" font-size="11.5" font-weight="600">${esc(formatarNumeroCurto(p.v))}</text>`
              : '';
            return `<g opacity="${opacidade}"><title>${esc(p.r.rotulo)} · ${esc(s.nome)}: ${esc(formatarNumeroCurto(p.v))}</title><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${p.r.destacada ? 6.5 : 4.5}" fill="${cor}" stroke="#ffffff" stroke-width="1.6"/>${label}</g>`;
          })
          .join('');
        return poly + marcadores;
      })
      .join('');
    return { svg: envolverSvg(`${gradeY}${linhasSvg}${rotulosX}`, tituloAria, w, h), series, vazio: false };
  }

  const larguraGrupo = Math.min(passo * 0.78, Math.max(48, passo * 0.72));
  const larguraBar = Math.max(8, larguraGrupo / series.length);
  const barrasSvg = registros
    .map((r, i) => {
      const opacidade = temDestaques && !r.destacada ? 0.3 : 1;
      const inicioX = xCentro(i) - (larguraBar * series.length) / 2;
      return r.valores
        .map((v, sIdx) => {
          if (!Number.isFinite(v)) return '';
          const s = series[sIdx]!;
          const cor = esc(s.cor);
          const bx = inicioX + sIdx * larguraBar;
          const vy = mapY(v);
          const by = Math.min(vy, baseY);
          const bh = Math.max(2, Math.abs(vy - baseY));
          const valText = grafico.mostrarValores
            ? `<text x="${(bx + larguraBar / 2).toFixed(1)}" y="${(v >= 0 ? by - 6 : by + bh + 13).toFixed(1)}" text-anchor="middle" fill="#334155" style="fill:#334155" font-size="11.5" font-weight="600">${esc(formatarNumeroCurto(v))}</text>`
            : '';
          return `<g opacity="${opacidade}"><title>${esc(r.rotulo)} · ${esc(s.nome)}: ${esc(formatarNumeroCurto(v))}</title><rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${Math.max(4, larguraBar - 3).toFixed(1)}" height="${bh.toFixed(1)}" rx="3.5" fill="${cor}"/>${valText}</g>`;
        })
        .join('');
    })
    .join('');

  return { svg: envolverSvg(`${gradeY}${barrasSvg}${rotulosX}`, tituloAria, w, h), series, vazio: false };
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
}): ResultadoGraficoSvg {
  const { cabecalhos, linhas, grafico, colunasNumericas, parseNumero } = params;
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
