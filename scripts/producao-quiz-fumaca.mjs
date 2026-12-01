// Fumaça contra o site publicado: o professor inicia o quiz do Tour e um aluno entra pelo código.
// Uso: ./scripts/teste-memoria-limitada.sh node scripts/producao-quiz-fumaca.mjs [https://nuwell.studio]
import './exigir-limite-memoria.mjs';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'https://nuwell.studio';
const navegador = await chromium.launch({ channel: 'chrome', headless: true });
const registro = (rotulo, pagina) => {
  pagina.on('pageerror', (e) => console.log(`[${rotulo}] pageerror: ${e.message}`));
  pagina.on(
    'console',
    (m) =>
      ['error', 'warning'].includes(m.type()) &&
      console.log(`[${rotulo}] console.${m.type()}: ${m.text().slice(0, 300)}`),
  );
  pagina.on('requestfailed', (r) =>
    console.log(`[${rotulo}] requestfailed: ${r.url().slice(0, 140)} ${r.failure()?.errorText}`),
  );
  pagina.on(
    'response',
    (r) =>
      r.status() >= 400 &&
      /railway|\/api\//.test(r.url()) &&
      console.log(`[${rotulo}] HTTP ${r.status()} ${r.request().method()} ${r.url().slice(0, 140)}`),
  );
};
try {
  const ctxProf = await navegador.newContext({ viewport: { width: 1440, height: 900 } });
  const prof = await ctxProf.newPage();
  registro('prof', prof);
  await prof.goto(`${base}/editor`, { waitUntil: 'load', timeout: 60000 });
  await prof.locator('.mesa-thumb-button').first().waitFor({ timeout: 60000 });
  const total = await prof.locator('.mesa-thumb-button').count();
  await prof.locator('.mesa-thumb-button').nth(9).dispatchEvent('click');
  const botao = prof.getByRole('button', { name: 'Iniciar atividade' }).first();
  await botao.waitFor({ timeout: 30000 });
  await botao.dispatchEvent('click');
  const codigoEl = prof.locator('.lam-codigo');
  await codigoEl.waitFor({ timeout: 30000 });
  const codigo = (await codigoEl.innerText()).trim();
  console.log('slides', total, '| código do professor:', JSON.stringify(codigo));

  const ctxAluno = await navegador.newContext({ viewport: { width: 390, height: 800 } });
  const aluno = await ctxAluno.newPage();
  registro('aluno', aluno);
  aluno.on('websocket', (ws) => {
    console.log('[aluno] websocket aberto:', ws.url().slice(0, 120));
    ws.on('close', () => console.log('[aluno] websocket fechado'));
    ws.on('socketerror', (e) => console.log('[aluno] websocket erro:', e));
  });
  await aluno.goto(`${base}/join/${codigo}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await aluno.getByRole('button', { name: 'Entrar na sessão' }).click();
  await aluno.locator('.student-header .nome').waitFor({ timeout: 30000 });
  console.log('aluno entrou como:', (await aluno.locator('.student-header .nome').innerText()).trim());
  const opcao = aluno.locator('[data-opcao]').first();
  const apareceu = await opcao.waitFor({ timeout: 20000 }).then(
    () => true,
    () => false,
  );
  console.log('quiz apareceu para o aluno:', apareceu);
  await aluno.waitForTimeout(8000);
  console.log(
    'estado da conexão após 8 s:',
    JSON.stringify((await aluno.locator('.student-header').innerText()).replace(/\n/g, ' | ')),
  );
  console.log('tela do aluno:', JSON.stringify((await aluno.locator('.student-shell').innerText()).slice(0, 400)));
} finally {
  await navegador.close();
}
