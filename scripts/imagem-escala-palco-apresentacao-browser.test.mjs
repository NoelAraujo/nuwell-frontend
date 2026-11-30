// MEMÓRIA: não remover este import. Execute via npm test -- scripts/imagem-escala-palco-apresentacao-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

// A mesma imagem, no mesmo slide e na mesma janela, precisa ocupar a mesma fração
// do slide no palco do editor e na apresentação em tela cheia.
const records = [
  { f: 'nuwell/deck/1', v: 3, t: 'Imagem', sw: 1440, sh: 1000 },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'TESTE', rodape: '' },
    g: {
      base: 'split',
      colunas: [1.1, 0.9],
      linhas: [0.2, 1],
      areas: [
        ['titulo', 'titulo'],
        ['texto', 'foto'],
      ],
    },
  },
  { i: 'titulo', T: 'titulo', d: { semSubtitulo: true, titulo: 'Imagem no palco e na apresentação' } },
  {
    i: 'texto',
    T: 'texto',
    d: { texto: 'Texto ao lado da imagem para medir o encaixe no mesmo arranjo.' },
  },
  {
    i: 'foto',
    T: 'figura',
    d: {
      tipo: 'imagem',
      imagem: '/api/projetos/demo/imagens/sol.jpg',
      alt: 'Sol',
      legenda: '',
      estiloLegenda: 'nenhuma',
    },
  },
];

const svg = (w, h) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#2f6fed"/>
  <circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 3}" fill="#f5b301"/>
