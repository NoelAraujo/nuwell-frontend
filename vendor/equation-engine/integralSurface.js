// Integrais de superfície em coordenadas angulares: (θ,φ) e (θ,z) desenham a
// própria esfera, o toro ou o cilindro; o integrando é f vezes o elemento de área.
import { math } from './engineMath.js';

const PI = Math.PI, DOIS_PI = 2 * Math.PI;
const amostras = (lo, hi) => [0.13, 0.31, 0.52, 0.71, 0.89].map(t => lo + t * (hi - lo));
const perto = (a, b) => Math.abs(a - b) < 1e-8 * Math.max(1, Math.abs(a), Math.abs(b));

function limitesDe(candidate) {
  const [lo, hi, innerLo, innerHi] = candidate.limits.map(s => math.compile(s));
  const a = Number(lo.evaluate({})), b = Number(hi.evaluate({}));
  return { a, b, interno: u => ({ lo: Number(innerLo.evaluate({ [candidate.outer]: u })), hi: Number(innerHi.evaluate({ [candidate.outer]: u })) }) };
}
function faixaDe(candidate, nome) {
  const { a, b, interno } = limitesDe(candidate);
  if (nome === candidate.outer) return [a, b];
  const faixas = amostras(a, b).map(interno);
  return [Math.min(...faixas.map(f => f.lo)), Math.max(...faixas.map(f => f.hi))];
}

export function classificarSuperficie(candidate, latex) {
  const nomes = [candidate.outer, candidate.inner];
  if (!nomes.includes('theta')) return null;
  const outro = nomes.find(n => n !== 'theta');
  const f = math.compile(candidate.expr);
  const h = scope => { try { return Number(f.evaluate(scope)); } catch { return NaN; } };
  if (outro === 'z') {
    const valores = amostras(0, 1).map(t => h({ theta: t * DOIS_PI, z: t }));
    const raio = valores.every(v => perto(v, valores[0])) && valores[0] > 0 ? valores[0] : 1;
    return { tipo: 'cilindro', azimute: 'theta', segundo: 'z', raio };
  }
  if (outro !== 'phi') return null;
  // Toro: o elemento de área é a(R + a·cos v), sem depender do outro ângulo.
  const g = v => h({ theta: 0.7, phi: v });
  const alfa = (g(0) + g(PI)) / 2, beta = (g(0) - g(PI)) / 2;
  if (beta > 1e-9 && alfa > beta && amostras(0, DOIS_PI).every(v => perto(g(v), alfa + beta * Math.cos(v)) && perto(h({ theta: 2.1, phi: v }), g(v)))) {
    const tubo = Math.sqrt(beta);
    return { tipo: 'toro', azimute: 'theta', segundo: 'phi', raio: alfa / tubo, tubo };
  }
  // Esfera: o ângulo polar é o que aparece no seno (φ por padrão; θ na convenção da física).
  const polar = /sin\(theta\)/.test(candidate.expr) && !/sin\(phi\)/.test(candidate.expr) ? 'theta' : 'phi';
  const azimute = polar === 'phi' ? 'theta' : 'phi';
  if (!candidate.expr.includes(`sin(${polar})`)) return null;
  const [p0, p1] = faixaDe(candidate, polar), [a0, a1] = faixaDe(candidate, azimute);
  if (p0 < -1e-9 || p1 > PI + 1e-9 || a1 - a0 > DOIS_PI + 1e-9) return null;
  const razoes = amostras(p0, p1).map((v, i) => h({ [polar]: v, [azimute]: a0 + (i + 1) * (a1 - a0) / 7 }) / Math.sin(v));
  let k = razoes.every(v => perto(v, razoes[0])) ? razoes[0] : NaN;
  if (!(k > 0)) {
    // f varia: o a² é a constante escrita junto do seno (`4\sin\varphi`, `3^2\sin\varphi`).
    const escrito = /(\d+(?:\.\d+)?)\s*(\^\s*\{?2\}?)?\s*(?:\\cdot|\\,)?\s*\\sin\s*\\(?:var)?(?:phi|theta)/.exec(latex);
    k = escrito ? Number(escrito[1]) ** (escrito[2] ? 2 : 1) : 1;
  }
  return { tipo: 'esfera', azimute, segundo: polar, raio: Math.sqrt(k) };
}

export const NOMES_SUPERFICIE = { esfera: 'esfera', cilindro: 'cilindro', toro: 'toro' };

