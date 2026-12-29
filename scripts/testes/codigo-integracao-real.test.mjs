// MEMÓRIA: não remover este import. Execute via npm test -- scripts/codigo-integracao-real.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as createViteServer } from 'vite';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { portaLivre, subirPilhaBackend } from '../lib/pilha-backend-real.mjs';
import { entrarComoAluno } from '../lib/aluno-entrada.mjs';

/** Laterais redimensionam e o cabeçalho move, sem mudar o tamanho. */
async function verificarLateraisEArrasto(pagina, monitor) {
  const arrastar = async (alvo, dx, dy) => {
    const b = await alvo.boundingBox();
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2;
    await pagina.mouse.move(x, y);
    await pagina.mouse.down();
    await pagina.mouse.move(x + dx, y + dy, { steps: 6 });
    await pagina.mouse.up();
  };
  const antes = await monitor.boundingBox();
  await arrastar(monitor.locator('.cam-resize-handle.borda-e'), -60, 0);
  const e = await monitor.boundingBox();
  assert.ok(e.width < antes.width - 30, `borda direita encolhe (${antes.width} → ${e.width})`);
  await arrastar(monitor.locator('.cam-resize-handle.borda-w'), -80, 0);
  const w = await monitor.boundingBox();
  assert.ok(
    w.width > e.width + 40 && w.x < e.x - 40,
    `borda esquerda alarga para a esquerda (${JSON.stringify(e)} → ${JSON.stringify(w)})`,
  );
  await arrastar(monitor.locator('.cam-header .cam-header-main'), -90, 30);
  const movida = await monitor.boundingBox();
  assert.ok(
    movida.x < w.x - 40 && movida.width === w.width,
    `o cabeçalho move sem mudar o tamanho (${JSON.stringify(w)} → ${JSON.stringify(movida)})`,
  );
  await arrastar(monitor.locator('.cam-header .cam-header-main'), 90, -30);
  await arrastar(monitor.locator('.cam-resize-handle.borda-w'), 80, 0);
  await arrastar(monitor.locator('.cam-resize-handle.borda-e'), 60, 0);
}

