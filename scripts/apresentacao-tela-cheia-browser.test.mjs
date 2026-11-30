// MEMÓRIA: não remover este import. Use npm test -- scripts/apresentacao-tela-cheia-browser.test.mjs;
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

const TOLERANCIA_PARIDADE = 0.02;

const texto =
  'A luz do Sol leva cerca de oito minutos para chegar à Terra. A distância média é de aproximadamente 1,496·10⁸ km, ou uma unidade astronômica.\n\nEm uma escala em que o Sol tem o tamanho de uma bola de futebol, a Terra fica a cerca de 24 metros e teria o tamanho de uma conta de 2 mm.';
const tabela = {
  cabecalhos: ['Planeta', 'a (UA)', 'Período (anos)', 'Excentricidade', 'Raio (km)'],
  linhas: [
    ['Mercúrio', '0,387', '0,241', '0,206', '2440'],
    ['Vênus', '0,723', '0,615', '0,007', '6052'],
    ['Terra', '1,000', '1,000', '0,017', '6371'],
    ['Marte', '1,524', '1,881', '0,093', '3390'],
    ['Júpiter', '5,203', '11,86', '0,049', '69911'],
  ],
  estilo: { compacta: true },
};
const codigo = {
  linguagem: 'python',
  titulo: 'periodos.py',
  numeracao: true,
  codigo:
    '# Terceira lei: T = a ** 1.5\nplanetas = {"Terra": 1.000, "Marte": 1.524, "Júpiter": 5.203}\n\nfor nome, a in planetas.items():\n    T = a ** 1.5\n    print(f"{nome:9s} a={a:5.3f} UA  T={T:6.2f} anos")\n',
};
const equacao = { latex: 'T^{2} = a^{3}', legenda: 'Período orbital em anos e distância em UA.' };

const BLOCOS = [
  { id: 'texto', tipo: 'texto', d: { texto } },
  {
    id: 'imagem',
    tipo: 'figura',
    d: {
      tipo: 'imagem',
      imagem: 'imagens/jupiter.jpg',
      alt: 'Júpiter',
      legenda: 'A Grande Mancha Vermelha é uma tempestade maior que a Terra.',
      fonte: 'Fonte: NASA/JPL-Caltech/SwRI/MSSS',
      estiloLegenda: 'academica',
    },
  },
  { id: 'tabela', tipo: 'tabela', d: tabela },
  { id: 'codigo', tipo: 'codigo', d: codigo },
  { id: 'equacao', tipo: 'equacao', d: equacao },
  {
    id: 'figura',
    tipo: 'figura',
    d: {
      tipo: 'imagem',
      imagem: 'imagens/saturno.jpg',
      alt: 'Saturno',
      legenda: 'Os anéis são formados por gelo e rocha.',
      estiloLegenda: 'academica',
    },
  },
];

// Uma coluna por tipo; tabela, código e equação formam uma pilha vertical (sub-slides)
// para exercitar o indicador "3.1 / 6" da apresentação.
const slides = BLOCOS.map((bloco, k) => ({
  categoria: `Slide ${k + 1}`,
  ...(k >= 3 && k <= 4 ? { subslide: true } : {}),
}));
const registros = [{ f: 'nuwell/deck/1', v: 3, t: 'Paridade palco x tela cheia', sw: 1920, sh: 1080 }];
slides.forEach((d, k) => {
  const bloco = BLOCOS[k];
  registros.push(
    {
      i: `s${String(k + 1).padStart(7, '0')}`,
      T: 'slide',
      d,
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [[bloco.id]] },
    },
    { i: bloco.id, T: bloco.tipo, d: bloco.d },
  );
});

const medir = (page, seletorSlide) =>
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
        scrollW: bloco.scrollWidth,
        clientW: bloco.clientWidth,
        scrollH: bloco.scrollHeight,
        clientH: bloco.clientHeight,
        dentro:
          r.left >= sr.left - 1.5 && r.top >= sr.top - 1.5 && r.right <= sr.right + 1.5 && r.bottom <= sr.bottom + 1.5,
      };
    });
    return {
      rect: { w: sr.width, h: sr.height, x: sr.x, y: sr.y },
      proporcao: sr.width / sr.height,
      blocos,
    };
  }, seletorSlide);

