// MEMÓRIA: não remover este import. Execute via npm test -- scripts/atividade-sequencia-grafo-real.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as criarVite } from 'vite';
import { chromium } from 'playwright';
import { portaLivre, subirPilhaBackend } from '../lib/pilha-backend-real.mjs';
import { entrarComoAluno } from '../lib/aluno-entrada.mjs';

const posicoes = { A: [-7, 0], B: [-4, 3], C: [-4, -3], D: [-1, 3], E: [2, 3], F: [5, 3], G: [2, -3], H: [6, 0] };
const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Aula de grafos' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Grafos', rodape: '' },
    g: { base: 'coluna', areas: [['r'], ['s']], linhas: [2, 1], colunas: [1], rolagem: true },
  },
  {
    i: 'r',
    T: 'grafos',
    d: {
      titulo: 'Mapa do drone',
      dirigido: false,
      pesos: false,
      origem: 'A',
      destino: 'H',
      vertices: Object.entries(posicoes).map(([id, [x, y]]) => ({ id, x, y, z: 0 })),
      arestas: 'AB AC BD DE EF EH CG GH'.split(' ').map((e) => ({ de: e[0], para: e[1], peso: 1 })),
    },
  },
  {
    i: 's',
    T: 'atividade',
    d: {
      modalidade: 'sequencia-grafo',
      pergunta: 'Em que ordem a busca em largura visita os vértices até encontrar H?',
      referencias: ['r'],
    },
  },
];

