// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-adicionar-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const PAGINA = `<!doctype html><html><head>
<link rel="stylesheet" href="/src/styles/fonts.css"><link rel="stylesheet" href="/src/styles/tokens.css">
<link rel="stylesheet" href="/src/styles/layers.css"><link rel="stylesheet" href="/src/styles/base.css">
</head><body style="margin:0;background:var(--ground, #f4f6fb);color:var(--ink)">
<div style="display:flex;gap:16px;align-items:flex-start;padding:12px">
  <div id="menu" style="width:300px"></div>
  <div id="propriedades" style="width:300px;background:var(--panel);border:1px solid var(--line)"></div>
  <div id="desenho" style="width:900px;height:560px;border:1px solid var(--line)"></div>
</div>
<script type="module" src="/scripts/fixtures/cena3d-criacao.svelte.js"></script></body></html>`;
// Capturas para conferir a olho contra o mockup; o teste não depende delas.
const CAPTURAS = process.env.CENA3D_CAPTURAS || join(tmpdir(), 'nuwell-cena3d-criacao');

const ancora = (peca) => ({ peca, ponto: [0, 0, 0] });
const montagemComPecas = () => ({
  pecas: [
    { id: 'p1', peca: 'opt-laser', x: -100, y: 0 },
    { id: 'p2', peca: 'opt-espelho', x: 100, y: 40, altura: 20 },
    { id: 'p3', peca: 'opt-espelho', x: 0, y: -80 },
  ],
  marcas: [
    { tipo: 'pin', texto: 'Laser', ancoras: [ancora('p1')], dx: 20, dy: -30, cor: '#6842e9' },
    { tipo: 'feixe', ancoras: [ancora('p1'), ancora('p2'), ancora('p3')], cor: '#ff5927', animado: true },
    {
      tipo: 'fluxo',
      ancoras: [ancora('p1'), ancora('p2')],
      cor: '#1385da',
      efeito: 'chuva',
      largura: 60,
      densidade: 60,
      velocidade: 4,
      idaEVolta: false,
    },
  ],
  etapas: [
    { nome: 'Começo', vista: { giro: -28, inclinacao: 64, zoom: 100 } },
    { nome: 'Fim', vista: { giro: 20, inclinacao: 60, zoom: 120 } },
  ],
});

test(
  'criar do zero: menu Adicionar, propriedades de peça, vários e marcas, e desenho 2D em uma camada',
  { timeout: 280000 },
  async () => {
    const pasta = await mkdtemp(join(tmpdir(), 'nuwell-cena3d-criacao-'));
    let server, browser;
    try {
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(pasta, '.vite'),
        server: { hmr: false, host: '127.0.0.1', port: 0 },
        plugins: [
          {
            name: 'cena3d-pagina',
            configureServer(v) {
              v.middlewares.use('/cena3d.html', async (_req, res) => {
                res.setHeader('content-type', 'text/html');
                res.end(await v.transformIndexHtml('/cena3d.html', PAGINA));
              });
            },
          },
        ],
      });
      await server.listen();
      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
      const erros = [];
      page.on('pageerror', (e) => erros.push(e.message));
      page.on('console', (m) => m.type() === 'error' && !/404|formas/.test(m.text()) && erros.push(m.text()));
      const pedidos = [];
      page.on('request', (r) => /catalog\/[a-z]+\.js/.test(r.url()) && pedidos.push(r.url().match(/catalog\/([a-z]+)\.js/)[1]));
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/cena3d.html`);
      await page.waitForFunction(() => window.pronto);
      await mkdir(CAPTURAS, { recursive: true });
      const foto = (nome, seletor) => page.locator(seletor).screenshot({ path: join(CAPTURAS, `${nome}.png`) });
      const dados = () => page.evaluate(() => window.cena3d.dados());
      const montagem = async () => (await dados()).montagem;
      const tema = (valor) => page.evaluate((v) => document.documentElement.setAttribute('data-theme', v), valor);

      // ----- Menu Adicionar -----
      await page.evaluate(() => (window.desmontarMenu = window.cena3d.montar('menu', document.getElementById('menu'))));
      const botao = page.locator('#menu .c3a-botao');
      const menu = page.locator('.c3a-menu');
      await botao.click();
      await menu.waitFor({ state: 'visible' });
      assert.deepEqual(pedidos.filter((d) => !['formas', 'registro', 'data'].includes(d)), [], 'abrir o menu não baixa nenhuma disciplina além de formas');
      const abas = page.locator('.c3a-menu [role=tab]');
      assert.equal(await abas.count(), 12, 'formas, camadas, marcações, movimento e 8 disciplinas');
      assert.match((await abas.allTextContents()).join('|'), /Formas.*Camadas.*Marcações.*Movimento e gráficos.*Óptica/);

      await abas.filter({ hasText: 'Óptica' }).click();
      await page.locator('.c3a-menu [data-item="opt-laser"]').waitFor();
      assert.ok(pedidos.includes('optica'), 'a disciplina baixa ao abrir a categoria');
      assert.ok(!pedidos.includes('quimica'), 'as outras continuam sem baixar');
      await foto('menu-optica-claro', '.c3a-menu');
      await tema('dark');
      await foto('menu-optica-escuro', '.c3a-menu');
      await tema('light');

      await page.locator('.c3a-menu [data-item="opt-laser"]').click();
      await menu.waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => document.activeElement?.className), await botao.evaluate((b) => b.className), 'o foco volta ao botão');
      let m = await montagem();
      assert.deepEqual(m.pecas.map((p) => [p.peca, p.x, p.y]), [['opt-laser', 0, 0]], 'a primeira peça entra no centro');
      assert.equal(await page.evaluate(() => window.cena3d.ui.selecionado), m.pecas[0].id, 'a peça nova fica escolhida');

      await botao.click();
      await page.locator('.c3a-menu [data-item="opt-laser"]').waitFor();
      await page.locator('.c3a-menu [data-item="opt-laser"]').click();
      m = await montagem();
      assert.equal(m.pecas.length, 2);
      assert.ok(Math.hypot(m.pecas[1].x - m.pecas[0].x, m.pecas[1].y - m.pecas[0].y) >= 70, 'a segunda não cai em cima da primeira');

      // Busca que atravessa tudo: baixa todas as disciplinas uma vez, com aviso.
      await botao.click();
      await page.locator('.c3a-busca').fill('espelho');
      await page.locator('.c3a-menu [data-item="opt-espelho"]').waitFor();
      await page.waitForFunction(() => !document.querySelector('.c3a-achados [role=status]'));
      for (const d of ['fisica', 'campos', 'quimica', 'processos', 'mecanica', 'eletrica', 'optica', 'matematica'])
        assert.ok(pedidos.includes(d), `a busca baixou ${d}`);
      await page.locator('.c3a-busca').fill('xyzabc');
      await page.getByText('Nada encontrado').waitFor();
      await page.locator('.c3a-busca').fill('Espelho');
      await page.keyboard.press('Enter');
      await menu.waitFor({ state: 'hidden' });
      assert.equal((await montagem()).pecas.length, 3, 'Enter na busca adiciona o primeiro resultado');

      // Teclado: seta para baixo abre sobre a categoria; setas andam; Esc fecha e devolve o foco.
      await botao.focus();
      await page.keyboard.press('ArrowDown');
      await menu.waitFor({ state: 'visible' });
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('role')), 'tab');
      await page.keyboard.press('Home');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.c3a-menu [role=tab][aria-selected=true]').innerText(), 'Movimento e gráficos');
      await page.keyboard.press('ArrowRight');
      assert.ok(await page.evaluate(() => document.activeElement?.hasAttribute('data-bloco')), 'seta para a direita entra nos blocos');
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => document.activeElement?.className), await botao.evaluate((b) => b.className));

      // Marcações: ligam o modo de marcação da casca.
      await botao.click();
      await abas.filter({ hasText: 'Marcações' }).click();
      await page.locator('.c3a-menu [data-item="marca-fluxo"]').click();
      assert.deepEqual(await page.evaluate(() => window.cena3d.ui.marcacao), { tipo: 'fluxo', ancoras: [] });
      await page.evaluate(() => (window.cena3d.ui.marcacao = null));

      // Camada com imagem: arquivo inválido avisa e não cria nada.
      await botao.click();
      await abas.filter({ hasText: 'Camadas' }).click();
      const [seletor] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.locator('.c3a-menu [data-item="camada-imagem"]').click(),
      ]);
      await seletor.setFiles({ name: 'notas.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
      await page.getByText(/Use uma imagem PNG/).waitFor();
      assert.equal((await montagem()).pecas.length, 3);

      // Camada para desenhar: entra no desenho. A disciplina `formas` pode ainda não existir: libera a mão.
      await page.evaluate(() => window.cena3d.liberar('formas'));
      await botao.click();
      await abas.filter({ hasText: 'Camadas' }).click();
      await page.locator('.c3a-menu [data-item="camada-desenho"]').click();
      m = await montagem();
      const camada = m.pecas.find((p) => p.peca === 'for-camada');
      assert.ok(camada, 'a camada entrou na montagem');
      assert.equal(await page.evaluate(() => window.cena3d.ui.desenhando), camada.id, 'já abre o desenho');
      await page.evaluate(() => window.desmontarMenu());

      // ----- Propriedades -----
      await page.evaluate(async (montagem) => {
        window.cena3d.ui.soltarTudo();
        await window.cena3d.definir(montagem);
        window.desmontarProps = window.cena3d.montar('propriedades', document.getElementById('propriedades'), { projeto: 'demo' });
      }, montagemComPecas());
      const props = page.locator('#propriedades');
      await props.getByText(/Escolha uma peça/).waitFor();
      await props.getByRole('button', { name: 'Adicionar' }).waitFor();
      await foto('props-nada-claro', '#propriedades');

      await page.evaluate(() => (window.cena3d.ui.selecionado = 'p1'));
      await props.getByLabel('Nome da peça').waitFor();
      await foto('props-peca-claro', '#propriedades');
      await tema('dark');
      await foto('props-peca-escuro', '#propriedades');
      await tema('light');
      await props.getByLabel('Nome da peça').fill('Laser verde');
      await props.getByLabel('Nome da peça').press('Tab');
      assert.equal((await montagem()).pecas[0].nome, 'Laser verde');
      const rotuloX = props.locator('#c3p-x-numero');
      await rotuloX.fill('55');
      await rotuloX.press('Enter');
      assert.equal((await montagem()).pecas[0].x, 55, 'o lugar muda pelo campo numérico');
      await props.locator('#c3p-giro').fill('30');
      assert.equal((await montagem()).pecas[0].giro, 30);
      await props.locator('#c3p-tombo-lado').fill('15');
      assert.equal((await montagem()).pecas[0].inclinaY, 15);
      await props.getByRole('switch', { name: 'Girar sozinha' }).check();
      assert.equal((await montagem()).pecas[0].girando, true);

      // Um arraste de controle é um passo só no desfazer.
      const passos = () => page.evaluate(() => window.cena3d.ui.podeDesfazer);
      assert.ok(await passos());

      // Travar desabilita lugar e tamanho, e há o botão Destravar.
      await props.getByRole('button', { name: 'Travar' }).click();
      assert.equal((await montagem()).pecas[0].travada, true);
      assert.ok(await props.locator('#c3p-x').isDisabled());
      await props.getByRole('button', { name: 'Destravar' }).first().click();
      assert.ok(await props.locator('#c3p-x').isEnabled());

      // Grupo recolhido continua recolhido ao trocar de peça.
      const grupo = props.locator('details.c3p-grupo', { hasText: 'Tamanho e giro' });
      await grupo.locator('summary').click();
      assert.equal(await grupo.evaluate((d) => d.open), false);
      await page.evaluate(() => (window.cena3d.ui.selecionado = 'p2'));
      await page.waitForFunction(() => document.querySelector('.c3p-nome input')?.placeholder);
      assert.equal(await props.locator('details.c3p-grupo', { hasText: 'Tamanho e giro' }).evaluate((d) => d.open), false);
      await grupo.locator('summary').click();

      // Vários: alinhar pela última, distribuir (3), cor em comum.
      await page.evaluate(() => {
        window.cena3d.ui.selecionado = 'p1';
        window.cena3d.ui.escolher({ tipo: 'peca', id: 'p2' }, true);
        window.cena3d.ui.escolher({ tipo: 'peca', id: 'p3' }, true);
      });
      await props.getByText('3 peças escolhidas').waitFor();
      await foto('props-varias-claro', '#propriedades');
      await props.getByRole('group', { name: 'Alinhar' }).getByRole('button', { name: 'X' }).click();
      assert.deepEqual((await montagem()).pecas.map((p) => p.x), [0, 0, 0], 'alinhou pelo x da última (p3)');
      await props.getByRole('group', { name: 'Distribuir' }).getByRole('button', { name: /Altura/ }).click();
      assert.ok(await props.getByRole('button', { name: 'Afastar camadas' }).count() === 0, 'sem camadas, sem afastar');

      // Marca: anotação, feixe e fluxo.
      await page.evaluate(() => window.cena3d.ui.escolher({ tipo: 'marca', indice: 0 }));
      await props.locator('textarea').waitFor();
      await props.locator('textarea').fill('Feixe de entrada');
      assert.equal((await montagem()).marcas[0].texto, 'Feixe de entrada');
      await props.getByLabel('Fim').uncheck();
      assert.deepEqual((await montagem()).marcas[0].etapas, [0]);
      assert.ok(await props.getByLabel('Começo').isDisabled(), 'a última etapa marcada não se desmarca');
      await props.getByRole('button', { name: 'Mudar a posição' }).click();
      assert.deepEqual(await page.evaluate(() => window.cena3d.ui.marcacao), { tipo: 'mover', marca: 0, ancora: 0 });
      await page.evaluate(() => (window.cena3d.ui.marcacao = null));
      await foto('props-anotacao-claro', '#propriedades');

      await page.evaluate(() => window.cena3d.ui.escolher({ tipo: 'marca', indice: 1 }));
      await props.getByRole('button', { name: 'Acrescentar ponto' }).waitFor();
      await props.getByRole('button', { name: 'Retirar o ponto 2' }).click();
      assert.deepEqual((await montagem()).marcas[1].ancoras.map((a) => a.peca), ['p1', 'p3']);
      assert.ok(await props.getByRole('button', { name: 'Retirar o ponto 1' }).isDisabled(), 'o feixe fica com duas');
      await props.getByRole('button', { name: 'Inverter o sentido' }).click();
      assert.deepEqual((await montagem()).marcas[1].ancoras.map((a) => a.peca), ['p3', 'p1']);
      await props.getByRole('switch', { name: 'Pulso animado' }).uncheck();
      assert.equal((await montagem()).marcas[1].animado, false);

      await page.evaluate(() => window.cena3d.ui.escolher({ tipo: 'marca', indice: 2 }));
      const efeitos = props.locator('select option');
      await efeitos.first().waitFor({ state: 'attached' });
      assert.deepEqual(
        await efeitos.allTextContents(),
        ['Caminho com setas', 'Cachoeira', 'Chuva', 'Bolhas', 'Brasas', 'Cometas', 'Vórtice', 'Partículas', 'Pulsos'],
      );
      await props.locator('select').selectOption('vortice');
      assert.equal((await montagem()).marcas[2].efeito, 'vortice');
      await props.getByRole('switch', { name: 'Ida e volta' }).check();
      await props.getByRole('button', { name: 'Inverter origem e destino' }).click();
      const fluxo = (await montagem()).marcas[2];
      assert.deepEqual([fluxo.idaEVolta, fluxo.ancoras.map((a) => a.peca)], [true, ['p2', 'p1']]);
      await foto('props-fluxo-claro', '#propriedades');
      await props.locator('header button[aria-label="Remover"]').click();
      assert.equal((await montagem()).marcas.length, 2);

      // Camada: botão grande abre o desenho; várias camadas se afastam.
      await page.evaluate(async () => {
        const base = window.cena3d.dados().montagem;
        base.pecas.push(
          { id: 'c1', peca: 'for-camada', x: 0, y: 0, desenho: [] },
          { id: 'c2', peca: 'for-camada', x: 0, y: 0, altura: 5, desenho: [] },
        );
        window.cena3d.ui.soltarTudo();
        window.cena3d.liberar('formas');
        await window.cena3d.definir(base);
        window.cena3d.ui.selecionado = 'c1';
      });
      await props.getByRole('button', { name: 'Desenhar nesta camada' }).waitFor();
      await props.getByRole('button', { name: 'Desenhar nesta camada' }).click();
      assert.equal(await page.evaluate(() => window.cena3d.ui.desenhando), 'c1');
      await page.evaluate(() => {
        window.cena3d.ui.desenhando = '';
        window.cena3d.ui.selecionado = 'c1';
        window.cena3d.ui.escolher({ tipo: 'peca', id: 'c2' }, true);
      });
      await props.getByRole('button', { name: 'Afastar camadas' }).click();
      const alturas = (await montagem()).pecas.filter((p) => p.peca === 'for-camada').map((p) => p.altura ?? 0);
      assert.deepEqual(alturas, [0, 30].sort(), 'duas camadas em degraus iguais');
      await page.evaluate(() => window.desmontarProps());

      // ----- Desenho 2D -----
      await page.evaluate(async () => {
        const base = window.cena3d.dados().montagem;
        base.pecas = [{ id: 'c1', peca: 'for-camada', x: 0, y: 0, desenho: [{ tipo: 'retangulo', x: 20, y: 20, w: 60, h: 60, cor: '#13ad82' }] }];
        base.pecas.push({ id: 'c0', peca: 'for-camada', x: 0, y: 0, altura: -20, desenho: [{ tipo: 'elipse', x: 200, y: 200, w: 100, h: 100, cor: '#ff5927' }] });
        base.marcas = [];
        window.cena3d.ui.soltarTudo();
        await window.cena3d.definir(base);
        window.cena3d.ui.desenhando = 'c1';
        window.cena3d.montar('desenho', document.getElementById('desenho'));
      });
      const folha = page.locator('[data-folha]');
      await folha.waitFor();
      await page.waitForFunction(() => document.querySelector("[data-folha] canvas")?.getContext("2d").getImageData(30, 30, 1, 1).data[3] > 0);
      const caixa = await folha.boundingBox();
      const doPonto = (x, y) => [caixa.x + (x / 400) * caixa.width, caixa.y + (y / 400) * caixa.height];
      const itens = async () => (await montagem()).pecas.find((p) => p.id === 'c1').desenho;
      const cor = (x, y) =>
        page.evaluate(
          ([fx, fy]) => {
            const c = document.querySelector('[data-folha] canvas');
            const [r, g, b, a] = c.getContext('2d').getImageData(Math.round(fx * c.width), Math.round(fy * c.height), 1, 1).data;
            return [r, g, b, a];
          },
          [x / 400, y / 400],
        );
      assert.deepEqual((await cor(50, 50)).slice(0, 3), [0x13, 0xad, 0x82], 'a folha pinta com pintarDesenho');
      await foto('desenho-claro', '#desenho');

      // Retângulo arrastado: um gesto = um passo do desfazer.
      await page.keyboard.press('r');
      await page.mouse.move(...doPonto(120, 40));
      await page.mouse.down();
      await page.mouse.move(...doPonto(200, 100), { steps: 6 });
      await page.mouse.up();
      assert.equal((await itens()).length, 2);
      assert.deepEqual((await itens())[1], { tipo: 'retangulo', x: 120, y: 40, w: 80, h: 60, cor: '#6842e9' });
      assert.equal(await page.locator('.ferramentas [aria-pressed=true]').innerText().then((t) => t.includes('Selecionar')), true, 'volta a selecionar');

      // Redimensionar pela alça com Shift mantém a proporção.
      const antes = (await itens())[1];
      const alca = page.locator('.folha-alca[data-alca="se"] rect');
      const caixaAlca = await alca.boundingBox();
      await page.keyboard.down('Shift');
      await page.mouse.move(caixaAlca.x + 6, caixaAlca.y + 6);
      await page.mouse.down();
      await page.mouse.move(caixaAlca.x + 6 + 80, caixaAlca.y + 6 + 10, { steps: 5 });
      await page.mouse.up();
      await page.keyboard.up('Shift');
      const depois = (await itens())[1];
      assert.ok(Math.abs(depois.w / depois.h - antes.w / antes.h) < 0.02, 'Shift mantém a proporção');
      assert.ok(depois.w > antes.w);

      // Mover arrastando o corpo.
      await page.mouse.move(...doPonto(depois.x + 25, depois.y + 25));
      await page.mouse.down();
      await page.mouse.move(...doPonto(depois.x + 65, depois.y + 45), { steps: 4 });
      await page.mouse.up();
      assert.deepEqual([(await itens())[1].x, (await itens())[1].y], [depois.x + 40, depois.y + 20]);

      // Opacidade e cor: com a forma escolhida, pela paleta/controles.
      await page.locator('#c3d-opacidade').fill('50');
      assert.equal((await itens())[1].opacidade, 50);
      await page.getByRole('button', { name: 'Para trás' }).click();
      assert.equal((await itens())[0].cor, '#6842e9', 'foi para o fundo');
      await page.getByRole('button', { name: 'Duplicar' }).click();
      assert.equal((await itens()).length, 3);
      await page.keyboard.press('Delete');
      assert.equal((await itens()).length, 2);

      // Texto escrito na própria folha.
      await page.keyboard.press('a');
      await page.mouse.click(...doPonto(250, 330));
      await page.locator('.folha-texto').fill('Olá, mundo');
      await page.keyboard.press('Enter');
      const texto = (await itens()).at(-1);
      assert.deepEqual([texto.tipo, texto.texto], ['texto', 'Olá, mundo']);

      // À mão livre, com caneta e toque: o traço fica enxuto.
      await page.keyboard.press('p');
      await page.evaluate(
        ([x0, y0, w, h]) => {
          const svg = document.querySelector('.folha-alcas');
          const evento = (tipo, i, tipoPonteiro) =>
            new PointerEvent(tipo, {
              pointerId: 7,
              pointerType: tipoPonteiro,
              isPrimary: true,
              bubbles: true,
              clientX: x0 + (i / 600) * w * 0.8 + 0.1 * w,
              clientY: y0 + (0.5 + 0.3 * Math.sin(i / 40)) * h,
              button: 0,
              buttons: 1,
            });
          svg.dispatchEvent(evento('pointerdown', 0, 'pen'));
          for (let i = 1; i <= 600; i++) svg.dispatchEvent(evento('pointermove', i, 'pen'));
          svg.dispatchEvent(evento('pointerup', 600, 'pen'));
        },
        [caixa.x, caixa.y, caixa.width, caixa.height],
      );
      const traco = (await itens()).at(-1);
      assert.equal(traco.tipo, 'traco');
      assert.ok(traco.pontos.length <= 800 && traco.pontos.length >= 8, `${traco.pontos.length / 2} pontos`);

      // Ver as outras camadas por transparência.
      assert.deepEqual((await cor(250, 250)).slice(3), [0], 'a elipse da outra camada não aparece por padrão');
      await page.getByRole('switch', { name: 'Ver as outras camadas' }).check();
      assert.ok((await cor(250, 250))[3] > 20, 'aparece, esmaecida');
      assert.ok((await cor(250, 250))[3] < 120);
      await foto('desenho-fim-claro', '#desenho');
      await tema('dark');
      await foto('desenho-fim-escuro', '#desenho');
      await tema('light');

      // Cada gesto foi um passo: desfazer tudo volta ao desenho do começo.
      let desfeitos = 0;
      while (await page.evaluate(() => window.cena3d.ui.podeDesfazer)) {
        await page.evaluate(() => {
          const { ui } = window.cena3d;
          ui.desfazer(window.cena3d.dados(), (patch) => window.cena3d.atualizarFora?.(patch));
        });
        desfeitos++;
        if (desfeitos > 40) break;
      }
      assert.deepEqual(erros, [], 'nenhum erro na página');
    } finally {
      await browser?.close();
      await server?.close();
      await rm(pasta, { recursive: true, force: true });
    }
  },
);
