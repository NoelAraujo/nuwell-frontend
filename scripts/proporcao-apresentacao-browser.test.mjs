// MEMÓRIA: não remover este import. Use npm test -- scripts/proporcao-apresentacao-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarAssentar, aguardarCondicao } from './aguardar.mjs';

const TOLERANCIA = 0.01;
const JANELAS = [
  [1440, 1000],
  [1920, 800],
  [900, 1200],
];

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Proporção da apresentação', sw: 1920, sh: 1080 },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'PROPORÇÃO' },
    g: {
      base: 'split',
      colunas: [1.2, 0.8],
      linhas: [0.18, 1],
      areas: [
        ['titulo', 'titulo'],
        ['texto', 'figura'],
      ],
    },
  },
  { i: 'titulo', T: 'titulo', d: { titulo: 'Proporção da apresentação', semSubtitulo: true } },
  {
    i: 'texto',
    T: 'texto',
    d: {
      texto:
        'A figura ocupa a coluna da direita. Com a proporção do slide, ela mantém as mesmas frações do palco em qualquer janela; com preencher a tela, acompanha a janela.',
    },
  },
  {
    i: 'figura',
    T: 'figura',
    d: {
      tipo: 'imagem',
      imagem: 'imagens/jupiter.jpg',
      alt: 'Júpiter',
      legenda: 'A Grande Mancha Vermelha é uma tempestade maior que a Terra.',
      estiloLegenda: 'academica',
    },
  },
];

const textoDoDeck = registros.map((registro) => JSON.stringify(registro)).join('\n') + '\n';

const medir = (page, seletor) =>
  page.evaluate((seletor) => {
    const slide = document.querySelector(seletor);
    if (!slide) return null;
    const sr = slide.getBoundingClientRect();
    const blocos = [...slide.querySelectorAll('[data-block]')].map((bloco) => {
      const r = bloco.getBoundingClientRect();
      return {
        id: bloco.getAttribute('data-block'),
        fx: (r.left - sr.left) / sr.width,
        fy: (r.top - sr.top) / sr.height,
        fw: r.width / sr.width,
        fh: r.height / sr.height,
        dentro:
          r.left >= sr.left - 1.5 && r.top >= sr.top - 1.5 && r.right <= sr.right + 1.5 && r.bottom <= sr.bottom + 1.5,
      };
    });
    return {
      rect: { w: sr.width, h: sr.height, x: sr.x, y: sr.y },
      proporcao: sr.width / sr.height,
      blocos,
      viewport: { w: innerWidth, h: innerHeight },
    };
  }, seletor);

