// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { analisarEstruturaEquacao } from '../../src/lib/math/annotations/structure.ts';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.annotations-marks-${process.pid}`;
const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-annotations-marks-'));
const previousRoot = process.env.NUWELL_PROJECT_ROOT;
process.env.NUWELL_PROJECT_ROOT = projectRoot;
let server;
let browser;

const LATEX = 'x+x=2';
const ROTULO = 'R'.repeat(40) + 'abcdefghij'.repeat(4); // 80 caracteres
if (Array.from(ROTULO).length !== 80) throw new Error('rótulo de teste precisa ter 80 caracteres');
const alvoNo = analisarEstruturaEquacao(LATEX).nos.find((no) => no.tipo === 'simbolo' && no.latex === 'x');
if (!alvoNo) throw new Error('ocorrência estrutural x não encontrada');
const alvo = { id: 'alvo-x', seletor: { tipo: 'trecho', inicio: alvoNo.inicio, fim: alvoNo.fim, latex: alvoNo.latex } };
const tipos = ['cor', 'seta', 'chave', 'rotulo'];
const horizontais = ['left', 'center', 'right'];
const verticais = ['top', 'center', 'bottom'];
const escalas = [1, 5];
const cores = { cor: '#a25545', seta: '#397b8b', chave: '#576db0', rotulo: '#658347' };
const docPara = (tipo) => ({
  estilo: 'chamadas',
  alvos: [alvo],
  comentarios: [],
  marcas: [
    { id: `marca-${tipo}`, alvo: alvo.id, tipo, cor: cores[tipo], ...(tipo === 'rotulo' ? { rotulo: ROTULO } : {}) },
  ],
});
const falhas = [];
const falha = (cenario, msg, geo) => falhas.push(`${cenario} :: ${msg}${geo ? ` :: ${JSON.stringify(geo)}` : ''}`);
let verificacoes = 0;