export function descreverSuperficie(superficie, raioEscolhido) {
  const raio = Number(raioEscolhido) > 0 ? Number(raioEscolhido) : superficie.raio;
  const n = v => String(Number(v.toPrecision(3))).replace('.', ',');
  if (superficie.tipo === 'toro') return `Toro com R = ${n(raio)} e a = ${n(superficie.tubo)}`;
  return `${superficie.tipo === 'esfera' ? 'Esfera' : 'Cilindro'} de raio ${n(raio)}`;
}

export function construirSuperficie(candidate, s) {
  const { tipo, azimute, segundo, tubo } = candidate.superficie;
  const raio = Number(s.volumeRaio) > 0 ? Number(s.volumeRaio) : candidate.superficie.raio;
  const n = Math.round(Math.max(20, Math.min(64, Number(s.volumeResolution) || 40)));
  const visivel = Math.max(20, Math.min(100, Number(s.volumeVisible) || 100)) / 100;
  const { a, b, interno } = limitesDe(candidate);
  const f = math.compile(candidate.expr);
  const posicao = (u, v) => {
    if (tipo === 'cilindro') return [raio * Math.cos(u), raio * Math.sin(u), v];
    if (tipo === 'toro') { const d = raio + tubo * Math.cos(v); return [d * Math.cos(u), d * Math.sin(u), tubo * Math.sin(v)]; }
    return [raio * Math.sin(v) * Math.cos(u), raio * Math.sin(v) * Math.sin(u), raio * Math.cos(v)];
  };
  const area = v => tipo === 'cilindro' ? raio : tipo === 'toro' ? tubo * (raio + tubo * Math.cos(v)) : raio * raio * Math.sin(v);
  const ponto = (externo, t) => {
    const { lo, hi } = interno(externo);
    const scope = { [candidate.outer]: externo, [candidate.inner]: lo + t * (hi - lo) };
    const u = scope[azimute], v = scope[segundo];
    // Nos polos a área zera; f é lido um passo para dentro.
    const vf = Math.abs(area(v)) < 1e-9 ? v + (v < PI / 2 ? 1e-6 : -1e-6) : v;
    let valor; try { valor = Number(f.evaluate({ ...scope, [segundo]: vf })) / area(vf); } catch { valor = NaN; }
    const fora = visivel < 0.999 && Math.abs(Math.atan2(Math.sin(u + PI / 4), Math.cos(u + PI / 4))) <= PI * (1 - visivel);
    const [x, y, z] = posicao(u, v);
    return { x, y, z: fora ? null : z, valor: Number.isFinite(valor) ? Number(valor.toFixed(9)) : null };
  };
  const malha = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => ponto(a + (b - a) * i / n, j / n)));
  const eixo = chave => malha.map(linha => linha.map(p => p[chave]));
  const valores = eixo('valor').flat().filter(v => v !== null);
  const min = Math.min(...valores), max = Math.max(...valores);
  const uniforme = !s.volumeColor || !valores.length || perto(min, max);
  const traces = [{
    type: 'surface', x: eixo('x'), y: eixo('y'), z: eixo('z'), surfacecolor: uniforme ? eixo('valor').map(l => l.map(() => 0)) : eixo('valor'),
    colorscale: uniforme ? [[0, '#26849a'], [1, '#26849a']] : 'Viridis', showscale: !uniforme, colorbar: { title: { text: 'f' }, thickness: 12, len: 0.6 },
    connectgaps: false, hovertemplate: 'x=%{x:.3g}<br>y=%{y:.3g}<br>z=%{z:.3g}<extra></extra>',
  }];
  if (s.volumeGhost) {
    // Arcos da superfície inteira, para situar o pedaço integrado (semiesfera, faixa).
    const [v0, v1] = tipo === 'cilindro' ? faixaDe(candidate, segundo) : tipo === 'toro' ? [0, DOIS_PI] : [0, PI];
    const x = [], y = [], z = [];
    const arco = pontos => { for (const p of pontos) { x.push(p[0]); y.push(p[1]); z.push(p[2]); } x.push(null); y.push(null); z.push(null); };
    const passos = Array.from({ length: 49 }, (_, i) => i / 48);
    for (let i = 0; i < 16; i++) arco(passos.map(t => posicao(i * DOIS_PI / 16, v0 + t * (v1 - v0))));
    for (let j = 0; j <= 8; j++) arco(passos.map(t => posicao(t * DOIS_PI, v0 + j * (v1 - v0) / 8)));
    traces.push({ type: 'scatter3d', mode: 'lines', x, y, z, line: { color: 'rgba(100,116,139,.45)', width: 2 }, hoverinfo: 'skip', showlegend: false });
  }
  return traces;
}
