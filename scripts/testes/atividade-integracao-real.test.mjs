// MEMÓRIA: não remover este import. Execute via npm test -- scripts/atividade-integracao-real.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as criarVite } from 'vite';
import { chromium } from 'playwright';
import { deflateSync, crc32 } from 'node:zlib';
import { portaLivre, subirPilhaBackend } from '../lib/pilha-backend-real.mjs';
import { entrarComoAluno } from '../lib/aluno-entrada.mjs';

/** PNG RGB de verdade, grande e com ruído (não cabe no limite de 50 000 caracteres sem reduzir): gráfico com retas e um gradiente. */
function pngGrande(largura = 1000, altura = 700) {
  const linhas = [];
  let semente = 7;
  const ruido = () => {
    semente = (semente * 1103515245 + 12345) & 0x7fffffff;
    return (semente % 17) - 8;
  };
  for (let y = 0; y < altura; y += 1) {
    const linha = Buffer.alloc(1 + largura * 3);
    for (let x = 0; x < largura; x += 1) {
      const traco = (x + y) % 60 < 3 || x % 100 < 2 || y % 100 < 2;
      const base = traco ? 20 : 235 - Math.floor((x / largura) * 60);
      for (let c = 0; c < 3; c += 1)
        linha[1 + x * 3 + c] = Math.max(0, Math.min(255, base + ruido() + (c === 2 ? 10 : 0)));
    }
    linhas.push(linha);
  }
  const pedaco = (tipo, dados) => {
    const corpo = Buffer.concat([Buffer.from(tipo), dados]);
    const tamanho = Buffer.alloc(4);
    tamanho.writeUInt32BE(dados.length);
    const soma = Buffer.alloc(4);
    soma.writeUInt32BE(crc32(corpo) >>> 0);
    return Buffer.concat([tamanho, corpo, soma]);
  };
  const cabecalho = Buffer.alloc(13);
  cabecalho.writeUInt32BE(largura, 0);
  cabecalho.writeUInt32BE(altura, 4);
  cabecalho[8] = 8;
  cabecalho[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pedaco('IHDR', cabecalho),
    pedaco('IDAT', deflateSync(Buffer.concat(linhas))),
    pedaco('IEND', Buffer.alloc(0)),
  ]);
}
const FOTO_GRANDE = pngGrande();

const registros = [
  { f: 'nuwell/deck/1', v: 3, t: 'Aula ao vivo' },
  {
    i: 's0000001',
    T: 'slide',
    d: { categoria: 'Cálculo', rodape: '' },
    g: {
      base: 'coluna',
      areas: [['t'], ['e'], ['f'], ['q'], ['v'], ['o']],
      linhas: [1, 1, 2, 2, 2, 2],
      colunas: [1],
      rolagem: true,
    },
  },
  { i: 't', T: 'texto', d: { texto: 'Considere a função do gráfico.' } },
  { i: 'e', T: 'equacao', d: { latex: '\\int_0^1 x^2\\,dx', legenda: '' } },
  { i: 'f', T: 'figura', d: { imagem: '/api/projetos/demo/imagens/foto.png', alt: 'Parábola', legenda: 'Gráfico' } },
  {
    i: 'q',
    T: 'atividade',
    d: {
      modalidade: 'quiz',
      pergunta: 'Qual é a área?',
      opcoes: ['1/3', '1/2', '2/3'],
      indiceCorreto: 0,
      referencias: ['t', 'e', 'f'],
    },
  },
  {
    i: 'v',
    T: 'atividade',
    d: {
      modalidade: 'votacao',
      pergunta: 'Qual método você prefere?',
      opcoes: ['Gráfico', 'Algébrico'],
      referencias: ['e'],
    },
  },
  {
    i: 'o',
    T: 'atividade',
    d: {
      modalidade: 'resposta-aberta',
      pergunta: 'Explique o resultado.',
      permiteImagem: true,
      maxCaracteres: 200,
      referencias: ['t', 'e'],
    },
  },
];

