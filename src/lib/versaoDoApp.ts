// Cada publicação troca os nomes dos arquivos do site e apaga os antigos. Uma aba aberta antes
// dela não consegue mais baixar o que carrega sob demanda (exportar PDF, estúdio do bloco…):
// tentar de novo falha sempre. Só recarregar a página resolve.

const SCRIPT_PRINCIPAL = /\/assets\/main-[\w-]+\.js/;

/**
 * O servidor já entrega uma versão do app diferente da desta aba? Compara o script principal.
 * Sem rede, ou no modo de desenvolvimento (sem `/assets/main-*.js`), responde `false`: nesses
 * casos a falha não se resolve recarregando.
 */
export async function haVersaoNova(): Promise<boolean> {
  const atual = [...document.scripts].map((script) => SCRIPT_PRINCIPAL.exec(script.src)?.[0]).find(Boolean);
  if (!atual) return false;
  try {
    const resposta = await fetch('/editor', { cache: 'no-store' });
    if (!resposta.ok) return false;
    const novo = SCRIPT_PRINCIPAL.exec(await resposta.text())?.[0];
    return Boolean(novo && novo !== atual);
  } catch {
    return false;
  }
}

/**
 * Depois de uma falha ao baixar parte do app: se for por uma versão nova publicada, avisa,
 * grava o que estiver pendente e recarrega. Devolve `false` quando a falha é outra.
 */
export async function recarregarSeVersaoNova(
  avisar: (texto: string) => void,
  gravar: () => Promise<unknown>,
  { recarregar = () => location.reload(), portugues = true } = {},
): Promise<boolean> {
  if (!(await haVersaoNova())) return false;
  avisar(
    portugues ? 'O Nuwell foi atualizado. Recarregando a página…' : 'Nuwell was updated. Reloading the page…',
  );
  await gravar().catch(() => undefined);
  recarregar();
  return true;
}