test(
  'proporção da apresentação: "slide" mantém a paridade com o palco em qualquer janela; "tela" mantém o comportamento atual',
  { timeout: 240000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-proporcao-apresentacao-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server;
    let browser;
    try {
      await mkdir(join(root, 'projetos', 'demo', 'imagens'), { recursive: true });
      await writeFile(join(root, 'projetos', 'demo', 'deck.ndjson'), textoDoDeck);
      await writeFile(
        join(root, 'projetos', 'demo', 'imagens', 'jupiter.jpg'),
        await readFile('examples/tour-nuwell/imagens/jupiter.jpg'),
      );
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      page.setDefaultTimeout(15000);
      const erros = [];
      page.on('pageerror', (e) => erros.push(e.message));
      const base = `http://127.0.0.1:${server.httpServer.address().port}`;
      await page.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
      await page.locator('.mesa-thumb-button').first().waitFor();

      const preparar = () =>
        page.evaluate(async () => {
          const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
          const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
          presentationMotion.setTransition('none');
          presentationMotion.updateAnimation('mode', 'static');
          contentScale.alturaAcompanha = false;
          contentScale.set(1);
        });
      await preparar();

      // --- Controle em Configurações: nome acessível, opções e teclado -------
      await page.locator('#settings-trigger').click();
      const config = page.locator('dialog[data-janela="global-settings"]');
      await config.waitFor();
      await page.locator('[data-global-section="accent"]').click();
      const select = page.locator('#presentation-proportion');
      await select.waitFor();
      assert.equal(
        await page.getByRole('combobox', { name: 'Proporção da apresentação' }).count(),
        1,
        'o seletor precisa de nome acessível',
      );
      assert.deepEqual(
        await select.locator('option').allTextContents(),
        ['Preencher a tela', 'Manter a proporção do slide'],
        'rótulos em pt-BR',
      );
      assert.equal(await select.inputValue(), 'tela', 'o padrão é preencher a tela');
      await select.focus();
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'presentation-proportion');
      await page.keyboard.press('ArrowDown');
      await aguardarCondicao(
        page,
        async () =>
          (await import('/src/lib/state/presentationProportion.svelte.ts')).presentationProportion.mode === 'slide',
        undefined,
        { mensagem: 'a seta para baixo não alterou a preferência' },
      );
      assert.equal(await select.inputValue(), 'slide', 'o seletor acompanhou a preferência');
      await page.keyboard.press('Escape');
      await config.waitFor({ state: 'hidden' });

      // Persistência: F5 lê o valor gravado pelo adaptador.
      await page.reload({ waitUntil: 'networkidle' });
      await page.locator('.mesa-thumb-button').first().waitFor();
      assert.equal(
        await page.evaluate(
          async () => (await import('/src/lib/state/presentationProportion.svelte.ts')).presentationProportion.mode,
        ),
        'slide',
        'a preferência não sobreviveu ao F5',
      );
      await preparar();

      // --- Abre a apresentação e alterna os modos com ela aberta -------------
      await page.locator('.mesa-thumb-button').first().dispatchEvent('click');
      await page.locator('#present-trigger').click();
      await page.locator('#presentation-dialog[open]').waitFor();
      await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
      await page.locator('#presentation-dialog .present-rendered-slide').waitFor();
      await aguardarAssentar(page, { alvo: '#presentation-dialog .present-transition-viewport' });

      const definirModo = (modo) =>
        page.evaluate(async (modo) => {
          const { presentationProportion } = await import('/src/lib/state/presentationProportion.svelte.ts');
          presentationProportion.setMode(modo);
        }, modo);

      const aguardarModoSlide = (largura, altura) =>
        aguardarCondicao(
          page,
          () => {
            const frame = document.querySelector('#presentation-dialog .present-transition-viewport');
            const palco = document.querySelector('#main-preview .deck-slide');
            if (!frame || !palco) return false;
            const f = frame.getBoundingClientRect();
            const p = palco.getBoundingClientRect();
            return (
              f.width > 2 &&
              f.height > 2 &&
              p.width > 2 &&
              p.height > 2 &&
              Math.abs(f.width / f.height - p.width / p.height) < 0.005 &&
              f.width <= innerWidth + 1.5 &&
              f.height <= innerHeight + 1.5
            );
          },
          undefined,
          { mensagem: `slide ${largura}x${altura}: o quadro não assumiu a proporção do palco` },
        );

      const aguardarModoTela = (largura, altura) =>
        aguardarCondicao(
          page,
          () => {
            const frame = document.querySelector('#presentation-dialog .present-transition-viewport');
            if (!frame) return false;
            const f = frame.getBoundingClientRect();
            return (
              f.width > 2 &&
              f.height > 2 &&
              Math.abs(f.width / f.height - innerWidth / innerHeight) < 0.005 &&
              Math.abs(f.width - innerWidth) <= 1.5 &&
              Math.abs(f.height - innerHeight) <= 1.5
            );
          },
          undefined,
          { mensagem: `slide ${largura}x${altura}: o quadro não voltou a preencher a tela` },
        );

      const divergenciasParidade = (palco, tela, janela) => {
        const divergencias = [];
        if (!tela) return [`${janela}: não renderizou na apresentação`];
        if (Math.abs(palco.proporcao - tela.proporcao) > TOLERANCIA)
          divergencias.push(
            `${janela}: proporção diverge (palco ${palco.proporcao.toFixed(4)}, apresentação ${tela.proporcao.toFixed(4)})`,
          );
        for (const bloco of tela.blocos) {
          const origem = palco.blocos.find((candidato) => candidato.id === bloco.id);
          if (!origem) {
            divergencias.push(`${janela}: bloco ${bloco.id} ausente no palco`);
            continue;
          }
          for (const campo of ['fx', 'fy', 'fw', 'fh'])
            if (Math.abs(origem[campo] - bloco[campo]) > TOLERANCIA)
              divergencias.push(
                `${janela}: bloco ${bloco.id} ${campo} diverge (palco ${origem[campo].toFixed(4)}, apresentação ${bloco[campo].toFixed(4)})`,
              );
          if (!bloco.dentro) divergencias.push(`${janela}: bloco ${bloco.id} sai do slide`);
        }
        const centroX = tela.rect.x + tela.rect.w / 2;
        const centroY = tela.rect.y + tela.rect.h / 2;
        if (Math.abs(centroX - tela.viewport.w / 2) > 1.5)
          divergencias.push(
            `${janela}: slide fora do centro horizontal (${centroX.toFixed(1)} ≠ ${tela.viewport.w / 2})`,
          );
        if (Math.abs(centroY - tela.viewport.h / 2) > 1.5)
          divergencias.push(
            `${janela}: slide fora do centro vertical (${centroY.toFixed(1)} ≠ ${tela.viewport.h / 2})`,
          );
        return divergencias;
      };

      for (const [largura, altura] of JANELAS) {
        const janela = `${largura}x${altura}`;
        await page.setViewportSize({ width: largura, height: altura });
        await aguardarAssentar(page, { alvo: '#main-preview .deck-slide' });

        // (a) Preencher a tela: comportamento atual — o quadro acompanha a janela.
        await definirModo('tela');
        await aguardarModoTela(largura, altura);
        await aguardarAssentar(page, { alvo: '#presentation-dialog .present-transition-viewport' });
        const telaTela = await medir(page, '#presentation-dialog .present-rendered-slide');
        assert.ok(telaTela, `${janela}: slide não renderizou em preencher a tela`);
        assert.ok(
          Math.abs(telaTela.proporcao - telaTela.viewport.w / telaTela.viewport.h) <= TOLERANCIA,
          `${janela}: preencher a tela deveria usar a proporção da janela (${JSON.stringify(telaTela.rect)})`,
        );
        assert.ok(
          Math.abs(telaTela.rect.w - telaTela.viewport.w) <= 1.5 &&
            Math.abs(telaTela.rect.h - telaTela.viewport.h) <= 1.5,
          `${janela}: preencher a tela deveria ocupar a janela inteira (${JSON.stringify(telaTela.rect)})`,
        );

        // (b) Manter a proporção do slide, ainda com a apresentação aberta.
        await definirModo('slide');
        await aguardarModoSlide(largura, altura);
        await aguardarAssentar(page, { alvo: '#presentation-dialog .present-transition-viewport' });
        const palco = await medir(page, '#main-preview .deck-slide');
        const telaSlide = await medir(page, '#presentation-dialog .present-rendered-slide');
        assert.deepEqual(
          divergenciasParidade(palco, telaSlide, janela),
          [],
          `paridade palco x apresentação em ${janela}`,
        );
        assert.ok(
          telaSlide.rect.w <= telaSlide.viewport.w + 1.5 && telaSlide.rect.h <= telaSlide.viewport.h + 1.5,
          `${janela}: slide maior que a janela em manter a proporção (${JSON.stringify(telaSlide.rect)})`,
        );
        const rolagem = await page.evaluate(() => {
          const dialog = document.querySelector('#presentation-dialog');
          return {
            documento: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
            janela: [innerWidth, innerHeight],
            dialogo: [dialog.scrollWidth, dialog.scrollHeight, dialog.clientWidth, dialog.clientHeight],
          };
        });
        assert.ok(
          rolagem.documento[0] <= rolagem.janela[0] + 1 && rolagem.documento[1] <= rolagem.janela[1] + 1,
          `${janela}: a página rolou (${JSON.stringify(rolagem)})`,
        );
        assert.ok(
          rolagem.dialogo[0] <= rolagem.dialogo[2] + 1 && rolagem.dialogo[1] <= rolagem.dialogo[3] + 1,
          `${janela}: o diálogo criou rolagem (${JSON.stringify(rolagem)})`,
        );

        // (c) Voltar para "tela" continua funcionando com a apresentação aberta.
        await definirModo('tela');
        await aguardarModoTela(largura, altura);
      }

      // Deixa "slide" gravado para a próxima abertura.
      await definirModo('slide');
      await aguardarModoSlide(900, 1200);
      await page.keyboard.press('Escape');
      await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });
      await page.waitForFunction(() => !document.fullscreenElement);

      assert.deepEqual(erros, [], 'erros de página durante a apresentação');
    } finally {
      await browser?.close();
      await server?.close();
      if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = anterior;
      await rm(root, { recursive: true, force: true });
    }
  },
);
