import { parseLatexToAst } from './origem/src/lib/math/parse/parser.ts';
import { toMathJsExpression } from './origem/src/lib/math/parse/mathjs-printer.ts';
import { math } from './engineMath.js';
import { classificarSuperficie, construirSuperficie, NOMES_SUPERFICIE } from './integralSurface.js';

export const VOLUME_DEFAULTS = { volumeSurface: true, volumeGhost: true, volumeFloor: true, volumeWalls: true, volumeProjection: true, volumeRiemann: false, volumeResolution: 40, volumePartition: 8, volumeVisible: 100, volumeEstimate: true, enforce1to1: true };
export const VOLUME_SCHEMA = { title: 'Integral dupla · volume', defaults: { showTitle: true, ...VOLUME_DEFAULTS }, fields: [
  { key: 'enforce1to1', type: 'checkbox', label: 'Manter proporção 1:1:1 dos eixos', hint: 'Desative para ajustar os eixos independentemente e preencher a cena.' },
  { key: 'volumeSurface', type: 'checkbox', label: 'Superfície sobre a região' },
  { key: 'volumeGhost', type: 'checkbox', label: 'Continuidade fora da região' },
  { key: 'volumeFloor', type: 'checkbox', label: 'Piso da integral' },
  { key: 'volumeWalls', type: 'checkbox', label: 'Paredes do sólido' },
  { key: 'volumeProjection', type: 'checkbox', label: 'Projeção no plano xy' },
  { key: 'volumeRiemann', type: 'checkbox', label: 'Prismas de Riemann', hint: 'Substitui o sólido liso por uma aproximação em células.' },
  { key: 'volumeResolution', type: 'range', label: 'Resolução da superfície', min: 20, max: 64, step: 2 },
  { key: 'volumePartition', type: 'range', label: 'Partição de Riemann', min: 4, max: 18, step: 1 },
  { key: 'volumeVisible', type: 'range', label: 'Quanto exibir', min: 20, max: 100, step: 5, unit: '%' },
  { key: 'volumeEstimate', type: 'checkbox', label: 'Estimativa numérica', hint: 'Uma comparação de malhas; não demonstra convergência.' },
] };

export const SURFACE_SCHEMA = { title: 'Integral de superfície', defaults: { showTitle: true, ...VOLUME_DEFAULTS, volumeSistema: 'superficie', volumeRaio: 0, volumeColor: true }, fields: [
  { key: 'volumeSistema', type: 'choice', label: 'Desenhar', choices: [{ value: 'superficie', label: 'A superfície no espaço' }, { value: 'parametros', label: 'O integrando sobre os parâmetros' }] },
  { key: 'volumeRaio', type: 'range', label: 'Raio (0 = deduzido da expressão)', min: 0, max: 10, step: 0.5 },
  { key: 'volumeColor', type: 'checkbox', label: 'Colorir pelo valor de f' },
  { key: 'volumeGhost', type: 'checkbox', label: 'Linhas da superfície inteira' },
  { key: 'volumeResolution', type: 'range', label: 'Resolução da superfície', min: 20, max: 64, step: 2 },
  { key: 'volumeVisible', type: 'range', label: 'Quanto exibir', min: 20, max: 100, step: 5, unit: '%' },
  { key: 'volumeEstimate', type: 'checkbox', label: 'Estimativa numérica', hint: 'Uma comparação de malhas; não demonstra convergência.' },
  { key: 'enforce1to1', type: 'checkbox', label: 'Manter proporção 1:1:1 dos eixos' },
] };

