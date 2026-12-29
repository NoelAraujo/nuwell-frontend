// Grupo do comparador de imagens: player, movimento reduzido e renderização.
// TEST_CONCURRENCY=1 npm test -- scripts/grupos/apresentacao-comparacao.test.mjs
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { criarGrupoIsolado, cenariosDe } from './diagramas-base.mjs';
import { assert, aguardarCondicao, abrirMesa } from './grupo.mjs';
import { aguardarAssentar } from '../lib/aguardar.mjs';
import { criarDadosComparacao } from '../../src/lib/blocos/comparacao/modelo.ts';

// Pausas de AUSÊNCIA: confirmam que o automático NÃO iniciou nesses prazos (a duração é 1 s).
const PRAZO_CONFIRMAR_SEM_AUTOMATICO_MS = 1100;
const PRAZO_CONFIRMAR_PAUSA_MANUAL_MS = 300;
const PRAZO_CONFIRMAR_SEM_AUTOMATICO_REDUZIDO_MS = 1200;
const dadosDoPlayer = () => ({
  ...criarDadosComparacao(),
  inicial: { ...criarDadosComparacao().inicial, imagem: 'imagens/a.png' },
  revelada: { ...criarDadosComparacao().revelada, imagem: 'imagens/b.png' },
  anotacoes: [
    { id: 'fora', camada: 'inicial', texto: 'Exterior', ponto: { x: 0.2, y: 0.5 }, caixa: { x: 0.2, y: 0.7 } },
    { id: 'dentro', camada: 'revelada', texto: 'Interior', ponto: { x: 0.8, y: 0.5 }, caixa: { x: 0.8, y: 0.7 } },
  ],
});
const doPlayer = [{ f: 'nuwell/deck/1', v: 3, t: 'Comparação interativa' }];
for (let n = 1; n <= 3; n++) {
  const d = dadosDoPlayer();
  d.revelacao = {
    direcao: n === 2 ? 'horizontal' : 'vertical',
    posicaoInicial: n === 1 ? 100 : 50,
    modo: n === 1 ? 'automatico' : 'manual',
    duracao: 1,
  };
  doPlayer.push(
    {
      i: `s000000${n}`,
      T: 'slide',
      d: { categoria: `Comparação ${n}` },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['comparacao']] },
    },
    { i: 'comparacao', T: 'comparacao', d },
  );
}
const nota = (id, camada, ponto, caixa, texto = id) => ({ id, camada, ponto, caixa, texto });
const data = () => ({
  ...criarDadosComparacao(),
  inicial: { ...criarDadosComparacao().inicial, imagem: 'imagens/inicial.png', descricao: 'Salmão por fora' },
  revelada: { ...criarDadosComparacao().revelada, imagem: 'imagens/revelada.png', descricao: 'Interior ilustrativo' },
  anotacoes: [
    nota('escamas', 'inicial', { x: 0.2, y: 0.5 }, { x: 0.2, y: 0.78 }, 'Escamas'),
    nota('branquias', 'revelada', { x: 0.8, y: 0.5 }, { x: 0.8, y: 0.78 }, 'Brânquias'),
    nota('borda-inicial', 'inicial', { x: 0.5, y: 0.5 }, { x: 0.4, y: 0.2 }, 'Exterior na divisão'),
    nota('borda-revelada', 'revelada', { x: 0.5, y: 0.5 }, { x: 0.6, y: 0.2 }, 'Interior na divisão'),
  ],
});
const block = (id, d = data()) => ({ i: id, T: 'comparacao', d });
const records = [{ f: 'nuwell/deck/1', v: 3, t: 'Comparação — renderizador' }];
function slide(blocks, areas, linhas = [1], colunas = [1]) {
  records.push(
    {
      i: `s${String(records.filter((x) => x.T === 'slide').length + 1).padStart(7, '0')}`,
      T: 'slide',
      d: { categoria: 'Comparação', rodape: 'Rodapé secundário' },
      g: { base: 'coluna', areas, linhas, colunas },
    },
    ...blocks,
  );
}
slide([block('c')], [['c']]);
slide(
  [block('faixa'), block('estreito'), block('grande')],
  [
    ['faixa', 'estreito'],
    ['grande', 'estreito'],
  ],
  [1, 4],
  [4, 1],
);
const horizontal = data();
horizontal.revelacao.direcao = 'horizontal';
horizontal.anotacoes = [
  nota('topo', 'inicial', { x: 0.3, y: 0.25 }, { x: 0.2, y: 0.15 }, 'Exterior'),
  nota('baixo', 'revelada', { x: 0.7, y: 0.75 }, { x: 0.8, y: 0.85 }, 'Interior'),
];
slide([block('horizontal', horizontal)], [['horizontal']]);
const empty = criarDadosComparacao(),
  missing = data(),
  broken = data();
