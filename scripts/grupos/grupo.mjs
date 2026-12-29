/**
 * Base dos testes agrupados: UMA página e UM deck por grupo, com um slide por cenário.
 * Cada caso recebe uma cópia limpa do deck sem recarregar a página. Ver LEIAME.md.
 */
import '../exigir-limite-memoria.mjs';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { chromium } from 'playwright';
import { aguardarCondicao, aguardarFontes } from '../lib/aguardar.mjs';
import { editorDeTeste } from '../lib/editor-de-teste.mjs';

/**
 * @param {string} nome nome curto do grupo
 * @param {Record<string, {blocos: object[], d?: object, g?: object}>} cenarios um slide por chave.
 *   Os ids de bloco devem ser únicos no deck. Sem `g`, os blocos ficam empilhados.
 */
export function criarGrupo(nome, cenarios) {
  const nomes = Object.keys(cenarios);
  const deck =
    [
      { f: 'nuwell/deck/1', v: 3, t: nome },
      ...nomes.flatMap((chave, n) => {
        const { blocos, d = {}, g } = cenarios[chave];
        return [
          {
            i: `s${String(n + 1).padStart(7, '0')}`,
            T: 'slide',
            d,
            g: g ?? { base: 'coluna', colunas: [1], linhas: blocos.map(() => 1), areas: blocos.map((b) => [b.i]) },
          },
          ...blocos,
        ];
      }),
    ]
      .map((registro) => JSON.stringify(registro))
      .join('\n') + '\n';

  const grupo = { page: null, erros: [], arquivo: '' };
  let editor, browser;
  let numero = 0;

  before(async () => {
    editor = await editorDeTeste(`nuwell-grupo-${nome}-`);
    await writeFile(join(editor.pasta, 'deck.ndjson'), '{"f":"nuwell/deck/1","v":3,"t":"Base"}\n');
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    // Contexto explícito: um caso pode abrir outra aba (ex.: o HTML exportado) com `page.context()`.
    const contexto = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    grupo.page = await contexto.newPage();
    grupo.page.on('pageerror', (e) => grupo.erros.push(e.stack || e.message));
    await grupo.page.goto(editor.url, { waitUntil: 'networkidle' });
  });
  after(async () => {
    await browser?.close();
    await editor?.fechar();
  });

  const trocarDeProjeto = (destino) =>
    grupo.page.evaluate(
      async ([base, destino]) => {
        (await import('/src/lib/state/editorStudio.svelte.ts')).estadoEstudio.fechar();
        (await import('/src/lib/zoom/contentScale.svelte.ts')).contentScale.set(1);
        const { autossave } = await import('/src/lib/projetos/autossave.svelte.ts');
        await autossave.abrirProjetoExistente(base); // o vazio não abre um deck, só solta o anterior
        return autossave.abrirProjetoExistente(destino);
      },
      [editor.projeto, destino],
    );

  /** Grava uma cópia intacta do deck num projeto novo (vira `grupo.arquivo`). Devolve o nome dele. */
  grupo.novaCopia = async () => {
    const projeto = `${editor.projeto}-${++numero}`;
    const pasta = join(editor.pasta, '..', projeto);
    await mkdir(pasta, { recursive: true });
    grupo.arquivo = join(pasta, 'deck.ndjson');
    await writeFile(grupo.arquivo, deck);
    return projeto;
  };

  /** Endereço do editor num projeto do grupo. */
  grupo.url = (projeto) => `${editor.base}/?projeto=${projeto}`;

  /** Abre uma cópia nova do deck do grupo no slide do cenário. Devolve a página. */
  grupo.abrir = async (cenario, { viewport = { width: 1440, height: 960 } } = {}) => {
    const indice = nomes.indexOf(cenario);
    assert.ok(indice >= 0, `cenário desconhecido: ${cenario}`);
    const { page } = grupo;
    const projeto = await grupo.novaCopia();
    page.setDefaultTimeout(10_000);
    await page.setViewportSize(viewport);
    for (let i = 0; i < 3 && (await page.locator('dialog[open]').count()); i++) await page.keyboard.press('Escape');
    // Janela que não fechou com Escape: recarregar é mais barato que contaminar o próximo caso.
    if (await page.locator('dialog[open]').count()) await page.goto(editor.url, { waitUntil: 'networkidle' });
    await page.keyboard.press('Escape');
    assert.ok(await trocarDeProjeto(projeto), `o projeto ${projeto} não abriu`);
    const editando = page.locator('#slide-edit-trigger[aria-pressed=true]');
    while (await editando.count()) await editando.click();
    await page.evaluate(async (indice) => {
      const { editor } = await import('/src/lib/state/editor.svelte.ts');
      editor.active = indice;
    }, indice);
    await page.locator(`#main-preview [data-block="${cenarios[cenario].blocos[0].i}"]`).waitFor();
    grupo.erros.length = 0;
    return page;
  };

  /** Grava o deck da vez e recarrega a página nele, para provar persistência. */
  grupo.recarregar = async () => {
    const { page } = grupo;
    await page.evaluate(async () => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.flush());
    const url = new URL(editor.url);
    url.searchParams.set('projeto', basename(dirname(grupo.arquivo)));
    await page.goto(url.href, { waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block]').first().waitFor();
  };

  grupo.caso = (titulo, corpo) => test(titulo, { timeout: 120_000 }, () => corpo(grupo));
  return grupo;
}

export { assert, aguardarCondicao, aguardarFontes };

/** Abre a mesa antes dos testes que dependem de slides montados nas miniaturas. */
export async function abrirMesa(page) {
  const toggle = page.locator('.mesa-title');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await page.locator('#filmstrip-items').waitFor({ state: 'visible' });
}

/** Fecha a mesa para que a camada flutuante não intercepte interações no palco. */
export async function fecharMesa(page) {
  const toggle = page.locator('.mesa-title');
  if ((await toggle.getAttribute('aria-expanded')) !== 'false') await toggle.click();
  await page.locator('#filmstrip-items').waitFor({ state: 'hidden' });
}
