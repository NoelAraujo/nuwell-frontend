// MEMÓRIA: não remover este import. Execute com scripts/teste-memoria-limitada.sh node este-arquivo.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, unlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { analisarEstruturaEquacao } from '../../src/lib/math/annotations/structure.ts';
import { aguardarCondicao } from '../lib/aguardar.mjs';

const root = new URL('../../', import.meta.url).pathname;
const fixture = `.annotations-visual-${process.pid}`;
const projectRoot = await mkdtemp(join(tmpdir(), 'nuwell-annotations-visual-'));
const previousRoot = process.env.NUWELL_PROJECT_ROOT;
process.env.NUWELL_PROJECT_ROOT = projectRoot;
const evidenceDir = join(root, 'docs/evidencias/anotacoes-v3/visuais');
let server;
let browser;

const formulas = [
  {
    id: 'euler-lagrange',
    latex:
      '\\frac{d}{dt}\\left(\\frac{\\partial \\mathcal{L}}{\\partial \\dot q_i}\\right)-\\frac{\\partial \\mathcal{L}}{\\partial q_i}=0',
    selecionar(nos) {
      return [
        nos.find((no) => no.tipo === 'fracao'),
        nos.filter((no) => no.tipo === 'fracao')[1],
        nos.filter((no) => no.tipo === 'simbolo' && no.latex === 'L')[0],
      ];
    },
  },
  {
    id: 'matriz-3x3',
    latex: '\\begin{pmatrix}x&\\frac{1}{2}&x\\\\y&\\frac{x}{y}&y\\\\z&0&z\\end{pmatrix}',
    selecionar(nos) {
      const celula = nos.find((no) => no.tipo === 'celula' && no.latex === 'x');
      return [
        nos.find((no) => no.tipo === 'matriz'),
        celula,
        nos.find((no) => no.tipo === 'simbolo' && no.latex === 'x' && no.inicio === celula?.inicio),
        nos.find((no) => no.tipo === 'fracao'),
        nos.filter((no) => no.tipo === 'simbolo' && no.latex === 'x')[1],
      ];
    },
  },
];
const estilos = ['chamadas', 'chaves', 'margem', 'proximos'];
const titulos = ['Ação variacional', 'Momento', 'Coordenada', 'Derivada parcial', 'Termo estrutural'];
const textos = [
  'Variação da ação.',
  'Momento conjugado.',
  'Coordenada generalizada.',
  'Derivada em relação ao tempo.',
  'Componente da matriz.',
];

function documentoPara(formula) {
  const nos = analisarEstruturaEquacao(formula.latex).nos;
  const escolhidos = formula.selecionar(nos).filter(Boolean);
  const unicos = [...new Map(escolhidos.map((no) => [no.id, no])).values()];
  assert.ok(unicos.length >= 3, `${formula.id}: seleciona vários nós estruturais`);
  const ids = new Set();
  const alvos = unicos.map((no, index) => {
    const id = `visual-${formula.id}-${index}-${no.tipo}-${no.inicio}-${no.fim}`;
    assert.ok(!ids.has(id), `ID não duplicado: ${id}`);
    ids.add(id);
    return {
      id,
      seletor: { tipo: no.tipo === 'matriz' ? 'matriz' : 'trecho', inicio: no.inicio, fim: no.fim, latex: no.latex },
    };
  });
  assert.ok(
    alvos.every(
      (alvo) => Array.from(formula.latex).slice(alvo.seletor.inicio, alvo.seletor.fim).join('') === alvo.seletor.latex,
    ),
    `${formula.id}: todos os alvos correspondem à fonte bruta`,
  );
  const comentarios = alvos.map((alvo, index) => ({
    id: `nota-${formula.id}-${index}`,
    alvo: alvo.id,
    titulo: titulos[index % titulos.length],
    texto: textos[index % textos.length],
    cor: ['#397b8b', '#a25545', '#576db0', '#658347', '#a26424'][index % 5],
  }));
  return { estilo: 'chamadas', alvos, comentarios };
}

const docs = Object.fromEntries(formulas.map((formula) => [formula.id, documentoPara(formula)]));
const targetRanges = (documento) =>
  Object.fromEntries(
    documento.alvos.map((alvo) => [alvo.id, [alvo.seletor.inicio, alvo.seletor.fim, alvo.seletor.latex]]),
  );

