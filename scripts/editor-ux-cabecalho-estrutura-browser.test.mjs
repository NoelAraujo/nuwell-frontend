// MEMÓRIA: não remover este import. Use npm test -- scripts/editor-ux-cabecalho-estrutura-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

// Área: cabeçalho do editor, card Inserir, mesa de slides e Estrutura.
// Cada subteste usa uma página nova para não depender do estado do anterior.

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'UX cabeçalho e estrutura' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Primeiro', rodape: '', cantosRetos: false },
    g: {
      base: 'split',
      colunas: [1, 1],
      linhas: [0.3, 0.7],
      areas: [
        ['t1', 't1'],
        ['p1', 'p1'],
      ],
    },
  },
  { i: 't1', T: 'titulo', d: { titulo: 'Slide um', subtitulo: '' } },
  { i: 'p1', T: 'texto', d: { texto: 'Corpo do slide um.' } },
  {
    i: 's0000002',
    T: 'slide',
    d: { categoria: 'Segundo', rodape: '', cantosRetos: false, hidden: true },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['t2']], rolagem: true },
  },
  { i: 't2', T: 'titulo', d: { titulo: 'Slide dois', subtitulo: '' } },
  {
    i: 's0000003',
    T: 'slide',
    d: { categoria: 'Terceiro', rodape: '', cantosRetos: false },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['t3']], rolagem: true },
  },
  { i: 't3', T: 'titulo', d: { titulo: 'Slide três', subtitulo: '' } },
  {
    i: 's0000004',
    T: 'slide',
    d: { categoria: 'Quarto', rodape: '', cantosRetos: false },
    g: {
      base: 'split',
      colunas: [1, 1],
      linhas: [0.3, 0.7],
      areas: [
        ['t4', 't4'],
        ['p4', 'p4'],
      ],
    },
  },
  { i: 't4', T: 'titulo', d: { titulo: 'Slide quatro', subtitulo: '' } },
  { i: 'p4', T: 'texto', d: { texto: 'Corpo do slide quatro.' } },
];

async function comPagina(executar) {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-editor-ux-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server, browser;
  try {
    await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
    await writeFile(
      join(root, 'projetos', 'demo', 'deck.ndjson'),
      registros.map((registro) => JSON.stringify(registro)).join('\n') + '\n',
    );
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', (erro) => errors.push(erro.stack || erro.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
      waitUntil: 'networkidle',
    });
    await page.locator('#filmstrip-items .mesa-item-wrap').nth(3).waitFor();
    const erroDoArquivo = page.locator('.aviso-do-arquivo.erro');
    if (await erroDoArquivo.count()) {
      throw new Error(`o deck de teste não abriu: ${await erroDoArquivo.innerText()}`);
    }
    await executar(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
}

const deck = (page) =>
  page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return {
      active: editor.active,
      currentId: editor.slide.id,
      selectedBlock: editor.selectedBlock ? { ...editor.selectedBlock } : null,
      slides: editor.slides.map((slide) => ({
        id: slide.id,
        layout: slide.layout,
        blocks: slide.blocks.map((bloco) => ({ id: bloco.id, type: bloco.type })),
      })),
    };
  });

test('A2 · duplicar pelo menu/Ctrl+D não deixa a mesa em modo de seleção', { timeout: 150000 }, async (t) => {
  await t.test('menu de contexto', async () => {
    await comPagina(async (page) => {
      await page.locator('#filmstrip-items .mesa-thumb-button').nth(1).click({ button: 'right' });
      await page.getByRole('menuitem', { name: /Duplicar slide/ }).click();
      await aguardarCondicao(
        page,
        async () => (await import('/src/lib/state/editor.svelte.ts')).editor.slides.length === 5,
        undefined,
        { mensagem: 'o slide não foi duplicado pelo menu' },
      );
      assert.equal(
        await page.locator('.mesa-selection-tools').count(),
        0,
        'duplicar pelo menu não pode abrir a barra de seleção',
      );
      await page.locator('#filmstrip-items .mesa-thumb-button').first().click();
      assert.equal(
        await page.locator('.filmstrip-slide.is-selected').count(),
        0,
        'o clique seguinte deve navegar, não marcar o slide',
      );
    });
  });

  await t.test('Ctrl+D', async () => {
    await comPagina(async (page) => {
      await page.keyboard.press('Control+d');
      await aguardarCondicao(
        page,
        async () => (await import('/src/lib/state/editor.svelte.ts')).editor.slides.length === 5,
        undefined,
        { mensagem: 'o Ctrl+D não duplicou o slide' },
      );
      assert.equal(
        await page.locator('.mesa-selection-tools').count(),
        0,
        'o Ctrl+D não pode deixar a mesa em modo de seleção',
      );
    });
  });
});

