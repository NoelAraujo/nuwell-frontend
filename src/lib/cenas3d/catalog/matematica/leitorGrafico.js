import { compilar } from './expressao.js';

const FUNDO_PADRAO = '#06051c';
/** Fórmula com os nomes de `escopo`, lidos a cada chamada. */
const formula = (texto, escopo) => {
  const f = compilar(texto, Object.keys(escopo));
  return () => f(escopo);
};
const corValida = (texto) => globalThis.CSS?.supports('color', texto) ?? /^(?:#[\da-f]{3,8}|[a-z]+)$/i.test(texto);

/**
 * Lê o código de um gráfico em Julia (Makie) ou Python (Matplotlib): intervalos, malhas, vetores e chamadas de scatter,
 * lines, surface, wireframe e volumeslices. É um leitor de texto: nada é executado. `data` traz matrizes de fora, em JSON
 * ou CSV; `demo` cria dados ilustrativos para as matrizes que faltarem. Lança Error com texto para o professor.
 */
function lerGrafico(source, { data = '', demo = false } = {}) {
  if (!source.trim() || source.length > 200000 || data.length > 24000000)
    throw Error('Informe código com até 200 mil caracteres e dados com até 24 MB.');
  const vars = Object.create(null),
    scalars = Object.create(null),
    warnings = [],
    series = [],
    colors = Object.create(null);
  const palette = ['#040015', '#00517b', '#00ddec', '#c9fbff'];
  const limits = [null, null, null];
  const names = ['X', 'Y', 'Z'];
  const python = /\b(?:np\.|matplotlib|ax\.scatter)/.test(source);
  const expr = (s) =>
    s
      .replaceAll('np.', '')
      .replaceAll('π', 'pi')
      .replaceAll('₀', '0')
      .replace(/(\d)pi\b/g, '$1*pi')
      .replace(/(\d)f0\b/g, '$1');
  const num = (s) => {
    const n = formula(expr(s.trim()), scalars)();
    if (!Number.isFinite(n)) throw Error('Número inválido em ' + s);
    return n;
  };
  const rgb = (s) =>
    '#' +
    s
      .split(',')
      .map((v) =>
        Math.round(Math.max(0, Math.min(1, num(v))) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  function color(text) {
    const v = text?.trim().replace(/^:|['"]/g, '');
    if (!v) return null;
    return colors[v] || (corValida(v) ? v : null);
  }
  function args(s) {
    let depth = 0,
      from = 0;
    const out = [];
    for (let i = 0; i < s.length; i++) {
      if ('(['.includes(s[i])) depth++;
      if (')]'.includes(s[i])) depth--;
      if (!depth && ',;'.includes(s[i])) {
        out.push(s.slice(from, i).trim());
        from = i + 1;
      }
    }
    return out.concat(s.slice(from).trim()).filter(Boolean);
  }
  function external() {
    if (!data.trim()) return;
    if (data.trim().startsWith('{')) {
      const d = JSON.parse(data);
      for (const [key, val] of Object.entries(d)) {
        if (typeof val === 'number') scalars[key] = val;
        else if (Array.isArray(val)) vars[key] = val;
        else throw Error('O JSON deve conter matrizes ou números nomeados.');
      }
    } else {
      const rows = data
        .trim()
        .split(/\r?\n/)
        .map((row) => row.trim().split(/[,;\s]+/));
      if (rows[0][0].toLowerCase() === 'x') rows.shift();
      if (!rows.length || rows.some((row) => row.length !== 3 || row.some((v) => !v || !Number.isFinite(+v))))
        throw Error('CSV esperado com três colunas x,y,z.');
      vars['atoms.r'] = [0, 1, 2].map((i) => rows.map((row) => +row[i]));
      vars.R = vars['atoms.r'];
      if (!source.includes('volumeslices!')) [vars.x, vars.y, vars.z] = vars.R;
    }
  }
  external();
  const supplied = new Set(Object.keys(vars));
  const code = source
    .replace(/#(?![0-9a-fA-F]{6}['"]).*/g, '')
    .replaceAll('₀', '0')
    .replaceAll('∈', ' in ');
  const statements = [];
  let depth = 0,
    start = 0;
  for (let i = 0; i < code.length; i++) {
    if ('(['.includes(code[i])) depth++;
    if (')]'.includes(code[i])) depth--;
    if (depth === 0 && '\n;'.includes(code[i])) {
      statements.push(code.slice(start, i).trim());
      start = i + 1;
    }
  }
  statements.push(code.slice(start).trim());
  const missing = (name) => {
    throw Error('Dados ausentes para ' + name + '. Informe a matriz no código ou no JSON.');
  };
  let seed = Number(code.match(/seed!\((\d+)\)/)?.[1] || 3456);
  function rand() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function demoMatrix(name) {
    if (!demo || !['atoms.r', 'sensors'].includes(name)) missing(name);
    const [x, y, z] = [[], [], []];
    if (name === 'atoms.r') {
      const match = code.match(/Sphere\(\)\s*,\s*(\d+)\s*,\s*([\d.]+)/);
      const count = Math.min(50000, Number(match?.[1] || 6000)),
        radius = Number(match?.[2] || 10);
      while (x.length < count) {
        const a = 2 * rand() - 1,
          b = 2 * rand() - 1,
          c = 2 * rand() - 1;
        if (a * a + b * b + c * c <= 1) {
          x.push(a * radius);
          y.push(b * radius);
          z.push(c * radius);
        }
      }
      warnings.push('Átomos ilustrativos');
    } else {
      const count = Math.min(50000, Number(code.match(/num_pts\s*=\s*(\d+)/)?.[1] || 64));
      const radius = Number(code.match(/kR\s*=\s*([\d.]+)/)?.[1] || 15);
      const theta = num(code.match(/θ\s*=\s*([^,)\n]+)/)?.[1] || '5*pi/12');
      for (let i = 0; i < count; i++) {
        x.push(radius * Math.sin(theta) * Math.cos((i * 2 * Math.PI) / count));
        y.push(radius * Math.sin(theta) * Math.sin((i * 2 * Math.PI) / count));
        z.push(radius * Math.cos(theta));
      }
      warnings.push('Anel ilustrativo');
    }
    return (vars[name] = [x, y, z]);
  }
  function array(text) {
    let s = text.trim().replace(/^np\.array\(([\s\S]*)\)$/, '$1');
    if (vars[s]) return vars[s];
    const row = s.match(/^([\w.]+)\[\s*(\d+|:)\s*,\s*(\d+|:)\s*\]$/);
    if (row) {
      const m = vars[row[1]] || demoMatrix(row[1]),
        shift = python ? 0 : 1;
      return row[2] === ':' ? m.map((r) => r[+row[3] - shift]) : m[+row[2] - shift];
    }
    const subset = s.match(/^(\w+)\[(\w+)\]$/);
    if (subset) {
      const v = vars[subset[1]] || missing(subset[1]),
        range = vars[subset[2]];
      if (!range) missing(subset[2]);
      return v.slice(range[0] - 1, range[1]);
    }
    if (s.startsWith('[')) {
      if (/^\[\s*\[/.test(s)) return JSON.parse(s);
      const rows = s
        .slice(1, -1)
        .trim()
        .split(/;|\n/)
        .filter((r) => r.trim())
        .map((r) =>
          r
            .trim()
            .split(/[,\s]+/)
            .map(Number),
        );
      return rows.length === 1 ? rows[0] : rows;
    }
    missing(s);
  }
  let gridSize = 0;
  function grid(n, m, fn) {
    gridSize += n * m;
    if (gridSize > 500000) throw Error('Malha muito grande.');
    return Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => fn(i, j)));
  }
  function assign(key, s) {
    if (supplied.has(key)) return;
    const range = s.match(/^(?:LinRange|np\.linspace)\((.+)\)$/);
    if (range) {
      const [a, b, n = 50] = args(range[1]).map(num);
      if (!Number.isInteger(n) || n < 2 || n > 50000) throw Error('Intervalo inválido.');
      vars[key] = Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
      return;
    }
    const comprehension = s.match(/^\[(.+?)\s+for\s+(\w+)\s+in\s+(\w+)\s*,\s*(\w+)\s+in\s+(\w+)\]$/);
    if (comprehension) {
      const [, body, a, u, b, v] = comprehension,
        scope = { ...scalars, [a]: 0, [b]: 0 };
      const f = formula(expr(body), scope);
      vars[key] = grid(vars[u].length, vars[v].length, (i, j) => {
        scope[a] = vars[u][i];
        scope[b] = vars[v][j];
        return f();
      });
      return;
    }
    if (/^\d+:\d+$/.test(s)) {
      vars[key] = s.split(':').map(Number);
      return;
    }
    if (/^RGBf\(/.test(s)) {
      colors[key] = rgb(s.slice(5, -1));
      return;
    }
    if (/^cgrad\s*\(/.test(s)) {
      const stops = [...s.matchAll(/RGBf\(([^)]+)\)/g)].map((m) => rgb(m[1]));
      if (stops.length > 1) palette.splice(0, palette.length, ...stops);
      return;
    }
    if (/^(Atom\(|get_sensors_ring\(|\[norm\(|Laser\(|Axis3\(|Figure\(|fig\.|plt\.|let$)/.test(s)) return;
    if (s.startsWith('[') || s.startsWith('np.array') || /^[\w.]+\[/.test(s)) {
      vars[key] = array(s);
      return;
    }
    if (python && vars.X && vars.Y && /\b[XY]\b/.test(s)) {
      const scope = { ...scalars, X: 0, Y: 0 },
        f = formula(expr(s), scope);
      vars[key] = grid(vars.X.length, vars.X[0].length, (i, j) => {
        scope.X = vars.X[i][j];
        scope.Y = vars.Y[i][j];
        return f();
      });
      return;
    }
    const refs = [...new Set(expr(s).match(/[A-Za-z_]\w*/g) || [])].filter(
      (k) => Array.isArray(vars[k]) && !Array.isArray(vars[k][0]),
    );
    if (refs.length) {
      const scope = { ...scalars };
      for (const k of refs) scope[k] = 0;
      const f = formula(
        expr(s)
          .replace(/\.(?=[*+^/-])/g, '')
          .replace(/(cos|sin|sqrt)\.\(/g, '$1('),
        scope,
      );
      vars[key] = vars[refs[0]].map((_, i) => {
        for (const k of refs) scope[k] = vars[k][i];
        return f();
      });
      return;
    }
    scalars[key] = num(s);
  }
  for (const stmt of statements) {
    if (!stmt) continue;
    if (/^(?:using |import |from |end$|fig$)/.test(stmt)) continue;
    const match = stmt.match(
      /(?:^|=\s*)(?:ax\.)?(scatter3D|scatter|lines|plot3D|plot_surface|plot_wireframe|plot|surface|wireframe|volumeslices|[xyz]lims)!?\(([\s\S]*)\)$/,
    );
    if (!match) {
      const a = stmt.match(/^([\w., Δ]+?)\s*=\s*([\s\S]+)$/);
      if (!a) continue;
      const keys = args(a[1]),
        s = a[2].trim();
      if (s.startsWith('np.meshgrid(')) {
        const [x, y] = args(s.slice(12, -1)).map(array);
        vars[keys[0]] = grid(y.length, x.length, (i, j) => x[j]);
        vars[keys[1]] = grid(y.length, x.length, (i) => y[i]);
      } else if (keys.length === 1) assign(keys[0], s);
      else args(s).forEach((v, i) => assign(keys[i], v));
      continue;
    }
    const op = match[1],
      params = args(match[2]);
    if (params[0] === 'ax') params.shift();
    if (op.endsWith('lims')) {
      limits['xyz'.indexOf(op[0])] = params.map(num);
      continue;
    }
    const opts = Object.fromEntries(
      params.filter((p) => p.includes('=')).map((p) => p.split('=').map((x) => x.trim())),
    );
    const coordArgs = params.filter((p) => !p.includes('='));
    let [x, y, z] = coordArgs.slice(0, 3).map(array);
    if (coordArgs.length === 1 && Array.isArray(x) && x.length === 3 && Array.isArray(x[0])) [x, y, z] = x;
    const kind = op.includes('scatter')
      ? 'points'
      : op.includes('wire')
        ? 'wire'
        : op.includes('surface')
          ? 'surface'
          : op === 'volumeslices'
            ? 'volume'
            : 'line';
    if (![x, y, z].every(Array.isArray)) throw Error('Use três vetores ou matrizes de coordenadas.');
    const item = {
      kind,
      x,
      y,
      z,
      ink: color(opts.color || opts.c),
      size: Number(opts.markersize || Math.sqrt(+opts.s) * 2 || 16),
      outline: !!opts.strokewidth,
    };
    if (kind === 'volume') {
      item.values = vars[params[3]];
      if (!item.values) {
        if (!demo) missing(params[3]);
        warnings.push('Campo gaussiano ilustrativo');
        item.waist = scalars.w0 || 3 * Math.PI;
      }
      if ([x, y, z].some((axis) => axis.length < 2 || axis.length > 1024))
        throw Error('Os eixos do volume precisam de 2 a 1024 coordenadas.');
      if (item.values) {
        const volume = item.values;
        if (
          volume.length !== x.length ||
          volume.some(
            (plane) =>
              !Array.isArray(plane) ||
              plane.length !== y.length ||
              plane.some((row) => !Array.isArray(row) || row.length !== z.length || !row.every(Number.isFinite)),
          )
        )
          throw Error('vol deve seguir as dimensões [x][y][z].');
      }
      item.slices = ['yz', 'xz', 'xy'].map((s, i) =>
        Math.min([x, y, z][i].length, Number(code.match(new RegExp('update_' + s + '[^0-9]+([0-9]+)'))?.[1] || 1)),
      );
    }
    if (kind === 'points' || kind === 'line') {
      if (!x.length || x.length > 100000 || x.length !== y.length || y.length !== z.length)
        throw Error('X, Y e Z devem ter o mesmo número de pontos (até 100 mil).');
      if ((opts.color || opts.c) && !item.ink) item.scalar = array(opts.color || opts.c);
      if (item.scalar && (item.scalar.length !== x.length || !item.scalar.every(Number.isFinite)))
        throw Error('O vetor de cores deve ter um valor numérico por ponto.');
      item.name =
        params[0] === 'sx' ? 'Sensores' : params[0].startsWith('x_a') ? 'Átomos' : kind === 'line' ? 'Linha' : 'Pontos';
    } else if (kind !== 'volume') {
      if (!Array.isArray(z[0]) || z.length < 2 || z[0].length < 2 || z.length * z[0].length > 100000)
        throw Error('Z deve ser uma matriz de até 100 mil vértices.');
      if (!Array.isArray(x[0])) item.x = grid(z.length, z[0].length, (i, j) => (python ? x[j] : x[i]));
      if (!Array.isArray(y[0])) item.y = grid(z.length, z[0].length, (i, j) => (python ? y[i] : y[j]));
      if ([item.x, item.y, item.z].some((a) => a.length !== z.length || a.some((row) => row.length !== z[0].length)))
        throw Error('Dimensões das malhas incompatíveis.');
      item.radial = opts.color?.includes('sqrt');
    }
    if (!Number.isFinite(item.size) || item.size <= 0) item.size = 16;
    item.size = Math.min(item.size, 50);
    if (kind === 'volume' && !item.values && x.length * y.length > 300000) throw Error('Cortes muito grandes.');
    if (series.length >= 30) throw Error('Limite de 30 séries por gráfico.');
    series.push(item);
  }
  if (!series.length) throw Error('Nenhum scatter, linha, superfície ou corte reconhecido.');
  for (let i = 0; i < 3; i++) {
    let min = Infinity,
      max = -Infinity;
    for (const seriesItem of series) {
      for (const v of seriesItem['xyz'[i]].flat()) {
        if (!Number.isFinite(v)) throw Error('Coordenada inválida.');
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
    }
    limits[i] ??= min === max ? [min - 1, max + 1] : [min, max];
  }
  if (limits.some(([a, b]) => !(b > a))) throw Error('Limites inválidos.');
  return { series, limits, palette, warnings, names, background: colors.myBG || FUNDO_PADRAO };
}

export { lerGrafico };