</svg>
`;

const medir = (page, raiz) =>
  page.evaluate((raiz) => {
    const slide = document.querySelector(`${raiz} .deck-slide`) ?? document.querySelector(raiz);
    const figura = slide?.querySelector('.d-photo');
    const quadro = figura?.querySelector('.figure-media');
    const img = quadro?.querySelector('img');
    if (!slide || !figura || !quadro || !img) return null;
    const r = (el) => {
      const b = el.getBoundingClientRect();
      return { w: Math.round(b.width * 100) / 100, h: Math.round(b.height * 100) / 100 };
    };
    return {
      slide: r(slide),
      figura: r(figura),
      quadro: r(quadro),
      img: r(img),
      natural: { w: img.naturalWidth, h: img.naturalHeight },
      pronto: img.complete && img.naturalWidth > 0,
      base: { w: img.dataset.mediaBaseWidth, h: img.dataset.mediaBaseHeight },
      estilo: { width: img.style.width, height: img.style.height },
      estiloQuadro: quadro.getAttribute('style'),
    };
  }, raiz);

test('a imagem ocupa a mesma fração do slide no palco e na apresentação', { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'nuwell-imagem-escala-'));
  const anterior = process.env.NUWELL_PROJECT_ROOT;
  process.env.NUWELL_PROJECT_ROOT = root;
  let server;
  let browser;
  try {
    const projeto = join(root, 'projetos', 'demo');
    await mkdir(join(projeto, 'imagens'), { recursive: true });
    await cp(join(process.cwd(), 'examples', 'tour-nuwell', 'imagens', 'sol.jpg'), join(projeto, 'imagens', 'sol.jpg'));
    await writeFile(join(projeto, 'imagens', 'larga.svg'), svg(1280, 360));
    await writeFile(join(projeto, 'imagens', 'alta.svg'), svg(360, 1280));
    await writeFile(join(projeto, 'imagens', 'pequena.svg'), svg(160, 90));
    await writeFile(join(projeto, 'deck.ndjson'), records.map((r) => JSON.stringify(r)).join('\n') + '\n');
    server = await createServer({
      logLevel: 'error',
      cacheDir: join(root, '.vite'),
      server: { hmr: false, port: 0, host: '127.0.0.1' },
    });
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const pagina = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await pagina.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
      waitUntil: 'networkidle',
    });
    await pagina.locator('.main-preview .deck-slide .d-photo img').waitFor();
    await pagina.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });

    const aguardarImagem = async (raiz) => {
      await aguardarCondicao(
        pagina,
        (raiz) => {
          const img = document.querySelector(`${raiz} .d-photo img`);
          return Boolean(img && img.complete && img.naturalWidth && img.style.width);
        },
        raiz,
        { mensagem: `a imagem de ${raiz} não terminou de medir` },
      );
      // O ResizeObserver aplica o zoom no quadro seguinte.
      await pagina.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
    };

    const abrir = async () => {
      await pagina.locator('#present-trigger').click();
      await aguardarCondicao(
        pagina,
        () => Boolean(document.querySelector('#presentation-dialog[open] .present-rendered-slide .d-photo img')),
        undefined,
        { mensagem: 'a apresentação não abriu com a imagem' },
      );
      await aguardarImagem('.present-rendered-slide');
      await pagina.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
    };
    const fechar = async () => {
      await pagina.keyboard.press('Escape');
      await aguardarCondicao(pagina, () => !document.querySelector('#presentation-dialog[open]'), undefined, {
        mensagem: 'a apresentação não fechou',
      });
      await pagina.locator('.main-preview .deck-slide .d-photo img').waitFor();
    };
    const definirImagem = async (imagem) => {
      await pagina.evaluate(async (imagem) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        const bloco = editor.slide.blocks.find((b) => b.type === 'figura');
        editor.updateBlockContent(editor.slide.id, bloco.id, { ...bloco.data, imagem });
      }, imagem);
      await aguardarCondicao(
        pagina,
        () => {
          const img = document.querySelector('.main-preview .d-photo img');
          return Boolean(img && img.complete && img.naturalWidth && img.style.width);
        },
        undefined,
        { mensagem: 'a imagem nova do palco não terminou de medir' },
      );
    };

    const casos = [
      { nome: 'quadrada', imagem: '/api/projetos/demo/imagens/sol.jpg', altura: true },
      { nome: 'larga', imagem: '/api/projetos/demo/imagens/larga.svg', altura: true },
      { nome: 'alta', imagem: '/api/projetos/demo/imagens/alta.svg', altura: true },
      { nome: 'pequena', imagem: '/api/projetos/demo/imagens/pequena.svg', altura: true },
      { nome: 'quadrada-fixa', imagem: '/api/projetos/demo/imagens/sol.jpg', altura: false },
      { nome: 'larga-fixa', imagem: '/api/projetos/demo/imagens/larga.svg', altura: false },
      { nome: 'alta-fixa', imagem: '/api/projetos/demo/imagens/alta.svg', altura: false },
      { nome: 'pequena-fixa', imagem: '/api/projetos/demo/imagens/pequena.svg', altura: false },
    ];

    for (const caso of casos) {
      await pagina.evaluate(async (altura) => {
        const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
        if (contentScale.alturaAcompanha !== altura) contentScale.toggleAltura();
      }, caso.altura);
      await definirImagem(caso.imagem);
      await aguardarImagem('.main-preview');
      const palco = await medir(pagina, '.main-preview');
      await abrir();
      const apresentacao = await medir(pagina, '.present-rendered-slide');
      const fracoes = {
        palco: palco.img.w / palco.slide.w,
        apresentacao: apresentacao.img.w / apresentacao.slide.w,
      };
      console.log(caso.nome, JSON.stringify({ palco, apresentacao, fracoes }));
      assert.ok(palco.pronto && apresentacao.pronto, `${caso.nome}: as duas imagens precisam ter carregado`);
      assert.ok(
        Math.abs(fracoes.palco - fracoes.apresentacao) <= 0.02,
        `${caso.nome}: a imagem ocupa ${(fracoes.palco * 100).toFixed(1)}% da largura do slide no palco, mas ${(
          fracoes.apresentacao * 100
        ).toFixed(1)}% na apresentação`,
      );
      await fechar();
    }
  } finally {
    await browser?.close();
    await server?.close();
    if (anterior === undefined) delete process.env.NUWELL_PROJECT_ROOT;
    else process.env.NUWELL_PROJECT_ROOT = anterior;
    await rm(root, { recursive: true, force: true });
  }
});
