// MEMÓRIA: não remover este import. Use npm test -- scripts/inserir-figura-browser.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
// O submenu "Figura" do card "Inserir bloco": do computador, de um endereço (URL)
// e TikZ. Roda o editor e a API reais numa CÓPIA temporária, com deck sintético e
// um servidor local fazendo as vezes do site de onde a imagem é baixada.
// Nenhum arquivo de projetos/ do usuário é lido ou gravado.
// Rodar: node --test scripts/inserir-figura-browser.test.mjs
import assert from 'node:assert/strict';
import { createServer as criarHttp } from 'node:http';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { aguardarCondicao } from './aguardar.mjs';

const projeto = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// O nome que o editor abre por padrão; a pasta é a da cópia temporária, não a do usuário.
const NOME = 'cidade-de-15-minutos';
// GIF 1×1 e PNG 1×1 válidos.
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const fixture =
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Teste inserir figura' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'TESTE', rodape: '', cantosRetos: false },
      g: { base: 'coluna', colunas: [1], linhas: [1, 1], areas: [['titulo'], ['primeiro']], rolagem: true },
    },
    { i: 'titulo', T: 'titulo', d: { titulo: 'Teste inserir figura', subtitulo: '' } },
    { i: 'primeiro', T: 'texto', d: { texto: 'Primeiro bloco' } },
  ]
    .map((linha) => JSON.stringify(linha))
    .join('\n') + '\n';

