// MEMÓRIA: não remover este import. Execute via npm test -- scripts/deducao-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { editorDeTeste } from './editor-de-teste.mjs';

test('dedução no estúdio: Enter cria passo e inserir após abre espaço', { timeout: 120000 }, async () => {
  const editor = await editorDeTeste('nuwell-deducao-');
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(12000);
    await page.goto(editor.base + '/scripts/fixtures/deducao.html');
    await page.getByRole('switch', { name: 'Dedução animada' }).click();
    const centro = page.locator('.ded-previa');
    const editar = centro.getByRole('button', { name: 'Editar fórmula do passo 1' });
    const expressao = editar.locator('.expressao');
    const tamanho = () => expressao.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const inicial = await tamanho();
    await page.getByRole('button', { name: 'Aumentar zoom' }).click();
    assert.ok(await tamanho() > inicial);
    await page.getByRole('button', { name: 'Diminuir zoom' }).click();
    assert.equal(await tamanho(), inicial);
    await editar.click();
    const formula = page.locator('textarea[data-formula]');
    await formula.fill('2x=6');
    await formula.press('Enter');

    await page.locator('.formula-passo').nth(1).waitFor();
    assert.equal(await formula.inputValue(), '2x=6');
    assert.ok(await formula.evaluate((el) => el === document.activeElement));
    await formula.fill('x=3');
    const previa = page.locator('.ded-previa output');
    assert.equal(await previa.innerText(), 'Clique 2 de 2');
    await page.getByRole('button', { name: 'Inserir após o passo 1' }).click();
    assert.equal(await page.locator('.formula-passo').count(), 3);
    assert.ok(await formula.evaluate((el) => el === document.activeElement));
    assert.equal(await formula.inputValue(), '2x=6');
    await formula.fill('x=6/2');
    assert.equal(await previa.innerText(), 'Clique 2 de 3');
    await page.getByLabel('Justificativa do passo 1 para o 2').fill('Dividir por dois');
    assert.equal(await previa.innerText(), 'Clique 2 de 4');
    await editar.click();
    assert.equal(await previa.innerText(), 'Clique 1 de 4');
    await editar.locator('[data-peca]').first().click();
    assert.match(await formula.inputValue(), /\\alvo/);
    await centro.getByRole('button', { name: 'Ver animação' }).click();
    await centro.locator('.tela .deducao').waitFor();
    await centro.getByRole('button', { name: 'Editar passos' }).click();
    await centro.getByRole('button', { name: 'Mover passo 1' }).dragTo(centro.locator('.formula-passo').nth(1));
    assert.equal(await centro.getByLabel('Justificativa do passo 2 para o 3').inputValue(), 'Dividir por dois');
    assert.match(await formula.inputValue(), /\\alvo/);
  } finally {
    await browser?.close();
    await editor.fechar();
  }
});