try {
  const links = (await readFile(join(root, 'index.html'), 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  await writeFile(
    join(root, `${fixture}.svelte`),
    `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { editor } from '/src/lib/state/editor.svelte';
import { contentScale } from '/src/lib/zoom/contentScale.svelte';
const base = editor.slides[0];
function montar(data) {
  editor.slides = [{ ...base, id: 1, category: 'Marcas', footer: '', cantosRetos: false, grid: { colunas: [1], linhas: [1], areas: [['eq']] }, blocks: [{ id: 'eq', type: 'equacao', data }] }];
  editor.active = 0;
}
montar({ latex: ${JSON.stringify(LATEX)}, legenda: '' });
editor.title = 'Marcas';
contentScale.alturaAcompanha = false;
window.setDeck = montar;
window.setScale = v => contentScale.set(v);
window.openStudio = () => { const ok = estadoEstudio.abrir(1, 'eq'); estadoEstudio.ferramentaAtiva = 'annotate'; return ok; };
window.patchStudio = d => sessaoEstudio.atualizarDados(d);
window.studioDoc = () => JSON.parse(JSON.stringify(sessaoEstudio.rascunho?.data?.anotacoesEquacao ?? null));
window.deckDoc = () => JSON.parse(JSON.stringify(editor.slides[0].blocks[0].data.anotacoesEquacao ?? null));
window.deckNDJSON = () => editor.paraNDJSON();
</script>
<BlockStudioDialog />
{#if !estadoEstudio.aberto}
  <div id="slide-a" style="width:960px"><DeckSlide slide={editor.slides[0]} alturaAcompanha={false} skeleton={false} /></div>
  <div id="slide-b" style="width:260px;--deck-content-scale:{contentScale.css}"><DeckSlide slide={editor.slides[0]} alturaAcompanha={false} skeleton={false} /></div>
{/if}`,
  );
  await writeFile(
    join(root, `${fixture}.html`),
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );

  server = await createServer({
    logLevel: 'error',
    cacheDir: join(projectRoot, '.vite'),
    server: { hmr: false, ws: false, port: 0, host: '127.0.0.1' },
  });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(20000);
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.waitForFunction(() => typeof window.setDeck === 'function');
  await page.evaluate(() => document.fonts?.ready);

  // Medição dentro do navegador: devolve fatos; as asserções ficam no Node.
  const medir = (selector, rotuloEsperado) =>
    page
      .waitForFunction(
        async ({ selector }) => {
          const raiz = document.querySelector(selector);
          const palco = raiz?.matches('.eq-annotations-stage,.eq-annotations-readonly')
            ? raiz
            : raiz?.querySelector('.eq-annotations-stage,.eq-annotations-readonly');
          if (!palco) return false;
          const snap = () => {
            const g = palco.querySelector('svg.eq-leaders g[stroke]');
            const r = palco.querySelector('.katex-html')?.getBoundingClientRect();
            const s = palco.getBoundingClientRect();
            const m = g?.querySelector('rect')?.getBoundingClientRect();
            return g && r && r.width > 4 && s.width > 20 && m && m.width > 0
              ? [s.x, s.y, s.width, s.height, r.x, r.y, r.width, r.height, m.x, m.y, m.width, m.height]
              : null;
          };
          let ant = null,
            ok = 0;
          for (let i = 0; i < 40; i++) {
            await new Promise((res) => requestAnimationFrame(res));
            const atual = snap();
            if (atual && ant && atual.every((v, k) => Math.abs(v - ant[k]) < 0.3)) ok++;
            else ok = 0;
            if (ok >= 3) return true;
            ant = atual;
          }
          return false;
        },
        { selector },
        { timeout: 20000 },
      )
      .then(() =>
        page.locator(selector).evaluate((raiz) => {
          const palco = raiz.matches('.eq-annotations-stage,.eq-annotations-readonly')
            ? raiz
            : raiz.querySelector('.eq-annotations-stage,.eq-annotations-readonly');
          const secao = palco.closest('.eq-annotations') ?? palco;
          const s = palco.getBoundingClientRect();
          const box = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height });
          const dentro = (r, tol = 1) =>
            r.left >= s.left - tol && r.top >= s.top - tol && r.right <= s.right + tol && r.bottom <= s.bottom + tol;
          const katex = palco.querySelector('.katex-html');
          const glifos = [];
          const walker = document.createTreeWalker(katex, NodeFilter.SHOW_TEXT);
          let n;
          while ((n = walker.nextNode())) {
            if (!n.textContent?.trim()) continue;
            const rg = document.createRange();
            rg.selectNodeContents(n);
            for (const q of rg.getClientRects()) if (q.width > 1 && q.height > 1) glifos.push(q);
          }
          const svg = palco.querySelector('svg.eq-leaders');
          const defs = [...svg.querySelectorAll('defs marker')];
          const grupo = svg.querySelector('g[stroke]');
          const formas = [...grupo.children].map((el) => ({
            tag: el.tagName,
            r: el.getBoundingClientRect(),
            marker: el.getAttribute('marker-end'),
          }));
          const marcado = palco.querySelector('[data-annotation-mark]');
          const alvoEl = palco.querySelector('[data-annotation-target]');
          const rotulos = [...secao.querySelectorAll('.eq-mark-label')].map((el) => {
            const r = el.getBoundingClientRect();
            return {
              texto: el.textContent,
              r,
              dentro: dentro(r),
              contidoNoPalco: palco.contains(el) || palco === el.offsetParent,
              cabe: el.scrollWidth <= el.clientWidth + 1,
            };
          });
          const ar = alvoEl?.getBoundingClientRect();
          const ret = grupo.querySelector('rect').getBoundingClientRect();
          return {
            palco: box(s),
            formulaDentro: dentro(katex.getBoundingClientRect()),
            katex: box(katex.getBoundingClientRect()),
            glifos: glifos.length,
            glifosFora: glifos.filter((g) => !dentro(g)).map(box),
            textosSvg: palco.querySelectorAll('svg text, svg tspan, svg foreignObject').length,
            marcasDom: marcado
              ? { tipo: marcado.dataset.annotationMark, cor: marcado.style.getPropertyValue('--annotation-mark-color') }
              : null,
            alvoBox: ar ? box(ar) : null,
            retangulo: box(ret),
            retanguloDentro: dentro(ret, 2),
            formas: formas.map((f) => ({ tag: f.tag, marker: f.marker, ...box(f.r), dentro: dentro(f.r, 2) })),
            markerIds: defs.map((d) => d.id),
            markerValido: formas
              .filter((f) => f.marker)
              .map((f) => {
                const id = /^url\(#(.+)\)$/.exec(f.marker)?.[1];
                const el = id ? document.getElementById(id) : null;
                return {
                  headColor: el?.querySelector('path')?.getAttribute('fill'),
                  ref: f.marker,
                  id,
                  existe: !!el,
                  noMesmoSvg: !!el && svg.contains(el),
                  unico: id ? document.querySelectorAll(`[id="${CSS.escape(id)}"]`).length === 1 : false,
                };
              }),
            rotulos,
            todosIds: [...document.querySelectorAll('svg marker')].map((m) => m.id),
            aviso: secao.querySelector('.eq-layout-status')?.textContent?.trim() ?? '',
          };
        }, rotuloEsperado),
      );

  const checar = (cenario, tipo, v) => {
    verificacoes++;
    const f = (msg, geo) => falha(cenario, msg, geo);
    if (v.glifos < 4) f(`só ${v.glifos} glifos medidos (esperado ≥4 para x+x=2)`, { palco: v.palco, formula: v.katex });
    if (!v.formulaDentro) f('fórmula (.katex-html) fora do palco', { palco: v.palco, katex: v.katex });
    if (v.glifosFora.length) f('glifos fora do palco', { palco: v.palco, glifos: v.glifosFora });
    if (v.textosSvg) f(`SVG contém ${v.textosSvg} text/tspan/foreignObject (rótulo deve ser só HTML)`);
    if (!v.marcasDom || v.marcasDom.tipo !== tipo) f('alvo x sem data-annotation-mark correto', { dom: v.marcasDom });
    else if (v.marcasDom.cor !== cores[tipo]) f('cor da marca não aplicada no alvo', { dom: v.marcasDom });
    if (!v.alvoBox) f('elemento [data-annotation-target] ausente');
    else {
      const cx = (v.retangulo.l + v.retangulo.r) / 2 - (v.alvoBox.l + v.alvoBox.r) / 2;
      const cy = (v.retangulo.t + v.retangulo.b) / 2 - (v.alvoBox.t + v.alvoBox.b) / 2;
      if (Math.abs(cx) > 3 || Math.abs(cy) > 3)
        f(`moldura da marca descentrada do glifo alvo (dx=${cx.toFixed(1)}, dy=${cy.toFixed(1)})`, {
          moldura: v.retangulo,
          alvo: v.alvoBox,
          palco: v.palco,
        });
    }
    if (!v.retanguloDentro) f('moldura da marca fora do palco', { moldura: v.retangulo, palco: v.palco });
    for (const forma of v.formas)
      if (!forma.dentro) f(`forma SVG <${forma.tag}> fora do palco`, { forma, palco: v.palco });
    const esperadasFormas = tipo === 'seta' || tipo === 'chave' ? 2 : 1;
    if (v.formas.length !== esperadasFormas)
      f(
        `${v.formas.length} formas SVG (esperado ${esperadasFormas})`,
        v.formas.map((x) => x.tag),
      );
    if (v.markerIds.length !== (tipo === 'seta' ? 1 : 0))
      f(`${v.markerIds.length} marcadores SVG para ${tipo}`, v.markerIds);
    if (new Set(v.todosIds).size !== v.todosIds.length) f('ids de <marker> duplicados no documento', v.todosIds);
    if (tipo === 'seta') {
      if (v.markerValido.length !== 1) f('seta sem marker-end', v.markerValido);
      const shaft = v.formas.find((item) => item.tag === 'path');
      if (!shaft || Math.max(shaft.w, shaft.h) < 24) f('seta pequena demais para identificar', shaft);
      if (v.markerValido.some((item) => item.headColor !== cores[tipo]))
        f('ponta da seta sem cor explícita', v.markerValido);
      for (const m of v.markerValido)
        if (!m.id || !m.existe || !m.noMesmoSvg || !m.unico) f('marker-end não aponta para marker local único', m);
    } else if (v.markerValido.length) f('marker-end em marca que não é seta', v.markerValido);
    if (tipo === 'rotulo') {
      if (v.rotulos.length !== 1)
        f(
          `${v.rotulos.length} rótulos HTML (esperado exatamente 1)`,
          v.rotulos.map((r) => r.texto),
        );
      for (const r of v.rotulos) {
        if (r.texto !== ROTULO) f('texto do rótulo difere do original', { len: r.texto?.length });
        if (!r.dentro)
          f('rótulo HTML fora do palco', {
            rotulo: { l: r.r.left, t: r.r.top, r: r.r.right, b: r.r.bottom },
            palco: v.palco,
          });
        if (!r.contidoNoPalco) f('rótulo HTML fora do contêiner do palco');
        if (!r.cabe) f('texto do rótulo cortado (scroll > client)');
      }
    } else if (v.rotulos.length) f(`${v.rotulos.length} rótulo(s) HTML em marca ${tipo}`);
  };

  const aguardarFrames = (n) =>
    page.evaluate(
      (k) =>
        new Promise((res) => {
          let i = 0;
          const t = () => (++i >= k ? res() : requestAnimationFrame(t));
          requestAnimationFrame(t);
        }),
      n,
    );

  // ---------- Fase 1: DeckSlide somente leitura (duas instâncias) ----------
  for (const tipo of tipos) {
    const doc = docPara(tipo);
    for (const h of horizontais)
      for (const vv of verticais) {
        await page.evaluate(
          ({ doc, h, vv }) =>
            window.setDeck({
              latex: 'x+x=2',
              legenda: '',
              alinhamento: h,
              alinhamentoVertical: vv,
              anotacoesEquacao: doc,
            }),
          { doc, h, vv },
        );
        for (const escala of escalas) {
          await page.evaluate((e) => window.setScale(e), escala);
          await aguardarFrames(3);
          const antes = await page.evaluate(() => window.deckNDJSON());
          const medidas = {};
          for (const [nome, sel] of [
            ['slide', '#slide-a'],
            ['miniatura', '#slide-b'],
          ]) {
            const cenario = `readonly/${nome} tipo=${tipo} h=${h} v=${vv} escala=${escala}`;
            try {
              medidas[nome] = await medir(sel);
              checar(cenario, tipo, medidas[nome]);
            } catch (e) {
              falha(cenario, `medição falhou: ${e.message.split('\n')[0]}`);
            }
          }
          if (medidas.slide && medidas.miniatura) {
            const ids = [...medidas.slide.markerIds, ...medidas.miniatura.markerIds];
            if (ids.length === 2 && ids[0] === ids[1])
              falha(
                `readonly tipo=${tipo} h=${h} v=${vv} escala=${escala}`,
                'slide e miniatura repetem o mesmo id de marker',
                ids,
              );
          }
          const depois = await page.evaluate(() => window.deckNDJSON());
          if (depois !== antes)
            falha(
              `readonly tipo=${tipo} h=${h} v=${vv} escala=${escala}`,
              'NDJSON do deck mudou durante a renderização',
            );
          if (JSON.stringify(await page.evaluate(() => window.deckDoc())) !== JSON.stringify(doc))
            falha(`readonly tipo=${tipo} h=${h} v=${vv}`, 'documento de anotações mudou');
        }
      }
  }

  // ---------- Fase 2: editor EquacaoAnotacoes ----------
  await page.evaluate(() => window.setScale(1));
  await page.evaluate((doc) => window.setDeck({ latex: 'x+x=2', legenda: '', anotacoesEquacao: doc }), docPara('cor'));
  if (!(await page.evaluate(() => window.openStudio()))) throw new Error('não abriu a sessão do estúdio');
  await page.locator('.eq-annotations-stage').waitFor();
  for (const tipo of tipos) {
    const doc = docPara(tipo);
    for (const h of horizontais)
      for (const vv of verticais) {
        await page.evaluate(
          ({ doc, h, vv }) =>
            window.patchStudio({ latex: 'x+x=2', anotacoesEquacao: doc, alinhamento: h, alinhamentoVertical: vv }),
          { doc, h, vv },
        );
        for (const escala of escalas) {
          await page.evaluate((e) => window.setScale(e), escala);
          await aguardarFrames(3);
          const cenario = `editor tipo=${tipo} h=${h} v=${vv} escala=${escala}`;
          try {
            checar(cenario, tipo, await medir('.eq-annotations-stage'));
          } catch (e) {
            falha(cenario, `medição falhou: ${e.message.split('\n')[0]}`);
          }
          if (JSON.stringify(await page.evaluate(() => window.studioDoc())) !== JSON.stringify(doc))
            falha(cenario, 'documento do rascunho mudou');
        }
      }
  }
  if (pageErrors.length) falha('página', 'pageerror', [...new Set(pageErrors)].slice(0, 3));
} finally {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
  await rm(join(root, `${fixture}.svelte`), { force: true });
  await rm(join(root, `${fixture}.html`), { force: true });
  await rm(projectRoot, { recursive: true, force: true });
  if (previousRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = previousRoot;
}

console.log(`cenários verificados: ${verificacoes} | falhas: ${falhas.length}`);
if (falhas.length) {
  const vistos = new Set();
  for (const f of falhas) {
    const [c, m, g] = f.split(' :: ');
    const k = m.replace(/[-\d.]+/g, '#');
    if (vistos.has(k)) continue;
    vistos.add(k);
    console.log(
      `FALHA [${falhas.filter((x) => x.split(' :: ')[1].replace(/[-\d.]+/g, '#') === k).length}x] ${c} :: ${m}${g ? ` :: ${g}` : ''}`,
    );
  }
  const grupos = {};
  for (const f of falhas) {
    const [c, m] = f.split(' :: ');
    const k = m.replace(/[-\d.]+/g, '#');
    (grupos[k] ??= []).push(c.replace(/^(\S+) /, '$1 ').replace('tipo=', ''));
  }
  for (const [k, v] of Object.entries(grupos)) console.log(`CENÁRIOS ${k}:\n  ${v.join('\n  ')}`);
  process.exit(1);
}
console.log('annotations-marks-browser: OK');
