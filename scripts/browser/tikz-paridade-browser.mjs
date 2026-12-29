#!/usr/bin/env node
// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Etapa 6 — paridade do compilador próprio × TeX no Chrome real (via Vite).
//
// Uso: node scripts/tikz-paridade-browser.mjs [--saida /tmp/tikz-paridade] [--so <id|prefixo>] [--reusar] [--corpus arquivo.json]
//
// Para cada fonte TikZ única do corpus, em ordem e SEM concorrência:
//   1. TeX forçado (motor:'tex')            -> SVG
//   2. próprio forçado (motor:'proprio')    -> modelo + PNG (pipeline real de imagem)
//   3. auto                                 -> rota real e motivo
// Saídas em <saida>: corpus.json, relatorio.json, relatorio.md, casos/<id>/{own,tex,pair}.png,
// folhas/folha-NN.png. Nenhum arquivo do projeto é alterado.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { tikzSource } from '../lib/tikz-test-fixture.mjs';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const opt = (nome, padrao) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : padrao;
};
const saida = opt('--saida', '/tmp/tikz-paridade');
const filtro = opt('--so', '');
// Recompõe relatórios e folhas a partir de capturas do mesmo hash, sem medir novamente.
const reusar = args.includes('--reusar');
const sha = (t) => createHash('sha256').update(t).digest('hex');

// ───────────────────────── corpus ─────────────────────────
const IGNORAR = new Set(['node_modules', '.git', '.venv', 'dist', 'build', 'coverage', 'vendor']);
async function* arquivos(dir) {
  let ents;
  try {
    ents = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of ents) {
    if (IGNORAR.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* arquivos(p);
    else yield p;
  }
}

function envs(texto, nomes) {
  const out = [];
  const re = new RegExp(String.raw`\\begin\{(${nomes.join('|')})\}`, 'g');
  let m;
  while ((m = re.exec(texto))) {
    const fim = texto.indexOf(`\\end{${m[1]}}`, m.index);
    if (fim < 0) continue;
    const f = fim + `\\end{${m[1]}}`.length;
    out.push({ ini: m.index, fim: f, texto: texto.slice(m.index, f) });
    re.lastIndex = f;
  }
  return out;
}

/** tikzpicture/circuitikz + axis solto (fora de qualquer picture), com bibliotecas do preâmbulo. */
function extrairDeTexto(texto) {
  const pre = [];
  for (const m of texto.matchAll(/\\usetikzlibrary\s*\{[^}]*\}/g)) pre.push(m[0]);
  for (const m of texto.matchAll(/\\usepackage(?:\[[^\]]*\])?\s*\{[^}]*(?:pgfplots|circuitikz|tikz-3dplot)[^}]*\}/g))
    pre.push(m[0]);
  const prefixo = [...new Set(pre)].join('\n');
  const quadros = envs(texto, ['tikzpicture', 'circuitikz']);
  const axes = envs(texto, ['axis', 'semilogxaxis', 'semilogyaxis', 'loglogaxis', 'polaraxis']).filter(
    (a) => !quadros.some((q) => a.ini >= q.ini && a.fim <= q.fim),
  );
  return [...quadros, ...axes]
    .sort((a, b) => a.ini - b.ini)
    .map((b, i) => ({ indice: i, fonte: (prefixo ? prefixo + '\n' : '') + b.texto }));
}

function stringsTikz(valor, caminho, out) {
  if (Array.isArray(valor)) valor.forEach((v, i) => stringsTikz(v, `${caminho}[${i}]`, out));
  else if (valor && typeof valor === 'object') {
    for (const [k, v] of Object.entries(valor)) {
      if (k === 'tikz' && typeof v === 'string' && v.trim()) out.push({ caminho: `${caminho}.${k}`, fonte: v });
      else stringsTikz(v, `${caminho}.${k}`, out);
    }
  }
}

