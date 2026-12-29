// Entrada do aluno nos testes de navegador. Quando a URL já traz o código (`/join?code=...` ou
// `/join/<código>`), o aluno entra automaticamente sem passar pelo formulário. O servidor atribui
// um animal e o aluno pode trocá-lo depois; se um nome for dado, este auxiliar usa a troca de nome.

/**
 * @param {import('playwright').Page} pagina aluno já navegando para `/join?code=...` ou `/join/<código>`
 * @param {string} [nome] nome desejado (omitido = fica com o animal)
 */
export async function entrarComoAluno(pagina, nome) {
  await pagina.locator('.student-header .nome').waitFor({ timeout: 20000 });
  if (!nome) return;
  await pagina.getByRole('button', { name: 'Trocar nome' }).click({ timeout: 15000 });
  await pagina.getByLabel('Novo nome').fill(nome);
  await pagina.getByRole('button', { name: 'Salvar' }).click();
  try {
    await pagina.locator('.student-header .nome', { hasText: nome }).waitFor({ timeout: 15000 });
  } catch (erro) {
    const cabecalho = await pagina
      .locator('.student-header')
      .innerText()
      .catch(() => '<sem cabeçalho>');
    throw new Error(`troca de nome não concluída. Cabeçalho: ${cabecalho}`, { cause: erro });
  }
}
