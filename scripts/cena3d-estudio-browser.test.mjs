// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-estudio-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const CAPTURAS = 'docs/evidencias/cena3d';

test(
  'estúdio da cena 3D: escolher cena, ajustar peça, gravar vista, aplicar e conferir o bloco',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'nuwell-cena3d-studio-')),
      previous = process.env.NUWELL_PROJECT_ROOT;
    process.env.NUWELL_PROJECT_ROOT = root;
    let server, browser;
    try {
      await mkdir(join(root, 'projetos/demo'), { recursive: true });
      await writeFile(
        join(root, 'projetos/demo/deck.ndjson'),
        [
          { f: 'nuwell/deck/1', v: 3, t: 'Cena 3D' },
          {
            i: 's0000001',
            T: 'slide',
            d: { categoria: 'Cena' },
            g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['.']] },
          },
        ]
          .map((r) => JSON.stringify(r))
          .join('\n') + '\n',
      );
      server = await createServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: { hmr: false, port: 0, host: '127.0.0.1' },
      });
      await server.listen();
      browser = await chromium.launch({
        channel: 'chrome',
        headless: true,
        args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl', '--enable-unsafe-swiftshader'],
      });
      const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
      const erros = [];
      page.on('pageerror', (e) => erros.push(e.message));
      const pedidos = [];
      page.on('request', (r) => pedidos.push(r.url()));
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?projeto=demo`, {
        waitUntil: 'networkidle',
      });

      const esperar = async (condicao, mensagem) => {
        for (let i = 0; i < 200 && !condicao(); i++) await new Promise((r) => setTimeout(r, 50));
        assert.ok(condicao(), mensagem);
      };
      const carregou = (padrao) => pedidos.some((url) => padrao.test(url));
      assert.deepEqual(
        pedidos.filter((url) => /cenas3d\/(motor|catalog|three)|deps\/three/.test(url)),
        [],
        'nada de 3D no carregamento inicial',
      );

      const id = await page.evaluate(async () => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return editor.addBlock('cena3d');
      });
      await page.evaluate(async (id) => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        estadoEstudio.abrir(1, id);
      }, id);
      const estudio = page.locator('dialog[open]');
      await estudio.waitFor();
      const rascunho = () =>
        page.evaluate(async () =>
          JSON.parse(
            JSON.stringify((await import('/src/lib/block-studio/sessao.svelte.ts')).sessaoEstudio.rascunho.data),
          ),
        );
      const ferramenta = async (nome) => {
        if (nome === 'cena3dCenas') return estudio.locator('.cena3d-cenas').click();
        if (nome === 'cena3dAparencia') nome = 'cena3dApresentacao';
        await estudio.locator(`[data-module-tool="${nome}"]`).click();
      };
      const captura = async (nome) => {
        await mkdir(CAPTURAS, { recursive: true });
        await estudio.screenshot({ path: join(CAPTURAS, `${nome}.png`) });
      };
      const tema = (valor) =>
        page.evaluate(async (v) => (await import('/src/lib/state/tema.svelte.ts')).tema.set(v), valor);

      // Cenas: busca sem acento, troca e desfazer.
      await estudio.getByLabel('Buscar cena ou assunto').waitFor();
      await estudio.getByLabel('Buscar cena ou assunto').fill('pendulo');
      const cartao = estudio.getByRole('button', { name: /Período do pêndulo/ });
      await cartao.waitFor();
      assert.equal(await estudio.getByRole('button', { name: /Mach-Zehnder/ }).count(), 0, 'a busca filtra as cenas');
      await cartao.click();
      assert.equal((await rascunho()).cena, 'fis-cena-pendulo');
      assert.equal((await rascunho()).montagem, undefined, 'só escolher cena não cria montagem');
      await estudio.locator('.cena3d-palco[data-cena="fis-cena-pendulo"]').waitFor();
      await esperar(() => carregou(/catalog\/fisica/), 'a disciplina da cena aberta foi baixada');
      assert.equal(carregou(/catalog\/(quimica|mecanica|eletrica|processos)/), false, 'outras disciplinas não');
      await captura('01-cenas-claro');
      await tema('dark');
      await captura('01-cenas-escuro');
      await tema('light');

      // Ajustar: escolher uma peça, mudar um parâmetro.
      await ferramenta('cena3dAjustar');
      const lista = estudio.getByRole('list', { name: 'Peças' });
      await lista.getByRole('button').first().waitFor();
      await lista.getByRole('button').first().click();
      const controle = estudio.locator('.c3p-secao [role="spinbutton"]').first();
      await controle.waitFor();
      assert.equal((await rascunho()).montagem, undefined);
      const valor = async () => Number(await controle.getAttribute('aria-valuenow'));
      const inicial = await valor();
      await controle.focus();
      await controle.press('ArrowUp');
      const novo = await valor();
      assert.ok(novo > inicial, 'o campo acompanha o ajuste');
      await estudio.locator('.cena3d-palco[data-cena="fis-cena-pendulo"]').waitFor();
      const depois = await rascunho();
      assert.ok(depois.montagem, 'a primeira edição cria a montagem');
      assert.equal(depois.cena, 'fis-cena-pendulo');
      assert.ok(Object.values(depois.montagem.pecas[0].params).includes(novo), 'o valor vale para a cena toda');
      // Só nesta etapa: o ajuste fica na etapa, não na peça.
      await estudio.getByRole('button', { name: 'Só nesta etapa' }).click();
      await controle.press('ArrowUp');
      const naEtapa = await valor();
      const emEtapa = await rascunho();
      assert.ok(Object.values(emEtapa.montagem.etapas[0].params.p1).includes(naEtapa), 'o valor ficou na etapa');
      assert.ok(!Object.values(emEtapa.montagem.pecas[0].params).includes(naEtapa), 'a peça manteve o valor da cena');
      await estudio.getByRole('button', { name: 'Na cena toda' }).click();
      await estudio.locator('.cena3d-painel').scrollIntoViewIfNeeded();
      await captura('02-ajustar-claro');
      await tema('dark');
      await captura('02-ajustar-escuro');
      await tema('light');

      // Arrastar a peça escolhida muda a posição dela; arrastar outra só gira a cena.
      const canvas = estudio.locator('canvas');
      const pecas = async () => (await rascunho()).montagem.pecas;
      const arrastar = async (fx, fy, dx, dy) => {
        const c = await canvas.boundingBox();
        await page.mouse.move(c.x + c.width * fx, c.y + c.height * fy);
        await page.mouse.down();
        await page.mouse.move(c.x + c.width * fx + dx, c.y + c.height * fy + dy, { steps: 6 });
        await page.mouse.up();
      };
      /** Centro da base da peça na prévia, em fração do canvas: o ponto em que um clique a escolhe. */
      const pontoDaPeca = async (nome) => {
        const c = await canvas.boundingBox();
        for (let fy = 0.9; fy > 0.3; fy -= 0.04)
          for (let fx = 0.12; fx < 0.9; fx += 0.04) {
            await page.mouse.click(c.x + c.width * fx, c.y + c.height * fy);
            if (await lista.getByRole('button', { name: nome, pressed: true }).count()) return [fx, fy];
          }
        throw new Error(`nenhum ponto da prévia escolhe "${nome}"`);
      };
      const ponto = await pontoDaPeca('Pêndulo simples 2');
      const parada = await pecas();
      await arrastar(...ponto, 40, 0);
      const movida = await pecas();
      assert.notEqual(movida[1].x, parada[1].x, 'a peça escolhida acompanhou o arraste');
      assert.deepEqual(movida[0], parada[0], 'a outra peça ficou onde estava');
      await lista.getByRole('button', { name: 'Pêndulo simples 1', exact: true }).click();
      await arrastar(ponto[0] + 0.02, ponto[1], 40, 0);
      assert.deepEqual(await pecas(), movida, 'sem escolher a peça, o arraste não a move');

      // Duplicar, adicionar e remover peças.
      await estudio.getByRole('button', { name: 'Duplicar', exact: true }).click();
      assert.equal((await pecas()).length, 3);
      await estudio.getByRole('button', { name: 'Remover', exact: true }).click();
      assert.equal((await pecas()).length, 2);
      await estudio.locator('.cena3d-na-cena header .c3a-botao').click();
      await estudio.locator('.c3a-menu [data-item]').first().click();
      assert.equal((await pecas()).length, 3, 'a peça do catálogo entrou na cena');
      await estudio.getByRole('button', { name: 'Remover', exact: true }).click();
      assert.equal((await pecas()).length, 2);

      // Etapas: ir para a etapa 2, girar a câmera e gravar a vista atual.
      await ferramenta('cena3dEtapas');
      await estudio.getByRole('button', { name: 'Mostrar a etapa 2' }).click();
      const caixa = await canvas.boundingBox();
      await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
      await page.mouse.down();
      await page.mouse.move(caixa.x + caixa.width / 2 + 120, caixa.y + caixa.height / 2 + 20, { steps: 8 });
      await page.mouse.up();
      const vistaAntes = (await rascunho()).montagem.etapas[1].vista;
      await estudio.getByRole('button', { name: 'Usar a vista atual' }).click();
      const vistaDepois = (await rascunho()).montagem.etapas[1].vista;
      // O arraste começa durante a transição da etapa: a câmera do usuário tem que prevalecer.
      assert.notEqual(vistaDepois.giro, vistaAntes.giro, 'a vista da etapa foi gravada');
      await captura('03-etapas-claro');
      await tema('dark');
      await captura('03-etapas-escuro');
      await tema('light');

      const nomesDeEtapa = async () => (await rascunho()).montagem.etapas.map((e) => e.nome);
      const originais = await nomesDeEtapa();
      const linha = (n) => estudio.locator('.cena3d-passo').nth(n);
      await linha(0).getByRole('button').click();
      await estudio.getByLabel('Mover a etapa para frente').click();
      assert.deepEqual((await nomesDeEtapa()).slice(0, 2), [originais[1], originais[0]], 'reordenou');
      await estudio.getByLabel('Mover a etapa para trás').click();
      await linha(originais.length - 1).getByRole('button').click();
      await estudio.getByRole('button', { name: 'Duplicar etapa' })
        .click();
      assert.equal((await nomesDeEtapa()).length, originais.length + 1);
      await estudio.getByRole('button', { name: 'Remover etapa' }).click();
      assert.deepEqual(await nomesDeEtapa(), originais);
      await estudio.getByRole('button', { name: 'Mostrar a etapa 2' }).click();

      // Apresentação.
      await ferramenta('cena3dApresentacao');
      await estudio.getByLabel('Título').fill('Meu pêndulo');
      await estudio.getByLabel('Título').dispatchEvent('change');
      await captura('04-apresentacao-claro');
      await ferramenta('cena3dAparencia');
      await captura('05-aparencia-claro');

      // Aplicar e conferir o bloco salvo.
      await estudio.getByRole('button', { name: 'Aplicar e fechar' }).click();
      await estudio.waitFor({ state: 'detached' });
      const salvo = await page.evaluate(async (id) => {
        const { editor } = await import('/src/lib/state/editor.svelte.ts');
        return JSON.parse(JSON.stringify(editor.slides[0].blocks.find((b) => b.id === id).data));
      }, id);
      assert.equal(salvo.cena, 'fis-cena-pendulo');
      assert.equal(salvo.titulo, 'Meu pêndulo');
      assert.deepEqual(salvo.montagem.etapas[1].vista, vistaDepois);

      // Reabrir: "Voltar à cena original" apaga a montagem.
      await page.evaluate(async (id) => {
        const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
        estadoEstudio.abrir(1, id);
      }, id);
      await estudio.waitFor();
      await ferramenta('cena3dApresentacao');
      await estudio.locator('summary', { hasText: 'Cópia da cena' }).click();
      await estudio.getByRole('button', { name: 'Voltar à cena original' }).click();
      assert.equal((await rascunho()).montagem, undefined);

      // Fórmula e código: o professor escreve, a cena e os resultados acompanham; erro vira explicação.
      const abrirCena = async (cena, nome) => {
        await ferramenta('cena3dCenas');
        await estudio.getByLabel('Buscar cena ou assunto').fill(nome);
        await estudio.getByRole('button', { name: new RegExp(nome) }).click();
        await estudio.locator(`.cena3d-palco[data-cena="${cena}"]`).waitFor();
        await ferramenta('cena3dAjustar');
        await lista.getByRole('button').first().click();
      };
      const resultados = estudio.locator('.c3p-leituras');
      const escrever = async (rotulo, texto) => {
        await estudio.getByLabel(rotulo).fill(texto);
        await estudio.getByLabel(rotulo).dispatchEvent('change');
      };
      await abrirCena('mat-cena-lancamento', 'Lançamento por fórmulas');
      await resultados.getByText('14,1 m/s').waitFor();
      await escrever('x(t), em metros', '20t');
      await resultados.getByText('22,4 m/s').waitFor();
      assert.equal((await rascunho()).montagem.pecas[0].params.x, '20t');
      await escrever('x(t), em metros', '20*(t');
      await resultados.getByText('x(t): Falta fechar um parêntese.').waitFor();
      await captura('06-formula-com-erro');
      // TikZ: o compilador só é baixado quando a peça passa a usar um desenho.
      assert.equal(carregou(/tikz-core/), false, 'sem TikZ, nada do compilador');
      await escrever('x(t), em metros', '10t');
      await estudio.getByLabel('De onde vem a curva').selectOption('tikz');
      const desenho = '\\draw (0,0) -- (3,0) -- (3,4);\n\\draw (0,0) -- (3,4);';
      await escrever('Código TikZ', desenho);
      await resultados.getByText('Comprimento da curva 1 de 2').waitFor();
      await resultados.getByText('3,5 m/s').waitFor();
      assert.ok(carregou(/tikz\/proprio\/worker/), 'o desenho foi lido no worker');
      assert.equal((await rascunho()).montagem.pecas[0].params.tikz, desenho);
      await captura('08-trajetoria-tikz');
      await escrever('Código TikZ', '\\begin{axis}\\end{axis}');
      await resultados.getByText('Gráficos PGFPlots exigem o compilador TeX.').waitFor();
      await abrirCena('mat-cena-codigo', 'Gráficos a partir de código');
      const codigo = 'x = [1, 2, 3]\ny = [1, 4, 9]\nz = [0, 1, 2]\nax.scatter(x, y, z, s=80)';
      await escrever(/^Código em Python/, codigo);
      await resultados.getByText('pontos', { exact: true }).waitFor();
      assert.equal((await rascunho()).montagem.pecas[0].params.codigo, codigo);
      await captura('07-grafico-por-codigo');
      assert.deepEqual(erros, []);
    } finally {
      await browser?.close();
      await server?.close();
      if (previous === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previous;
      await rm(root, { recursive: true, force: true });
    }
  },
);
