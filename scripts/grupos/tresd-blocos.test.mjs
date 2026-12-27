// Grupo 3D com blocos prontos no deck: layout da cena, controles, galeria e movimento do objeto.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { glbFixture } from '../fixtures/objeto3d.mjs';
import { criarGrupo, assert } from './grupo.mjs';
import { fresco, projetoDe } from './tresd-comum.mjs';

const cena = (i) => ({ i, T: 'cena3d', d: { cena: 'opt-cena-mach-zehnder' } });
const coluna = (...ids) => ({
  base: 'coluna',
  colunas: [1],
  linhas: ids.map(() => 1),
  areas: ids.map((id) => [id]),
  rolagem: true,
});
const rotulo = { id: 'r1', texto: 'Ponta', ponto: { x: 0, y: 0, z: 0.2 }, caixa: { x: 0.7, y: 0.3 } };
const baseNomes = [
  ['Coração humano', 'anatomy', 'Anatomia'],
  ['Cérebro', 'anatomy', 'Anatomia'],
  ['Tubarão', 'animals', 'Animais'],
  ['Golfinho', 'animals', 'Animais'],
  ['Dinossauro', 'animals', 'Animais'],
  ['Cadeira', 'furniture', 'Móveis'],
  ['Carro', 'vehicles', 'Veículos'],
];
// 24 modelos (uma página cheia) para garantir overflow vertical e detectar recorte no topo.
const nomes = Array.from({ length: 24 }, (_, i) => {
  const [nome, categoria, categoriaNome] = baseNomes[i % baseNomes.length];
  return [i < baseNomes.length ? nome : `${nome} ${i + 1}`, categoria, categoriaNome];
});
const modelos = nomes.map(([nome, categoria, categoriaNome], i) => ({
  id: `m${i}`,
  nome,
  categoria,
  categoriaNome,
  resumo: '',
  miniatura: '',
  fonte: `https://grab3d.com/models/m${i}/`,
  autor: 'Grab3D',
  licenca: 'CC0-1.0',
  geradoComIA: false,
  termos: `${nome} ${categoriaNome}`,
  arquivos: [{ variante: 'light', bytes: 500000, url: 'https://grab3d.com/dl/m/x.glb' }],
}));

const grupo = criarGrupo('tresd-blocos', {
  // O slide que o editor cria por padrão: coluna única com rolagem, em que a linha tem a altura do conteúdo.
  soCena: { blocos: [cena('cena3d')], g: coluna('cena3d') },
  // Tem de vir logo depois de `soCena`.
  cenaComTexto: {
    blocos: [
      { i: 'title', T: 'titulo', d: { texto: 'Interferômetro' } },
      { i: 'text', T: 'texto', d: { texto: 'um texto' } },
      cena('cena3d-b'),
    ],
    g: coluna('title', 'text', 'cena3d-b'),
  },
  controles: { blocos: [{ i: 'm', T: 'objeto3d', d: { rotulos: [rotulo] } }] },
  galeria: { blocos: [{ i: 'galeria', T: 'objeto3d', d: {} }] },
  movimento: {
    blocos: [{ i: 'movel', T: 'objeto3d', d: { modelo: { arquivo: 'modelos/triangulo.glb', nome: 'Triângulo' } } }],
  },
});