async function coletarCorpus() {
  const casos = new Map();
  const origensVazias = [];
  const adicionar = (fonte, origem) => {
    const norm = fonte.replace(/\r\n/g, '\n').trim();
    const h = sha(norm);
    if (!casos.has(h)) casos.set(h, { hash: h, fonte: norm, origens: [] });
    casos.get(h).origens.push(origem);
  };

  // 1. decks reais
  for (const proj of await readdir(join(raiz, 'projetos'), { withFileTypes: true })) {
    if (!proj.isDirectory()) continue;
    const deck = join(raiz, 'projetos', proj.name, 'deck.ndjson');
    let texto;
    try {
      texto = await readFile(deck, 'utf8');
    } catch {
      continue;
    }
    const antes = casos.size;
    texto
      .split('\n')
      .filter(Boolean)
      .forEach((linha, n) => {
        let obj;
        try {
          obj = JSON.parse(linha);
        } catch {
          return;
        }
        const achados = [];
        stringsTikz(obj, '', achados);
        for (const a of achados)
          adicionar(a.fonte, { tipo: 'deck', arquivo: relative(raiz, deck), linha: n + 1, caminho: a.caminho });
      });
    if (casos.size === antes) origensVazias.push(relative(raiz, deck));
  }

  // 2. fontes Beamer/LaTeX/Markdown (projetos importados, docs e aulas-exemplo do backend)
  const pastas = [join(raiz, 'projetos'), join(raiz, 'docs'), join(raiz, '..', 'nuwell-backend', 'aula-exemplo')];
  for (const pasta of pastas) {
    for await (const p of arquivos(pasta)) {
      if (!['.tex', '.md'].includes(extname(p))) continue;
      const texto = await readFile(p, 'utf8');
      if (!/\\begin\{(?:tikzpicture|circuitikz|axis|semilogxaxis|semilogyaxis|loglogaxis|polaraxis)\}/.test(texto))
        continue;
      // .md: só blocos com ambiente real (docs de spec citam TikZ em prosa)
      for (const b of extrairDeTexto(texto)) {
        adicionar(b.fonte, {
          tipo: extname(p) === '.tex' ? 'beamer-tex' : 'markdown',
          arquivo: relative(join(raiz, '..'), p),
          bloco: b.indice,
        });
      }
    }
  }

  // 3. fixture de testes
  adicionar(tikzSource, { tipo: 'fixture', arquivo: 'scripts/lib/tikz-test-fixture.mjs', exportacao: 'tikzSource' });

  // 4. exemplos do mockup (módulo ESM puro)
  const { EXEMPLOS } = await import(pathToFileURL(join(raiz, 'mockups/figuras-tikz/exemplos.js')).href);
  for (const ex of EXEMPLOS)
    adicionar(ex.tikz, {
      tipo: 'mockup',
      arquivo: 'mockups/figuras-tikz/exemplos.js',
      id: ex.id,
      nome: ex.nome,
      grupo: ex.grupo,
    });

  const lista = [...casos.values()].map((c, i) => {
    const o = c.origens[0];
    const rotulo = (
      o.id ??
      o.arquivo
        .split('/')
        .pop()
        .replace(/\.[^.]+$/, '') + (o.bloco !== undefined ? `-${o.bloco}` : '')
    ).replace(/[^\w-]+/g, '_');
    return { id: `${String(i + 1).padStart(3, '0')}-${rotulo}`, ...c };
  });
  return { lista, origensVazias };
}

// ───────────────────────── imagem ─────────────────────────
const dataUrl = (buf) => `data:image/png;base64,${buf.toString('base64')}`;

async function analisarPng(page, png) {
  return page.evaluate(async (url) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let minX = c.width,
      minY = c.height,
      maxX = -1,
      maxY = -1,
      tinta = 0;
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) {
          tinta++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    // tocar a borda = possível recorte
    const borda = maxX >= 0 && (minX <= 0 || minY <= 0 || maxX >= c.width - 1 || maxY >= c.height - 1);
    return { w: c.width, h: c.height, tinta, bbox: maxX < 0 ? null : [minX, minY, maxX, maxY], bordaTocada: borda };
  }, png);
}

