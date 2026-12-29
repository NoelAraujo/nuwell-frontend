// Relatório de dependências, grafo de imports e exports sem uso (item 6.3).
// Somente leitura: não altera src/. Usa o compilador TypeScript já instalado.
// Uso: node scripts/relatorio-morto.mjs [--json=arquivo]
import ts from 'typescript';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ignorarDir = new Set([
  'node_modules',
  '.git',
  '.ws',
  'dist',
  '.playwright-cli',
  '.agents',
  'agent',
  '.claude',
  'experimentos',
  'assets-originais',
  'test-fixtures',
  'public',
  'projetos',
  'examples',
]);
const ignorarArquivo = /(?:engine\.bundle\.js|plotly\.min\.js|picoc\.umd\.js|\.min\.js)$/;
const analisaveis = new Set(['.ts', '.svelte', '.js', '.mjs', '.mts', '.cjs', '.html', '.css']);
const modulos = new Set(['.ts', '.svelte', '.js', '.mjs', '.mts', '.cjs']);

function ehAnalisavel(rel) {
  if (ignorarArquivo.test(rel)) return false;
  return analisaveis.has(path.extname(rel));
}

async function andar(dir, relBase = '') {
  const saida = [];
  let entradas;
  try {
    entradas = await readdir(dir, { withFileTypes: true });
  } catch {
    return saida;
  }
  for (const e of entradas) {
    const rel = relBase ? `${relBase}/${e.name}` : e.name;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) {
      // Só ignora essas pastas na raiz; `src/lib/projetos` e similares são código.
      if (relBase === '' && ignorarDir.has(e.name)) continue;
      saida.push(...(await andar(abs, rel)));
    } else if (e.isFile() && ehAnalisavel(rel)) {
      saida.push({ abs, rel });
    }
  }
  return saida;
}

const raizes = ['src', 'scripts', 'vite'];
const arquivos = [];
for (const r of raizes) arquivos.push(...(await andar(path.join(root, r), r)));
for (const nome of ['vite.config.ts', 'svelte.config.js', 'eslint.config.js', 'index.html']) {
  const abs = path.join(root, nome);
  try {
    await readFile(abs);
    arquivos.push({ abs, rel: nome });
  } catch {}
}
// Os scripts de relatório não justificam dependências por si mesmos.
const arquivosFonte = arquivos.filter((a) => !a.rel.startsWith('scripts/checks/relatorio-'));

const porRel = new Map(arquivos.map((a) => [a.rel, a]));

function resolver(spec, deRel) {
  if (!spec) return null;
  let s = spec.split('?')[0].split('#')[0];
  if (!s) return null;
  if (s.startsWith('$lib/')) s = `src/lib/${s.slice(5)}`;
  else if (s.startsWith('/')) s = s.slice(1);
  else if (!s.startsWith('.')) return null;
  const base = s.startsWith('.')
    ? path.posix.normalize(path.posix.join(path.posix.dirname(deRel), s))
    : path.posix.normalize(s);
  const candidatos = [base];
  const ext = path.posix.extname(base);
  if (ext === '.svelte') candidatos.push(`${base}.ts`); // módulos .svelte.ts
  if (!ext) {
    for (const e of ['.ts', '.svelte', '.js', '.mjs', '.mts', '.svelte.ts']) candidatos.push(base + e);
    for (const e of ['.ts', '.svelte', '.js', '.mjs']) candidatos.push(`${base}/index${e}`);
  }
  if (ext === '.js') {
    candidatos.push(`${base.slice(0, -3)}.ts`);
    candidatos.push(`${base.slice(0, -3)}.mts`);
  }
  for (const c of candidatos) {
    const f = porRel.get(c);
    if (f) return f.rel;
  }
  return null;
}

function ehSvelte(rel) {
  return rel.endsWith('.svelte');
}