try {
  await mkdir(evidenceDir, { recursive: true });
  const links = (await readFile(join(root, 'index.html'), 'utf8')).match(/<link[^>]+>/g)?.join('\n') ?? '';
  const first = formulas[0];
  const firstDoc = docs[first.id];
  await writeFile(
    join(root, `${fixture}.svelte`),
    `<script lang="ts">
import BlockStudioDialog from '/src/lib/block-studio/BlockStudioDialog.svelte';
import DeckSlide from '/src/lib/components/DeckSlide.svelte';
import PresentationDialog from '/src/lib/components/PresentationDialog.svelte';
import { estadoEstudio } from '/src/lib/state/editorStudio.svelte';
import { sessaoEstudio } from '/src/lib/block-studio/sessao.svelte';
import { editor } from '/src/lib/state/editor.svelte';
import { contentScale } from '/src/lib/zoom/contentScale.svelte';
let presentation;
const initial = { id: 'eq', type: 'equacao', data: ${JSON.stringify({ latex: first.latex, legenda: '', anotacoesEquacao: firstDoc })} };
const sourceSlide = editor.slides[0];
editor.slides = [{ ...sourceSlide, id: 1, category: 'Visualizações', footer: '', cantosRetos: false, grid: { colunas: [1], linhas: [1], areas: [['eq']] }, blocks: [initial] }];
editor.active = 0;
editor.title = 'Anotações visuais';
contentScale.alturaAcompanha = false;
contentScale.set(5);
if (!estadoEstudio.abrir(1, 'eq')) throw new Error('Não foi possível abrir a sessão visual.');
estadoEstudio.ferramentaAtiva = 'annotate';
window.visualEditor = editor;
window.visualSession = sessaoEstudio;
window.visualStudio = estadoEstudio;
window.visualScale = contentScale;
window.openPresentation = () => presentation.open(0, false);
</script>
<BlockStudioDialog />
{#if !estadoEstudio.aberto}
  <div id="saved-equation-slide"><DeckSlide slide={editor.slides[0]} alturaAcompanha={contentScale.alturaAcompanha} skeleton={false} /></div>
  <div id="annotation-thumbnail" style="width:260px;--deck-content-scale:{contentScale.css}"><DeckSlide slide={editor.slides[0]} alturaAcompanha={contentScale.alturaAcompanha} skeleton={false} /></div>
  <button type="button" onclick={() => presentation.open(0, false)}>Apresentar fixture</button>
{/if}
<PresentationDialog bind:this={presentation} />`,
  );
  await writeFile(
    join(root, `${fixture}.html`),
    `<!doctype html><html><head>${links}</head><body><script type="module">import {mount} from 'svelte';import Fixture from './${fixture}.svelte';mount(Fixture,{target:document.body});</script></body></html>`,
  );

  server = await createServer({
    logLevel: 'error',
    cacheDir: join(projectRoot, '.vite'),
    server: { hmr: false, port: 0, host: '127.0.0.1' },
  });
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/${fixture}.html`);
  await page.locator('.eq-annotations-stage .eq-note').first().waitFor();
  await page.evaluate(() => document.fonts?.ready);

  const openStudio = async () => {
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(1, 'eq');
      estadoEstudio.ferramentaAtiva = 'annotate';
    });
    await page.locator('.eq-annotations-stage .eq-note').first().waitFor();
  };
  const apply = async () => {
    await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await page.waitForTimeout(500);
    if (await page.locator('dialog.block-studio-reference[open]').count())
      console.error(
        'APPLY_STATUS',
        await page.locator('.block-studio-state').allTextContents(),
        await page.locator('[role=status]').allTextContents(),
      );
    await page.locator('dialog.block-studio-reference[open]').waitFor({ state: 'detached' });
  };
  const waitForStableGeometry = async (selector) =>
    aguardarCondicao(
      page,
      async (rootSelector) => {
        const rootElement = document.querySelector(rootSelector);
        const stage = rootElement?.matches('.eq-annotations-stage,.eq-annotations-readonly')
          ? rootElement
          : rootElement?.querySelector('.eq-annotations-stage,.eq-annotations-readonly');
        if (!stage) return false;
        const measure = () => {
          const stageRect = stage.getBoundingClientRect();
          const notes = [...stage.querySelectorAll('.eq-note')].map((note) => {
            const rect = note.getBoundingClientRect();
            return [rect.left, rect.top, rect.width, rect.height];
          });
          const connectorCount = stage.querySelectorAll(
            '.eq-annotation-connector,.eq-annotation-key,.eq-annotation-brace',
          ).length;
          return { width: stageRect.width, height: stageRect.height, notes, connectorCount };
        };
        let previous;
        let stableFrames = 0;
        for (let frame = 0; frame < 12; frame++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          const current = measure();
          if (
            current.width <= 0 ||
            current.height <= 0 ||
            current.notes.length === 0 ||
            current.notes.some((note) => note[2] < 20 || note[3] < 8)
          ) {
            previous = undefined;
            stableFrames = 0;
            continue;
          }
          if (
            previous &&
            previous.notes.length === current.notes.length &&
            Math.abs(previous.width - current.width) < 0.5 &&
            Math.abs(previous.height - current.height) < 0.5 &&
            previous.notes.every((note, index) =>
              note.every((value, axis) => Math.abs(value - current.notes[index][axis]) < 0.5),
            ) &&
            previous.connectorCount === current.connectorCount
          )
            stableFrames++;
          else stableFrames = 0;
          if (stableFrames >= 2) return true;
          previous = current;
        }
        return false;
      },
      selector,
      { timeout: 20000 },
    );
  const updateFormula = async (formula) => {
    await page.evaluate(
      ({ latex, document }) => window.visualSession.atualizarDados({ latex, anotacoesEquacao: document }),
      { latex: formula.latex, document: docs[formula.id] },
    );
  };
  const tokenSnapshot = async (selector) =>
    page.locator(selector).evaluate((rootEl) => {
      const ids = new Set();
      const texts = {};
      let multiTokenElements = 0;
      for (const element of rootEl.querySelectorAll('[data-annotation-target]')) {
        const tokens = (element.getAttribute('data-annotation-target') ?? '').split(/\s+/).filter(Boolean);
        if (tokens.length > 1) multiTokenElements++;
        const visible = (element.textContent ?? '').replace(/[\u200b\u2060\ufeff]/g, '').trim();
        for (const token of tokens) {
          const id = token.replace(/_([0-9a-f]+)_/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
          ids.add(id);
          texts[id] = visible;
        }
      }
      return { ids: [...ids].sort(), texts, multiTokenElements };
    });
  const inspectVisual = async (rootSelector) =>
    page.locator(rootSelector).evaluate((rootEl) => {
      const stage = rootEl.matches('.eq-annotations-stage,.eq-annotations-readonly')
        ? rootEl
        : rootEl.querySelector('.eq-annotations-stage,.eq-annotations-readonly');
      if (!stage) return { missingStage: true };
      const stageRect = stage.getBoundingClientRect();
      const equationHost = stage.querySelector('.eq-annotations-equation');
      // limitarConteudo escala o HTML visível dentro do host KaTeX; a caixa externa
      // `.katex` mantém o tamanho pré-escala e não descreve os glifos que a pessoa vê.
      const equation = equationHost?.querySelector('.katex-html');
      const equationHostRect = equationHost?.getBoundingClientRect();
      const equationRect = equation?.getBoundingClientRect();
      const glyphRects = [];
      if (equation) {
        const walker = document.createTreeWalker(equation, NodeFilter.SHOW_TEXT);
        let textNode;
        while ((textNode = walker.nextNode())) {
          if (!textNode.textContent?.trim() || !textNode.parentElement?.closest('.katex-html')) continue;
          const range = document.createRange();
          range.selectNodeContents(textNode);
          for (const rect of range.getClientRects()) if (rect.width > 1 && rect.height > 1) glyphRects.push(rect);
        }
      }
      const notes = [...stage.querySelectorAll('.eq-note')].map((note) => {
        const rect = note.getBoundingClientRect();
        const style = getComputedStyle(note);
        return {
          title: note.querySelector('b')?.textContent ?? '',
          text: note.textContent ?? '',
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
          finite: [rect.left, rect.top, rect.right, rect.bottom, rect.width, rect.height].every(Number.isFinite),
          inside:
            rect.left >= stageRect.left - 1 &&
            rect.top >= stageRect.top - 1 &&
            rect.right <= stageRect.right + 1 &&
            rect.bottom <= stageRect.bottom + 1,
          overlapGlyphs: glyphRects.filter(
            (glyph) =>
              rect.left < glyph.right - 1 &&
              rect.right > glyph.left + 1 &&
              rect.top < glyph.bottom - 1 &&
              rect.bottom > glyph.top + 1,
          ).length,
          overlapsEquation: glyphRects.some(
            (glyph) =>
              rect.left < glyph.right - 1 &&
              rect.right > glyph.left + 1 &&
              rect.top < glyph.bottom - 1 &&
              rect.bottom > glyph.top + 1,
          ),
          textFits: note.scrollWidth <= note.clientWidth + 1 && note.scrollHeight <= note.clientHeight + 1,
          whiteSpace: style.whiteSpace,
        };
      });
      const svg = stage.querySelector('svg.eq-leaders');
      const svgRect = svg?.getBoundingClientRect();
      const connectors = [
        ...stage.querySelectorAll('.eq-annotation-connector,.eq-annotation-key,.eq-annotation-brace'),
      ].map((path) => ({
        name: path.className.baseVal ?? path.className,
        data: path.getAttribute('points') ?? path.getAttribute('d') ?? '',
        finite:
          (path.getAttribute('points') ?? path.getAttribute('d') ?? '').length > 0 &&
          !/NaN|Infinity/.test(path.getAttribute('points') ?? path.getAttribute('d') ?? ''),
        box: (() => {
          try {
            const box = path.getBBox();
            return { x: box.x, y: box.y, width: box.width, height: box.height };
          } catch {
            return null;
          }
        })(),
      }));
      return {
        stage: { x: stageRect.x, y: stageRect.y, width: stageRect.width, height: stageRect.height },
        equation:
          equationRect && equationHostRect
            ? {
                left: equationRect.left,
                top: equationRect.top,
                right: equationRect.right,
                bottom: equationRect.bottom,
                width: equationRect.width,
                height: equationRect.height,
                hostLeft: equationHostRect.left,
                hostTop: equationHostRect.top,
                hostRight: equationHostRect.right,
                hostBottom: equationHostRect.bottom,
                inside:
                  equationRect.left >= equationHostRect.left - 1 &&
                  equationRect.top >= equationHostRect.top - 1 &&
                  equationRect.right <= equationHostRect.right + 1 &&
                  equationRect.bottom <= equationHostRect.bottom + 1,
              }
            : null,
        notes,
        overlay: svgRect
          ? { width: svgRect.width, height: svgRect.height, stageWidth: stageRect.width, stageHeight: stageRect.height }
          : null,
        connectors,
        warning:
          rootEl.closest('.eq-annotations')?.querySelector('.eq-layout-status')?.textContent?.trim() ??
          stage.querySelector('.eq-layout-status')?.textContent?.trim() ??
          '',
      };
    });

  const verifyIds = async (selector, formula, document) => {
    const snapshot = await tokenSnapshot(selector);
    const ranges = targetRanges(document);
    assert.deepEqual(snapshot.ids, Object.keys(ranges).sort(), `todos os IDs de alvo são visíveis em ${selector}`);
    return { ...snapshot, ranges };
  };
  const degradacoes = [];
  const verifyVisual = async (selector, formula, style, { checkOverlap = true } = {}) => {
    const visual = await inspectVisual(selector);
    assert.ok(!visual.missingStage, `${selector}: palco renderizado`);
    assert.ok(visual.stage.width > 0 && visual.stage.height > 0, `${selector}: palco tem dimensão`);
    if (!visual.equation || visual.equation.width < 10 || visual.equation.height < 10 || !visual.equation.inside) {
      const key = `${formula.id}/${style}/${selector}/formula`;
      if (!degradacoes.some((item) => item.key === key))
        degradacoes.push({
          key,
          formula: formula.id,
          style,
          context: selector,
          reason: 'fórmula ausente, colapsada ou cortada',
          equation: visual.equation,
          stage: visual.stage,
        });
    }
    assert.equal(visual.notes.length, docs[formula.id].comentarios.length, `${selector}: todas as notas visíveis`);
    for (const note of visual.notes) {
      assert.ok(note.finite && note.width > 0 && note.height > 0, `${selector}: caixa de nota finita`);
      if (!note.inside || !note.textFits || (checkOverlap && note.overlapsEquation)) {
        const key = `${formula.id}/${style}/${selector}/${note.title}`;
        if (!degradacoes.some((item) => item.key === key))
          degradacoes.push({
            key,
            formula: formula.id,
            style,
            context: selector,
            reason: [
              !note.inside && 'nota fora do palco',
              !note.textFits && 'texto cortado',
              checkOverlap && note.overlapsEquation && 'nota sobre fórmula',
            ]
              .filter(Boolean)
              .join(', '),
            note: {
              title: note.title,
              left: note.left,
              top: note.top,
              right: note.right,
              bottom: note.bottom,
              width: note.width,
              height: note.height,
              inside: note.inside,
              overlapsEquation: note.overlapsEquation,
              overlapGlyphs: note.overlapGlyphs,
              textFits: note.textFits,
            },
            stage: visual.stage,
          });
      }
    }
    assert.ok(
      visual.overlay &&
        Math.abs(visual.overlay.width - visual.stage.width) <= 3 &&
        Math.abs(visual.overlay.height - visual.stage.height) <= 3,
      `${selector}: SVG cobre o palco inteiro (${JSON.stringify(visual.overlay)})`,
    );
    if (style !== 'proximos') {
      if (visual.connectors.length === 0)
        degradacoes.push({
          key: `${formula.id}/${style}/${selector}/conectores`,
          formula: formula.id,
          style,
          context: selector,
          reason: 'conectores ausentes',
        });
      for (const connector of visual.connectors)
        if (!connector.finite)
          degradacoes.push({
            key: `${formula.id}/${style}/${selector}/conector-invalido`,
            formula: formula.id,
            style,
            context: selector,
            reason: 'caminho do conector não finito',
            connector,
          });
    }
    if (
      style === 'chaves' &&
      !visual.connectors.some((connector) => connector.name.includes('key') || connector.name.includes('brace'))
    )
      degradacoes.push({
        key: `${formula.id}/${style}/${selector}/chaves`,
        formula: formula.id,
        style,
        context: selector,
        reason: 'chave ausente',
      });
    // `proximos` intentionally places notes beside the target without leader lines.
    return visual;
  };

  const screenshots = [];
  for (const formula of formulas) {
    if (formula !== formulas[0]) {
      await openStudio();
      await updateFormula(formula);
      await page.locator('.eq-annotations-stage .eq-note').first().waitFor();
    }
    const documentoBase = docs[formula.id];
    for (const estilo of estilos) {
      const doc = { ...documentoBase, estilo };
      await page.evaluate((documento) => window.visualSession.atualizarDados({ anotacoesEquacao: documento }), doc);
      await page.waitForFunction(
        (estiloEsperado) => window.visualSession.rascunho.data.anotacoesEquacao.estilo === estiloEsperado,
        estilo,
      );
      await page.evaluate(() => document.fonts?.ready);
      const studioIds = await verifyIds('.eq-annotations-stage', formula, doc);
      if (formula.id === 'matriz-3x3')
        assert.ok(
          studioIds.multiTokenElements > 0,
          'IDs distintos no mesmo range compartilham atributo de tokens no DOM',
        );

      if (formula === formulas[0] && estilo === 'chamadas') {
        const titulo = page.getByLabel('Título', { exact: true });
        const texto = page.getByLabel('Comentário', { exact: true });
        await page.getByText('Selecionar pela fonte ou estrutura', { exact: true }).click();
        await page.locator('.eq-structure button').nth(1).click();
        await page.getByText('Selecionar pela fonte ou estrutura', { exact: true }).click();
        await titulo.fill('T'.repeat(81));
        await page.getByRole('button', { name: 'Adicionar comentário', exact: true }).click();
        await page
          .locator('#eq-note-form-error')
          .getByText(/título aceita até 80 caracteres/)
          .waitFor();
        await titulo.fill('');
        await texto.fill('C'.repeat(241));
        await page.getByRole('button', { name: 'Adicionar comentário', exact: true }).click();
        await page
          .locator('#eq-note-form-error')
          .getByText(/comentário aceita até 240 caracteres/)
          .waitFor();
        assert.equal(
          await page.locator('.eq-annotations-list[aria-label="Comentários na equação"] li').count(),
          documentoBase.comentarios.length,
          'validação informa o limite e não acrescenta texto truncado',
        );
        await texto.fill('');
      }

      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
        await page.evaluate(() => document.fonts?.ready);
        for (const scale of [0.75, 1, 1.25]) {
          await page.evaluate((value) => window.visualScale.set(value), scale);
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
              ),
          );
          const beforeView = await page.evaluate(() => window.visualEditor.paraNDJSON());
          await verifyVisual('.eq-annotations-stage', formula, estilo);
          if (width === 1440 && scale === 1) {
            const name = `${formula.id}-${estilo}-studio-desktop.png`;
            await page.locator('.eq-annotations-stage').screenshot({ path: join(evidenceDir, name) });
            screenshots.push(name);
          }
          if (width === 390 && scale === 1 && estilo === 'margem') {
            const name = `${formula.id}-${estilo}-studio-narrow.png`;
            await page.locator('.eq-annotations-stage').screenshot({ path: join(evidenceDir, name) });
            screenshots.push(name);
          }
          assert.equal(
            await page.evaluate(() => window.visualEditor.paraNDJSON()),
            beforeView,
            `viewport/zoom não altera NDJSON (${formula.id}, ${estilo}, ${width}, ${scale})`,
          );
        }
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.evaluate(() => window.visualScale.set(1));
      await apply();
      await page.locator('#saved-equation-slide .eq-annotations-readonly .eq-note').first().waitFor();
      await waitForStableGeometry('#saved-equation-slide');
      const persistedDoc = await page.evaluate(() =>
        JSON.parse(JSON.stringify(window.visualEditor.slide.blocks[0].data.anotacoesEquacao)),
      );
      assert.deepEqual(persistedDoc, doc, `${formula.id}/${estilo}: documento aplicado exatamente`);
      const savedIds = await verifyIds('#saved-equation-slide', formula, doc);
      await verifyVisual('#saved-equation-slide', formula, estilo);
      if (estilo === 'chamadas') {
        const name = `${formula.id}-${estilo}-saved.png`;
        await page.locator('#saved-equation-slide').screenshot({ path: join(evidenceDir, name) });
        screenshots.push(name);
      }

      const thumbnailIds = await verifyIds('#annotation-thumbnail', formula, doc);
      await waitForStableGeometry('#annotation-thumbnail');
      assert.deepEqual(thumbnailIds.ids, savedIds.ids, 'miniatura e slide salvo usam os mesmos IDs');
      await verifyVisual('#annotation-thumbnail', formula, estilo);

      await page.evaluate(() => window.openPresentation());
      await page
        .locator('#presentation-dialog[open] .present-flow-live .eq-annotations-readonly .eq-note')
        .first()
        .waitFor();
      await waitForStableGeometry('#presentation-dialog .present-flow-live');
      const presentationIds = await verifyIds('#presentation-dialog .present-flow-live', formula, doc);
      assert.deepEqual(presentationIds.ids, savedIds.ids, 'apresentação e slide salvo usam os mesmos IDs');
      await verifyVisual('#presentation-dialog .present-flow-live', formula, estilo);
      if (estilo === 'chamadas') {
        const name = `${formula.id}-${estilo}-presentation.png`;
        await page.locator('#presentation-dialog .present-flow-live').screenshot({ path: join(evidenceDir, name) });
        screenshots.push(name);
      }
      await page.locator('#presentation-dialog').evaluate((dialog) => dialog.close());
      await page.waitForFunction(() => !document.querySelector('#presentation-dialog')?.open);

      const deckNDJSON = await page.evaluate(() => window.visualEditor.paraNDJSON());
      for (const scale of [0.75, 1, 1.25, 5]) {
        await page.evaluate((value) => window.visualScale.set(value), scale);
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
            ),
        );
        await verifyVisual('#saved-equation-slide', formula, estilo);
        assert.equal(
          await page.evaluate(() => window.visualEditor.paraNDJSON()),
          deckNDJSON,
          `DeckSlide contentScale ${scale} não altera NDJSON`,
        );
      }
      await page.evaluate(() => window.visualScale.set(1));
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

      // Após aplicar o estilo, a vista de leitura também precisa reter as mesmas faixas de fonte.
      assert.deepEqual(savedIds.ranges, targetRanges(doc));
      const fontePersistida = await page.evaluate(() => window.visualEditor.slide.blocks[0].data.latex);
      assert.equal(fontePersistida, formula.latex, 'fonte exata continua no deck aplicado');
      if (estilo !== estilos.at(-1)) {
        await openStudio();
      }
    }

    // Caso limite de 80/240 caracteres fica separado das capturas de avaliação normal.
    await openStudio();
    const documentoLimite = {
      ...documentoBase,
      estilo: 'chamadas',
      comentarios: documentoBase.comentarios.map((comentario, index) =>
        index === 0
          ? {
              ...comentario,
              titulo: `Comentário visual: ${'E'.repeat(61)}`,
              texto: 'A avaliação variacional preserva a estrutura e as referências de cada termo. '
                .repeat(4)
                .slice(0, 240),
            }
          : comentario,
      ),
    };
    assert.equal(Array.from(documentoLimite.comentarios[0].titulo).length, 80);
    assert.equal(Array.from(documentoLimite.comentarios[0].texto).length, 240);
    await page.evaluate(
      (documento) => window.visualSession.atualizarDados({ anotacoesEquacao: documento }),
      documentoLimite,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.visualScale.set(5));
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        ),
    );
    const avisoLimite = page.locator('.eq-annotations .eq-layout-status');
    await avisoLimite.waitFor();
    assert.match(
      await avisoLimite.textContent(),
      /prévia resumida/i,
      'o caso 80/240 informa visivelmente a prévia resumida',
    );
    await waitForStableGeometry('.eq-annotations-stage');
    await page.locator('.eq-annotations-stage').screenshot({ path: join(evidenceDir, `${formula.id}-limites.png`) });
    const limiteVisual = await verifyVisual('.eq-annotations-stage', formula, 'chamadas', { checkOverlap: false });
    assert.ok(
      limiteVisual.notes.every((note) => note.inside && note.textFits),
      `${formula.id}: cartões 80/240 permanecem no palco sem cortar texto`,
    );
    assert.match(
      limiteVisual.notes[0].text,
      /prévia resumida/i,
      `${formula.id}: prévia longa é identificada, não truncada silenciosamente`,
    );
    const fontMetrics = await page
      .locator('.eq-annotations-stage .eq-note')
      .first()
      .evaluate((note) => {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        const cardStyle = getComputedStyle(note);
        const title = note.querySelector('b');
        const body = note.querySelector('span');
        const titleStyle = title ? getComputedStyle(title) : null;
        const bodyStyle = body ? getComputedStyle(body) : null;
        const requestedFont = bodyStyle?.font ?? cardStyle.font;
        if (context && requestedFont) context.font = requestedFont;
        const rect = note.getBoundingClientRect();
        return {
          cardFont: cardStyle.font,
          titleFont: titleStyle?.font,
          bodyFont: bodyStyle?.font,
          canvasFontRequested: requestedFont,
          canvasFontAccepted: context?.font,
          canvasTitleWidth: title && context ? context.measureText(title.textContent ?? '').width : undefined,
          canvasBodyWidth: body && context ? context.measureText(body.textContent ?? '').width : undefined,
          clientWidth: note.clientWidth,
          scrollWidth: note.scrollWidth,
          paddingLeft: cardStyle.paddingLeft,
          paddingRight: cardStyle.paddingRight,
          lineHeight: cardStyle.lineHeight,
          rect: { width: rect.width, height: rect.height },
        };
      });
    console.error('LIMIT_PREVIEW_METRICS', JSON.stringify({ formula: formula.id, ...fontMetrics }));
    const textoIntegro = documentoLimite.comentarios[0].texto;
    const tituloIntegro = documentoLimite.comentarios[0].titulo;
    const docEmRascunho = await page.evaluate(() =>
      JSON.parse(JSON.stringify(window.visualSession.rascunho.data.anotacoesEquacao)),
    );
    assert.deepEqual(
      docEmRascunho,
      documentoLimite,
      'resumir a prévia não altera título, corpo nem coordenadas do documento',
    );
    const longCard = page.locator(
      '.eq-annotations-stage .eq-note[data-annotation-comment="nota-' + formula.id + '-0"]',
    );
    assert.equal(
      await longCard.getAttribute('aria-label'),
      `${tituloIntegro}: ${textoIntegro}`,
      'rótulo acessível conserva o texto integral',
    );

    // O resize recompõe a prévia; se couber, mostra o corpo integral sem duplicá-lo.
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.evaluate(() => window.visualScale.set(1));
    await page.evaluate(() => document.fonts?.ready);
    await waitForStableGeometry('.eq-annotations-stage');
    const cardDesktop = page.locator(
      '.eq-annotations-stage .eq-note[data-annotation-comment="nota-' + formula.id + '-0"]',
    );
    const desktopText = await cardDesktop.innerText();
    assert.ok(
      desktopText.includes(textoIntegro) || desktopText.includes('Prévia resumida'),
      'resize mostra texto completo quando couber ou mantém o marcador explícito',
    );
    if (desktopText.includes(textoIntegro))
      assert.equal(desktopText.split(textoIntegro).length - 1, 1, 'recomposição não duplica o comentário');
    const limitesDesktop = await inspectVisual('.eq-annotations-stage');
    assert.ok(
      limitesDesktop.notes[0].inside && limitesDesktop.notes[0].textFits,
      'prévia desktop permanece dentro do palco',
    );
    await page
      .locator('.eq-annotations-stage')
      .screenshot({ path: join(evidenceDir, `${formula.id}-limites-desktop.png`) });

    await page
      .locator('.eq-annotations-list[aria-label="Comentários na equação"] li')
      .first()
      .getByRole('button', { name: 'Editar', exact: true })
      .click();
    const editorNota = page.locator('.eq-comment-edit').first();
    assert.equal(
      await editorNota.locator('input[aria-label="Título"]').inputValue(),
      tituloIntegro,
      'Editar devolve o título integral',
    );
    assert.equal(
      await editorNota.locator('textarea[aria-label="Comentário"]').inputValue(),
      textoIntegro,
      'Editar devolve o corpo integral',
    );
    await editorNota.getByRole('button', { name: 'Cancelar', exact: true }).click();
    assert.deepEqual(
      await page.evaluate(() => JSON.parse(JSON.stringify(window.visualSession.rascunho.data.anotacoesEquacao))),
      documentoLimite,
      'cancelar edição mantém o documento completo sem posições derivadas',
    );
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.locator('dialog.block-studio-reference[open]').waitFor({ state: 'detached' });
  }
  if (degradacoes.length) {
    const grupos = new Map();
    for (const item of degradacoes) {
      const chave = `${item.formula}/${item.style}/${item.context}/${item.reason}`;
      const grupo = grupos.get(chave) ?? {
        formula: item.formula,
        style: item.style,
        context: item.context,
        reason: item.reason,
        ocorrencias: 0,
        exemplos: [],
      };
      grupo.ocorrencias++;
      if (grupo.exemplos.length < 2)
        grupo.exemplos.push({
          ...(item.note ? { note: item.note } : {}),
          ...(item.equation ? { equation: item.equation } : {}),
          ...(item.stage ? { stage: item.stage } : {}),
        });
      grupos.set(chave, grupo);
    }
    console.error('VISUAL_DEGRADATION_BOUNDS', JSON.stringify([...grupos.values()]));
    throw new Error(`${degradacoes.length} alertas visuais em ${grupos.size} combinações; confira bounds e PNGs.`);
  }
  assert.deepEqual(errors, []);
  console.log(
    `PASS: ${formulas.length} fórmulas, ${estilos.length} estilos, IDs persistentes em studio/slide/apresentação/miniatura; evidências: ${screenshots.join(', ')}`,
  );
} finally {
  await browser?.close();
  await server?.close();
  await Promise.all(['.svelte', '.html'].map((ext) => unlink(join(root, `${fixture}${ext}`)).catch(() => {})));
  await rm(projectRoot, { recursive: true, force: true });
  if (previousRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
  else process.env.NUWELL_PROJECT_ROOT = previousRoot;
}