/** As laterais e a base redimensionam, e o cabeçalho move a janela sem mudar o tamanho; no fim a janela volta ao lugar. */
async function verificarGestosDaJanela(pagina, monitor) {
  const caixa = () => monitor.boundingBox();
  const arrastar = async (alvo, dx, dy) => {
    const b = await alvo.boundingBox();
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    await pagina.mouse.move(x, y);
    await pagina.mouse.down();
    await pagina.mouse.move(x + dx, y + dy, { steps: 6 });
    await pagina.mouse.up();
  };
  const antes = await caixa();
  await arrastar(monitor.locator('.lam-resize.borda-e'), -60, 0);
  const depoisE = await caixa();
  assert.ok(depoisE.width < antes.width - 30, `borda direita encolhe (${antes.width} → ${depoisE.width})`);
  await arrastar(monitor.locator('.lam-resize.borda-w'), -80, 0);
  const depoisW = await caixa();
  assert.ok(
    depoisW.width > depoisE.width + 40 && depoisW.x < depoisE.x - 40,
    `borda esquerda alarga para a esquerda (${JSON.stringify(depoisE)} → ${JSON.stringify(depoisW)})`,
  );
  await arrastar(monitor.locator('.lam-resize.borda-s'), 0, -40);
  const depoisS = await caixa();
  assert.ok(depoisS.height < depoisW.height - 20, `base encolhe (${depoisW.height} → ${depoisS.height})`);
  await arrastar(monitor.locator('.lam-header .lam-main'), -90, 30);
  const movida = await caixa();
  assert.ok(
    movida.x < depoisS.x - 40 && movida.width === depoisS.width,
    `o cabeçalho move sem mudar o tamanho (${JSON.stringify(depoisS)} → ${JSON.stringify(movida)})`,
  );
  await arrastar(monitor.locator('.lam-header .lam-main'), 90, -30);
  await arrastar(monitor.locator('.lam-resize.borda-s'), 0, 40);
  await arrastar(monitor.locator('.lam-resize.borda-w'), 80, 0);
  await arrastar(monitor.locator('.lam-resize.borda-e'), 60, 0);
}

