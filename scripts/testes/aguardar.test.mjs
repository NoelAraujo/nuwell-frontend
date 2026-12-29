// MEMÓRIA: não remover este import. Use npm test -- scripts/aguardar.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { aguardarAssentar, aguardarCondicao } from '../lib/aguardar.mjs';

test('auxiliares de espera condicional', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`<div id="caixa" style="width:100px;height:100px;transition:width 400ms">x</div>`);

    // aguardarCondicao repete a verificação ASSÍNCRONA até ficar verdadeira (waitForFunction(async) não repetiria).
    await page.evaluate(() => {
      window.__pronto = false;
      setTimeout(() => (window.__pronto = true), 600);
    });
    const t0 = Date.now();
    await aguardarCondicao(page, async () => window.__pronto === true);
    const espera = Date.now() - t0;
    assert.ok(espera >= 500 && espera < 3000, `deveria esperar ~600 ms, esperou ${espera}`);

    // Prazo estourado: erro com mensagem clara, sem travar.
    await assert.rejects(
      () => aguardarCondicao(page, () => false, undefined, { timeout: 300, mensagem: 'nunca vira verdade' }),
      /nunca vira verdade/,
    );

    // aguardarAssentar espera a transição CSS terminar (largura final) antes de devolver.
    await page.evaluate(() => (document.getElementById('caixa').style.width = '300px'));
    await aguardarAssentar(page, { alvo: '#caixa' });
    const largura = await page.evaluate(() => document.getElementById('caixa').getBoundingClientRect().width);
    assert.equal(largura, 300, 'a transição terminou quando a espera devolveu');

    // Elemento que não existe: falha clara em vez de passar.
    await assert.rejects(() => aguardarAssentar(page, { alvo: '#nao-existe', timeout: 500 }), /não assentou/);
  } finally {
    await browser.close();
  }
});
