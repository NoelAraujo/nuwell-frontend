// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-ordem-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

test('sobreposição 2D respeita a fonte e 3D mantém iluminação e profundidade', { timeout: 60000 }, async () => {
  const server = await createServer({
    configFile: false,
    root: process.cwd(),
    server: { host: '127.0.0.1', port: 0, hmr: false },
    optimizeDeps: { entries: ['scripts/tikz-imagem-browser-fixture.html'] },
    logLevel: 'error',
  });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/scripts/tikz-imagem-browser-fixture.html`);
    await page.waitForFunction(() => Boolean(window.tikz));
    const pixels = await page.evaluate(async () => {
      const figura = await window.tikz.compilar(
        String.raw`\draw[very thick,blue] (-1,0)--(1,0); \fill[red] (0,0) circle (3pt);`,
      );
      const reta = figura.elementos.find((e) => e.tipo === 'traco');
      const ponto = figura.elementos.find((e) => e.tipo === 'ponto');
      if (!reta || !ponto) throw new Error('O exemplo deve compilar uma reta e um ponto.');
      reta.cor = '#0000ff';
      ponto.cor = '#ff0000';
      const cores = [];
      for (const elementos of [
        [reta, ponto],
        [ponto, reta],
      ]) {
        const imagem = await window.tikz.renderizarImagemFigura({ ...figura, elementos }, window.tikz.identidade);
        const img = new Image();
        img.src = imagem.png;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        cores.push([...ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data]);
      }
      return cores;
    });
    assert.ok(pixels[0][0] > 240 && pixels[0][2] < 15, `ponto posterior cobre a reta: ${pixels[0]}`);
    assert.ok(pixels[1][2] > 240 && pixels[1][0] < 15, `reta posterior cobre o ponto: ${pixels[1]}`);
    const rotulos = await page.evaluate(async () => {
      const figura = await window.tikz.compilar(String.raw`\node at (0,0) {H}; \fill[blue] (0,0) circle (3pt);`);
      const texto = figura.elementos.find((e) => e.tipo === 'texto'),
        ponto = figura.elementos.find((e) => e.tipo === 'ponto');
      texto.cor = '#ff0000';
      ponto.cor = '#0000ff';
      ponto.tamanho = 12;
      const vermelhos = [];
      for (const elementos of [
        [texto, ponto],
        [ponto, texto],
      ]) {
        const imagem = await window.tikz.renderizarImagemFigura({ ...figura, elementos }, window.tikz.identidade);
        const img = new Image();
        img.src = imagem.png;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 2] < 50 && d[i + 3] > 80) n++;
        vermelhos.push(n);
      }
      return vermelhos;
    });
    assert.equal(rotulos[0], 0, 'ponto posterior cobre todo o rótulo anterior');
    assert.ok(rotulos[1] > 20, 'rótulo posterior aparece sobre o ponto');
    const espacial = await page.evaluate(async () => {
      const base = {
        versao: 1,
        unidade: 'cm',
        dimensao: 3,
        camera: { posicao: [0, 0, 12], alvo: [0, 0, 0], cima: [0, 1, 0] },
      };
      const esfera = {
        id: 'esfera',
        tipo: 'esfera',
        papel: 'azul',
        cor: '#0000ff',
        centro: [0, 0, 0],
        raio: 1,
        opacidade: 1,
      };
      const cores = [];
      for (const z of [-0.5, 2]) {
        const reta = {
          id: 'reta',
          tipo: 'traco',
          papel: 'vermelho',
          cor: '#ff0000',
          trechos: [
            {
              pontos: [
                [-2, 0, z],
                [2, 0, z],
              ],
              fechado: false,
            },
          ],
          traco: true,
          peso: 3,
          tracejado: 'solido',
          setaInicio: false,
          setaFim: false,
          preenchimento: null,
          opacidade: 1,
        };
        const imagem = await window.tikz.renderizarImagemFigura(
          { ...base, elementos: [esfera, reta] },
          window.tikz.identidade,
        );
        const img = new Image();
        img.src = imagem.png;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        cores.push([...ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data]);
      }
      return cores;
    });
    assert.ok(
      espacial[0][2] > 100 && espacial[0][0] < 80,
      `esfera azul iluminada oculta a reta traseira: ${espacial[0]}`,
    );
    assert.ok(espacial[1][0] > 200 && espacial[1][2] < 50, `reta frontal aparece na frente da esfera: ${espacial[1]}`);
  } finally {
    await browser?.close();
    await server.close();
  }
});