export function detectarIntegralVolume(latex) {
  if ((String(latex).match(/\\int(?![a-zA-Z])/g) || []).length !== 2) return null;
  try {
    // `A = \iint ...` e `\iint ... = 36\pi`: a integral é um dos membros da igualdade.
    const membros = node => node?.kind === 'BinaryOp' && node.op === '=' ? [...membros(node.left), ...membros(node.right)] : [node];
    const outer = membros(parseLatexToAst(String(latex).replace(/^\s*=/, ''))).find(node => node?.kind === 'Integral'), inner = outer?.integrand;
    if (outer?.kind !== 'Integral' || inner?.kind !== 'Integral' || !outer.lower || !outer.upper || !inner.lower || !inner.upper) return null;
    const a = outer.variable?.name, b = inner.variable?.name;
    if (!a || !b || a === b) return null;
    const raio = [a, b].find(v => v === 'r' || v === 'rho');
    const polar = !!raio && [a, b].includes('theta');
    // Fora de (x,y) e polares, o gráfico é desenhado no plano dos próprios parâmetros.
    const cartesiano = [a, b].includes('x') && [a, b].includes('y');
    const axes = polar || cartesiano ? ['x', 'y'] : [a, b];
    const expr = toMathJsExpression(inner.integrand);
    const limits = [outer.lower, outer.upper, inner.lower, inner.upper].map(node => toMathJsExpression(node));
    const compiled = [expr, ...limits].map(s => math.compile(s));
    const lo = Number(compiled[1].evaluate({})), hi = Number(compiled[2].evaluate({}));
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo >= hi) return null;
    for (const v of [lo, (lo + hi) / 2, hi]) {
      const scope = { [a]: v };
      if (![compiled[3], compiled[4]].every(f => Number.isFinite(Number(f.evaluate(scope))))) return null;
    }
    // Um parâmetro livre (`k x`) não tem gráfico: avaliar lança e cai no catch.
    const u = lo + 0.37 * (hi - lo), innerLo = Number(compiled[3].evaluate({ [a]: u })), innerHi = Number(compiled[4].evaluate({ [a]: u }));
    compiled[0].evaluate({ [a]: u, [b]: innerLo + 0.61 * (innerHi - innerLo) });
    const candidate = { type: 'integral_volume', expr, outer: a, inner: b, limits, polar, raio, axes };
    const superficie = classificarSuperficie(candidate, String(latex));
    return superficie
      ? { ...candidate, superficie, rotulo: `Integral de superfície · ${NOMES_SUPERFICIE[superficie.tipo]}` }
      : candidate;
  } catch { return null; }
}

function numero(value, fallback, min, max) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}
function compilador(candidate) {
  const [f, lower, upper, innerLower, innerUpper] = [candidate.expr, ...candidate.limits].map(s => math.compile(s));
  const a = Number(lower.evaluate({})), b = Number(upper.evaluate({}));
  if (!Number.isFinite(a) || !Number.isFinite(b) || a >= b) throw new Error('Limites externos inválidos.');
  const [vx, vy] = candidate.axes;
  const plano = (x, y) => candidate.polar
    ? { [candidate.raio]: Math.hypot(x, y), theta: ((Math.atan2(y, x) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) }
    : { [vx]: x, [vy]: y };
  function point(u, t) {
    const scope = { [candidate.outer]: u };
    const lo = Number(innerLower.evaluate(scope)), hi = Number(innerUpper.evaluate(scope));
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) return null;
    scope[candidate.inner] = lo + t * (hi - lo);
    let integrand; try { integrand = Number(f.evaluate(scope)); } catch { integrand = NaN; }
    const r = scope[candidate.raio], theta = scope.theta;
    const x = candidate.polar ? r * Math.cos(theta) : scope[vx];
    const y = candidate.polar ? r * Math.sin(theta) : scope[vy];
    // A integral polar já inclui o jacobiano r; a altura geométrica é integrando/r.
    const z = candidate.polar ? (r === 0 ? NaN : integrand / r) : integrand;
    return { x, y, z: Number.isFinite(z) ? z : null, integrand, width: hi - lo };
  }
  function outside(x, y) {
    const scope = plano(x, y);
    const u = scope[candidate.outer], v = scope[candidate.inner];
    try { return u < a || u > b || v < Number(innerLower.evaluate(scope)) || v > Number(innerUpper.evaluate(scope)); } catch { return true; }
  }
  function height(x, y) {
    const scope = plano(x, y);
    try { const z = Number(f.evaluate(scope)); return candidate.polar ? z / Math.hypot(x, y) : z; } catch { return NaN; }
  }
  return { a, b, point, outside, height };
}
export function estimarIntegralVolume(candidate) {
  const { a, b, point } = compilador(candidate);
  const results = [32, 64, 128].map(n => {
    let signed = 0, absolute = 0, missing = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const p = point(a + (b - a) * (i + 0.5) / n, (j + 0.5) / n);
      if (!p || !Number.isFinite(p.integrand)) { missing++; continue; }
      const part = p.integrand * p.width * (b - a) / (n * n);
      signed += part; absolute += Math.abs(part);
    }
    return { signed, absolute, missing };
  });
  const last = results[2], d1 = Math.abs(results[1].signed - results[0].signed), d2 = Math.abs(last.signed - results[1].signed);
  const stable = !last.missing && d2 < 0.01 * Math.max(1, Math.abs(last.signed)) && d2 <= d1 * 1.2 + 1e-12;
  return { ...last, stable, samples: results.map(r => r.signed) };
}