test('sequência no grafo: alunos respondem e o monitor mostra os caminhos marcados', { timeout: 240000 }, async () => {
  const portaVite = await portaLivre();
  const pilha = await subirPilhaBackend(`http://127.0.0.1:${portaVite},http://localhost:${portaVite}`);
  const raiz = await mkdtemp(join(tmpdir(), 'nuwell-sequencia-real-'));
  const anterior = {
    NUWELL_PROJECT_ROOT: process.env.NUWELL_PROJECT_ROOT,
    NUWELL_BACKEND_PROXY: process.env.NUWELL_BACKEND_PROXY,
    VITE_BACKEND_ENABLED: process.env.VITE_BACKEND_ENABLED,
  };
  Object.assign(process.env, {
    NUWELL_PROJECT_ROOT: raiz,
    NUWELL_BACKEND_PROXY: pilha.backendUrl,
    VITE_BACKEND_ENABLED: 'true',
  });
  let vite, navegador;
  try {
    await mkdir(join(raiz, 'projetos', 'demo'), { recursive: true });
    await writeFile(join(raiz, 'projetos', 'demo', 'deck.ndjson'), registros.map((r) => JSON.stringify(r)).join('\n') + '\n');
    vite = await criarVite({
      logLevel: 'error',
      cacheDir: join(raiz, '.vite'),
      server: {
        hmr: false,
        port: portaVite,
        host: '127.0.0.1',
        proxy: {
          '/api': { target: pilha.backendUrl, changeOrigin: true },
          '/socket.io': { target: pilha.backendUrl, changeOrigin: true, ws: true },
        },
      },
    });
    await vite.listen();
    const base = `http://127.0.0.1:${vite.httpServer.address().port}`;
    navegador = await chromium.launch({ channel: 'chrome', headless: true });
    const professor = await navegador.newPage({ viewport: { width: 1440, height: 1000 } });
    const erros = [];
    professor.on('pageerror', (e) => erros.push(e.stack || e.message));
    await professor.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });

    // Estúdio: o gabarito é calculado pelo algoritmo do bloco de grafos.
    await professor.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      estadoEstudio.abrir(editor.slides[0].id, 's');
    });
    const estudio = professor.locator('dialog.generic-studio[open]');
    await estudio.waitFor();
    await professor.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.modo = 'todas';
      estadoEstudio.ferramentaAtiva = 'activityOptions';
    });
    await estudio.locator('[data-gabarito-auto]').selectOption('bfs-ordem');
    assert.equal(await estudio.locator('#atv-gabarito').inputValue(), 'A → B → C → D → G → E → H');
    await estudio.locator('.sequencia-grafo').waitFor();
    assert.equal(await estudio.locator('[data-gabarito-auto]').inputValue(), 'bfs-ordem');
    await estudio.getByRole('button', { name: 'Aplicar', exact: true }).click();
    await professor.evaluate(async () => {
      const { estadoEstudio } = await import('/src/lib/state/editorStudio.svelte.ts');
      estadoEstudio.fechar();
    });

    const bloco = professor.locator('#main-preview [data-block="s"]');
    await bloco.getByRole('button', { name: 'Iniciar atividade' }).dispatchEvent('click');
    const monitor = professor.locator('aside.lam');
    await monitor.locator('.lam-titulo').waitFor({ timeout: 15000 });
    assert.match(await monitor.locator('.lam-badge').innerText(), /Sequência no grafo/i);
    const codigo = (await monitor.locator('.lam-codigo').innerText()).trim().replace(/-/g, '');

    const entrar = async (nome) => {
      const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 } });
      const pagina = await contexto.newPage();
      pagina.on('pageerror', (e) => erros.push(e.stack || e.message));
      await pagina.goto(`${base}/join?code=${codigo}`, { waitUntil: 'domcontentloaded' });
      await entrarComoAluno(pagina, nome);
      await pagina.locator('.atv-aluno[data-modalidade="sequencia-grafo"] [data-vertice="H"]').waitFor({ timeout: 15000 });
      return pagina;
    };
    const responder = async (pagina, ids) => {
      for (const id of ids) await pagina.locator(`[data-vertice="${id}"]`).click();
      await pagina.getByRole('button', { name: 'Enviar resposta' }).click();
      await pagina.locator('.sequencia-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });
    };

    const carlos = await entrar('Carlos');
    assert.equal(await carlos.locator('[data-trilha]').innerText(), 'A', 'a origem começa marcada');
    assert.equal(await carlos.getByRole('button', { name: 'Enviar resposta' }).isDisabled(), true);
    await carlos.locator('[data-vertice="H"]').click();
    await carlos.locator('[data-desfazer]').click();
    assert.equal(await carlos.locator('[data-trilha]').innerText(), 'A', 'desfazer tira só o último toque');
    await responder(carlos, ['B', 'C', 'D', 'G', 'E', 'H']);
    const caixaDoGrafo = await carlos.locator('.sequencia-grafo').boundingBox();
    assert.ok(caixaDoGrafo.height >= 180, `o grafo precisa ser legível no celular (${caixaDoGrafo.height}px)`);
    const bia = await entrar('Bia');
    await bia.locator('[data-vertice="B"]').click();
    // A entrada e a resposta de outro aluno atualizam a atividade: os toques em andamento têm de continuar.
    await responder(carlos, []);
    await bia.waitForTimeout(3000);
    assert.equal(await bia.locator('[data-trilha]').innerText(), 'A → B');
    assert.equal(await carlos.locator('[data-trilha]').innerText(), 'A → B → C → D → G → E → H');
    await responder(bia, ['D']);

    const dani = await entrar('Dani');
    await responder(dani, ['B', 'D']);
    const grupos = monitor.locator('.lam-grupos li');
    await grupos.first().locator('.lam-grupo-total', { hasText: '2' }).waitFor({ timeout: 15000 });
    assert.equal(await grupos.count(), 2, 'respostas iguais viram um grupo só');
    assert.match(await grupos.first().innerText(), /A → B → D/);
    const semCorrecao = async () =>
      assert.doesNotMatch(await monitor.innerText(), /✅|❌|acertaram|erraram|[Ee]rro/, 'o monitor não corrige');
    await semCorrecao();
    for (const [id, n] of [['A', '3'], ['B', '3'], ['C', '1'], ['F', '0']])
      assert.equal(await monitor.locator(`[data-calor="${id}"]`).getAttribute('data-acessos'), n, id);
    assert.ok((await monitor.locator('[data-mapa-de-calor] svg').boundingBox()).height >= 180, 'mapa legível');
    // As cores do mapa vêm do destaque escolhido nas configurações globais.
    const corDoTopo = () => monitor.locator('[data-calor="A"] circle').first().evaluate((el) => getComputedStyle(el).fill);
    const destacar = (valor) =>
      professor.evaluate(async (v) => (await import('/src/lib/state/accent.svelte.ts')).accent.set(v), valor);
    const corPadrao = await corDoTopo();
    await destacar('orange');
    await professor.waitForTimeout(100);
    assert.notEqual(await corDoTopo(), corPadrao);
    await destacar('petroleo');

    // Depois de recarregar, o aluno recupera a própria sequência.
    await carlos.reload({ waitUntil: 'domcontentloaded' });
    await carlos.locator('[data-trilha]', { hasText: 'A → B → C → D → G → E → H' }).waitFor({ timeout: 20000 });

    await monitor.getByRole('button', { name: 'Encerrar atividade' }).click();
    await bloco.getByText('3 respostas').waitFor({ timeout: 15000 });
    await semCorrecao();
    assert.deepEqual(erros, []);
  } finally {
    await navegador?.close();
    await vite?.close();
    await pilha.parar();
    for (const [chave, valor] of Object.entries(anterior)) {
      if (valor === undefined) delete process.env[chave];
      else process.env[chave] = valor;
    }
    await rm(raiz, { recursive: true, force: true });
  }
});