async function main() {
  await mkdir(join(saida, 'casos'), { recursive: true });
  await mkdir(join(saida, 'folhas'), { recursive: true });

  const snapshot = opt('--corpus', '');
  const salvo = snapshot ? JSON.parse(await readFile(snapshot, 'utf8')) : null;
  if (salvo && (!Array.isArray(salvo.casos) || salvo.casos.some((c) => sha(c.fonte) !== c.hash)))
    throw new Error('Corpus inválido ou hash divergente.');
  const { lista: todos, origensVazias } = salvo
    ? { lista: salvo.casos, origensVazias: salvo.origensDeckSemTikz ?? [] }
    : await coletarCorpus();
  const corpus = filtro ? todos.filter((c) => c.id.includes(filtro)) : todos;
  await writeFile(
    join(saida, 'corpus.json'),
    JSON.stringify(
      {
        geradoEm: new Date().toISOString(),
        total: corpus.length,
        origensDeckSemTikz: origensVazias,
        casos: corpus.map(({ id, hash, origens, fonte }) => ({ id, hash, origens, fonte })),
      },
      null,
      2,
    ),
  );
  console.log(
    `corpus: ${corpus.length} fontes únicas (de ${todos.reduce((n, c) => n + c.origens.length, 0)} ocorrências)`,
  );

  const server = await createServer({
    configFile: false,
    root: raiz,
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    appType: 'spa',
    logLevel: 'error',
  });
  let browser;
  try {
    await server.listen();
    const origem = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const versao = browser.version();
    const ctx = await browser.newContext({ deviceScaleFactor: 1, viewport: { width: 1600, height: 1000 } });
    const page = await ctx.newPage();
    const errosPagina = [];
    page.on('pageerror', (e) => errosPagina.push(e.message));
    await page.goto(`${origem}/scripts/fixtures/tikz-paridade-fixture.html`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.paridadePronto);
    const comp = await ctx.newPage(); // só compõe pares/folhas a partir de PNGs

    const resultados = [];
    for (const caso of corpus) {
      const dir = join(saida, 'casos', caso.id);
      await mkdir(dir, { recursive: true });
      if (reusar) {
        try {
          const anterior = JSON.parse(await readFile(join(dir, 'caso.json'), 'utf8'));
          if (anterior.hash === caso.hash) {
            resultados.push(anterior);
            continue;
          }
        } catch {
          /* Caso novo: executar os motores normalmente. */
        }
      }
      await writeFile(join(dir, 'fonte.tikz'), caso.fonte + '\n');
      errosPagina.length = 0;
      await page.evaluate(() => window.paridade.limparCaches());
      const r = { id: caso.id, hash: caso.hash, origens: caso.origens, fonteBytes: caso.fonte.length };

      r.tex = await page.evaluate(([i, s]) => window.paridade.compilar(i, s, 'tex'), [caso.id, caso.fonte]);
      r.proprioForcado = await page.evaluate(
        ([i, s]) => window.paridade.compilar(i, s, 'proprio'),
        [caso.id, caso.fonte],
      );
      r.auto = await page.evaluate(([i, s]) => window.paridade.compilar(i, s, 'auto'), [caso.id, caso.fonte]);

      let ownPng = null,
        texPng = null;
      if (r.proprioForcado.ok) {
        try {
          r.proprioImagem = await page.evaluate((i) => window.paridade.montarProprio(i), caso.id);
          ownPng = await page.locator('#own').screenshot();
        } catch (e) {
          r.proprioImagem = { erro: String(e.message).slice(0, 300) };
        }
      }
      if (r.tex.ok) {
        r.texImagem = await page.evaluate((i) => window.paridade.montarTex(i), caso.id);
        texPng = await page.locator('#tex').screenshot();
      }
      if (ownPng) {
        await writeFile(join(dir, 'own.png'), ownPng);
        r.ownAnalise = await analisarPng(comp, dataUrl(ownPng));
      }
      if (texPng) {
        await writeFile(join(dir, 'tex.png'), texPng);
        r.texAnalise = await analisarPng(comp, dataUrl(texPng));
      }
      await page.evaluate(() => window.paridade.limpar());

      // classificação
      const autoProprio = r.auto.ok && r.auto.motor === 'proprio';
      const motivoAuto = r.auto.ok ? (r.auto.motor === 'tex' ? r.auto.motivo : null) : (r.auto.erro?.motivo ?? null);
      if (autoProprio) r.classe = 'auto-proprio';
      else if (r.auto.ok && r.auto.motor === 'tex') r.classe = 'auto-tex';
      else r.classe = 'falhou-nos-dois';
      r.motivoFallback = motivoAuto ?? (r.auto.ok ? null : r.auto.erro);
      if (!r.auto.ok) r.erroAuto = r.auto.erro;
      r.errosPagina = [...errosPagina];

      // métricas comparáveis (só quando ambos desenham)
      if (r.ownAnalise?.bbox && r.texAnalise?.bbox) {
        const [a, b, c, d] = r.ownAnalise.bbox,
          [e, f, g, h] = r.texAnalise.bbox;
        const ownAsp = (c - a + 1) / (d - b + 1),
          texAsp = (g - e + 1) / (h - f + 1);
        r.metricas = {
          proporcaoOwn: +ownAsp.toFixed(3),
          proporcaoTex: +texAsp.toFixed(3),
          razaoProporcao: +(ownAsp / texAsp).toFixed(3),
        };
      }
      if (ownPng || texPng) {
        await comp.setContent(`<body style="margin:0;background:#fff;font:12px Arial"><div id="par" style="display:inline-flex;gap:16px;padding:8px;align-items:flex-start">
        <div><div style="color:#a00;margin-bottom:4px">PRÓPRIO ${ownPng ? '' : '(ausente: ' + (r.proprioForcado.erro?.motivo?.codigo ?? 'falhou') + ')'}</div>${ownPng ? `<img src="${dataUrl(ownPng)}">` : ''}</div>
        <div style="border-left:2px solid #999;padding-left:16px"><div style="color:#00a;margin-bottom:4px">TeX ${texPng ? '' : '(falhou)'}</div>${texPng ? `<img src="${dataUrl(texPng)}">` : ''}</div></div></body>`);
        await comp.waitForFunction(() => [...document.images].every((i) => i.complete));
        await writeFile(join(dir, 'pair.png'), await comp.locator('#par').screenshot());
      }
      await writeFile(join(dir, 'caso.json'), JSON.stringify(r, null, 2));
      resultados.push(r);
      console.log(
        `${r.classe.padEnd(16)} ${caso.id}  tex=${r.tex.ok ? r.tex.ms + 'ms' : 'FALHOU'} próprio=${r.proprioForcado.ok ? r.proprioForcado.ms + 'ms' : (r.proprioForcado.erro?.motivo?.codigo ?? 'FALHOU')}`,
      );
    }

    // folhas de contato: 6 pares por folha, miniaturas fiéis (largura 1500)
    const comPar = resultados.filter((r) => r.ownAnalise || r.texAnalise);
    const folhas = [];
    for (let i = 0; i < comPar.length; i += 6) {
      const grupo = comPar.slice(i, i + 6);
      let html = '<body style="margin:0;background:#fff;font:12px Arial;width:1500px">';
      for (const r of grupo) {
        const par = await readFile(join(saida, 'casos', r.id, 'pair.png'));
        html += `<div style="border-bottom:1px solid #bbb;padding:4px"><b>${r.id}</b> — ${r.classe}${r.motivoFallback?.codigo ? ' (' + r.motivoFallback.codigo + ')' : ''}<br><img style="max-width:1480px" src="${dataUrl(par)}"></div>`;
      }
      await comp.setViewportSize({ width: 1500, height: 800 });
      await comp.setContent(html + '</body>');
      await comp.waitForFunction(() => [...document.images].every((im) => im.complete));
      const arq = `folhas/folha-${String(folhas.length + 1).padStart(2, '0')}.png`;
      await writeFile(join(saida, arq), await comp.locator('body').screenshot());
      folhas.push({ arquivo: join(saida, arq), casos: grupo.map((g) => g.id) });
    }

    const contagem = {};
    for (const r of resultados) contagem[r.classe] = (contagem[r.classe] ?? 0) + 1;
    const motivos = {};
    for (const r of resultados)
      if (r.classe === 'auto-tex') motivos[r.motivoFallback.codigo] = (motivos[r.motivoFallback.codigo] ?? 0) + 1;
    const relatorio = {
      geradoEm: new Date().toISOString(),
      chrome: versao,
      node: process.version,
      saida,
      totalFontesUnicas: corpus.length,
      contagem,
      motivosDeFallback: motivos,
      origensDeckSemTikz: origensVazias,
      corpusSha256: sha(corpus.map((c) => c.hash).join('\n')),
      folhas,
      resultados,
    };
    await writeFile(join(saida, 'relatorio.json'), JSON.stringify(relatorio, null, 2));
    const md = [
      '# Paridade TikZ próprio × TeX',
      '',
      `Gerado: ${relatorio.geradoEm} · Chrome ${versao} · Node ${process.version}`,
      '',
      `Fontes únicas: ${corpus.length} · corpus sha256 ${relatorio.corpusSha256.slice(0, 16)}`,
      '',
      '| caso | classe | motivo | TeX ms | próprio ms | razão proporção |',
      '|---|---|---|---|---|---|',
      ...resultados.map(
        (r) =>
          `| ${r.id} | ${r.classe} | ${r.motivoFallback?.codigo ?? r.erroAuto?.mensagem?.slice(0, 40) ?? ''} | ${r.tex.ok ? r.tex.ms : 'falhou'} | ${r.proprioForcado.ok ? r.proprioForcado.ms : '—'} | ${r.metricas?.razaoProporcao ?? ''} |`,
      ),
    ];
    await writeFile(join(saida, 'relatorio.md'), md.join('\n') + '\n');

    console.log('\nresumo', JSON.stringify(contagem), 'motivos', JSON.stringify(motivos));
    console.log(`relatório: ${join(saida, 'relatorio.json')}\nfolhas: ${folhas.length} em ${join(saida, 'folhas')}`);
  } finally {
    await browser?.close();
    await server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