export function construirIntegralVolume(candidate, options = {}) {
  if (typeof options === 'number') options = { volumeResolution: options, volumeGhost: false, volumeProjection: false };
  if (candidate.superficie && options.volumeSistema !== 'parametros')
    return construirSuperficie(candidate, { ...SURFACE_SCHEMA.defaults, ...options });
  const s = { ...VOLUME_DEFAULTS, ...options }, n = Math.round(numero(s.volumeResolution, 40, 20, 64));
  const visible = numero(s.volumeVisible, 100, 20, 100) / 100;
  const { a, b, point, outside, height } = compilador(candidate);
  const grid = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => point(a + (b-a)*i/n, j/n)));
  const centerPoints = grid.flat().filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!centerPoints.length) throw new Error('Não foi possível desenhar a região desta integral.');
  const xmin = Math.min(...centerPoints.map(p => p.x)), xmax = Math.max(...centerPoints.map(p => p.x));
  const ymin = Math.min(...centerPoints.map(p => p.y)), ymax = Math.max(...centerPoints.map(p => p.y));
  const cx = (xmin+xmax)/2, cy = (ymin+ymax)/2, angle = Math.PI * (1-visible);
  const shown = p => p && (visible >= 0.999 || Math.abs(Math.atan2(p.y-cy, p.x-cx) + Math.PI/4) > angle);
  const val = (p, key) => p && Number.isFinite(p[key]) ? p[key] : null;
  const coords = key => grid.map(row => row.map(p => val(p, key)));
  const xs = coords('x'), ys = coords('y');
  const zs = grid.map(row => row.map(p => shown(p) ? val(p, 'z') : null));
  const zeros = grid.map(row => row.map(p => shown(p) && p?.z !== null ? 0 : null));
  const traces = [];
  const surface = (z, color, opacity = 1) => ({ type: 'surface', x: xs, y: ys, z, colorscale: [[0,color],[1,color]], showscale: false, opacity, connectgaps: false, hovertemplate: 'x=%{x:.3g}<br>y=%{y:.3g}<br>z=%{z:.3g}<extra></extra>' });
  if (s.volumeSurface && !s.volumeRiemann) traces.push(surface(zs, '#26849a'));
  if (s.volumeFloor && !s.volumeRiemann) traces.push(surface(zeros, '#cbdde0', 0.75));
  if (s.volumeWalls && !s.volumeRiemann) {
    // Fronteiras do domínio e do recorte, extraídas das células visíveis.
    const wx=[], wy=[], wz=[], ii=[], jj=[], kk=[];
    const cells = Array.from({length:n}, (_,i) => Array.from({length:n}, (_,j) => shown(point(a+(b-a)*(i+.5)/n,(j+.5)/n))));
    const add = (p,q) => { if (!p || !q || p.z === null || q.z === null) return; const k=wx.length; wx.push(p.x,q.x,q.x,p.x); wy.push(p.y,q.y,q.y,p.y); wz.push(0,0,q.z,p.z); ii.push(k,k); jj.push(k+1,k+2); kk.push(k+2,k+3); };
    for(let i=0;i<n;i++) for(let j=0;j<n;j++) if(cells[i][j]) {
      if(i===0 || !cells[i-1][j]) add(grid[i][j],grid[i][j+1]);
      if(i===n-1 || !cells[i+1][j]) add(grid[i+1][j],grid[i+1][j+1]);
      if(j===0 || !cells[i][j-1]) add(grid[i][j],grid[i+1][j]);
      if(j===n-1 || !cells[i][j+1]) add(grid[i][j+1],grid[i+1][j+1]);
    }
    traces.push({type:'mesh3d',x:wx,y:wy,z:wz,i:ii,j:jj,k:kk,color:'#65adba',opacity:.65,hoverinfo:'skip',showlegend:false});
  }
  if (s.volumeProjection) {
    const edges = [grid[0], grid[n], grid.map(row=>row[0]), grid.map(row=>row[n])];
    for (const edge of edges) traces.push({ type:'scatter3d', mode:'lines', x:edge.map(p=>val(p,'x')), y:edge.map(p=>val(p,'y')), z:edge.map(p=>p?0:null), line:{color:'#256779',width:5}, hoverinfo:'skip',showlegend:false });
  }
  if (s.volumeRiemann) {
    const m=Math.round(numero(s.volumePartition,8,4,18)), x=[],y=[],z=[], ii=[],jj=[],kk=[];
    const faces=[[0,1,2],[0,2,3],[4,6,5],[4,7,6],[0,4,5],[0,5,1],[1,5,6],[1,6,2],[2,6,7],[2,7,3],[3,7,4],[3,4,0]];
    for(let i=0;i<m;i++) for(let j=0;j<m;j++) {
      const p=point(a+(b-a)*(i+.5)/m,(j+.5)/m); if (!shown(p) || p.z===null) continue;
      const corners=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([u,v])=>point(a+(b-a)*u/m,v/m)); if(corners.some(q=>!q)) continue;
      const base=x.length; for(const h of [0,p.z]) for(const q of corners){x.push(q.x);y.push(q.y);z.push(h);} for(const [u,v,w] of faces){ii.push(base+u);jj.push(base+v);kk.push(base+w);}
    }
    traces.push({type:'mesh3d',x,y,z,i:ii,j:jj,k:kk,color:'#26849a',opacity:.85,flatshading:true,hoverinfo:'skip',showlegend:false});
  }
  if (s.volumeGhost) {
    const gx=[],gy=[],gz=[], size=25, dx=(xmax-xmin)*.25||1, dy=(ymax-ymin)*.25||1;
    for(let i=0;i<=size;i++){const xr=[],yr=[],zr=[];for(let j=0;j<=size;j++){const x=xmin-dx+(xmax-xmin+2*dx)*i/size,y=ymin-dy+(ymax-ymin+2*dy)*j/size;const z=height(x,y);xr.push(x);yr.push(y);zr.push(outside(x,y) && Number.isFinite(z)?z:null);}gx.push(xr);gy.push(yr);gz.push(zr);}
    traces.push({type:'surface',x:gx,y:gy,z:gz,showscale:false,hidesurface:true,contours:{x:{show:true,color:'rgba(148,163,184,.35)',width:1},y:{show:true,color:'rgba(148,163,184,.35)',width:1}},hoverinfo:'skip'});
  }
  return traces;
}