test(
  'apresentação em tela cheia: navegação, sub-slides, Esc, zoom, resize e paridade com o palco',
  { timeout: 240000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-apresentacao-tela-cheia-'));
    const anterior = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server;
    let browser;
    try {
      await mkdir(join(root, 'projetos', 'demo', 'imagens'), { recursive: true });
      await writeFile(
        join(root, 'projetos', 'demo', 'deck.ndjson'),
        registros.map((r) => JSON.stringify(r)).join('\n') + '\n',
      );
      for (const nome of ['jupiter.jpg', 'saturno.jpg'])
        await writeFile(
          join(root, 'projetos', 'demo', 'imagens', nome),
          await readFile(`examples/tour-nuwell/imagens/${nome}`),
        );
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      // Na proporção do slide (16:9) o palco e a tela cheia devem coincidir.
      const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
      page.setDefaultTimeout(15000);
      const erros = [];
      page.on('pageerror', (e) => erros.push(e.message));
      const base = `http://127.0.0.1:${server.httpServer.address().port}`;
      await page.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
      await page.locator('.mesa-thumb-button').nth(5).waitFor();
      await page.evaluate(async () => {
        const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        presentationMotion.setTransition('none');
        presentationMotion.setTransitionSpeed(2);
        // A navegação entre slides é medida sem etapas de revelação; a revelação tem
        // uma seção própria no fim do teste.
        presentationMotion.updateAnimation('mode', 'static');
        // A paridade é do conteúdo encaixado no slide; a rolagem de slides tem teste próprio.
        contentScale.alturaAcompanha = false;
        contentScale.set(1);
      });

      const abrir = async (indice) => {
        await page.locator('.mesa-thumb-button').nth(indice).dispatchEvent('click');
        await aguardarCondicao(
          page,
          async (i) => (await import('/src/lib/state/editor.svelte.ts')).editor.active === i,
          indice,
          { mensagem: `o palco não selecionou o slide ${indice + 1}` },
        );
        await page.locator('#present-trigger').click();
        await page.locator('#presentation-dialog[open]').waitFor();
        await page.waitForFunction(() => document.fullscreenElement === document.documentElement);
        await page.locator('#presentation-dialog .present-rendered-slide').waitFor();
        await aguardarAssentar(page, { alvo: '#presentation-dialog .present-rendered-slide' });
      };
      const fechar = async () => {
        await page.keyboard.press('Escape');
        await page.locator('#presentation-dialog').waitFor({ state: 'hidden' });
        await page.waitForFunction(() => !document.fullscreenElement);
      };
      const contador = () => page.locator('#presentation-dialog .present-slide-counter').innerText();
      // O contador muda no início do `goTo`; a transição só terminou quando as
      // camadas de clone somem e o viewport deixa de estar em modo de fluxo.
      const aguardarTransicao = () =>
        aguardarCondicao(
          page,
          () => {
            const dialog = document.querySelector('#presentation-dialog');
            const viewport = dialog?.querySelector('.present-transition-viewport');
            return Boolean(
              dialog &&
              dialog.querySelectorAll('.present-rendered-slide').length === 1 &&
              !viewport?.hasAttribute('data-flow-body'),
            );
          },
          undefined,
          { timeout: 20000, mensagem: 'a transição entre slides não terminou' },
        );

      // --- Navegação por teclado e indicador de sub-slides -----------------
      await abrir(0);
      assert.equal((await contador()).replace(/\s+/g, ' ').trim(), '1 / 6', 'slide inicial');
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('2 / 6'),
      );
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('3.1'),
      );
      assert.equal((await contador()).replace(/\s+/g, ' ').trim(), '3.1 / 6', 'tabela é 3.1');
      await page.keyboard.press('ArrowDown');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('3.2'),
      );
      assert.equal((await contador()).replace(/\s+/g, ' ').trim(), '3.2 / 6', 'código é 3.2');
      // PageDown é avanço linear: dentro da pilha vertical vai para 3.3 (e não
      // salta direto para a coluna seguinte, como faz o ArrowRight).
      await page.keyboard.press('PageDown');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('3.3'),
      );
      assert.equal((await contador()).replace(/\s+/g, ' ').trim(), '3.3 / 6', 'equação é 3.3');
      await page.keyboard.press('PageDown');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('4 / 6'),
      );
      await page.keyboard.press('PageUp');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('3.3'),
      );
      await page.keyboard.press('ArrowUp');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('3.2'),
      );
      await page.keyboard.press('ArrowUp');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('3.1'),
      );
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('2 / 6'),
      );
      // Espaço é o avanço linear clássico.
      await page.keyboard.press(' ');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('3.1'),
      );
      await page.keyboard.press(' ');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('3.2'),
      );
      await fechar();

      // --- Paridade palco x tela cheia e ausência de corte -----------------
      const relatorio = [];
      const divergencias = [];
      for (let i = 0; i < BLOCOS.length; i += 1) {
        await abrir(i);
        const imagens = page.locator('#presentation-dialog .present-rendered-slide img');
        if (await imagens.count()) await imagens.first().waitFor({ state: 'visible' });
        await page.evaluate(() => document.fonts.ready);
        await aguardarAssentar(page, { alvo: '#presentation-dialog .present-rendered-slide' });
        const palco = await medir(page, '#main-preview .deck-slide');
        const telaCheia = await medir(page, '#presentation-dialog .present-rendered-slide');
        relatorio.push({ id: BLOCOS[i].id, palco, telaCheia });
        if (!telaCheia) {
          divergencias.push(`slide ${BLOCOS[i].id}: não renderizou na tela cheia`);
          continue;
        }
        if (Math.abs(palco.proporcao - telaCheia.proporcao) >= 0.005)
          divergencias.push(
            `${BLOCOS[i].id}: proporção diferente (palco ${palco.proporcao.toFixed(4)}, tela cheia ${telaCheia.proporcao.toFixed(4)})`,
          );
        for (const b of telaCheia.blocos) {
          const p = palco.blocos.find((x) => x.id === b.id);
          if (!p) {
            divergencias.push(`${BLOCOS[i].id}: bloco ${b.id} ausente no palco`);
            continue;
          }
          for (const campo of ['fx', 'fy', 'fw', 'fh'])
            if (Math.abs(p[campo] - b[campo]) > TOLERANCIA_PARIDADE)
              divergencias.push(
                `${BLOCOS[i].id}: ${campo} diverge (palco ${p[campo].toFixed(4)}, tela cheia ${b[campo].toFixed(4)})`,
              );
          if (!b.dentro) divergencias.push(`${BLOCOS[i].id}: bloco ${b.id} sai do slide na tela cheia`);
          if (b.scrollW > b.clientW + 2)
            divergencias.push(`${BLOCOS[i].id}: bloco ${b.id} transborda na horizontal (${b.scrollW} > ${b.clientW})`);
          if (b.scrollH > b.clientH + 2)
            divergencias.push(`${BLOCOS[i].id}: bloco ${b.id} transborda na vertical (${b.scrollH} > ${b.clientH})`);
        }
        await fechar();
      }
      assert.deepEqual(divergencias, [], 'paridade palco x tela cheia');

      // --- Zoom de conteúdo -------------------------------------------------
      await abrir(0);
      const slider = page.locator('#presentation-dialog .content-scale-slider');
      await slider.evaluate((el) => {
        el.value = '160';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await aguardarAssentar(page, { alvo: '#presentation-dialog .present-rendered-slide' });
      const zoom = await page.evaluate(() => {
        const dialog = document.querySelector('#presentation-dialog');
        const slide = dialog.querySelector('.present-rendered-slide');
        return {
          css: getComputedStyle(dialog).getPropertyValue('--deck-content-scale').trim(),
          valor: dialog.querySelector('.content-scale-value')?.textContent?.trim(),
          slideDentro: (() => {
            const r = slide.getBoundingClientRect();
            return r.width <= innerWidth + 1 && r.height <= innerHeight + 1;
          })(),
        };
      });
      assert.equal(zoom.css, '1.6', 'o zoom de conteúdo não chegou à apresentação');
      assert.equal(zoom.valor, '160%');
      assert.equal(zoom.slideDentro, true, 'o slide não pode passar da tela com zoom');
      await page.evaluate(async () => {
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        contentScale.set(1);
      });
      await fechar();

      // --- Redimensionar a janela durante a apresentação --------------------
      await abrir(3);
      for (const [largura, altura] of [
        [1000, 700],
        [1600, 900],
        [1920, 800],
        [900, 1200],
      ]) {
        await page.setViewportSize({ width: largura, height: altura });
        await aguardarAssentar(page, { alvo: '#presentation-dialog .present-transition-viewport' });
        await aguardarAssentar(page, { alvo: '#presentation-dialog .present-rendered-slide' });
        const m = await page.evaluate(() => {
          const frame = document
            .querySelector('#presentation-dialog .present-transition-viewport')
            .getBoundingClientRect();
          const slide = document.querySelector('#presentation-dialog .present-rendered-slide').getBoundingClientRect();
          return {
            viewport: [innerWidth, innerHeight],
            frame: { w: frame.width, h: frame.height, x: frame.x, y: frame.y },
            slide: { w: slide.width, h: slide.height, x: slide.x, y: slide.y },
          };
        });
        const desvio = Math.max(
          Math.abs(m.slide.w - m.frame.w),
          Math.abs(m.slide.h - m.frame.h),
          Math.abs(m.slide.x - m.frame.x),
          Math.abs(m.slide.y - m.frame.y),
        );
        assert.ok(desvio <= 1.5, `resize ${largura}x${altura}: slide não preenche o quadro (${JSON.stringify(m)})`);
        assert.ok(
          m.frame.w <= m.viewport[0] + 1 && m.frame.h <= m.viewport[1] + 1,
          `resize ${largura}x${altura}: quadro maior que a tela (${JSON.stringify(m)})`,
        );
        const conteudo = await medir(page, '#presentation-dialog .present-rendered-slide');
        for (const b of conteudo.blocos) {
          assert.ok(b.dentro, `resize ${largura}x${altura}: bloco ${b.id} sai do slide (${JSON.stringify(b)})`);
          assert.ok(
            b.scrollW <= b.clientW + 2,
            `resize ${largura}x${altura}: bloco ${b.id} transborda na horizontal (${b.scrollW} > ${b.clientW})`,
          );
          assert.ok(
            b.scrollH <= b.clientH + 2,
            `resize ${largura}x${altura}: bloco ${b.id} transborda na vertical (${b.scrollH} > ${b.clientH})`,
          );
        }
        assert.ok(
          conteudo.rect.w <= m.viewport[0] + 1 && conteudo.rect.h <= m.viewport[1] + 1,
          `resize ${largura}x${altura}: slide maior que a tela (${JSON.stringify(m)})`,
        );
      }
      await fechar();

      // --- Transições entre slides, para frente e para trás -----------------
      await abrir(0);
      for (const preset of ['fade', 'editorial', 'cube', 'flip', 'none']) {
        await page.evaluate(async (valor) => {
          const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
          presentationMotion.setTransition(valor);
        }, preset);
        await page.keyboard.press('ArrowRight');
        await page.waitForFunction(
          () => document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('2 / 6'),
          { timeout: 20000 },
        );
        // O contador muda antes de a animação começar: espera o clone da
        // transição aparecer e sumir para só então mandar a tecla de volta.
        if (preset !== 'none')
          await page.waitForFunction(
            () =>
              document.querySelectorAll('#presentation-dialog .present-rendered-slide[data-presentation-static]')
                .length > 0,
            { timeout: 5000 },
          );
        await aguardarTransicao();
        await aguardarAssentar(page, { alvo: '#presentation-dialog .present-rendered-slide' });
        const m = await medir(page, '#presentation-dialog .present-rendered-slide');
        assert.ok(m && m.blocos.length === 1, `transição ${preset}: slide de destino não renderizou`);
        assert.ok(m.blocos[0].dentro, `transição ${preset}: bloco cortado após a transição`);
        await page.keyboard.press('ArrowLeft');
        await page.waitForFunction(
          () => document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('1 / 6'),
          { timeout: 20000 },
        );
        if (preset !== 'none')
          await page.waitForFunction(
            () =>
              document.querySelectorAll('#presentation-dialog .present-rendered-slide[data-presentation-static]')
                .length > 0,
            { timeout: 5000 },
          );
        await aguardarTransicao();
        await aguardarAssentar(page, { alvo: '#presentation-dialog .present-rendered-slide' });
      }
      await fechar();

      // --- Revelação por etapas dentro do slide (animação) ------------------
      await page.evaluate(async () => {
        const { presentationMotion } = await import('/src/lib/slides/presentationMotion.svelte.ts');
        presentationMotion.setTransition('none');
        presentationMotion.updateAnimation('mode', 'reveal');
        presentationMotion.updateAnimation('appearStyle', 'fade');
        presentationMotion.updateGranularity('block', 'parts');
      });
      await abrir(1);
      assert.equal((await contador()).replace(/\s+/g, ' ').trim(), '2 / 6');
      const futuroNaFigura = () =>
        page.locator('#presentation-dialog [data-block="imagem"] [data-fragment-state="future"]').count();
      assert.ok((await futuroNaFigura()) > 0, 'a legenda deveria começar como etapa futura');
      await page.keyboard.press('ArrowRight');
      await aguardarCondicao(
        page,
        () =>
          document.querySelectorAll('#presentation-dialog [data-block="imagem"] [data-fragment-state="future"]')
            .length === 0,
        undefined,
        {
          mensagem: 'a legenda da figura não foi revelada',
        },
      );
      assert.equal((await contador()).replace(/\s+/g, ' ').trim(), '2 / 6', 'revelar uma etapa não pode mudar o slide');
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() =>
        document.querySelector('#presentation-dialog .present-slide-counter')?.textContent?.includes('3.1'),
      );
      await fechar();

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
