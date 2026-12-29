// Apoio dos grupos 3D (ver tresd.test.mjs e tresd-blocos.test.mjs).
import { basename, dirname } from 'node:path';
import { chromium } from 'playwright';
import { aguardarCondicao } from '../lib/aguardar.mjs';

// grupo.mjs abre o Chrome sem as opções de GPU que os testes 3D originais usam: acrescenta aqui.
const lancar = chromium.launch.bind(chromium);
chromium.launch = (opcoes = {}) =>
  lancar({
    ...opcoes,
    args: [
      ...(opcoes.args ?? []),
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--use-angle=gl',
      '--enable-unsafe-swiftshader',
    ],
  });

/** Nome e pasta do projeto aberto pelo último `abrir`. */
export const projetoDe = (grupo) => {
  const pasta = dirname(grupo.arquivo);
  return { pasta, nome: basename(pasta) };
};

export const irPara = async (page, indice) => {
  await page.evaluate(async (indice) => {
    (await import('/src/lib/state/editor.svelte.ts')).editor.active = indice;
  }, indice);
};

/** Recarrega o projeto aberto, para os casos que provam o que (não) é baixado numa página nova. */
export async function fresco(page) {
  const indice = await page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.active);
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('#main-preview').waitFor();
  await irPara(page, indice);
}

/** Tira o bloco de preenchimento do cenário: o original partia de um slide vazio. */
export async function esvaziarSlide(page, id) {
  await page.evaluate(async (id) => {
    (await import('/src/lib/state/editor.svelte.ts')).editor.removeBlock(id);
  }, id);
  await page.locator(`#main-preview [data-block="${id}"]`).waitFor({ state: 'detached' });
}

/** Guarda o localStorage e devolve a função que o restaura e recarrega a página. */
export async function guardarPreferencias(page) {
  const antes = await page.evaluate(() => Object.entries(localStorage));
  return async () => {
    // O projeto ativo do caso continua na URL; o próximo `abrir` troca de projeto.
    await page.evaluate((antes) => {
      localStorage.clear();
      for (const [chave, valor] of antes) localStorage.setItem(chave, valor);
    }, antes);
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#main-preview').waitFor();
  };
}

export { aguardarCondicao };
