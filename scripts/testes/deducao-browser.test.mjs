// MEMÓRIA: não remover este import. Execute via npm test -- scripts/deducao-browser.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { editorDeTeste } from '../lib/editor-de-teste.mjs';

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
    assert.ok((await tamanho()) > inicial);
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

test('dedução acompanha o slider de zoom no palco, na saturação e na apresentação', { timeout: 120000 }, async () => {
  const editor = await editorDeTeste('nuwell-deducao-zoom-');
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(15000);
    await page.goto(editor.url);
    await page.locator('#main-preview .deck-slide').waitFor();
    await page.evaluate(async () => {
      const { editor: state } = await import('/src/lib/state/editor.svelte.ts');
      const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
      contentScale.alturaAcompanha = true;
      contentScale.set(1);
      state.slides = [
        {
          ...state.slides[0],
          id: 1,
          layout: 'coluna',
          blocks: [
            {
              id: 'eq',
              type: 'equacao',
              data: {
                latex: '2x = 6 \\\\ x = 3',
                deducao: {
                  ativo: true,
                  modo: 'anota',
                  nota: 'termo',
                  dados: '$2x=6$',
                  objetivo: '$x$',
                  passos: [
                    { latex: '\\alvo{2}x = 6', nota: 'Dividir os dois lados por 2' },
                    { latex: 'x = 3', nome: 'Resultado' },
                  ],
                },
              },
            },
          ],
          grid: { base: 'coluna', rolagem: true, colunas: [1], linhas: [1], areas: [['eq']] },
        },
      ];
      state.selectSlide(0);
    });
    const bloco = page.locator('#main-preview [data-block="eq"]');
    await bloco.locator('.ded-lista [data-linha]').first().waitFor();
    await page.evaluate(() => document.fonts.ready);

    const ajustarSlider = async (slider, porcentagem) => {
      await slider.evaluate((el, v) => {
        el.value = String(v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, porcentagem);
      await page.waitForTimeout(80);
    };

    const medirLista = () =>
      bloco.evaluate((el) => {
        const linha = el.querySelector('.ded-lista [data-linha]');
        const nota = el.querySelector('.ded-lista [data-nota]');
        const zoomEfetivo = (no) => {
          let z = 1;
          for (let cur = no; cur && cur !== el; cur = cur.parentElement) z *= Number(getComputedStyle(cur).zoom) || 1;
          return z;
        };
        return {
          linha: parseFloat(getComputedStyle(linha).fontSize) * zoomEfetivo(linha),
          nota: parseFloat(getComputedStyle(nota).fontSize) * zoomEfetivo(nota),
        };
      });

    const sliderPalco = page.locator('.content-scale-slider').first();
    const em100 = await medirLista();
    await ajustarSlider(sliderPalco, 60);
    const em60 = await medirLista();
    await ajustarSlider(sliderPalco, 160);
    const em160 = await medirLista();

    assert.ok(em60.linha < em100.linha * 0.7, `fórmula encolhe a 60% (${em60.linha} vs ${em100.linha})`);
    assert.ok(em60.nota < em100.nota * 0.7, `nota encolhe a 60% (${em60.nota} vs ${em100.nota})`);
    assert.ok(em160.linha > em100.linha * 1.4, `fórmula cresce a 160% (${em160.linha} vs ${em100.linha})`);
    assert.ok(em160.nota > em100.nota * 1.4, `nota cresce a 160% (${em160.nota} vs ${em100.nota})`);

    // Altura fixa a 300%: satura sem cortar a dedução para fora do bloco.
    await page.evaluate(async () => {
      const { contentScale } = await import('/src/lib/zoom/contentScale.svelte.ts');
      contentScale.alturaAcompanha = false;
    });
    await ajustarSlider(sliderPalco, 300);
    await page.waitForTimeout(150);
    const encaixe = await bloco.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const l = el.querySelector('.ded-lista').getBoundingClientRect();
      return {
        sobraEsq: b.left - l.left,
        sobraDir: l.right - b.right,
        sobraTopo: b.top - l.top,
        sobraBase: l.bottom - b.bottom,
      };
    });
    assert.ok(
      Math.max(encaixe.sobraEsq, encaixe.sobraDir, encaixe.sobraTopo, encaixe.sobraBase) <= 3,
      `dedução em altura fixa não deve ser cortada a 300%: ${JSON.stringify(encaixe)}`,
    );

    // Apresentação animada (PalcoDeducao): o slider de zoom também escala fórmulas e notas.
    await ajustarSlider(sliderPalco, 100);
    await page.locator('.present-button').click();
    const dialogo = page.locator('#presentation-dialog');
    await dialogo.waitFor({ state: 'visible' });
    await dialogo.locator('.ded-cena .ded-formula').first().waitFor();
    // Avança 1 passo para exibir a anotação (.ded-nota) do primeiro passo.
    await page.keyboard.press('ArrowRight');
    await dialogo.locator('.ded-cena .ded-nota').first().waitFor();

    const medirPalco = () =>
      dialogo.evaluate((el) => {
        const cena = el.querySelector('.ded-cena');
        const formula = el.querySelector('.ded-formula');
        const nota = el.querySelector('.ded-nota');
        const caixaCena = cena.getBoundingClientRect();
        const escalaCena = caixaCena.width / cena.offsetWidth || 1;
        return {
          formula: parseFloat(getComputedStyle(formula).fontSize) * escalaCena,
          nota: parseFloat(getComputedStyle(nota).fontSize) * escalaCena,
          notaDentro:
            nota.getBoundingClientRect().bottom <= el.querySelector('.deducao').getBoundingClientRect().bottom + 2,
        };
      });

    const sliderApresentacao = dialogo.locator('.content-scale-slider');
    const vivo100 = await medirPalco();
    await ajustarSlider(sliderApresentacao, 60);
    const vivo60 = await medirPalco();
    await ajustarSlider(sliderApresentacao, 160);
    const vivo160 = await medirPalco();

    assert.ok(
      vivo60.formula < vivo100.formula * 0.7,
      `apresentação: fórmula encolhe a 60% (${vivo60.formula} vs ${vivo100.formula})`,
    );
    assert.ok(vivo60.nota < vivo100.nota * 0.7, `apresentação: nota encolhe a 60% (${vivo60.nota} vs ${vivo100.nota})`);
    assert.ok(
      vivo160.formula > vivo100.formula * 1.4,
      `apresentação: fórmula cresce a 160% (${vivo160.formula} vs ${vivo100.formula})`,
    );
    assert.ok(
      vivo160.nota > vivo100.nota * 1.4,
      `apresentação: nota cresce a 160% (${vivo160.nota} vs ${vivo100.nota})`,
    );
    assert.ok(vivo160.notaDentro, 'apresentação: nota não deve sair da área da dedução a 160%');
  } finally {
    await browser?.close();
    await editor.fechar();
  }
});