test(
  'integração real: contrato HTTP + Redis + navegador ponta a ponta (digitação e reconstrução)',
  { timeout: 120000 },
  async () => {
    const vitePort = await portaLivre();
    const stack = await subirPilhaBackend(`http://127.0.0.1:${vitePort},http://localhost:${vitePort}`);
    const root = await mkdtemp(join(tmpdir(), 'nuwell-codigo-real-'));
    const previousRoot = process.env.NUWELL_PROJECT_ROOT;
    const previousProxy = process.env.NUWELL_BACKEND_PROXY;
    const previousBackendEnabled = process.env.VITE_BACKEND_ENABLED;
    process.env.NUWELL_PROJECT_ROOT = root;
    process.env.NUWELL_BACKEND_PROXY = stack.backendUrl;
    process.env.VITE_BACKEND_ENABLED = 'true';

    let viteServer, browser;
    try {
      // 10.2: Teste de contrato contra o backend real + Redis
      const compiled = await build({
        stdin: {
          contents: [
            "export * from './src/lib/backend/contratos/liveActivity.contract.ts';",
            "export * from './src/lib/blocos/codigo/atividades/prepararAtividade.ts';",
          ].join('\n'),
          resolveDir: process.cwd(),
        },
        bundle: true,
        platform: 'node',
        format: 'esm',
        write: false,
      });
      const mod = await import(
        `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`
      );

      const sessionId = 'TST123';
      const teacherAuthRes = await fetch(`${stack.backendUrl}/api/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, role: 'teacher', scope: 'session', professorName: 'Prof. Teste' }),
      });
      assert.equal(teacherAuthRes.status, 200);
      const teacherAuth = mod.AuthResponseSchema.parse(await teacherAuthRes.json());
      assert.ok(teacherAuth.data.token);
      assert.ok(teacherAuth.data.ownerSecret);

      const startReq = mod.montarPedidoInicioAtividadeCodigo({
        sessionId,
        slideId: 's0000001',
        slideTitle: 'Teste Contrato',
        language: 'javascript',
        sourceCode: 'const x = 1;',
        mode: 'typing',
        durationSeconds: 300,
        maxStudents: 10,
      });
      const startRes = await fetch(`${stack.backendUrl}/api/code-activity/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherAuth.data.token}` },
        body: JSON.stringify(startReq),
      });
      assert.equal(startRes.status, 201);
      const started = mod.CodeActivityProgressResponseSchema.parse(await startRes.json());
      assert.equal(started.data.activity.status, 'active');

      const studentAuthRes = await fetch(`${stack.backendUrl}/api/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, role: 'student', scope: 'session', studentId: 'stu-1', studentName: 'Ana' }),
      });
      assert.equal(studentAuthRes.status, 200);
      const studentAuth = mod.AuthResponseSchema.parse(await studentAuthRes.json());

      const progressRes = await fetch(`${stack.backendUrl}/api/code-activity/${sessionId}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentAuth.data.token}` },
        body: JSON.stringify({
          activityId: started.data.activity.id,
          studentId: 'stu-1',
          studentName: 'Ana',
          linesCompleted: 1,
          totalLines: 1,
          completedUnits: 12,
          totalUnits: 12,
          unit: 'chars',
          tabCount: 0,
          progressPercent: 100,
          status: 'done',
        }),
      });
      assert.equal(progressRes.status, 200);
      mod.CodeActivityProgressResponseSchema.parse(await progressRes.json());

      const getRes = await fetch(`${stack.backendUrl}/api/code-activity/${sessionId}/progress`, {
        headers: { Authorization: `Bearer ${teacherAuth.data.token}` },
      });
      assert.equal(getRes.status, 200);
      const fetched = mod.CodeActivityProgressResponseSchema.parse(await getRes.json());
      assert.equal(fetched.data.students.length, 1);
      assert.ok(fetched.data.students[0].studentName.length > 0);
      assert.equal(fetched.data.students[0].status, 'done');

      const endRes = await fetch(`${stack.backendUrl}/api/code-activity/${sessionId}/end`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherAuth.data.token}` },
        body: JSON.stringify({ activityId: started.data.activity.id }),
      });
      assert.equal(endRes.status, 200);
      const ended = mod.CodeActivityProgressResponseSchema.parse(await endRes.json());
      assert.equal(ended.data.activity.status, 'ended');

      // 10.3: Teste ponta a ponta no navegador (professor + aluno)
      const records = [
        { f: 'nuwell/deck/1', v: 3, t: 'Aula Código' },
        {
          i: 's0000001',
          T: 'slide',
          d: { categoria: 'Código', rodape: '' },
          g: { base: 'coluna', areas: [['c']], linhas: [1], colunas: [1], rolagem: true },
        },
        { i: 'c', T: 'codigo', d: { codigo: 'let a = 1;\nlet b = 2;', linguagem: 'javascript', titulo: 'Soma JS' } },
      ];
      await mkdir(join(root, 'projetos', 'demo'), { recursive: true });
      await writeFile(
        join(root, 'projetos', 'demo', 'deck.ndjson'),
        records.map((r) => JSON.stringify(r)).join('\n') + '\n',
      );

      viteServer = await createViteServer({
        logLevel: 'error',
        cacheDir: join(root, '.vite'),
        server: {
          hmr: false,
          port: vitePort,
          host: '127.0.0.1',
          proxy: {
            '/api': { target: stack.backendUrl, changeOrigin: true },
            '/socket.io': { target: stack.backendUrl, changeOrigin: true, ws: true },
          },
        },
      });
      await viteServer.listen();
      const baseUrl = `http://127.0.0.1:${viteServer.httpServer.address().port}`;

      browser = await chromium.launch({ channel: 'chrome', headless: true });
      const teacherPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      const studentPage = await browser.newPage({ viewport: { width: 1024, height: 768 } });

      // Professor inicia atividade direto no modo palco (antes de abrir apresentação)
      await teacherPage.goto(`${baseUrl}/?projeto=demo`, { waitUntil: 'networkidle' });
      await teacherPage.locator('#main-preview .deck-code-menu-trigger').click();
      await teacherPage.getByRole('menuitem', { name: 'Iniciar digitação' }).click();

      const stageMonitor = teacherPage.locator('aside.code-activity-monitor');
      await stageMonitor.waitFor();
      const stageSessionCode = (await stageMonitor.locator('.cam-session-code').innerText()).trim().replace(/-/g, '');
      assert.match(stageSessionCode, /^[A-Z0-9]{8}$/);

      // Código da sessão deve ser gigante (>= 36px) e controles de fonte no header (A− / % / A+ / ↺) devem escalar as fontes sem vazar horizontalmente
      const codeFontSizePx = await stageMonitor
        .locator('.cam-session-code')
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      assert.ok(codeFontSizePx >= 36, `Código da sessão deve ser gigante (recebido: ${codeFontSizePx}px)`);
      assert.equal((await stageMonitor.locator('.cam-font-value').innerText()).trim(), '100%');
      await stageMonitor.getByRole('button', { name: 'Aumentar fonte' }).click();
      assert.equal((await stageMonitor.locator('.cam-font-value').innerText()).trim(), '110%');
      const codeFontSizeScaledPx = await stageMonitor
        .locator('.cam-session-code')
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      assert.ok(codeFontSizeScaledPx > codeFontSizePx, 'Aumentar fonte deve escalar o tamanho da fonte no monitor');

      // Simula aumento para 310% (como na captura de tela do usuário) e verifica ausência de vazamento horizontal
      for (let i = 0; i < 20; i += 1) {
        await stageMonitor.getByRole('button', { name: 'Aumentar fonte' }).click();
      }
      assert.equal((await stageMonitor.locator('.cam-font-value').innerText()).trim(), '310%');
      const overflowAt310 = await stageMonitor.evaluate((el) => {
        const body = el.querySelector('.cam-body');
        const card = el.querySelector('.cam-session-code-card');
        const code = el.querySelector('.cam-session-code');
        const bodyRect = body.getBoundingClientRect();
        const cardRect = card.getBoundingClientRect();
        const codeRect = code.getBoundingClientRect();
        return {
          bodyScrollWidth: body.scrollWidth,
          bodyClientWidth: body.clientWidth,
          cardRightExceedsBody: cardRect.right > bodyRect.right + 1,
          codeScrollExceedsCard: code.scrollWidth > card.clientWidth + 1,
          codeRightExceedsCard: codeRect.right > cardRect.right + 1,
        };
      });
      assert.ok(
        overflowAt310.bodyScrollWidth <= overflowAt310.bodyClientWidth + 1 &&
          !overflowAt310.cardRightExceedsBody &&
          !overflowAt310.codeScrollExceedsCard &&
          !overflowAt310.codeRightExceedsCard,
        `A 310% de zoom, nenhum elemento deve vazar horizontalmente: ${JSON.stringify(overflowAt310)}`,
      );

      await stageMonitor.getByRole('button', { name: 'Restaurar tamanho da fonte' }).click();
      assert.equal((await stageMonitor.locator('.cam-font-value').innerText()).trim(), '100%');

      const boxBeforeDrag = await stageMonitor.boundingBox();
      const headerBox = await stageMonitor.locator('.cam-header').boundingBox();
      await teacherPage.mouse.move(headerBox.x + 80, headerBox.y + headerBox.height / 2);
      await teacherPage.mouse.down();
      await teacherPage.mouse.move(headerBox.x + 80 - 200, headerBox.y + headerBox.height / 2 + 60, { steps: 10 });
      await teacherPage.mouse.up();
      const boxAfterDrag = await stageMonitor.boundingBox();
      assert.ok(
        Math.abs(boxAfterDrag.x - boxBeforeDrag.x) > 40,
        `Janela do monitor deve poder ser arrastada (antes=${JSON.stringify(boxBeforeDrag)}, depois=${JSON.stringify(boxAfterDrag)}, header=${JSON.stringify(headerBox)})`,
      );

      assert.equal(
        await stageMonitor
          .locator('.cam-resize-handle.borda-n, .cam-resize-handle.borda-ne, .cam-resize-handle.borda-nw')
          .count(),
        0,
        'sem alças na borda de cima',
      );
      assert.equal(await stageMonitor.locator('.cam-resize-handle').count(), 5);
      const resizeSe = stageMonitor.locator('.cam-resize-handle.borda-se');
      const seBox = await resizeSe.boundingBox();
      await teacherPage.mouse.move(seBox.x + seBox.width / 2, seBox.y + seBox.height / 2);
      await teacherPage.mouse.down();
      await teacherPage.mouse.move(seBox.x + seBox.width / 2 + 70, seBox.y + seBox.height / 2 + 50, { steps: 5 });
      await teacherPage.mouse.up();
      const boxAfterResize = await stageMonitor.boundingBox();
      assert.ok(boxAfterResize.width > boxAfterDrag.width + 30, 'Janela do monitor deve poder ser redimensionada');

      await verificarLateraisEArrasto(teacherPage, stageMonitor);
      const sessionCode = stageSessionCode;

      // Aluno entra direto pelo /join?code=...
      await studentPage.goto(`${baseUrl}/join?code=${sessionCode}`, { waitUntil: 'domcontentloaded' });
      await entrarComoAluno(studentPage, 'Carlos');
      try {
        await studentPage.locator('.typing-activity').waitFor({ timeout: 10000 });
      } catch (err) {
        const shellText = await studentPage
          .locator('.student-shell')
          .innerText()
          .catch(() => '<no shell>');
        throw new Error(
          `Aluno não entrou na atividade. Shell text: ${shellText}\nBackend logs:\n${stack.getLogs()}\nOriginal: ${err.message}`,
          { cause: err },
        );
      }

      // O nome digitado pelo aluno ("Carlos", e não um nome de animal sorteado) deve aparecer no monitor logo ao entrar
      await teacherPage.waitForFunction(
        () => {
          const row = document.querySelector('aside.code-activity-monitor tbody tr');
          return row && row.textContent?.includes('Carlos');
        },
        undefined,
        { timeout: 10000 },
      );

      // Digita parte do código
      const typingInput = studentPage.locator('.typing-hidden-input');
      await typingInput.focus();
      await studentPage.keyboard.type('let a = 1;');
      await teacherPage.waitForFunction(
        () => document.querySelectorAll('aside.code-activity-monitor tbody tr').length >= 1,
        undefined,
        { timeout: 10000 },
      );
      const monitoredName = (await stageMonitor.locator('.cam-student-name-text').first().innerText()).trim();
      assert.equal(
        monitoredName,
        'Carlos',
        'Monitor deve exibir o nome real digitado pelo aluno, não o apelido de animal',
      );

      // Professor encerra atividade -> aluno vê resultados
      await stageMonitor.getByRole('button', { name: 'Encerrar atividade' }).click();
      await studentPage.getByRole('button', { name: 'Ver resultado da atividade' }).waitFor({ timeout: 10000 });
      await studentPage.getByRole('button', { name: 'Ver resultado da atividade' }).click();
      await studentPage.locator('.results-card').waitFor({ timeout: 10000 });
      await studentPage.getByRole('button', { name: 'Voltar para a aula' }).click();
      await stageMonitor.getByRole('button', { name: 'Fechar', exact: true }).click();

      // Repete para reconstrução
      await teacherPage.locator('#main-preview .deck-code-menu-trigger').click();
      await teacherPage.getByRole('menuitem', { name: 'Iniciar reconstrução' }).click();
      await stageMonitor.waitFor();
      await studentPage.locator('.reconstruction-activity').waitFor({ timeout: 10000 });
      await studentPage.getByRole('button', { name: 'Verificar' }).click();
      await stageMonitor.getByRole('button', { name: 'Encerrar atividade' }).click();
      await studentPage.getByRole('button', { name: 'Ver resultado da atividade' }).waitFor({ timeout: 10000 });
      await studentPage.getByRole('button', { name: 'Ver resultado da atividade' }).click();
      await studentPage.locator('.results-card').waitFor({ timeout: 10000 });
      await studentPage.getByRole('button', { name: 'Voltar para a aula' }).click();
      await stageMonitor.getByRole('button', { name: 'Fechar', exact: true }).click();

      // A apresentação não deve projetar o monitor de acompanhamento do professor.
      await teacherPage.getByRole('button', { name: 'Apresentar' }).click();
      const presentDialog = teacherPage.locator('#presentation-dialog[open]');
      await presentDialog.waitFor();
      assert.equal(await presentDialog.locator('.code-activity-monitor').count(), 0);
    } finally {
      await browser?.close();
      await viteServer?.close();
      await stack.parar();
      if (previousRoot === undefined) delete process.env.NUWELL_PROJECT_ROOT;
      else process.env.NUWELL_PROJECT_ROOT = previousRoot;
      if (previousProxy === undefined) delete process.env.NUWELL_BACKEND_PROXY;
      else process.env.NUWELL_BACKEND_PROXY = previousProxy;
      if (previousBackendEnabled === undefined) delete process.env.VITE_BACKEND_ENABLED;
      else process.env.VITE_BACKEND_ENABLED = previousBackendEnabled;
      await rm(root, { recursive: true, force: true });
    }
  },
);
