// Apoio dos grupos texto-*.
/** Fecha o estúdio antes de trocar de cenário: assim o Escape de `abrir` não pede confirmação nem recarrega. */
export async function abrirLimpo(grupo, cenario, opcoes) {
  await grupo.page.evaluate(async () => (await import('/src/lib/state/editorStudio.svelte.ts')).estadoEstudio.fechar());
  const page = await grupo.abrir(cenario, opcoes);
  // A passagem pelo projeto vazio (grupo.mjs) deixa o aviso "O arquivo não abre…", que intercepta cliques.
  await page.evaluate(async () => (await import('/src/lib/projetos/autossave.svelte.ts')).autossave.fecharAviso());
  return page;
}

/** Id numérico do slide ativo (no deck do grupo ele não é 1). */
export const slideAtivo = (page) =>
  page.evaluate(async () => (await import('/src/lib/state/editor.svelte.ts')).editor.slide.id);