test('submenu da Figura insere do computador, de um endereço e TikZ colado', { timeout: 240000 }, async () => {
  const temporario = await mkdtemp(join(tmpdir(), 'nuwell-inserir-figura-'));
  const pastaDeck = join(temporario, 'projetos', NOME);
  let servidor, browser;
  // O "site externo": serve um GIF sem extensão no caminho e uma página que não é imagem.
  const externo = criarHttp((req, res) => {
    if (req.url === '/animacao') {
      res.setHeader('content-type', 'application/octet-stream');
      return res.end(GIF);
    }
    res.setHeader('content-type', 'text/html');
    res.end('<html>não é imagem</html>');
  });
  await new Promise((ok) => externo.listen(0, '127.0.0.1', ok));
  const portaExterna = externo.address().port;
  try {
    await Promise.all(
      [
        'src',
        'vendor',
        'vite',
        'public',
        'mockups',
        'vite.config.ts',
        'svelte.config.js',
        'index.html',
        'package.json',
        'tsconfig.json',
      ].map((arquivo) => cp(join(projeto, arquivo), join(temporario, arquivo), { recursive: true }).catch(() => {})),
    );
    await symlink(join(projeto, 'node_modules'), join(temporario, 'node_modules'), 'dir');
    await mkdir(pastaDeck, { recursive: true });
    await writeFile(join(pastaDeck, 'deck.ndjson'), fixture);
    const arquivoLocal = join(temporario, 'foto-do-pc.png');
    await writeFile(arquivoLocal, PNG);
    servidor = await createServer({
      root: temporario,
      configFile: join(temporario, 'vite.config.ts'),
      cacheDir: join(temporario, '.vite-cache'),
      server: { host: '127.0.0.1', port: 0, strictPort: false, fs: { allow: [temporario, projeto] } },
    });
    await servidor.listen();
    const base = `http://127.0.0.1:${servidor.httpServer.address().port}`;
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(20000);
    const erros = [];
    page.on('pageerror', (erro) => erros.push(String(erro)));
    // A instância do editor que a página usa (o Vite pode servi-la com `?t=`).
    let editorUrl = '/src/lib/state/editor.svelte.ts';
    page.on('request', (request) => {
      const u = new URL(request.url());
      if (u.pathname === '/src/lib/state/editor.svelte.ts') editorUrl = u.pathname + u.search;
    });
    await page.goto(`${base}/`, { waitUntil: 'load', timeout: 90000 });
    await page.locator('#slide-inserir-trigger').waitFor({ timeout: 90000 });
    await page.waitForFunction(() => !document.querySelector('#main-preview [data-skeleton]'));

    const abrirSubmenu = async () => {
      await page.locator('#slide-inserir-trigger').click();
      const paleta = page.locator('.estrutura-paleta');
      await paleta.waitFor();
      await paleta.getByRole('menuitem', { name: /^Figura/ }).click();
      const submenu = paleta.locator('.estrutura-submenu');
      await submenu.waitFor();
      return { paleta, submenu };
    };
    const figuras = () =>
      page.evaluate(async (url) => {
        const { editor } = await import(url);
        return editor.slide.blocks
          .filter((bloco) => bloco.type === 'figura')
          .map((bloco) => ({ id: bloco.id, ...bloco.data }));
      }, editorUrl);
    // O que o projeto serve de volta: prova que o arquivo foi gravado, byte a byte.
    const gravado = async (caminho) => Buffer.from(await (await page.request.get(base + caminho)).body());

    // Clicar em "Figura" abre as quatro origens (computador, endereço, TikZ e Mermaid) e NÃO cria bloco.
    let { paleta, submenu } = await abrirSubmenu();
    assert.equal(await submenu.getByRole('menuitem').count(), 4, 'quatro origens');
    assert.equal(
      await page.locator('#main-preview [data-block^="figura"]').count(),
      0,
      'abrir o submenu não cria figura',
    );
    const antes = (await figuras()).length;
    const novas = async () => (await figuras()).slice(antes);

    // 1) Do computador.
    const seletor = page.waitForEvent('filechooser');
    await submenu.getByRole('menuitem', { name: /Do computador/ }).click();
    await (await seletor).setFiles(arquivoLocal);
    await page.waitForFunction(
      () => document.querySelectorAll('#main-preview [data-block^="figura"] img').length === 1,
    );
    let lista = await novas();
    assert.equal(lista.length, 1);
    assert.match(
      lista[0].imagem,
      /^\/api\/projetos\/[a-z0-9-]+\/imagens\/fig-[a-z0-9]+\.png$/,
      'referência persistente no projeto',
    );
    assert.deepEqual(await gravado(lista[0].imagem), PNG, 'arquivo gravado no projeto');

    // 2) De um endereço: primeiro um que não é imagem (erro no próprio campo), depois o GIF.
    ({ paleta, submenu } = await abrirSubmenu());
    await submenu.getByRole('menuitem', { name: /endereço/ }).click();
    const campo = submenu.locator('input[type=url]');
    await campo.fill(`http://127.0.0.1:${portaExterna}/pagina`);
    await campo.press('Enter');
    await submenu.getByRole('alert').waitFor();
    assert.match(await submenu.getByRole('alert').innerText(), /não aponta para uma imagem/);
    assert.equal((await novas()).length, 1, 'endereço inválido não cria figura');
    await campo.fill(`http://127.0.0.1:${portaExterna}/animacao`);
    await submenu.getByRole('button', { name: 'Baixar' }).click();
    await page.waitForFunction(
      () => document.querySelectorAll('#main-preview [data-block^="figura"] img').length === 2,
    );
    lista = await novas();
    const gif = lista.find((item) => item.imagem.endsWith('.gif'));
    assert.ok(gif, 'o formato sai dos bytes: o GIF vira .gif mesmo sem extensão no endereço');
    assert.deepEqual(await gravado(gif.imagem), GIF, 'GIF gravado sem reencodar (continua animado)');
    assert.equal(await paleta.count(), 0, 'o card fecha depois de inserir');

    // 3) TikZ: abre um campo para colar o código; nada nasce antes de inserir.
    ({ submenu } = await abrirSubmenu());
    await submenu.getByRole('menuitem', { name: /TikZ/ }).click();
    const codigo = submenu.locator('textarea');
    await codigo.waitFor();
    assert.equal((await novas()).length, 2, 'abrir o campo não cria figura');
    assert.ok(await submenu.getByRole('button', { name: 'Inserir figura' }).isDisabled(), 'sem código não insere');
    // Documento inteiro colado: fica só o tikzpicture, e as bibliotecas vão para o bloco.
    await codigo.fill(
      '\\documentclass{standalone}\n\\usepackage{tikz}\n\\usetikzlibrary{calc, arrows.meta}\n\\begin{document}\n\\begin{tikzpicture}\n\\draw (0,0) -- (2,1);\n\\end{tikzpicture}\n\\end{document}',
    );
    await submenu.getByRole('button', { name: 'Inserir figura' }).click();
    await aguardarCondicao(
      page,
      async (url) => {
        const { editor } = await import(url);
        return editor.slide.blocks.some((bloco) => bloco.type === 'figura' && bloco.data.tikz);
      },
      editorUrl,
    );
    lista = await novas();
    assert.equal(lista.length, 3);
    const desenho = lista.find((item) => item.tikz);
    assert.equal(desenho.tikz, '\\begin{tikzpicture}\n\\draw (0,0) -- (2,1);\n\\end{tikzpicture}');
    assert.deepEqual(desenho.tikzBibliotecas, ['calc', 'arrows.meta']);
    assert.equal(await page.locator('.estrutura-paleta').count(), 0, 'o card fecha depois de inserir');

    assert.deepEqual(erros, [], 'navegador sem erros');
  } finally {
    await browser?.close();
    await servidor?.close();
    await new Promise((ok) => externo.close(ok));
    await rm(temporario, { recursive: true, force: true });
  }
});
