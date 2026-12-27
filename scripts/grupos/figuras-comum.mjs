// Apoio dos grupos de figuras (figuras*.test.mjs).

/** `abrir` que ouve os erros desde ANTES da troca de projeto (o `erros` do grupo zera depois). */
export function comCenario(grupo) {
  return async (cenario, opcoes, corpo) => {
    const { page } = grupo;
    const erros = [];
    const ouvir = (e) => erros.push(e.stack || e.message);
    page.on('pageerror', ouvir);
    try {
      await grupo.abrir(cenario, opcoes);
      await corpo(page, erros);
    } finally {
      page.off('pageerror', ouvir);
    }
  };
}

/** Desliga o modo de estrutura (é preferência do editor) e devolve como religar. */
export async function fecharEstrutura(page) {
  const botao = page.locator('#slide-estrutura-trigger');
  if ((await botao.getAttribute('aria-pressed')) !== 'true') return async () => {};
  await botao.click();
  return () => botao.click({ timeout: 3000 }).catch(() => {});
}