test('B1 · Novo slide nasce com título, texto e o layout atual', { timeout: 120000 }, async () => {
  await comPagina(async (page) => {
    const antes = await deck(page);
    await page.locator('.mesa-add-slide').click();
    await aguardarCondicao(
      page,
      async () => (await import('/src/lib/state/editor.svelte.ts')).editor.slides.length === 5,
      undefined,
      { mensagem: 'o botão Novo slide não criou um slide' },
    );
    const depois = await deck(page);
    const novo = depois.slides[4];
    assert.equal(depois.active, 4, 'o slide novo deve ficar ativo');
    assert.deepEqual(
      novo.blocks.map((bloco) => bloco.type),
      ['titulo', 'texto'],
      'o slide novo deve nascer com um título e um texto',
    );
    assert.equal(novo.layout, antes.slides[3].layout, 'o slide novo deve herdar o layout do slide que serviu de base');
  });
});

test('B2 · card Inserir: atalhos fixos e usados recentemente', { timeout: 150000 }, async () => {
  await comPagina(async (page) => {
    const abrir = async () => {
      await page.locator('#slide-inserir-trigger').click();
      await page.locator('.estrutura-paleta').waitFor({ state: 'visible' });
    };
    const tiposDoSlide = () =>
      page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slide.blocks.map((bloco) => bloco.type);
      });

    await abrir();
    for (const tipo of ['texto', 'titulo', 'equacao', 'atividade']) {
      assert.equal(
        await page.locator(`.estrutura-paleta [data-atalho="${tipo}"]`).count(),
        1,
        `falta o atalho fixo de ${tipo}`,
      );
    }
    await page.locator('.estrutura-paleta [data-atalho="equacao"]').click();
    await aguardarCondicao(
      page,
      async () =>
        (await import('/src/lib/state/editor.svelte.ts')).editor.slide.blocks.some((b) => b.type === 'equacao'),
      undefined,
      { mensagem: 'o atalho fixo de equação não inseriu o bloco em 1 clique' },
    );

    // Um tipo fora dos atalhos fixos entra pela categoria e passa a aparecer em "Recentes".
    await abrir();
    await page
      .locator('.estrutura-paleta')
      .getByRole('menuitem', { name: /Dados e matemática/ })
      .click();
    await page
      .locator('.estrutura-paleta')
      .getByRole('menuitem', { name: /Código/ })
      .click();
    await aguardarCondicao(
      page,
      async () =>
        (await import('/src/lib/state/editor.svelte.ts')).editor.slide.blocks.some((b) => b.type === 'codigo'),
      undefined,
      { mensagem: 'o tipo Código não foi inserido pela categoria' },
    );

    await abrir();
    const recente = page.locator('.estrutura-paleta [data-recente="codigo"]');
    assert.equal(await recente.count(), 1, 'o último tipo usado deve aparecer em "Recentes"');
    const antes = (await tiposDoSlide()).filter((tipo) => tipo === 'codigo').length;
    await recente.click();
    await aguardarCondicao(
      page,
      async (total) =>
        (await import('/src/lib/state/editor.svelte.ts')).editor.slide.blocks.filter((b) => b.type === 'codigo')
          .length ===
        total + 1,
      antes,
      { mensagem: 'o atalho de recente não inseriu outro bloco' },
    );
  });
});

test(
  'B9 · duplicar em 1 clique, filtro visível/limpável e Estrutura aberta ao usar a mesa',
  { timeout: 180000 },
  async (t) => {
    await t.test('duplicar em 1 clique', async () => {
      await comPagina(async (page) => {
        const antes = await deck(page);
        const botao = page.locator('.mesa-bar').getByRole('button', { name: /Duplicar slide/ });
        assert.equal(await botao.count(), 1, 'o rodapé da mesa precisa do botão Duplicar slide');
        await botao.click();
        await aguardarCondicao(
          page,
          async () => (await import('/src/lib/state/editor.svelte.ts')).editor.slides.length === 5,
          undefined,
          { mensagem: 'o botão de duplicar não criou o slide' },
        );
        const depois = await deck(page);
        assert.equal(depois.active, antes.active + 1, 'a cópia deve ficar logo depois do slide ativo');
      });
    });

    await t.test('filtro com chip e limpeza em 1 clique', async () => {
      await comPagina(async (page) => {
        await page.locator('.mesa-tools-toggle').click();
        await page.locator('#mesa-tools-panel').waitFor({ state: 'visible' });
        await page.locator('#mesa-tools-panel select').selectOption('hidden');
        await aguardarCondicao(
          page,
          () => document.querySelectorAll('#filmstrip-items .mesa-item-wrap').length === 1,
          undefined,
          {
            mensagem: 'o filtro Ocultos não reduziu a mesa a 1 slide',
          },
        );
        await page.locator('.mesa-tools-toggle').click();
        const chip = page.locator('.mesa-filter-chip');
        assert.equal(await chip.count(), 1, 'com filtro ativo e Ferramentas fechadas o rodapé deve mostrar o filtro');
        assert.match(
          await chip.innerText(),
          /1\s*\/\s*4/,
          'o chip deve dizer quantos slides estão visíveis de quantos existem',
        );
        await chip.getByRole('button', { name: /Limpar/ }).click();
        await aguardarCondicao(
          page,
          () => document.querySelectorAll('#filmstrip-items .mesa-item-wrap').length === 4,
          undefined,
          {
            mensagem: 'o botão Limpar do chip não devolveu todos os slides',
          },
        );
      });
    });

    await t.test('Estrutura não fecha ao clicar na mesa', async () => {
      await comPagina(async (page) => {
        const estrutura = page.locator('.estrutura-flutuante');
        if (!(await estrutura.isVisible())) {
          await page.locator('#slide-estrutura-trigger').click();
          await estrutura.waitFor({ state: 'visible' });
        }
        await page
          .locator('.mesa-bar')
          .getByRole('button', { name: /Novo slide/ })
          .click();
        await aguardarCondicao(
          page,
          () => document.querySelectorAll('#filmstrip-items .mesa-item-wrap').length === 5,
          undefined,
          { mensagem: 'o Novo slide do rodapé não criou o slide' },
        );
        assert.equal(await estrutura.isVisible(), true, 'usar o rodapé da mesa não pode fechar a Estrutura');
      });
    });
  },
);

