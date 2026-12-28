// Caso do grupo palco (veio de scripts/codigo-tab-browser.test.mjs).
import assert from 'node:assert/strict';

export const cenarios = {
  codigoTab: {
    d: { categoria: 'Código', rodape: '' },
    g: { base: 'coluna', areas: [['tab']], linhas: [1], colunas: [1] },
    blocos: [{ i: 'tab', T: 'codigo', d: { codigo: 'def f():\nreturn 1', linguagem: 'python', numeracao: true } }],
  },
};

export function registrar(caso, grupo) {
  caso('Tab no código do palco recua com espaços e não tira o foco', async ({ carregar }) => {
    const { page } = await carregar('codigoTab', { viewport: { width: 1440, height: 1000 } });
    await page.addStyleTag({ content: '.estrutura-flutuante { display: none !important; }' });
    const bloco = page.locator('.main-preview [data-block=tab]').first();
    await bloco.waitFor();
    await bloco.dblclick();
    const campo = page.locator('.main-preview [data-inline-field=codigo]');
    await campo.waitFor({ timeout: 5000 });
    const texto = () => campo.evaluate((el) => el.textContent);

    // Fim da primeira linha → Enter não importa: vai ao começo da segunda e aperta Tab.
    await campo.click();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Home');
    await page.keyboard.press('Tab');
    assert.equal(await texto(), 'def f():\n    return 1');
    assert.equal(await campo.evaluate((el) => el === document.activeElement), true, 'o foco continua no código');

    await page.keyboard.press('Shift+Tab');
    assert.equal(await texto(), 'def f():\nreturn 1');

    // Seleção de duas linhas recua as duas.
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Tab');
    assert.equal(await texto(), '    def f():\n    return 1');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await texto(), 'def f():\nreturn 1');
  });
}