missing.revelada.imagem = '';
broken.inicial.imagem = 'imagens/inexistente.png';
slide(
  [block('vazio', empty), block('ausente', missing), block('erro', broken)],
  [['vazio', 'ausente', 'erro']],
  [1],
  [1, 1, 1],
);
// Espera de propósito: prova que o modo automático ainda NÃO anima nesta fase.
const PAUSA_PROVA_SEM_ANIMACAO_AUTOMATICA_MS = 1100;

const PLAYER = ['player1', 'player2', 'player3'];
const grupo = criarGrupoIsolado('apresentacao-comparacao', {
  ...cenariosDe(doPlayer, PLAYER),
  ...cenariosDe(records, ['render', 'celulas', 'horizontal', 'estados']),
});

const jupiter = await readFile('examples/tour-nuwell/imagens/jupiter.jpg');
const doPlayerImagens = { 'a.png': jupiter, 'b.png': jupiter };

grupo.caso('comparação no player: automático ativo, pausa manual, teclado e retorno', async ({ montar, erros }) => {
  const { page } = await montar(PLAYER, {
    titulo: 'Comparação interativa',
    imagens: doPlayerImagens,
    viewport: { width: 1440, height: 1000 },
    tempo: 30_000,
  });
  const errors = erros;
  await page.locator('.mesa-thumb-button').nth(2).waitFor({ state: 'attached' });
  const original = await page.evaluate(async () => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    return editor.paraNDJSON();
  });
  const stage = page.locator('.main-preview .comparacao');
  await stage.waitFor();
  await page.waitForTimeout(PRAZO_CONFIRMAR_SEM_AUTOMATICO_MS);
  assert.equal(await stage.getAttribute('data-comparacao-posicao'), '100', 'editor não inicia automático');
  assert.equal(await page.locator('.filmstrip .comparacao input').count(), 0);
  // Selecionar o bloco disponibiliza os controles diretamente, sem gravar a posição explorada.
  await page.locator('.main-preview [data-block=comparacao]').click();
  assert.equal(await stage.getByRole('button', { name: 'Explorar comparação', exact: true }).count(), 0);
  await stage.getByRole('button', { name: 'Reiniciar', exact: true }).waitFor();
  const positionControls = () =>
    stage.evaluate((root) => {
      const actions = root.querySelector('.comparacao-acoes'),
        buttons = [...actions.querySelectorAll('button')];
      return {
        bottom: root.clientHeight - actions.offsetTop - actions.offsetHeight,
        width: actions.offsetWidth,
        height: actions.offsetHeight,
        buttons: buttons.map((b) => ({ left: b.offsetLeft, width: b.offsetWidth, height: b.offsetHeight })),
      };
    });
  const controlsBefore = await positionControls();
  await page.evaluate(async () => {
    const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    contentScale.set(1.4);
    editor.slides[0].contentScale = 1.3;
  });
  // A escala só pode ser medida depois que as duas variáveis CSS refletem os novos valores.
  await page.waitForFunction(() => {
    const preview = document.querySelector('.main-preview');
    const slide = preview?.querySelector('.deck-slide');
    return (
      getComputedStyle(preview).getPropertyValue('--deck-content-scale').trim() === '1.4' &&
      getComputedStyle(slide).getPropertyValue('--deck-slide-content-scale').trim() === '1.3'
    );
  });
  assert.deepEqual(
    await positionControls(),
    controlsBefore,
    'escala de conteúdo não muda posição, espaçamento ou tamanho dos controles',
  );
  await page.evaluate(async () => {
    const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    contentScale.reset();
    delete editor.slides[0].contentScale;
  });
  const editingSlider = stage.getByRole('slider');
  await editingSlider.focus();
  await page.keyboard.press('Home');
  assert.equal(await stage.getAttribute('data-comparacao-posicao'), '0');
  await page.keyboard.press('Escape');
  assert.equal(await stage.getAttribute('data-comparacao-posicao'), '100');
  await page.locator('#present-trigger').click();
  const dialog = page.locator('#presentation-dialog');
  await dialog.waitFor({ state: 'visible' });
  const live = dialog.locator('.present-flow-live .comparacao').first();
  await live.waitFor();
  try {
    await page.waitForFunction(
      () => {
        const el = document.querySelector('#presentation-dialog .present-flow-live .comparacao');
        return el && Number(el.getAttribute('data-comparacao-posicao')) < 95;
      },
      {},
      { timeout: 6000 },
    );
  } catch (e) {
    console.log(
      await live.evaluate((el) => ({
        attrs: el.outerHTML.slice(0, 1200),
        layers: [...el.querySelectorAll('.comparacao-camada')].map((x) => ({
          state: x.dataset.estado,
          html: x.innerHTML.slice(0, 150),
        })),
      })),
    );
    throw e;
  }
  const slider = live.getByRole('slider');
  await slider.focus();
  await page.keyboard.press('End');
  assert.equal(await live.getAttribute('data-comparacao-posicao'), '100');
  await page.waitForTimeout(PRAZO_CONFIRMAR_PAUSA_MANUAL_MS);
  assert.equal(await live.getAttribute('data-comparacao-posicao'), '100', 'manual pausa automático');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await live.getAttribute('data-comparacao-posicao'), '99');
  await page.keyboard.press('Home');
  assert.equal(await live.getAttribute('data-comparacao-posicao'), '0');
  assert.equal(await live.locator('[data-anotacao=fora]').count(), 0);
  assert.equal(await live.locator('[data-anotacao=dentro]').count(), 1);
  // Arraste não pode avançar o slide.
  const rect = await slider.boundingBox();
  await page.mouse.move(rect.x + rect.width * 0.2, rect.y + rect.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width * 0.7, rect.y + rect.height * 0.5);
  await page.mouse.up();
  assert.ok(Math.abs(Number(await live.getAttribute('data-comparacao-posicao')) - 70) < 2);
  const handle = live.locator('.comparacao-alca');
  await handle.waitFor({ state: 'visible' });
  const grip = await handle.boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width * 0.4, rect.y + rect.height * 0.5);
  await page.mouse.up();
  assert.ok(
    Math.abs(Number(await live.getAttribute('data-comparacao-posicao')) - 40) < 2,
    'alça permite arrastar a divisão',
  );
  const sizes = await live
    .locator('.comparacao-acoes button')
    .evaluateAll((nodes) =>
      nodes.map((el) => ({ w: el.offsetWidth, h: el.offsetHeight, label: el.getAttribute('aria-label') })),
    );
  assert.ok(
    sizes.every((s) => s.w <= 32 && s.h <= 32 && s.label),
    'ações compactas com nomes acessíveis',
  );
  if (process.env.FOTOS) {
    await mkdir(process.env.FOTOS, { recursive: true });
    await live.screenshot({ path: join(process.env.FOTOS, 'controles-revelacao.png') });
  }
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  assert.equal(await live.getAttribute('data-comparacao-posicao'), '100');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  const first = await live.locator('..').getAttribute('data-block');
  assert.equal(first, 'comparacao');
  // Fora do controle as setas continuam navegando.
  await slider.evaluate((el) => el.blur());
  await page.keyboard.press('ArrowRight');
  const second = dialog.locator('.present-flow-live .comparacao').first();
  await second.waitFor();
  await aguardarAssentar(page, { alvo: '#presentation-dialog .present-flow-live' });
  assert.equal(await second.getAttribute('data-comparacao-direcao'), 'horizontal');
  const horizontal = second.getByRole('slider');
  await horizontal.focus();
  await page.keyboard.press('ArrowDown');
  assert.equal(await second.getAttribute('data-comparacao-posicao'), '51');
  await page.keyboard.press('ArrowUp');
  assert.equal(await second.getAttribute('data-comparacao-posicao'), '50');
  await horizontal.evaluate((el) => el.blur());
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => {
    const el = document.querySelector('#presentation-dialog .present-flow-live .comparacao');
    return el && Number(el.getAttribute('data-comparacao-posicao')) < 95;
  });
  await page.keyboard.press('Escape');
  assert.equal(
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return editor.paraNDJSON();
    }),
    original,
    'interação não persiste posição/timer',
  );

  assert.deepEqual(errors, []);
});

