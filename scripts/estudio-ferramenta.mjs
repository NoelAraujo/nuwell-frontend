/**
 * Abre uma ferramenta do estúdio de blocos pela lista suspensa do painel, como o usuário faz.
 * Compartilhado pelos testes de navegador: a navegação do estúdio muda aqui, e não em cada teste.
 *
 * @param {import('playwright').Locator} dialog janela aberta do estúdio
 * @param {string} id identificador da ferramenta (`data-tool`)
 * @param {{ teclado?: boolean }} [opcoes] `teclado`: usa Enter em vez do mouse
 */
export async function abrirFerramentaDoEstudio(dialog, id, { teclado = false } = {}) {
  const acionar = (alvo) => (teclado ? alvo.press('Enter') : alvo.click());
  await abrirListaDeFerramentas(dialog, { teclado });
  await acionar(dialog.locator(`[data-options-open="${id}"]`));
  await dialog.locator(`.studio-options-detail > [data-tool="${id}"]`).waitFor();
}

/** Só abre a lista, para conferir o que ela oferece. */
export async function abrirListaDeFerramentas(dialog, { teclado = false } = {}) {
  const lista = dialog.locator('.studio-picker-trigger');
  await lista.waitFor();
  if ((await lista.getAttribute('aria-expanded')) === 'true') return;
  await (teclado ? lista.press('Enter') : lista.click());
}