test(
  'slide de coluna com rolagem: a cena aparece, e clique e duplo clique levam ao estúdio',
  { timeout: 120_000 },
  async () => {
    const page = await grupo.abrir('soCena', { viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(20_000);
    const erros = grupo.erros;
    const bloco = page.locator('#main-preview .d-cena3d');
    const estudio = page.locator('dialog[open] .cena3d-palco');
    const conferirProporcao = async (onde) => {
      await bloco.locator('canvas, img').first().waitFor();
      const { width, height } = await bloco.boundingBox();
      assert.ok(width > 400 && Math.abs(width / height - 16 / 9) < 0.05, `${onde}: ${width}×${height}`);
    };
    const fecharEstudio = async () => {
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await estudio.waitFor({ state: 'detached' });
    };

    await conferirProporcao('só a cena');
    await bloco.click({ position: { x: 60, y: 60 } });
    await page.getByRole('button', { name: 'Configurar bloco' }).click();
    await estudio.waitFor();
    await page.keyboard.press('Escape');
    const janela = page.locator('dialog[open]');
    await janela.getByRole('button', { name: 'Maximizar', exact: true }).click();
    await janela.getByRole('button', { name: 'Restaurar janela' }).click();
    const apresentar = janela.getByRole('button', { name: 'Apresentar', exact: true });
    await apresentar.click();
    await janela.locator('.settings-panel').waitFor({ state: 'hidden' });
    await page.keyboard.press('Escape');
    await janela.locator('.settings-panel').waitFor();
    await janela.getByRole('button', { name: 'Opções do bloco' }).click();
    await janela.getByRole('button', { name: 'No slide', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    const faixa = estudio.locator('.cena3d-faixa');
    const acionar = (name) => faixa.getByRole('button', { name, exact: true }).click();
    await acionar('Mostrar a etapa 2');
    await acionar('Reproduzir');
    await acionar('Pausar');
    const ativa = (n) => faixa.getByRole('button', { name: 'Mostrar a etapa ' + n, pressed: true }).waitFor();
    await ativa(1);
    await acionar('Continuar');
    await ativa(2);
    await acionar('Mostrar a etapa 1');
    await faixa.getByRole('button', { name: 'Reproduzir' }).waitFor();
    await fecharEstudio();
    await bloco.dblclick({ position: { x: 60, y: 60 } });
    await estudio.waitFor();
    await fecharEstudio();

    await page.evaluate(async () => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.selectSlide(editor.active + 1);
    });
    await page.locator('#main-preview [data-block="title"]').waitFor();
    await conferirProporcao('com título e texto');
    assert.deepEqual(erros, []);
  },
);

grupo.caso('objeto3d: cada campo numérico dos controles tem slider', async (g) => {
  const page = await g.abrir('controles');
  page.setDefaultTimeout(30_000);
  await page.evaluate(async () => {
    const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
    estadoEstudio.abrir((await import('/src/lib/state/editor.svelte.ts')).editor.slide.id, 'm');
  });
  const dialog = page.locator('dialog[open]');
  await dialog.waitFor();
  const abrir = async (id) => {
    await dialog.locator('.studio-picker-trigger').click();
    await dialog.locator(`[data-options-open="${id}"]`).click();
    // Sem modelo no rascunho o estúdio abre o catálogo; "Voltar ao modelo" revela os controles numéricos.
    if (id === 'object3dModel') {
      const voltarAoModelo = dialog.getByRole('button', { name: 'Voltar ao modelo', exact: true });
      if (await voltarAoModelo.count()) await voltarAoModelo.click();
    }
  };
  const camposNumericos = () =>
    dialog.locator('.object3d-controls input[type=number], .object3d-controls [role=spinbutton]').count();
  const sliders = () => dialog.locator('.object3d-controls input[type=range]').count();

  for (const [ferramenta, esperado] of [
    ['object3dModel', 7],
    ['object3dCamera', 8],
    ['object3dLight', 1],
    ['object3dAnimation', 2],
  ]) {
    await abrir(ferramenta);
    assert.equal(await sliders(), esperado, `${ferramenta}: sliders`);
    assert.equal(await camposNumericos(), esperado, `${ferramenta}: cada slider com o seu campo numérico`);
  }
  await abrir('object3dLabels');
  await page.evaluate(async () => {
    (await import('/src/lib/block-studio/objeto3d/ui.svelte.ts')).uiObjeto3d.selecionado = 'r1';
  });
  await dialog.locator('.settings-disclosure > summary').filter({ hasText: 'Ponto no modelo' }).click();
  await dialog.locator('input[aria-label="Ponto X"]').first().waitFor();
  assert.equal(await sliders(), 5, 'rótulo: ponto x/y/z e caixa x/y');
  assert.equal(await camposNumericos(), 5);

  // O campo numérico aceita valores além da faixa do slider (a escala, a intensidade e as distâncias não têm teto no arquivo).
  await abrir('object3dModel');
  const escala = dialog.locator('input[aria-label="Escala do modelo"]').last();
  await escala.fill('8');
  await escala.press('Enter');
  const gravada = await page.evaluate(
    async () => (await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data.modelo.escala,
  );
  assert.equal(gravada, 8, 'escala acima do máximo do slider continua válida');
});

grupo.caso('galeria do catálogo: filtros compactos e categorias sob demanda', async ({ abrir }) => {
  const page = await abrir('galeria', { viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(30_000);
  await page.route('**/api/modelos3d/catalogo', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ modelos }) }),
  );
  try {
    // Página nova: um catálogo já guardado em memória por outro caso ignoraria o falso.
    await fresco(page);
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir((await import('/src/lib/state/editor.svelte.ts')).editor.slide.id, 'galeria');
    });
    // A galeria substitui a prévia automaticamente quando o bloco 3D ainda não tem modelo.
    const cartoes = page.locator('dialog[open] .galeria3d-cartao');
    await cartoes.first().waitFor();
    assert.equal(await cartoes.count(), 24);

    // Simula a ordem do build de produção, onde o chunk compartilhado de titulo.css
    // entra no <head> depois do CSS do BlockStudioDialog.
    await page.evaluate(() => {
      for (const el of [...document.querySelectorAll('style[data-vite-dev-id*="titulo.css"], link[href*="titulo"]')]) {
        document.head.appendChild(el);
      }
    });

    // Garante que o topo da galeria (busca e categorias) fica visível e acessível dentro do .preview-canvas.
    const metricas = await page.evaluate(() => {
      const canvas = document.querySelector('dialog[open] .preview-canvas');
      const busca = document.querySelector('dialog[open] .galeria3d-busca input');
      const filtros = document.querySelector('dialog[open] .galeria3d-filtros');
      const cs = canvas ? getComputedStyle(canvas) : null;
      return {
        display: cs?.display,
        alignItems: cs?.alignItems,
        justifyContent: cs?.justifyContent,
        canvasRect: canvas?.getBoundingClientRect().toJSON(),
        buscaRect: busca?.getBoundingClientRect().toJSON(),
        filtrosRect: filtros?.getBoundingClientRect().toJSON(),
        scrollTop: canvas?.scrollTop,
      };
    });
    assert.ok(
      metricas.buscaRect.top >= metricas.canvasRect.top && metricas.buscaRect.bottom <= metricas.canvasRect.bottom,
      `input de busca deveria estar visível dentro de .preview-canvas (canvas=${metricas.canvasRect.top}..${metricas.canvasRect.bottom}, busca=${metricas.buscaRect.top}..${metricas.buscaRect.bottom}, display=${metricas.display}, alignItems=${metricas.alignItems})`,
    );

    const linha = await page.locator('dialog[open] .galeria3d-filtros').boundingBox();
    assert.ok(linha.height < 56, `busca e categorias deveriam caber numa linha (${linha.height}px)`);
    const categorias = page.locator('dialog[open] [role=group][aria-label="Categoria do catálogo"] button');
    assert.equal(await categorias.count(), 0, 'as categorias começam fechadas');

    await page.getByRole('button', { name: /Todas as categorias/ }).click();
    assert.equal(await categorias.count(), 5, 'Todas + 4 categorias');
    await page.keyboard.press('Escape');
    assert.equal(await categorias.count(), 0, 'Esc fecha só a lista');
    await page.locator('dialog[open]').waitFor();

    await page.getByRole('button', { name: /Todas as categorias/ }).click();
    await categorias.filter({ hasText: 'Animais' }).click();
    assert.equal(await categorias.count(), 0, 'escolher fecha a lista');
    assert.ok((await cartoes.count()) > 0 && (await cartoes.count()) < 24, 'só os animais');
    assert.ok(await page.getByRole('button', { name: /^Animais/ }).isVisible(), 'o botão mostra a categoria escolhida');

    await page.getByLabel('Buscar modelos', { exact: true }).fill('golfinho');
    assert.ok((await cartoes.count()) >= 1 && (await cartoes.count()) <= 4);
    await page.getByRole('button', { name: /^Animais/ }).click();
    await page.mouse.click(700, 600); // fora da lista
    assert.equal(await categorias.count(), 0, 'clicar fora fecha a lista');
  } finally {
    await page.unroute('**/api/modelos3d/catalogo');
  }
});

