import { contornos } from './contornos.ts';
import { nomeVertice, textoAresta } from './nomes.ts';
import { apagar, temaClaro, corAresta, corVertice, contrastText, type TemaGrafo } from './tema.ts';
import { type DadosGrafos, type QuadroGrafo, type VisualGrafo } from '../../grafos/tipos.ts';
import { quadrosGrafo } from '../../grafos/algoritmos.ts';

function esc(texto: string): string {
  return String(texto).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

function resumir(texto: string, max: number): string {
  const chars = [...texto];
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : texto;
}

export interface PontoProjetadoSvg {
  id: string;
  x: number;
  y: number;
  r: number;
}

export function projetarPontosSvg(dados: DadosGrafos, comFrase = false): Map<string, PontoProjetadoSvg> {
  const a = (dados.giro * Math.PI) / 180;
  const b = (dados.inclinacao * Math.PI) / 180;
  const c = ((dados.rolagem ?? 0) * Math.PI) / 180;
  const cosA = Math.cos(a),
    sinA = Math.sin(a);
  const cosB = Math.cos(b),
    sinB = Math.sin(b);
  const cosC = Math.cos(c),
    sinC = Math.sin(c);

  const pos = dados.vertices.map((v) => {
    const z = dados.plano === '3d' ? v.z : 0;
    const rx = v.x * cosA - z * sinA;
    const rz = v.x * sinA + z * cosA;
    const ry = v.y * cosB - rz * sinB;
    const fx = rx * cosC - ry * sinC;
    const fy = rx * sinC + ry * cosC;
    return {
      id: v.id,
      x: dados.plano === '3d' ? fx : v.x,
      y: dados.plano === '3d' ? fy : v.y,
      r: 20 * (v.tamanho ?? 1),
    };
  });

  if (!pos.length) return new Map();
  const xs = pos.map((v) => v.x);
  const ys = pos.map((v) => v.y);
  const l = Math.min(...xs);
  const r = Math.max(...xs);
  const t = Math.max(...ys);
  const s = Math.min(...ys);
  const pedido = (l === r && s === t ? 18 : Math.min(560 / Math.max(1e-3, r - l), 230 / Math.max(1e-3, t - s))) * dados.zoom;
  // Impresso não há como afastar a câmera: o zoom vai até onde todos os vértices cabem, abaixo do título e acima da frase do passo.
  const borda = Math.max(...pos.map((v) => v.r)) + (dados.conjuntos ? 24 : 8);
  const topo = (dados.titulo ? 36 : 0) + borda;
  const base = (comFrase ? 362 : 400) - borda;
  const limite = Math.min((720 - 2 * borda) / Math.max(1e-3, r - l), (base - topo) / Math.max(1e-3, t - s));
  const k = Math.min(pedido, limite);
  const meiaAltura = ((t - s) / 2) * k;
  const cy = Math.max(topo + meiaAltura, Math.min(base - meiaAltura, 196));
  const ox = (dados.dx ?? 0) * 18;
  const oy = -(dados.dy ?? 0) * 18;

  return new Map(
    pos.map((v) => [
      v.id,
      {
        id: v.id,
        x: 360 + ox + (v.x - (l + r) / 2) * k,
        y: cy + oy - (v.y - (s + t) / 2) * k,
        r: v.r,
      },
    ]),
  );
}

/** Gera SVG estático puro (para miniaturas, impressão, PDF, exportação HTML e fallback sem WebGL). */
export function renderizarGrafoSvg(
  dados: DadosGrafos,
  opcoes: { tema?: TemaGrafo; etapa?: number; visual?: VisualGrafo; quadro?: QuadroGrafo | null } = {},
): string {
  const tema = opcoes.tema ?? temaClaro;
  const etapa = opcoes.etapa ?? dados.passo;
  const quadro =
    opcoes.quadro !== undefined
      ? opcoes.quadro
      : etapa > 0
        ? (() => {
            const qs = quadrosGrafo(dados);
            return qs[Math.min(etapa, qs.length) - 1] ?? null;
          })()
        : null;

  const ativos = new Set(quadro?.active ?? []);
  const percorridas = new Set(quadro?.percorridas ?? []);
  const visitados = new Set(quadro?.visited ?? []);
  const hidden = new Set(opcoes.visual?.hidden ?? []);
  const dim = new Set(opcoes.visual?.dim ?? []);
  const pontos = projetarPontosSvg(dados, Boolean(quadro));
  const pares = new Set(dados.arestas.map((a) => JSON.stringify([a.de, a.para])));

  const partes: string[] = [];
  if (dados.titulo) {
    partes.push(
      `<text x="360" y="28" font-size="20" font-weight="700" text-anchor="middle" fill="${tema.texto}"><title>${esc(dados.titulo)}</title>${esc(resumir(dados.titulo, 52))}</text>`,
    );
  }

  const circulos = dados.vertices.map((v) => {
    const p = pontos.get(v.id);
    return p && { x: p.x, y: p.y, r: p.r + 14 };
  });
  for (const c of contornos(dados, circulos, hidden)) {
    const cor = corVertice(dados.vertices[c.primeiro]!, tema);
    partes.push(
      `<path d="M${c.pontos.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z" fill="${esc(cor)}" fill-opacity="0.07" stroke="${esc(cor)}" stroke-width="2.5" stroke-linejoin="round"/>`,
      `<text x="${(c.ancora[0] + 10 * c.lado).toFixed(1)}" y="${(c.ancora[1] + 9).toFixed(1)}" font-size="26" font-weight="700" text-anchor="${c.lado > 0 ? 'start' : 'end'}" fill="${esc(cor)}">${esc(c.nome)}</text>`,
    );
  }

  dados.arestas.forEach((a, i) => {
    const idxDe = dados.vertices.findIndex((v) => v.id === a.de);
    const idxPara = dados.vertices.findIndex((v) => v.id === a.para);
    if (hidden.has(idxDe) || hidden.has(idxPara)) return;
    const u = pontos.get(a.de);
    const v = pontos.get(a.para);
    if (!u || !v) return;
    const dx = v.x - u.x;
    const dy = v.y - u.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const cor = opcoes.visual?.edges?.[i] || (ativos.has(i) ? tema.ativo : percorridas.has(i) ? tema.visitado : quadro ? apagar(corAresta(a, tema) || tema.aresta, tema, 0.3) : corAresta(a, tema) || tema.aresta);
    const opacidade = dim.has(idxDe) || dim.has(idxPara) ? 0.2 : 1;
    const offset = dados.dirigido && pares.has(JSON.stringify([a.para, a.de])) ? 8 : 0;
    const end = len - v.r - 3;
    if (end > u.r) {
      const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
      partes.push(
        `<g opacity="${opacidade}" transform="translate(${u.x.toFixed(1)} ${u.y.toFixed(1)}) rotate(${ang.toFixed(1)}) translate(0 ${offset})">`,
      );
      partes.push(
        `<line x1="${(u.r - 2).toFixed(1)}" x2="${end.toFixed(1)}" stroke="${esc(cor)}" stroke-width="${ativos.has(i) || percorridas.has(i) ? 6.5 : quadro ? 2 : a.destaque ? 5 : 2.8}" stroke-linecap="round"/>`,
      );
      if (dados.dirigido) {
        partes.push(`<path d="M${end.toFixed(1)} 0l-13 -6.5v13Z" fill="${esc(cor)}"/>`);
      }
      partes.push('</g>');
      const txt = textoAresta(dados, a);
      if (txt && ((dados.pesos && dados.arestas.length < 100) || ativos.has(i) || a.rotulo)) {
        const shift = offset ? 20 : -13;
        const tx = (u.x + v.x) / 2 - (shift * dy) / len;
        const ty = (u.y + v.y) / 2 + (shift * dx) / len + 4;
        partes.push(
          `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" font-size="13" font-weight="600" text-anchor="middle" opacity="${opacidade}" fill="${tema.texto}">${esc(txt)}</text>`,
        );
      }
    }
  });

  dados.vertices.forEach((v, i) => {
    if (hidden.has(i)) return;
    const p = pontos.get(v.id);
    if (!p) return;
    const nome = opcoes.visual?.labels?.[i] || nomeVertice(dados, v, i);
    const cor = opcoes.visual?.nodes?.[i] || (visitados.has(i) ? tema.visitado : quadro ? apagar(corVertice(v, tema), tema) : corVertice(v, tema));
    const opacidade = dim.has(i) ? 0.25 : 1;
    const ehOrigem = v.id === dados.origem;
    const ehDestino = v.id === dados.destino && dados.destino !== dados.origem;
    const rx = v.forma === 'cube' ? 4 : v.forma === 'cylinder' ? 10 : p.r;

    partes.push(`<g opacity="${opacidade}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">`);
    if (v.icone) {
      partes.push(`<title>${esc(nome)}</title>`);
      partes.push(
        `<text y="9" font-size="${Math.round(p.r * 1.45)}" text-anchor="middle">${esc(v.icone)}</text>`,
      );
      partes.push(
        `<text y="${(p.r + 17).toFixed(1)}" font-size="13" font-weight="700" text-anchor="middle" fill="${tema.texto}" stroke="${tema.fundo}" stroke-width="3" paint-order="stroke">${esc(resumir(nome, 15))}</text>`,
      );
    } else {
      if (ehOrigem) {
        partes.push(
          `<circle r="${(p.r + 5).toFixed(1)}" fill="none" stroke="${tema.vertice}" stroke-width="2.5" stroke-dasharray="4 3"/>`,
        );
      } else if (ehDestino) {
        partes.push(`<circle r="${(p.r + 5).toFixed(1)}" fill="none" stroke="${tema.ativo}" stroke-width="2.5"/>`);
      }
      partes.push(
        `<rect x="${(-p.r).toFixed(1)}" y="${(-p.r).toFixed(1)}" width="${(2 * p.r).toFixed(1)}" height="${(2 * p.r).toFixed(1)}" rx="${rx.toFixed(1)}" fill="${esc(cor)}" stroke="${quadro?.atual === i ? tema.ativo : quadro && !visitados.has(i) ? tema.aresta : tema.fundo}" stroke-width="${quadro?.atual === i ? 6 : 2}"/>`,
      );
      partes.push(`<title>${esc(nome)}</title>`);
      if (v.modelo) {
        partes.push(
          `<text y="5" font-size="11" font-weight="800" text-anchor="middle" fill="#ffffff">3D</text>`,
        );
        partes.push(
          `<text y="${(p.r + 16).toFixed(1)}" font-size="13" font-weight="700" text-anchor="middle" fill="${tema.texto}" stroke="${tema.fundo}" stroke-width="3" paint-order="stroke">${esc(resumir(nome, 15))}</text>`,
        );
      } else {
        // Dentro da bola, o nome cresce com ela.
        const letra = nome.length > 3 ? 13 : Math.max(13, p.r * (nome.length > 2 ? 0.7 : 0.9));
        const yTxt = nome.length > 3 ? p.r + 16 : letra * 0.36;
        partes.push(
          `<text y="${yTxt.toFixed(1)}" font-size="${letra.toFixed(1)}" font-weight="700" text-anchor="middle" style="fill:${nome.length > 3 ? tema.texto : contrastText(cor)}">${esc(resumir(nome, 15))}</text>`,
        );
      }
    }
    partes.push('</g>');
  });

  const [saida, chegada] = quadro?.volta
    ? [quadro.volta.de, quadro.volta.para].map((i) => pontos.get(dados.vertices[i]?.id ?? ''))
    : [];
  if (saida && chegada) {
    // Seta de volta, ao lado do caminho por onde a busca tinha ido.
    const len = Math.hypot(chegada.x - saida.x, chegada.y - saida.y);
    const fim = len - chegada.r - 8;
    if (fim > saida.r + 14) {
      const ang = (Math.atan2(chegada.y - saida.y, chegada.x - saida.x) * 180) / Math.PI;
      partes.push(
        `<g class="grafo-volta" transform="translate(${saida.x.toFixed(1)} ${saida.y.toFixed(1)}) rotate(${ang.toFixed(1)}) translate(0 15)"><path d="M${(saida.r + 4).toFixed(1)} 0H${(fim - 12).toFixed(1)}" fill="none" stroke="${tema.ativo}" stroke-width="4"/><path d="M${fim.toFixed(1)} 0l-14 -8v16Z" fill="${tema.ativo}"/></g>`,
      );
    }
  }

  if (quadro) {
    partes.push(
      `<text x="360" y="386" font-size="20" font-weight="600" text-anchor="middle" fill="${tema.texto}"><title>${esc(quadro.msg)}</title>${esc(dados.algoritmo)} · ${esc(resumir(quadro.msg, 54))}</text>`,
    );
  }

  return `<svg class="grafos" style="width:100%;height:100%;display:block;flex:1 1 100%;min-height:0" viewBox="0 0 720 400" role="img" aria-label="${esc(dados.titulo || dados.algoritmo)}">${partes.join('')}</svg>`;
}