grupo.caso(
  'comparação no player com movimento reduzido: sem automático, teclado e toque',
  async ({ montar, erros }) => {
    const { page } = await montar(PLAYER, {
      titulo: 'Comparação interativa',
      imagens: doPlayerImagens,
      viewport: { width: 1440, height: 1000 },
      movimento: 'reduce',
      toque: true,
      tempo: 30_000,
    });
    const reduced = page;
    await reduced.locator('.mesa-thumb-button').nth(2).waitFor({ state: 'attached' });
    await reduced.locator('#present-trigger').click();
    const reducedLive = reduced.locator('#presentation-dialog .present-flow-live .comparacao').first();
    await reducedLive.waitFor();
    await reduced.waitForTimeout(PRAZO_CONFIRMAR_SEM_AUTOMATICO_REDUZIDO_MS);
    assert.equal(await reducedLive.getAttribute('data-comparacao-posicao'), '100');
    await reducedLive.getByRole('slider').focus();
    await reduced.keyboard.press('ArrowLeft');
    assert.equal(await reducedLive.getAttribute('data-comparacao-posicao'), '99');
    const touch = await reducedLive.getByRole('slider').boundingBox();
    const cdp = await reduced.context().newCDPSession(reduced);
    const y = touch.y + touch.height * 0.5;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: touch.x + touch.width * 0.2, y }],
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: touch.x + touch.width * 0.75, y }],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.ok(Math.abs(Number(await reducedLive.getAttribute('data-comparacao-posicao')) - 75) < 2);
    assert.equal(await reducedLive.getAttribute('data-comparacao-direcao'), 'vertical');

    await cdp.detach();
    assert.deepEqual(erros, []);
  },
);