// A pausa final prova a AUSÊNCIA de um carregamento atrasado ou de queda da cena depois da última alteração.
const ESPERA_APOS_ALTERACOES_MS = 500;
grupo.caso('objeto3d: alterar orientação, câmera e luz não recarrega o modelo', async (g) => {
  const page = await g.abrir('movimento');
  page.setDefaultTimeout(30_000);
  const { pasta } = projetoDe(g);
  await mkdir(join(pasta, 'modelos'), { recursive: true });
  await writeFile(join(pasta, 'modelos', 'triangulo.glb'), glbFixture());
  let baixados = 0;
  const contar = (pedido) => {
    if (/\/modelos\/triangulo\.glb/.test(pedido.url())) baixados += 1;
  };
  page.on('request', contar);
  try {
    // O modelo foi escrito depois de o slide abrir: recarrega para o bloco partir do arquivo presente.
    await fresco(page);
    await page.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.abrir((await import('/src/lib/state/editor.svelte.ts')).editor.slide.id, 'movel');
    });
    const vivo = page.locator('dialog[open] .objeto3d[data-live="true"][data-pronto="true"]');
    await vivo.waitFor({ timeout: 60000 });
    const baixadosAntes = baixados;

    // Observa o bloco enquanto as alterações acontecem: a tela de carregamento não pode aparecer e a cena não pode cair.
    await page.evaluate(() => {
      window.__mov = { carregando: 0, cenaCaiu: 0 };
      const bloco = document.querySelector('dialog[open] .objeto3d');
      new MutationObserver(() => {
        if (bloco.querySelector('.object3d-status')) window.__mov.carregando += 1;
        if (bloco.dataset.live !== 'true') window.__mov.cenaCaiu += 1;
      }).observe(bloco, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-live'] });
    });
    await page.evaluate(async () => {
      const { sessaoEstudio } = await import('/src/lib/block-studio/sessao.svelte.ts');
      const dados = () => sessaoEstudio.rascunho.data;
      for (let passo = 1; passo <= 12; passo++) {
        sessaoEstudio.atualizarDados({
          modelo: { ...dados().modelo, orientacao: { x: passo * 5, y: passo * 10, z: 0 } },
        });
        sessaoEstudio.atualizarDados({ camera: { ...dados().camera, azimute: passo * 8 } });
        sessaoEstudio.atualizarDados({ luz: { ...dados().luz, intensidade: 1 + passo / 10 } });
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    });
    await page.waitForTimeout(ESPERA_APOS_ALTERACOES_MS);
    const resultado = await page.evaluate(() => window.__mov);
    assert.equal(resultado.carregando, 0, 'a tela de carregamento apareceu durante as alterações');
    assert.equal(resultado.cenaCaiu, 0, 'a cena foi descartada e refeita durante as alterações');
    assert.equal(baixados, baixadosAntes, 'o modelo foi baixado de novo');
    await vivo.waitFor();
  } finally {
    page.off('request', contar);
  }
});