test('modo conta à parte: botão direto entre passos, seleção automática do trecho e prévia animada', { timeout: 120000 }, async () => {
  const editor = await editorDeTeste('nuwell-deducao-conta-');
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(12000);
    await page.goto(editor.base + '/scripts/fixtures/deducao.html');
    await page.getByRole('switch', { name: 'Dedução animada' }).click();
    await page.getByRole('radio', { name: /Conta à parte/ }).click();

    const centro = page.locator('.ded-previa');
    await centro.getByRole('button', { name: 'Editar fórmula do passo 1' }).click();
    const formula = page.locator('textarea[data-formula]');
    await formula.fill('\\frac{2a}{b} = 2c + 3c + 7c');
    await formula.press('Enter');
    await formula.fill('\\frac{2a}{b} = 12c');

    // Botão "+ Conta à parte" aparece diretamente entre o passo 1 e o passo 2
    const abrirConta = centro.getByRole('button', { name: 'Abrir conta à parte do passo 1' });
    await abrirConta.waitFor();
    await abrirConta.click();

    // Painel abre com a primeira etapa pré-preenchida com "12 c" e o trecho marcado automaticamente com \alvo
    const painel = centro.getByRole('group', { name: 'Conta à parte do passo 1' });
    await painel.waitFor();
    const etapa1 = painel.getByLabel('Etapa 1 da conta à parte do passo 1', { exact: true });
    assert.match(await etapa1.inputValue(), /12\s*c/);

    // Edita etapa 1 para etapa intermediária, adiciona comentário e pressiona Enter para criar etapa 2
    await etapa1.fill('5c + 7c');
    await painel.getByLabel('Comentário da etapa 1 da conta à parte do passo 1', { exact: true }).fill('Soma 2c + 3c');
    await etapa1.press('Enter');
    const etapa2 = painel.getByLabel('Etapa 2 da conta à parte do passo 1', { exact: true });
    await etapa2.waitFor();
    await etapa2.fill('12c');

    // Confere que o passo 1 recebeu \alvo automaticamente em 2c + 3c + 7c
    await centro.getByRole('button', { name: 'Editar fórmula do passo 1' }).click();
    assert.match(await formula.inputValue(), /\\alvo\{[^}]*2\s*c/);

    // Verifica na animação que avançar 1 clique abre o painel .ded-painel com a conta à parte
    await centro.getByRole('button', { name: 'Ver animação' }).click();
    await centro.locator('.tela .deducao').waitFor();
    await centro.getByRole('button', { name: 'Avançar' }).click();
    await centro.locator('.tela .ded-painel').waitFor();
  } finally {
    await browser?.close();
    await editor.fechar();
  }
});