test('B11 · Delete/Ctrl+D com bloco selecionado agem no bloco, não no slide', { timeout: 180000 }, async (t) => {
  const selecionarBloco = async (page, id) => {
    // Com a Estrutura aberta o clique no palco leva o foco para a linha da árvore;
    // o atalho de slide é ignorado ali de propósito. O caso do relato é com ela fechada.
    const fecharEstrutura = page.getByRole('button', { name: 'Fechar a estrutura' });
    if (await fecharEstrutura.isVisible()) {
      await fecharEstrutura.click();
      await page.locator('.estrutura-flutuante').waitFor({ state: 'hidden' });
    }
    await page.locator(`#main-preview [data-block="${id}"]`).dispatchEvent('click');
    await aguardarCondicao(
      page,
      async (bloco) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.selectedBlock?.blockId === bloco;
      },
      id,
      { mensagem: `o bloco ${id} não ficou selecionado` },
    );
  };

  await t.test('Delete', async () => {
    await comPagina(async (page) => {
      await selecionarBloco(page, 'p1');
      const antes = await deck(page);
      await page.keyboard.press('Delete');
      await aguardarCondicao(
        page,
        async () => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return !editor.slides[0].blocks.some((bloco) => bloco.id === 'p1');
        },
        undefined,
        { mensagem: 'o Delete não apagou o bloco selecionado' },
      );
      const depois = await deck(page);
      assert.equal(depois.slides.length, antes.slides.length, 'o Delete com bloco selecionado não pode apagar o slide');
    });
  });

  await t.test('Ctrl+D', async () => {
    await comPagina(async (page) => {
      await selecionarBloco(page, 'p1');
      const antes = await deck(page);
      await page.keyboard.press('Control+d');
      await aguardarCondicao(
        page,
        async (total) => {
          const { editor } = await import('/src/lib/state/editor.svelte.ts');
          return editor.slides[0].blocks.length === total + 1;
        },
        antes.slides[0].blocks.length,
        { mensagem: 'o Ctrl+D não duplicou o bloco selecionado' },
      );
      const depois = await deck(page);
      assert.equal(
        depois.slides.length,
        antes.slides.length,
        'o Ctrl+D com bloco selecionado não pode duplicar o slide',
      );
    });
  });
});

test('menu Inserir bloco rola em tela menor e permite acessar Fundo dinâmico', { timeout: 120000 }, async () => {
  await comPagina(async (page) => {
    await page.setViewportSize({ width: 1024, height: 580 });
    await page.locator('#slide-inserir-trigger').click();
    const paleta = page.locator('.estrutura-paleta');
    await paleta.waitFor({ state: 'visible' });

    await paleta.getByRole('menuitem', { name: /Mídia e visual/i }).click();
    const botaoDinamico = paleta.getByRole('menuitem', { name: /Fundo dinâmico/i });
    await botaoDinamico.waitFor({ state: 'visible' });

    const metricas = await paleta.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        top: rect.top,
        bottom: rect.bottom,
        viewportHeight: window.innerHeight,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        overflowY: style.overflowY,
      };
    });
    assert.ok(metricas.top >= 0, `paleta não deve vazar pelo topo (${metricas.top})`);
    assert.ok(
      metricas.bottom <= metricas.viewportHeight + 1,
      `paleta deve caber na viewport (${metricas.bottom} <= ${metricas.viewportHeight})`,
    );
    assert.equal(metricas.overflowY, 'auto', 'paleta deve ter rolagem vertical');
    assert.ok(
      metricas.scrollHeight > metricas.clientHeight,
      `em tela menor a paleta deve rolar (${metricas.scrollHeight} > ${metricas.clientHeight})`,
    );

    await botaoDinamico.scrollIntoViewIfNeeded();
    await botaoDinamico.click();
    await paleta.waitFor({ state: 'hidden' });

    await aguardarCondicao(
      page,
      async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.slides[0].blocks.some((bloco) => bloco.type === 'dinamico');
      },
      undefined,
      { mensagem: 'Fundo dinâmico não foi inserido pelo menu em tela menor' },
    );
  });
});