test(
  'atividades ao vivo reais: quiz, votação e resposta aberta (texto + foto), professor × aluno',
  { timeout: 240000 },
  async () => {
    const portaVite = await portaLivre();
    const pilha = await subirPilhaBackend(`http://127.0.0.1:${portaVite},http://localhost:${portaVite}`);
    const raiz = await mkdtemp(join(tmpdir(), 'nuwell-atividade-real-'));
    const anterior = {
      raiz: process.env.NUWELL_PROJECT_ROOT,
      proxy: process.env.NUWELL_BACKEND_PROXY,
      habilitado: process.env.VITE_BACKEND_ENABLED,
    };
    process.env.NUWELL_PROJECT_ROOT = raiz;
    process.env.NUWELL_BACKEND_PROXY = pilha.backendUrl;
    process.env.VITE_BACKEND_ENABLED = 'true';
    let vite, navegador;
    try {
      await mkdir(join(raiz, 'projetos', 'demo', 'imagens'), { recursive: true });
      await writeFile(
        join(raiz, 'projetos', 'demo', 'deck.ndjson'),
        registros.map((r) => JSON.stringify(r)).join('\n') + '\n',
      );
      await writeFile(join(raiz, 'projetos', 'demo', 'imagens', 'foto.png'), FOTO_GRANDE);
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
      const aluno = await navegador.newPage({ viewport: { width: 420, height: 860 } });
      const errosProfessor = [],
        errosAluno = [];
      professor.on('pageerror', (e) => errosProfessor.push(e.stack || e.message));
      aluno.on('pageerror', (e) => errosAluno.push(e.stack || e.message));

      await professor.goto(`${base}/?projeto=demo`, { waitUntil: 'networkidle' });
      const monitor = professor.locator('aside.lam');
      const iniciar = async (id) => {
        const bloco = professor.locator(`#main-preview [data-block="${id}"]`);
        await bloco.scrollIntoViewIfNeeded();
        // O painel flutuante Estrutura pode cobrir o bloco: o clique vai direto ao botão.
        await bloco.getByRole('button', { name: 'Iniciar atividade' }).dispatchEvent('click');
        await monitor.waitFor();
        await monitor.locator('.lam-titulo').waitFor({ timeout: 15000 });
      };
      const aguardarAluno = async (seletor) => {
        try {
          await aluno.locator(seletor).waitFor({ timeout: 15000 });
        } catch (erro) {
          const texto = await aluno
            .locator('.student-shell')
            .innerText()
            .catch(() => '<sem shell>');
          throw new Error(`Aluno sem ${seletor}. Tela: ${texto}\nBackend:\n${pilha.logs()}\n${erro.message}`, {
            cause: erro,
          });
        }
      };

      // ---------- Quiz: enunciado composto (texto + equação + figura) ----------
      await iniciar('q');
      // Redimensiona pelas laterais, pela base e pelos cantos de baixo; a borda de cima fica de fora.
      const alcas = await monitor
        .locator('.lam-resize')
        .evaluateAll((nos) => nos.map((no) => [...no.classList].find((c) => c.startsWith('borda-'))).sort());
      assert.deepEqual(alcas, ['borda-e', 'borda-s', 'borda-se', 'borda-sw', 'borda-w']);
      await verificarGestosDaJanela(professor, monitor);
      const codigo = (await monitor.locator('.lam-codigo').innerText()).trim().replace(/-/g, '');
      assert.match(codigo, /^[A-Z0-9]{8}$/);
      assert.match(await monitor.locator('.lam-badge').innerText(), /Quiz/i);

      await aluno.goto(`${base}/join?code=${codigo}`, { waitUntil: 'domcontentloaded' });
      await entrarComoAluno(aluno, 'Carlos');
      await aguardarAluno('.atv-aluno[data-modalidade="quiz"]');
      const enunciado = aluno.locator('.atv-aluno .enunciado');
      assert.match(await enunciado.innerText(), /Considere a função do gráfico\./);
      assert.match(await enunciado.innerText(), /Qual é a área\?/);
      await enunciado.locator('.atv-math.is-pronta').first().waitFor({ timeout: 15000 });
      const imagem = enunciado.locator('figure img');
      assert.equal(await imagem.count(), 1, 'a figura viaja dentro do enunciado');
      const origemImagem = await imagem.getAttribute('src');
      assert.match(origemImagem, /^data:image\/webp;base64,/, 'a figura grande vai em WebP');
      assert.ok(FOTO_GRANDE.length > 200_000, 'a figura de origem é grande de verdade');
      assert.ok(origemImagem.length < 50_000, `a imagem cabe no teto do enunciado (${origemImagem.length} caracteres)`);
      const tamanhoDecodificado = await imagem.evaluate(async (no) => {
        await no.decode();
        return [no.naturalWidth, no.naturalHeight];
      });
      assert.ok(
        tamanhoDecodificado[0] >= 200 && tamanhoDecodificado[1] >= 140,
        `a imagem decodifica e segue legível (${tamanhoDecodificado})`,
      );
      assert.equal(await monitor.locator('.lam-aviso').count(), 0, 'cabendo, não há aviso ao professor');
      assert.equal(await aluno.locator('.escolha-botao').count(), 3);
      assert.equal(await aluno.locator('.escolha-botao.is-correta').count(), 0, 'a correta não vaza antes de encerrar');
      assert.equal(
        await aluno.locator('script').evaluateAll((nos) => nos.filter((no) => no.closest('.enunciado')).length),
        0,
      );

      await aluno.locator('[data-opcao="b"]').click();
      await aluno.locator('[data-enviar]').click();
      await aluno.locator('.escolha-resultado[data-resultado="enviada"]').waitFor();
      // A tela do aluno marca "enviada" de forma otimista, antes do POST. O
      // monitor do professor só prova a resposta quando a linha traz o texto
      // da alternativa (esperar só "Carlos" casa com a presença do join).
      await professor.waitForFunction(
        () => /Carlos[\s\S]*1\/2/.test(document.querySelector('aside.lam .lam-alunos tbody')?.textContent ?? ''),
        undefined,
        { timeout: 15000 },
      );
      const linhaAluno = await monitor.locator('.lam-alunos tbody tr').first().innerText();
      assert.match(linhaAluno, /Carlos[\s\S]*1\/2/, `linha real do monitor: ${JSON.stringify(linhaAluno)}`);
      assert.match(await monitor.locator('.lam-barras li').nth(1).innerText(), /1 · 100%/);

      await monitor.getByRole('button', { name: 'Encerrar atividade' }).click();
      await aluno.locator('[data-tela-aula]').waitFor({ timeout: 15000 });
      await aluno.getByText('A aula está acontecendo').waitFor();
      await aluno.getByRole('button', { name: 'Ver resultado da atividade' }).click();
      await aluno.locator('.escolha-botao.is-correta').waitFor({ timeout: 15000 });
      assert.equal(await aluno.locator('.escolha-botao.is-correta .escolha-letra').innerText(), 'A');
      assert.equal(await aluno.locator('.escolha-botao.is-errada').count(), 1);
      assert.equal(await aluno.locator('.escolha-resultado').getAttribute('data-resultado'), 'errou');
      await professor.locator('#main-preview [data-block="q"] .atividade-opcao.is-correta').waitFor();
      await aluno.getByRole('button', { name: 'Voltar para a aula' }).click();
      await aluno.getByText('A aula está acontecendo').waitFor();
      await monitor.getByRole('button', { name: 'Fechar', exact: true }).click();

      // ---------- Votação ----------
      await iniciar('v');
      await aguardarAluno('.atv-aluno[data-modalidade="votacao"]');
      assert.equal(await aluno.locator('.escolha-botao').count(), 2);
      await aluno.locator('[data-opcao="a"]').click();
      await aluno.locator('[data-enviar]').click();
      await aluno.locator('.escolha-resultado[data-resultado="enviada"]').waitFor();
      // Mesmo motivo do quiz: só encerra quando o monitor comprova o voto.
      await professor.waitForFunction(
        () => /Carlos[\s\S]*Gráfico/.test(document.querySelector('aside.lam .lam-alunos tbody')?.textContent ?? ''),
        undefined,
        { timeout: 15000 },
      );
      await monitor.getByRole('button', { name: 'Encerrar atividade' }).click();
      await aluno.locator('[data-tela-aula]').waitFor({ timeout: 15000 });
      await aluno.getByRole('button', { name: 'Ver resultado da atividade' }).click();
      await aluno.locator('.escolha-resultado[data-resultado="encerrada"]').waitFor({ timeout: 15000 });
      assert.match(await aluno.locator('.escolha-botao.is-marcada .escolha-numero').innerText(), /100%/);
      assert.equal(await aluno.locator('.escolha-botao.is-correta').count(), 0, 'votação não tem correta');
      await aluno.getByRole('button', { name: 'Voltar para a aula' }).click();
      await monitor.getByRole('button', { name: 'Fechar', exact: true }).click();

      // ---------- Resposta aberta: texto + foto (compactada para WebP no cliente) ----------
      await iniciar('o');
      await aguardarAluno('.atv-aluno[data-modalidade="resposta-aberta"]');
      assert.match(await aluno.locator('.aberta-contador').innerText(), /200 caracteres restantes/);
      await aluno.locator('#aberta-texto').fill('Porque a integral de x ao quadrado vale um terço.');
      assert.match(await aluno.locator('.aberta-contador').innerText(), /15\d caracteres restantes/);
      await aluno
        .locator('.aberta-anexar input[type="file"]')
        .setInputFiles({ name: 'resolucao.png', mimeType: 'image/png', buffer: FOTO_GRANDE });
      await aluno.locator('.aberta-previa img').waitFor();
      await aluno.getByRole('button', { name: 'Enviar resposta' }).click();
      await aluno.locator('.aberta-resultado[data-resultado="enviada"]').waitFor({ timeout: 15000 });

      await monitor
        .locator('.lam-respostas li', { hasText: 'Carlos' })
        .locator('p:not(.lam-nota)')
        .waitFor({ timeout: 15000 });
      assert.match(
        await monitor.locator('.lam-respostas li', { hasText: 'Carlos' }).locator('p:not(.lam-nota)').innerText(),
        /um terço/,
      );
      const foto = monitor.locator('.lam-respostas .lam-foto img');
      await foto.waitFor();
      await professor.waitForFunction(
        () => {
          const img = document.querySelector('aside.lam .lam-foto img');
          return img && img.complete && img.naturalWidth > 0;
        },
        undefined,
        { timeout: 15000 },
      );
      const metadadosFoto = await professor.evaluate(async () => {
        const { liveActivityStore } = await import('/src/lib/backend/liveActivityStore.svelte.ts');
        const r = liveActivityStore.activeProgress?.responses?.find((item) => item.studentName === 'Carlos');
        return r?.image ?? null;
      });
      assert.equal(
        metadadosFoto?.mimeType,
        'image/webp',
        'PNG grande enviado pelo aluno chega ao backend já recodificado em WebP',
      );
      assert.ok(
        metadadosFoto.sizeBytes < FOTO_GRANDE.length / 4,
        `WebP economiza >75% de banda (${FOTO_GRANDE.length}B → ${metadadosFoto.sizeBytes}B)`,
      );
      await monitor.getByRole('button', { name: /Ampliar foto de Carlos/ }).click();
      await professor.locator('.lam-lightbox img').waitFor();
      await professor.keyboard.press('Escape');
      await monitor.getByRole('button', { name: 'Encerrar atividade' }).click();
      await aluno.locator('[data-tela-aula]').waitFor({ timeout: 15000 });
      await aluno.getByRole('button', { name: 'Ver resultado da atividade' }).click();
      await aluno.getByText(/Atividade encerrada\. Sua resposta foi enviada/).waitFor({ timeout: 15000 });

      // ---------- A mesma janela dentro da apresentação (dialog modal) ----------
      await monitor.getByRole('button', { name: 'Fechar', exact: true }).click();
      await professor.getByRole('button', { name: 'Apresentar' }).click();
      const apresentacao = professor.locator('#presentation-dialog[open]');
      await apresentacao.waitFor();
      const botaoApresentacao = apresentacao
        .locator('[data-block="v"]')
        .getByRole('button', { name: 'Iniciar atividade' });
      const assinaturaFragmentoAtual = () =>
        professor.evaluate(() => {
          const dialog = document.querySelector('#presentation-dialog[open]');
          return dialog
            ? [...dialog.querySelectorAll('[data-fragment-state="current"]')]
                .map((el) => el.getAttribute('data-fragment-index') ?? '')
                .sort()
                .join(',')
            : '';
        });
      for (let passo = 0; passo < 14 && !(await botaoApresentacao.count()); passo += 1) {
        const anterior = await assinaturaFragmentoAtual();
        await professor.keyboard.press('ArrowRight');
        await professor.waitForFunction((anterior) => {
          const dialog = document.querySelector('#presentation-dialog[open]');
          if (!dialog) return false;
          const atual = [...dialog.querySelectorAll('[data-fragment-state="current"]')]
            .map((el) => el.getAttribute('data-fragment-index') ?? '')
            .sort()
            .join(',');
          return atual !== anterior;
        }, anterior);
      }
      await botaoApresentacao.dispatchEvent('click');
      const monitorApresentacao = apresentacao.locator('aside.lam');
      await monitorApresentacao.waitFor();
      await monitorApresentacao.locator('.lam-titulo').waitFor({ timeout: 15000 });
      await verificarGestosDaJanela(professor, monitorApresentacao);
      await monitorApresentacao.getByRole('button', { name: 'Encerrar atividade' }).click();

      assert.deepEqual(errosProfessor, []);
      assert.deepEqual(errosAluno, []);
    } finally {
      await navegador?.close();
      await vite?.close();
      await pilha.parar();
      for (const [chave, valor] of [
        ['NUWELL_PROJECT_ROOT', anterior.raiz],
        ['NUWELL_BACKEND_PROXY', anterior.proxy],
        ['VITE_BACKEND_ENABLED', anterior.habilitado],
      ]) {
        if (valor === undefined) delete process.env[chave];
        else process.env[chave] = valor;
      }
      await rm(raiz, { recursive: true, force: true });
    }
  },
);