let scriptDeErros = false;
grupo.caso(
  'comparação: renderiza enquadramento, rótulos e estados no palco e na miniatura',
  async ({ montar, erros }) => {
    // As duas metades de uma foto viram as imagens inicial e revelada.
    const preparo = await montar(['player1'], { tempo: 30_000 });
    const geradas = await preparo.page.evaluate(async () => {
      const saida = {};
      const image = new Image();
      image.src = '/examples/tour-nuwell/imagens/jupiter.jpg';
      await image.decode();
      for (const [index, lado] of ['inicial', 'revelada'].entries()) {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight / 2;
        canvas
          .getContext('2d')
          .drawImage(image, 0, index * canvas.height, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
        saida[`${lado}.png`] = canvas.toDataURL('image/png').split(',')[1];
      }
      return saida;
    });

    const imagens = Object.fromEntries(
      Object.entries(geradas).map(([nome, b64]) => [nome, Buffer.from(b64, 'base64')]),
    );
    const { page } = await montar(['render', 'celulas', 'horizontal', 'estados'], {
      titulo: 'Comparação — renderizador',
      imagens,
      viewport: { width: 1440, height: 1000 },
      tempo: 30_000,
      antesDeAbrir: async (page) => {
        if (scriptDeErros) return;
        scriptDeErros = true;
        await page.addInitScript(() => {
          window.__renderErrors = [];
          window.addEventListener('error', (e) => {
            if (e.message) window.__renderErrors.push(e.message);
          });
        });
      },
    });
    await abrirMesa(page);
    const photos = process.env.COMPARACAO_FOTOS;
    await page.locator('.mesa-thumb-button').nth(3).waitFor({ state: 'attached' });
    await page.addStyleTag({ content: '.estrutura-flutuante{display:none!important}' });
    const current = page.locator('.main-preview .deck-slide').first();
    if (photos) await mkdir(photos, { recursive: true });
    await current.locator('.comparacao-camada[data-estado=pronta]').nth(1).waitFor();
    await aguardarAssentar(page, { alvo: '.main-preview' });
    if (photos) await current.screenshot({ path: join(photos, 'depois-inteiro.png') });
    const names = () =>
      current.locator('[data-anotacao]').evaluateAll((nodes) => nodes.map((n) => n.dataset.anotacao).sort());
    assert.deepEqual(await names(), ['borda-revelada', 'branquias', 'escamas']);
    const metrics = async () =>
      current
        .locator('.comparacao')
        .first()
        .evaluate((root) => {
          const imgs = [...root.querySelectorAll('img')].map((img) => ({
            left: parseFloat(img.style.left),
            top: parseFloat(img.style.top),
            width: parseFloat(img.style.width),
            height: parseFloat(img.style.height),
            naturalRatio: img.naturalWidth / img.naturalHeight,
          }));
          const notes = [...root.querySelectorAll('[data-anotacao]')].map((n) => ({
            id: n.dataset.anotacao,
            x: n.offsetLeft,
            y: n.offsetTop,
            w: n.offsetWidth,
            h: n.offsetHeight,
            font: parseFloat(getComputedStyle(n).fontSize),
          }));
          const dot = root.querySelector('circle');
          return {
            raio: dot ? parseFloat(getComputedStyle(dot).r) : null,
            traco: parseFloat(getComputedStyle(root.querySelector('svg')).strokeWidth),
            w: root.clientWidth,
            h: root.clientHeight,
            imgs,
            notes,
            clip: root.querySelector('[data-camada=inicial]').style.clipPath,
            font: parseFloat(getComputedStyle(root).fontSize),
          };
        });
    const initial = await metrics();
    assert.deepEqual(initial.imgs[0], initial.imgs[1]);
    assert.ok(Math.abs(initial.imgs[0].width / initial.imgs[0].height - initial.imgs[0].naturalRatio) < 0.001);
    const patch = async (patch) =>
      page.evaluate(async (patch) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const block = editor.slide.blocks.find((b) => b.type === 'comparacao');
        const data = JSON.parse(JSON.stringify(block.data));
        Object.assign(data, patch);
        const result = editor.updateBlockContent(editor.slide.id, block.id, data);
        if (!result.ok) throw Error(result.erro);
      }, patch);
    for (const value of [0, 100, 50]) {
      await patch({ revelacao: { direcao: 'vertical', posicaoInicial: value, modo: 'automatico', duracao: 1 } });
      await aguardarCondicao(
        page,
        (posicao) => Number(document.querySelector('.main-preview .comparacao')?.dataset.comparacaoPosicao) === posicao,
        value,
        { mensagem: `a revelação não chegou à posição ${value}` },
      );
      for (const img of (await metrics()).imgs)
        assert.deepEqual(img, initial.imgs[0], 'mover divisão não redimensiona imagens');
      if (value === 0) assert.deepEqual(await names(), ['borda-revelada', 'branquias']);
      if (value === 100) assert.deepEqual(await names(), ['borda-inicial', 'escamas']);
      if (photos) await current.screenshot({ path: join(photos, `vertical-${value}.png`) });
    }
    const snapshot = await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      return JSON.stringify(editor.slide.blocks[0].data);
    });
    await page.waitForTimeout(PAUSA_PROVA_SEM_ANIMACAO_AUTOMATICA_MS);
    assert.equal(
      await current.locator('.comparacao').getAttribute('data-comparacao-posicao'),
      '50',
      'modo automático ainda não executa animação na fase03',
    );
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
      contentScale.set(1.4);
      editor.slides[0].contentScale = 1.3;
    });
    await aguardarAssentar(page, { alvo: '.main-preview' });
    const scaled = await metrics();
    assert.deepEqual(scaled.imgs, initial.imgs);
    assert.ok(Math.abs(scaled.font / initial.font - 1.82) < 0.03);
    assert.ok(Math.abs(scaled.raio / initial.raio - 1.82) < 0.03);
    assert.ok(Math.abs(scaled.traco / initial.traco - 1.82) < 0.03);
    assert.ok(
      scaled.notes.every((n) => Math.abs(n.font - scaled.font) < 0.1),
      'anotações mantêm a escala secundária do comparador',
    );
    assert.equal(
      await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return JSON.stringify(editor.slide.blocks[0].data);
      }),
      snapshot,
      'encaixe visual não altera dados persistentes',
    );
    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
      contentScale.reset();
      editor.slides[0].contentScale = 1;
    });
    const patched = data().inicial;
    patched.transformacao = { encaixe: 'cobrir', ampliacao: 1.2, deslocamento: { x: 0.1, y: 0 } };
    await patch({ inicial: patched });
    await aguardarAssentar(page, { alvo: '.main-preview' });
    const transformed = await current.locator('.comparacao').evaluate((root) => {
      const img = root.querySelector('[data-camada=inicial] img').getBoundingClientRect();
      const point = root.querySelector('[data-ponto-anotacao=escamas]').getBoundingClientRect();
      return {
        dx: Math.abs(point.x + point.width / 2 - (img.x + img.width * 0.2)),
        dy: Math.abs(point.y + point.height / 2 - (img.y + img.height * 0.5)),
        background: getComputedStyle(root.querySelector('.comparacao-camada[data-camada=inicial]')).backgroundColor,
      };
    });
    assert.ok(transformed.dx < 1.5 && transformed.dy < 1.5);
    assert.notEqual(transformed.background, 'rgba(0, 0, 0, 0)');
    await patch({ inicial: data().inicial });
    await page.evaluate(async () => {
      const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
      contentScale.alturaAcompanha = true;
    });
    await current.locator('[data-comparison-grow]').waitFor();
    await page.waitForFunction(() => (document.querySelector('.main-preview .comparacao')?.clientHeight ?? 0) > 0);
    assert.ok((await metrics()).h > 0);
    await page.evaluate(async () => {
      const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
      contentScale.alturaAcompanha = false;
    });
    await page.waitForFunction(() => !document.querySelector('.main-preview .deck-slide [data-comparison-grow]'));
    await current.locator('[data-block=c]').evaluate((el) => (el.style.display = 'none'));
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.main-preview .comparacao img')].every(
        (img) => getComputedStyle(img).visibility === 'hidden',
      ),
    );
    assert.equal(
      await current
        .locator('.comparacao img')
        .evaluateAll((imgs) => imgs.every((img) => getComputedStyle(img).visibility === 'hidden')),
      true,
    );
    await current.locator('[data-block=c]').evaluate((el) => el.style.removeProperty('display'));
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.main-preview .comparacao img')].every(
        (img) => getComputedStyle(img).visibility !== 'hidden',
      ),
    );
    // Zoom de CSS: o que importa é o resultado visual. A imagem mantém a mesma proporção e posição
    // relativas ao bloco (os valores internos de `style` dependem de como o Chrome aplica `zoom`).
    const razao = () =>
      current.locator('.comparacao').evaluate((root) => {
        const caixa = root.getBoundingClientRect();
        const imagem = root.querySelector('img').getBoundingClientRect();
        return {
          largura: imagem.width / caixa.width,
          altura: imagem.height / caixa.height,
          esquerda: (imagem.left - caixa.left) / caixa.width,
          topo: (imagem.top - caixa.top) / caixa.height,
        };
      });
    const razaoInicial = await razao();
    await current.evaluate((el) => (el.style.zoom = '0.75'));
    await aguardarAssentar(page, { alvo: '.main-preview .deck-slide' });
    const razaoComZoom = await razao();
    for (const chave of Object.keys(razaoInicial))
      assert.ok(
        Math.abs(razaoComZoom[chave] - razaoInicial[chave]) < 0.01,
        `${chave}: ${razaoComZoom[chave].toFixed(3)} deveria continuar ${razaoInicial[chave].toFixed(3)} com zoom 0.75`,
      );
    const aligned = await current.locator('.comparacao').evaluate((root) => {
      const img = root.querySelector('[data-camada=inicial] img').getBoundingClientRect();
      const point = root.querySelector('[data-ponto-anotacao=escamas]').getBoundingClientRect();
      return (
        Math.abs(point.x + point.width / 2 - (img.x + img.width * 0.2)) < 1.5 &&
        Math.abs(point.y + point.height / 2 - (img.y + img.height * 0.5)) < 1.5
      );
    });
    assert.equal(aligned, true);
    await current.evaluate((el) => el.style.removeProperty('zoom'));
    await page.locator('.mesa-thumb-button').nth(1).dispatchEvent('click');
    await current.locator('.comparacao-camada[data-estado=pronta]').nth(5).waitFor();
    await aguardarAssentar(page, { alvo: '.main-preview' });
    const cells = await current.locator('.comparacao').evaluateAll((nodes) =>
      nodes.map((n) => ({
        w: n.clientWidth,
        h: n.clientHeight,
        font: parseFloat(getComputedStyle(n).fontSize),
        overflow: n.scrollWidth > n.clientWidth || n.scrollHeight > n.clientHeight,
        notes: [...n.querySelectorAll('[data-anotacao]')].map((x) => ({
          x: x.offsetLeft,
          y: x.offsetTop,
          w: x.offsetWidth,
          h: x.offsetHeight,
        })),
      })),
    );
    for (const c of cells) {
      assert.ok(c.w > 0 && c.h > 0);
      assert.equal(c.overflow, false);
      for (const n of c.notes) {
        assert.ok(n.x >= 0 && n.y >= 0);
        assert.ok(n.x + n.w <= c.w + 1 && n.y + n.h <= c.h + 1);
      }
    }
    for (const cell of cells)
      for (let i = 0; i < cell.notes.length; i++)
        for (let j = i + 1; j < cell.notes.length; j++) {
          const a = cell.notes[i],
            b = cell.notes[j];
          assert.ok(
            a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
            'rótulos não se cobrem nas composições de teste',
          );
        }
    assert.ok(cells.every((c) => Math.abs(c.font - cells[0].font) < 0.1));
    if (photos) await current.screenshot({ path: join(photos, 'depois-celulas.png') });
    await page.locator('.mesa-thumb-button').nth(2).dispatchEvent('click');
    await current.locator('.comparacao-camada[data-estado=pronta]').nth(1).waitFor();
    assert.deepEqual(await names(), ['baixo', 'topo']);
    if (photos) await current.screenshot({ path: join(photos, 'depois-horizontal.png') });
    if (photos) {
      for (const value of [100, 50, 0]) {
        await patch({ revelacao: { direcao: 'horizontal', posicaoInicial: value, modo: 'manual', duracao: 5 } });
        await aguardarAssentar(page, { alvo: '.main-preview' });
        await current.screenshot({ path: join(photos, `horizontal-${value}.png`) });
      }
    }
    await page.locator('.mesa-thumb-button').nth(3).dispatchEvent('click');
    await current
      .locator('[data-block=erro] .comparacao-camada[data-camada=inicial][data-estado=indisponivel]')
      .waitFor();
    assert.equal(
      await current.locator('[data-block=erro] .comparacao-camada[data-camada=revelada]').getAttribute('data-estado'),
      'pronta',
    );
    await current.getByText('Comparação sem imagens.').waitFor();
    assert.equal(
      await current
        .locator('[data-block=ausente] [data-camada=revelada].comparacao-camada')
        .getAttribute('data-estado'),
      'ausente',
    );
    if (photos) await current.screenshot({ path: join(photos, 'depois-estados.png') });
    await page.locator('.mesa-thumb-button').nth(0).dispatchEvent('click');
    const thumb = page.locator('.filmstrip .comparacao').first();
    await thumb.waitFor({ state: 'attached' });
    assert.equal(await thumb.locator('input,button,[role=slider]').count(), 0);
    assert.equal(await thumb.getAttribute('data-comparacao-posicao'), '50');
    await thumb.locator('circle').first().waitFor({ state: 'attached' });
    const markerScale = await thumb.evaluate(
      (el) => parseFloat(getComputedStyle(el.querySelector('circle')).r) / parseFloat(getComputedStyle(el).fontSize),
    );
    assert.ok(Math.abs(markerScale - 0.13) < 0.01);
    await page.setViewportSize({ width: 390, height: 844 });
    await aguardarAssentar(page, { alvo: '.main-preview' });
    assert.ok((await metrics()).w > 0);
    await page.mouse.move(0, 0);
    await aguardarAssentar(page, { alvo: '.main-preview' });
    if (photos) await current.screenshot({ path: join(photos, 'depois-mobile.png') });

    assert.deepEqual(
      (await page.evaluate(() => window.__renderErrors)).filter(
        (mensagem) => !/ResizeObserver loop/.test(String(mensagem)),
      ),
      [],
    );
    // `ResizeObserver loop ...` é um aviso benigno do Chrome quando o teste muda o `zoom` à força.
    assert.deepEqual(
      erros.filter((m) => !/ResizeObserver loop/.test(m)),
      [],
    );
  },
);
