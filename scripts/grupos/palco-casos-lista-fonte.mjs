// Caso do grupo palco (veio de scripts/listaFonte-browser.test.mjs).
import assert from 'node:assert/strict';
import { abrirMesa } from './grupo.mjs';
import { aguardarCondicao, aguardarFontes } from '../lib/aguardar.mjs';

const lista = (id) => ({ i: id, T: 'lista', d: { itens: ['Primeiro item', 'Segundo item'] } });
const texto = (id) => ({ i: id, T: 'texto', d: { texto: 'Um parágrafo curto.' } });

export const cenarios = {
  listaSo: {
    d: { categoria: 'C1' },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['l1']] },
    blocos: [lista('l1')],
  },
  textoSo: {
    d: { categoria: 'C2' },
    g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['t2']] },
    blocos: [texto('t2')],
  },
  ladoALado: {
    d: { categoria: 'C3' },
    g: { base: 'coluna', colunas: [1, 1], linhas: [1], areas: [['l3', 't3']] },
    blocos: [lista('l3'), texto('t3')],
  },
};

export function registrar(caso, _grupo) {
  caso('lista e texto: a mesma letra na mesma célula', async ({ carregar }) => {
    const { page } = await carregar('listaSo', { viewport: { width: 1440, height: 1000 } });
    await abrirMesa(page);
    await page.locator('.filmstrip .deck-slide.slide-surface').nth(2).waitFor({ state: 'attached' });
    await aguardarFontes(page);
    // Espera as fontes e o zoom da tira estabilizarem em medições sucessivas (a tira
    // tem animação infinita de skeleton, então `aguardarAssentar` não se aplica).
    await aguardarCondicao(
      page,
      () => {
        const medida = [...document.querySelectorAll('.filmstrip .deck-slide.slide-surface')]
          .map((slide) => {
            const lista = slide.querySelector('.d-list li');
            const texto = slide.querySelector('[data-block-type="texto"] p');
            const tamanho = (el) => (el ? parseFloat(getComputedStyle(el).fontSize) : 0);
            return `${tamanho(lista)}|${tamanho(texto)}|${slide.style.zoom}|${slide.getBoundingClientRect().width}`;
          })
          .join('//');
        const anterior = window.__medidaFonteAnterior;
        window.__medidaFonteAnterior = medida;
        window.__medidaFonteEstavel = anterior === medida ? (window.__medidaFonteEstavel ?? 0) + 1 : 0;
        return window.__medidaFonteEstavel >= 2;
      },
      undefined,
      { mensagem: 'as fontes e o layout da tira não estabilizaram' },
    );
    // Tamanho efetivo (fonte × zoom do encaixe), por slide da tira.
    const medidas = await page.evaluate(() =>
      [...document.querySelectorAll('.filmstrip .deck-slide.slide-surface')].map((slide) => {
        const medir = (seletor) => {
          const el = slide.querySelector(seletor);
          if (!el) return null;
          const zoom = Number(el.closest('section > *')?.style.zoom || 1);
          return parseFloat(getComputedStyle(el).fontSize) * zoom;
        };
        return { lista: medir('.d-list li'), texto: medir('[data-block-type="texto"] p') };
      }),
    );
    const perto = (a, b) => Math.abs(a - b) / b < 0.03;
    assert.ok(
      perto(medidas[0].lista, medidas[1].texto),
      `lista sozinha ${medidas[0].lista} × texto sozinho ${medidas[1].texto}`,
    );
    assert.ok(
      perto(medidas[2].lista, medidas[2].texto),
      `lado a lado: lista ${medidas[2].lista} × texto ${medidas[2].texto}`,
    );
  });
}