/** Extrai imports/reexports de um trecho TS/JS. */
function analisarTrecho(codigo, rel, deslocamentoLinha = 0) {
  const sf = ts.createSourceFile(rel + '.ts', codigo, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const imports = [];
  const reexports = [];
  const exportsNomes = [];
  const exportStar = [];
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1 + deslocamentoLinha;

  function nomesDeBinding(name, acc) {
    if (ts.isIdentifier(name)) acc.push(name.text);
    else if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
      for (const el of name.elements) if (ts.isBindingElement(el)) nomesDeBinding(el.name, acc);
    }
  }

  function visitar(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text;
      const nomes = [];
      let namespace = false;
      const cl = node.importClause;
      if (cl) {
        if (cl.name) nomes.push('default');
        if (cl.namedBindings) {
          if (ts.isNamespaceImport(cl.namedBindings)) namespace = true;
          else for (const el of cl.namedBindings.elements) nomes.push((el.propertyName ?? el.name).text);
        }
      }
      imports.push({ spec, nomes, namespace, linha: lineOf(node), tipo: 'static' });
    } else if (ts.isExportDeclaration(node)) {
      const mod = node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : null;
      if (mod && node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const el of node.exportClause.elements) {
          reexports.push({
            spec: mod,
            exportado: el.name.text,
            origem: (el.propertyName ?? el.name).text,
            linha: lineOf(node),
          });
        }
      } else if (mod && node.exportClause && ts.isNamespaceExport(node.exportClause)) {
        reexports.push({ spec: mod, exportado: node.exportClause.name.text, origem: '*', linha: lineOf(node) });
      } else if (mod) {
        reexports.push({ spec: mod, exportado: '*', origem: '*', linha: lineOf(node) });
        exportStar.push(mod);
      } else if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const el of node.exportClause.elements) exportsNomes.push({ nome: el.name.text, linha: lineOf(node) });
      }
    } else if (ts.isCallExpression(node)) {
      const expr = node.expression;
      if (
        expr.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length &&
        ts.isStringLiteralLike(node.arguments[0])
      ) {
        imports.push({
          spec: node.arguments[0].text,
          nomes: [],
          namespace: true,
          linha: lineOf(node),
          tipo: 'dynamic',
        });
      } else if (
        ts.isIdentifier(expr) &&
        expr.text === 'require' &&
        node.arguments.length &&
        ts.isStringLiteralLike(node.arguments[0])
      ) {
        imports.push({
          spec: node.arguments[0].text,
          nomes: [],
          namespace: true,
          linha: lineOf(node),
          tipo: 'require',
        });
      }
    }

    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isEnumDeclaration(node)) &&
      node.name &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      const padrao =
        ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
      exportsNomes.push({ nome: padrao ? 'default' : node.name.text, linha: lineOf(node) });
    }
    if (ts.isVariableStatement(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
      for (const d of node.declarationList.declarations) {
        const nomes = [];
        nomesDeBinding(d.name, nomes);
        for (const nome of nomes) exportsNomes.push({ nome, linha: lineOf(node) });
      }
    }
    if (ts.isExportAssignment(node)) exportsNomes.push({ nome: 'default', linha: lineOf(node) });
    if (ts.isModuleDeclaration(node) && node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
      exportsNomes.push({ nome: node.name?.text ?? 'default', linha: lineOf(node) });
    }
    ts.forEachChild(node, visitar);
  }
  visitar(sf);
  return { imports, reexports, exportsNomes, exportStar };
}

