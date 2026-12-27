/**
 * Apoio dos grupos de interface. Vários casos mexem em preferências (localStorage) e em estado de
 * módulo (idioma, painéis, componentes montados), que sobrevivem à troca de projeto. Antes de cada
 * caso o armazenamento é zerado e o app recarregado num deck válido do grupo: o caso parte do mesmo
 * estado de um navegador novo, sem abrir outro Chrome.
 */
import test from 'node:test';
import { criarGrupo, assert, aguardarCondicao } from './grupo.mjs';

export function criarGrupoDeInterface(nome, cenarios) {
  const grupo = criarGrupo(nome, cenarios);
  let referencia;
  let estruturaAberta;

  async function zerar() {
    const { page } = grupo;
    // Uma cópia do deck que nenhum caso edita: carregar o app nela não mostra erro nem muda padrões.
    referencia ??= (await grupo.abrir(Object.keys(cenarios)[0])).url();
    await page
      .evaluate(async () => {
        await (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.flush();
      })
      .catch(() => {});
    await page.emulateMedia({ reducedMotion: null });
    // Página da mesma origem sem o app: nada regrava preferências ao sair enquanto apagamos.
    await page.goto(new URL('/package.json', referencia).href);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.goto(referencia, { waitUntil: 'networkidle' });
    await page.locator('#main-preview [data-block]').first().waitFor();
    estruturaAberta = await page.locator('#slide-estrutura-trigger').getAttribute('aria-pressed');
  }

  // grupo.abrir passa pelo deck-base vazio, que não abre: a faixa de erro fica na tela e
  // intercepta cliques. Fecha como o usuário fecharia.
  async function abrir(cenario, opcoes) {
    const page = await grupo.abrir(cenario, opcoes);
    await page.evaluate(async () => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.fecharAviso());
    await page.locator('.aviso-do-arquivo').waitFor({ state: 'detached' });
    // A passagem pelo deck vazio também fecha a Estrutura: volta ao estado de um carregamento novo.
    const estrutura = page.locator('#slide-estrutura-trigger');
    if ((await estrutura.getAttribute('aria-pressed')) !== estruturaAberta) await estrutura.click();
    return page;
  }

  const caso = (titulo, corpo) =>
    test(titulo, { timeout: 120_000 }, async (t) => {
      await zerar();
      await corpo({
        t,
        abrir,
        page: grupo.page,
        erros: grupo.erros,
        semErros: () => assert.deepEqual(grupo.erros, []),
      });
    });

  return { caso, grupo };
}

/** O NDJSON inteiro do editor. */
export const ndjson = (page) =>
  page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.paraNDJSON());

/** A linha NDJSON de um bloco, já interpretada. */
export const linhaDoBloco = (page, id) =>
  page.evaluate(async (id) => {
    const { editor } = await import('/src/lib/state/editor.svelte.ts');
    const linha = editor
      .paraNDJSON()
      .split('\n')
      .find((texto) => texto && JSON.parse(texto).i === id);
    return linha ? JSON.parse(linha) : null;
  }, id);

export { assert, aguardarCondicao };
