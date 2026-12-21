// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-acessibilidade-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';


const PASTA = 'src/lib/block-studio/cena3d';
const FERRAMENTAS = ['cena3dAjustar', 'cena3dEtapas', 'cena3dApresentacao'];

/** Textos em português escritos na interface do estúdio: `pt('português', 'inglês')`. */
async function textosEmPortugues() {
  const fontes = await Promise.all(
    (await readdir(PASTA)).filter((f) => f.endsWith('.svelte')).map((f) => readFile(join(PASTA, f), 'utf8')),
  );
  const pares = fontes.flatMap((fonte) => [...fonte.matchAll(/\bpt\(\s*'([^']+)',\s*'([^']+)',?\s*\)/g)]);
  return pares.filter(([, br, en]) => br !== en && br.length > 3).map(([, br]) => br);
}

test('estúdio da cena 3D em inglês, usado só com o teclado', { timeout: 120_000 }, async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-cena3d-a11y-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = raiz;
  let vite, browser;
  try {
    const portugues = await textosEmPortugues();
    assert.ok(portugues.length > 30, 'a leitura dos textos da interface funciona');
    vite = await createServer({ logLevel: 'error', cacheDir: join(raiz, '.vite'), server: { port: 0, hmr: false } });
    await vite.listen();
    browser = await chromium.launch({
      channel: 'chrome',
      args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl'],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    page.setDefaultTimeout(20_000);
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    await page.addInitScript(() => localStorage.setItem('nuwellLang', 'en-US'));
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
    await page.locator('#main-preview').waitFor();
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir(editor.slide.id, editor.addBlock('cena3d'));
    });
    const estudio = page.locator('dialog[open]');
    await estudio.waitFor();
    const rascunho = () =>
      page.evaluate(async () => {
        const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
        return JSON.parse(JSON.stringify(sessaoEstudio.rascunho.data));
      });
    const vista = () =>
      page.evaluate(async () => (await import(`/src/lib/block-studio/cena3d/ui.svelte.ts`)).uiCena3d.motor.vista());
    const conferirIdioma = async (ferramenta) => {
      const mostrados = await estudio.evaluate((raiz) =>
        [...raiz.querySelectorAll('*')].flatMap((el) => [
          ...[...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent.trim()),
          ...['aria-label', 'title', 'placeholder'].map((nome) => el.getAttribute(nome) ?? ''),
        ]),
      );
      const sobras = portugues.filter((texto) => mostrados.includes(texto));
      assert.deepEqual(sobras, [], `${ferramenta}: texto em português com o editor em inglês`);
    };

    // Escolher uma cena: busca e Enter no cartão.
    const busca = estudio.getByLabel('Search scenes or topics');
    await conferirIdioma('cenas');
    await busca.focus();
    await page.keyboard.type('pendulo');
    const cartao = estudio.getByRole('button', { name: /Período do pêndulo/ });
    await cartao.waitFor();
    for (let i = 0; i < 12 && !(await cartao.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    assert.ok(await cartao.evaluate((el) => el === document.activeElement), 'Tab chega ao cartão a partir da busca');
    await page.keyboard.press('Enter');
    assert.equal((await rascunho()).cena, 'fis-cena-pendulo');
    await estudio.locator('.cena3d-palco[data-cena="fis-cena-pendulo"]').waitFor();

    const abrirFerramentaDoEstudio = async (dialog, id) => {
      await dialog.locator(`[data-studio-tab="${id}"]`).press('Enter');
    };
    // Todos os painéis em inglês.
    for (const ferramenta of FERRAMENTAS) {
      await abrirFerramentaDoEstudio(estudio, ferramenta);
      await conferirIdioma(ferramenta);
    }

    // Ajustar uma peça e uma etapa.
    await abrirFerramentaDoEstudio(estudio, 'cena3dAjustar');
    await estudio.getByRole('list', { name: 'Parts' }).getByRole('button').first().press('Enter');
    const numero = estudio.locator('.c3p-secao [role="spinbutton"]').first();
    const antes = Number(await numero.getAttribute('aria-valuenow'));
    await numero.press('ArrowUp');
    assert.ok(Number(await numero.getAttribute('aria-valuenow')) > antes, 'a seta muda o valor');
    assert.ok((await rascunho()).montagem, 'o ajuste cria a cópia da cena');
    await conferirIdioma('peça escolhida');

    // Girar a câmera com as setas e gravar a vista na etapa.
    await abrirFerramentaDoEstudio(estudio, 'cena3dEtapas');
    const canvas = estudio.locator('.cena3d-canvas');
    assert.match(await canvas.getAttribute('aria-label'), /arrow keys/, 'o rótulo ensina as teclas');
    await canvas.focus();
    await page.keyboard.press('Escape');
    const inicial = await vista();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('+');
    const girada = await vista();
    assert.notEqual(girada.giro, inicial.giro, 'a seta gira');
    assert.ok(girada.zoom > inicial.zoom, 'mais aproxima');
    await page.keyboard.press('Shift+ArrowRight');
    assert.ok((await vista()).panX > (girada.panX ?? 0), 'Shift com seta desloca');
    await estudio.getByRole('button', { name: 'Use the current view' }).press('Enter');
    assert.equal((await rascunho()).montagem.etapas[0].vista.giro, (await vista()).giro, 'a vista ficou na etapa');
    await canvas.focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Home');
    await page.waitForTimeout(700);
    assert.ok(Math.abs((await vista()).giro - (await rascunho()).montagem.etapas[0].vista.giro) < 0.2, 'Home restaura');

    await estudio.getByRole('button', { name: 'Apply and close' }).press('Enter');
    await estudio.waitFor({ state: 'detached' });
    assert.deepEqual(erros, []);
  } finally {
    await browser?.close();
    await vite?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(raiz, { recursive: true, force: true });
  }
});