function analisarArquivo(rel, texto) {
  let imports = [],
    reexports = [],
    exportsNomes = [],
    exportStar = [];
  if (rel.endsWith('.html')) {
    for (const m of texto.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      const attrs = m[1];
      const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
      if (src) imports.push({ spec: src[1], nomes: [], namespace: true, linha: 1, tipo: 'static' });
      else if (m[2].trim()) {
        const a = analisarTrecho(m[2], rel);
        imports.push(...a.imports);
      }
    }
    return { imports, reexports, exportsNomes, exportStar };
  }
  if (ehSvelte(rel)) {
    for (const m of texto.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
      const a = analisarTrecho(m[1], rel);
      imports.push(...a.imports);
      reexports.push(...a.reexports);
      exportsNomes.push(...a.exportsNomes);
      exportStar.push(...a.exportStar);
    }
    // imports dinâmicos no markup ({#await import('...')})
    for (const m of texto.matchAll(/\bimport\s*\(\s*(?:\/\*[\s\S]*?\*\/\s*)?(['"`])([^'"`]+)\1/g)) {
      imports.push({ spec: m[2], nomes: [], namespace: true, linha: 1, tipo: 'dynamic' });
    }
    return { imports, reexports, exportsNomes, exportStar };
  }
  if (rel.endsWith('.css')) {
    for (const m of texto.matchAll(/@import\s+(?:url\()?['"]([^'"]+)['"]/g)) {
      imports.push({ spec: m[1], nomes: [], namespace: true, linha: 1, tipo: 'static' });
    }
    return { imports, reexports, exportsNomes, exportStar };
  }
  return analisarTrecho(texto, rel);
}

const textos = new Map();
const analise = new Map();
for (const f of arquivosFonte) {
  const texto = await readFile(f.abs, 'utf8');
  textos.set(f.rel, texto);
  analise.set(f.rel, analisarArquivo(f.rel, texto));
}

// ---------- dependências ----------
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
const nomesDeps = Object.keys(deps).sort();
const usoDep = new Map(
  nomesDeps.map((n) => [n, { importadores: [], specs: new Set(), cli: [], copia: [], vendor: [], config: [] }]),
);

function pacoteDe(spec) {
  if (
    !spec ||
    spec.startsWith('.') ||
    spec.startsWith('/') ||
    spec.startsWith('$lib') ||
    spec.startsWith('node:') ||
    spec.includes(':')
  )
    return null;
  if (spec.startsWith('@')) {
    const p = spec.split('/');
    return p.length >= 2 ? `${p[0]}/${p[1]}` : spec;
  }
  return spec.split('/')[0];
}

for (const [rel, a] of analise) {
  for (const imp of a.imports) {
    const p = pacoteDe(imp.spec);
    if (!p || !usoDep.has(p)) continue;
    const u = usoDep.get(p);
    u.specs.add(imp.spec);
    if (!u.importadores.includes(rel)) u.importadores.push(rel);
  }
}

// Uso indireto: fontes do vendor empacotadas pelos scripts de build.
const vendedores = [];
for (const base of ['vendor']) vendedores.push(...(await andar(path.join(root, base), base)));
for (const v of vendedores) {
  const texto = await readFile(v.abs, 'utf8');
  const a = analisarArquivo(v.rel, texto);
  for (const imp of a.imports) {
    const p = pacoteDe(imp.spec);
    if (p && usoDep.has(p) && !usoDep.get(p).vendor.includes(v.rel)) usoDep.get(p).vendor.push(v.rel);
  }
}

const binarios = new Map();
for (const n of nomesDeps) {
  try {
    const j = JSON.parse(await readFile(path.join(root, 'node_modules', n, 'package.json'), 'utf8'));
    const bin = typeof j.bin === 'string' ? [n] : j.bin ? Object.keys(j.bin) : [];
    binarios.set(n, bin);
  } catch {
    binarios.set(n, []);
  }
}
const scriptsNpm = Object.values(pkg.scripts ?? {}).join('\n');
const textoConfigs = [];
for (const nome of ['.prettierrc.json', 'tsconfig.json', 'svelte.config.js', 'eslint.config.js', 'vite.config.ts']) {
  try {
    textoConfigs.push(await readFile(path.join(root, nome), 'utf8'));
  } catch {}
}
for (const n of nomesDeps) {
  const u = usoDep.get(n);
  for (const b of binarios.get(n) ?? []) {
    if (new RegExp(`(?:^|[\\s;&|(/])${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[\\s;&|)])`, 'm').test(scriptsNpm))
      u.cli.push(`npm script: ${b}`);
  }
  // Cópia/licença explícita em node_modules/<pkg> conta como uso de build.
  for (const [rel, texto] of textos) {
    if (texto.includes(`node_modules/${n}/`) || texto.includes(`'${n}', '`) || texto.includes(`"${n}", "`)) {
      if (rel.startsWith('scripts/')) u.copia.push(rel);
    }
  }
  // Configs (JSON/YAML) citam plugins e tipos sem import estático.
  const escapado = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (textoConfigs.some((t) => new RegExp(`(?:^|[^A-Za-z0-9_@/.-])${escapado}(?:$|[^A-Za-z0-9_@/.-])`, 'm').test(t))) {
    u.config.push('config do repositório');
  }
}
// `typescript` não é importado: entra pelo binário svelte-check e pelo tsconfig.
if (/svelte-check/.test(scriptsNpm)) usoDep.get('typescript')?.cli.push('npm script: svelte-check');

const nomesTipos = new Map([
  ['@types/node', null],
  ['@types/sortablejs', 'sortablejs'],
  ['@types/three', 'three'],
  ['@types/ws', 'ws'],
]);

function statusDep(n) {
  const u = usoDep.get(n);
  if (u.importadores.length) return 'importado';
  if (u.vendor.length) return 'indireto-vendor';
  if (u.cli.length) return 'cli-npm';
  if (u.config.length) return 'config';
  if (u.copia.length) return 'copia-build';
  if (nomesTipos.has(n)) {
    const par = nomesTipos.get(n);
    if (!par) return n === '@types/node' ? 'tipos-implicitos' : 'sem-uso';
    const up = usoDep.get(par);
    if (up && (up.importadores.length || up.vendor.length || up.cli.length)) return `tipos-de:${par}`;
    return 'sem-uso';
  }
  return 'sem-uso';
}

const dependencias = nomesDeps.map((n) => ({
  nome: n,
  versao: deps[n],
  tipo: pkg.dependencies?.[n] ? 'prod' : 'dev',
  status: statusDep(n),
  importadores: usoDep.get(n).importadores,
  specs: [...usoDep.get(n).specs].sort(),
  vendor: usoDep.get(n).vendor,
  cli: usoDep.get(n).cli,
  config: usoDep.get(n).config,
  copia: usoDep.get(n).copia,
}));

// ---------- grafo ----------
const entradasRuntime = ['src/main.ts', 'src/App.svelte'];
const entradasHtml = ['index.html'];
const entradasBuild = [];
for (const a of arquivos) {
  if (a.rel.startsWith('vite/') || /(?:^|\/)[^/]*\.config\.[cm]?[jt]s$/.test(a.rel)) entradasBuild.push(a.rel);
  else if (a.rel.startsWith('scripts/') && !/relatorio-/.test(a.rel)) entradasBuild.push(a.rel);
}

function arestasDe(rel) {
  const a = analise.get(rel);
  if (!a) return [];
  const saida = [];
  for (const imp of [...a.imports, ...a.reexports]) {
    const alvo = resolver(imp.spec, rel);
    if (alvo)
      saida.push({ alvo, tipo: imp.tipo ?? 'reexport', nomes: imp.nomes ?? [], namespace: imp.namespace ?? false });
  }
  // Workers e outros módulos carregados por URL relativa (`new Worker(new URL(...))`).
  const texto = textos.get(rel) ?? '';
  for (const m of texto.matchAll(/new\s+URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)) {
    const alvo = resolver(m[1], rel);
    if (alvo) saida.push({ alvo, tipo: 'url', nomes: [], namespace: true });
  }
  return saida;
}

// import.meta.glob: marca os arquivos casados como alcançáveis.
const padroesGlob = [];
function globParaRegex(p) {
  let s = p;
  if (s.startsWith('/')) s = s.slice(1);
  else s = path.posix.join(path.posix.dirname(p), '');
  const esc = s.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const CURINGA = '@@GLOBSTAR@@';
  const rx = esc
    .replace(/\*\*/g, CURINGA)
    .replace(/\*/g, '[^/]*')
    .replace(new RegExp(CURINGA, 'g'), '.*')
    .replace(/\?/g, '[^/]');
  return new RegExp(`^${rx}$`);
}
const conjuntosGlob = new Set();
for (const [rel, texto] of textos) {
  for (const m of texto.matchAll(/import\.meta\.glob\s*\(\s*(['"`])([^'"`]+)\1/g)) {
    padroesGlob.push({ rel, padrao: m[2] });
    const rx = globParaRegex(m[2]);
    for (const f of arquivos) if (rx.test(f.rel)) conjuntosGlob.add(f.rel);
  }
}

function alcance(entradas) {
  const vistos = new Set();
  const fila = [...entradas];
  while (fila.length) {
    const rel = fila.pop();
    if (vistos.has(rel)) continue;
    vistos.add(rel);
    for (const e of arestasDe(rel)) if (!vistos.has(e.alvo)) fila.push(e.alvo);
  }
  for (const g of conjuntosGlob) vistos.add(g);
  return vistos;
}

const alcRuntime = alcance([...entradasRuntime, ...entradasHtml, ...conjuntosGlob]);
const alcBuild = alcance([...entradasRuntime, ...entradasHtml, ...entradasBuild, ...conjuntosGlob]);

const arquivosSrc = arquivos.filter((a) => a.rel.startsWith('src/') && modulos.has(path.extname(a.rel)));
const naoAlcancados = arquivosSrc
  .filter((a) => !alcBuild.has(a.rel))
  .map((a) => {
    const base = path.basename(a.rel);
    const mencoes = [];
    for (const [rel, texto] of textos) {
      if (rel === a.rel) continue;
      if (texto.includes(base) || texto.includes(a.rel)) mencoes.push(rel);
    }
    return {
      arquivo: a.rel,
      apenasRuntime: alcRuntime.has(a.rel),
      mencoes: mencoes.slice(0, 8),
      totalMencoes: mencoes.length,
    };
  });

// Calcula origem: refaz BFS separando runtime/build/teste.
const entradasTeste = entradasBuild.filter((r) => /(?:test|browser|repro|spec)/.test(r));
const entradasNaoTeste = entradasBuild.filter((r) => !/(?:test|browser|repro|spec)/.test(r));
// Scripts de teste montam páginas com caminhos absolutos em template strings
// (ex.: `import Dialog from '/src/lib/...'`), que o parser de imports não vê.
const refsTeste = new Set();
for (const [rel, texto] of textos) {
  if (!rel.startsWith('scripts/')) continue;
  for (const m of texto.matchAll(/['"](\/src\/[^'"\s]+)['"]/g)) {
    const alvo = resolver(m[1], rel);
    if (alvo) refsTeste.add(alvo);
  }
}
const alcNaoTeste = alcance([...entradasRuntime, ...entradasHtml, ...entradasNaoTeste, ...conjuntosGlob]);
const alcTeste = alcance([...entradasTeste, ...refsTeste]);
const soTeste = arquivosSrc.filter((a) => !alcNaoTeste.has(a.rel) && alcTeste.has(a.rel)).map((a) => a.rel);
const soTesteSet = new Set(soTeste);
const naoAlcancadoNada = naoAlcancados
  .filter((a) => a.totalMencoes === 0 && !soTesteSet.has(a.arquivo))
  .map((a) => a.arquivo);

// ---------- exports ----------
const exportacoes = new Map(); // arquivo -> [{nome, linha}]
for (const [rel, a] of analise) {
  if (rel.startsWith('src/') && (rel.endsWith('.ts') || rel.endsWith('.mts'))) {
    const vistos = new Set();
    const lista = [];
    for (const e of a.exportsNomes) {
      if (vistos.has(e.nome)) continue;
      vistos.add(e.nome);
      lista.push(e);
    }
    if (lista.length) exportacoes.set(rel, lista);
  }
}

const usados = new Map(); // arquivo -> Set(nome)
const moduloDe = new Map();
for (const [rel, a] of analise) {
  for (const imp of [...a.imports, ...a.reexports]) {
    const alvo = resolver(imp.spec, rel);
    if (alvo) moduloDe.set(`${rel}\0${imp.spec}`, alvo);
  }
}

function marcar(rel, nomes) {
  if (!usados.has(rel)) usados.set(rel, new Set());
  for (const n of nomes) usados.get(rel).add(n);
}

// Entradas e módulos com glob: todos os exports são considerados usados.
for (const rel of [...entradasRuntime, ...entradasHtml, ...conjuntosGlob]) {
  if (exportacoes.has(rel))
    marcar(
      rel,
      exportacoes.get(rel).map((e) => e.nome),
    );
}

// Propagação: nomes importados -> exports; reexports -> origem.
let mudou = true;
let rodadas = 0;
while (mudou && rodadas++ < 50) {
  mudou = false;
  const antes = new Map([...usados].map(([k, v]) => [k, new Set(v)]));
  for (const [rel, a] of analise) {
    for (const imp of a.imports) {
      const alvo = moduloDe.get(`${rel}\0${imp.spec}`);
      if (!alvo || !exportacoes.has(alvo)) continue;
      const nomes = imp.namespace ? exportacoes.get(alvo).map((e) => e.nome) : imp.nomes;
      marcar(alvo, nomes);
    }
    for (const r of a.reexports) {
      const alvo = moduloDe.get(`${rel}\0${r.spec}`);
      if (!alvo) continue;
      const usadosAqui = usados.get(rel);
      // Só propaga o que este módulo realmente reexporta para um consumidor.
      if (r.origem === '*') {
        if (usadosAqui && usadosAqui.size) marcar(alvo, exportacoes.get(alvo)?.map((e) => e.nome) ?? []);
      } else if (usadosAqui?.has(r.exportado)) {
        marcar(alvo, [r.origem]);
      }
    }
  }
  for (const [rel, nomes] of usados) {
    const b = antes.get(rel);
    if (!b || nomes.size !== b.size) mudou = true;
  }
}

const exportsSemUso = [];
const tokensGlobais = new Map();
for (const texto of textos.values()) {
  for (const m of texto.matchAll(/[A-Za-z_$][\w$]*/g)) tokensGlobais.set(m[0], (tokensGlobais.get(m[0]) ?? 0) + 1);
}
for (const [rel, lista] of exportacoes) {
  const u = usados.get(rel) ?? new Set();
  for (const e of lista) {
    if (u.has(e.nome)) continue;
    const texto = textos.get(rel) ?? '';
    const ocorrencias = (texto.match(new RegExp(`\\b${e.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g')) ?? [])
      .length;
    const globais = tokensGlobais.get(e.nome) ?? 0;
    const arquivoAlcancado = alcBuild.has(rel);
    const dts = rel.endsWith('.d.ts');
    const confianca = !arquivoAlcancado || dts ? 'baixo' : ocorrencias === 1 && globais <= 1 ? 'alto' : 'medio';
    exportsSemUso.push({
      arquivo: rel,
      nome: e.nome,
      linha: e.linha,
      ocorrenciasNoArquivo: ocorrencias,
      mencoesGlobais: globais,
      arquivoAlcancado,
      dts,
      confianca,
    });
  }
}

// ---------- consolidação ----------
const d = {
  geradoEm: new Date().toISOString(),
  totais: {
    arquivosAnalisados: arquivosFonte.length,
    arquivosSrc: arquivosSrc.length,
    entradas: [...new Set([...entradasRuntime, ...entradasHtml, ...entradasBuild])].length,
  },
  entradas: {
    runtime: entradasRuntime,
    html: entradasHtml,
    buildScripts: entradasBuild.filter((r) => r.startsWith('scripts/')).length,
    buildConfigs: entradasBuild.filter((r) => !r.startsWith('scripts/')).length,
    glob: padroesGlob,
  },
  dependencias,
  grafo: {
    alcancadosBuild: alcBuild.size,
    naoAlcancados: naoAlcancados.map((x) => ({ ...x, emTeste: soTesteSet.has(x.arquivo) })),
    naoAlcancadoNada,
    soTeste,
  },
  exportsSemUso,
  usadosPorArquivo: Object.fromEntries([...usados].map(([k, v]) => [k, [...v].sort()])),
};
const arg = process.argv.find((a) => a.startsWith('--json='));
if (arg) await writeFile(arg.slice(7), JSON.stringify(d, null, 2));
else console.log(JSON.stringify(d, null, 2));
