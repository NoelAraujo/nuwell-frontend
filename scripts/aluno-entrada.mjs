// Entrada do aluno nos testes de navegador. O formulário de entrada não pede mais nome: o servidor
// atribui um animal e o aluno pode trocá-lo depois. Este auxiliar entra na sessão e, se um nome for
// dado, usa a própria troca de nome da tela (assim a troca também é exercitada).

/**
 * @param {import('playwright').Page} pagina aluno já em /join, com o campo de código preenchido
 * @param {string} [nome] nome desejado (omitido = fica com o animal)
 */
export async function entrarComoAluno(pagina, nome) {
  await pagina.getByRole('button', { name: 'Entrar na sessão' }).click();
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
