// MEMÓRIA: não remover este import. Execute via npm test -- scripts/blocos-livres-zoom-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

// Caixa de cada bloco (% da área de conteúdo), tamanho visual da letra e se o texto passa da caixa.
const MEDIR = `(sel) => {
  const area = document.querySelector(sel + ' .deck-content');
  const a = area.getBoundingClientRect();
  return Object.fromEntries([...area.querySelectorAll(':scope > [data-block]')].map((el) => {
    const r = el.getBoundingClientRect();
    const texto = document.createRange();
    texto.selectNodeContents(el);
    const linhas = [...texto.getClientRects()].filter((l) => l.width && l.height);
    return [el.dataset.block, {
      topo: ((r.top - a.top) / a.height) * 100,
      altura: (r.height / a.height) * 100,
      letra: Math.max(...linhas.map((l) => l.height)) / a.height,
      sobra: (Math.max(...linhas.map((l) => l.bottom)) - r.bottom) / a.height * 100,
    }];
  }));
}`;

const POS = { tit: [3, 3, 94, 40], num: [3, 46, 94, 16], txt: [3, 65, 94, 25] };

function conferirNaCaixa(medida, onde) {
  for (const [id, [, y, , h]] of Object.entries(POS)) {
    const m = medida[id];
    assert.ok(Math.abs(m.topo - y) < 0.6, `${onde}: ${id} saiu do lugar (${m.topo})`);
    assert.ok(Math.abs(m.altura - h) < 0.6, `${onde}: ${id} mudou de altura (${m.altura} ≠ ${h})`);
    assert.ok(m.sobra < 1.5, `${onde}: o texto de ${id} passou da caixa em ${m.sobra}%`);
  }
}

test('blocos livres: no zoom só o texto cresce, até encher a caixa; a opção global libera o crescimento', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'nuwell-livres-zoom-'));
  process.env.NUWELL_PROJECT_ROOT = pasta;
  const vite = await createServer({
    logLevel: 'error',
    cacheDir: join(pasta, '.vite'),
    server: { port: 0, hmr: false },
  });
  let browser;
  try {
    await vite.listen();
    browser = await chromium.launch({ channel: 'chrome' });
    const contexto = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await contexto.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/?tela=editor`);
    await page.locator('#main-preview').waitFor();
    await page.evaluate(async (POS) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.slides = [
        {
          id: 501,
          layout: 'center',
          square: false,
          category: '',
          number: '',
          footer: '',
          blocks: [
            {
              id: 'tit',
              type: 'titulo',
              pos: POS.tit,
              data: {
                titulo: 'Até 1 em cada 3 amputados rejeita a prótese motorizada',
                subtitulo: '',
                semSubtitulo: true,
              },
            },
            { id: 'num', type: 'titulo', pos: POS.num, data: { titulo: '¼ a ⅓', subtitulo: '', semSubtitulo: true } },
            {
              id: 'txt',
              type: 'texto',
              pos: POS.txt,
              data: {
                texto: 'rejeitam próteses motorizadas por baixa confiabilidade, manutenção difícil e pouca destreza',
              },
            },
          ],
          grid: { base: 'columns', colunas: [1], linhas: [1, 1, 1], areas: [['tit'], ['num'], ['txt']] },
        },
      ];
      editor.selectSlide(0);
    }, POS);
    const medir = async (zoom, sel = '.main-preview') => {
      await page.evaluate(
        async (z) => (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(z),
        zoom,
      );
      await page.waitForTimeout(1000);
      return page.evaluate(`(${MEDIR})('${sel}')`);
    };

    const em100 = await medir(1);
    conferirNaCaixa(em100, 'editor a 100%');
    let anterior = em100;
    for (const zoom of [1.5, 2, 3, 5]) {
      const m = await medir(zoom);
      conferirNaCaixa(m, `editor a ${zoom * 100}%`);
      anterior = m;
    }
    assert.ok(anterior.txt.letra > em100.txt.letra * 1.2, 'o texto precisa crescer até encher a caixa');

    // Altura fixa (sem rolagem no slide): a mesma regra.
    const alternarAltura = () =>
      page.evaluate(async () => (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.toggleAltura());
    await alternarAltura();
    conferirNaCaixa(await medir(3), 'altura fixa a 300%');
    await alternarAltura();

    // HTML exportado: refaz o encaixe no zoom do player.
    await medir(1);
    await page.locator('#file-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Gerar HTML/ }).click();
    const baixa = page.waitForEvent('download', { timeout: 40_000 });
    await page.locator('.html-export-dialog button[type=submit]').click();
    const arquivo = join(pasta, 'livres.html');
    await (await baixa).saveAs(arquivo);
    const html = await contexto.newPage();
    await html.goto('file://' + arquivo, { waitUntil: 'load' });
    await html.locator('#nw-zoom-input').fill('300');
    await html.locator('#nw-zoom-input').dispatchEvent('input');
    await html.waitForTimeout(800);
    conferirNaCaixa(await html.evaluate(`(${MEDIR})('.is-active')`), 'HTML a 300%');
    await html.close();

    // Opção global ligada: volta o crescimento livre, com sobreposição.
    await page.bringToFront();
    await page.locator('.settings-button').click();
    await page.locator('[data-global-section="projection"]').click();
    const opcao = page.locator('#global-conteudo-pode-passar');
    assert.equal(await opcao.getAttribute('aria-checked'), 'false');
    await opcao.click();
    assert.equal(await opcao.getAttribute('aria-checked'), 'true');
    const solto = await medir(3);
    assert.ok(solto.tit.altura > POS.tit[3] + 5, `com a opção ligada o bloco cresce (${solto.tit.altura})`);
  } finally {
    await browser?.close();
    await vite.close();
    await rm(pasta, { recursive: true, force: true });
  }
});
