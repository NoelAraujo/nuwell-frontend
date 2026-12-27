/**
 * Apoio dos grupos de fundos (contorna o que grupo.mjs ainda não oferece): imagens na pasta do
 * projeto, recarregar para lê-las e desfazer o estado que sobrevive à troca de projeto.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

/** Capturas dos casos: fora do repositório (os originais escrevem em docs/evidencias). */
export const EVIDENCIAS = join(tmpdir(), 'nuwell-grupo-fundos-evidencias');

/**
 * `grupo.abrir` com o que os originais tinham: imagens em `imagens/`, referências
 * `/api/projetos/demo/` apontando para o projeto da vez e o tempo limite de cada teste.
 */
export async function preparar(grupo, cenarios, nome, { viewport, imagens, tempoLimite = 30_000 } = {}) {
  await grupo.page.evaluate(() => localStorage.clear());
  const page = await grupo.abrir(nome, { viewport });
  const pasta = dirname(grupo.arquivo);
  const projeto = basename(pasta);
  const indice = Object.keys(cenarios).indexOf(nome);
  const texto = await readFile(grupo.arquivo, 'utf8');
  const trocar = texto.includes('/api/projetos/demo/');
  if (imagens || trocar) {
    await mkdir(join(pasta, 'imagens'), { recursive: true });
    for (const [arquivo, conteudo] of Object.entries(imagens ?? {}))
      await writeFile(join(pasta, 'imagens', arquivo), conteudo);
    if (trocar) await writeFile(grupo.arquivo, texto.replaceAll('/api/projetos/demo/', `/api/projetos/${projeto}/`));
    // Recarrega: o primeiro desenho aconteceu sem as imagens e o app guarda a falha em memória.
    await page.goto(new URL(`/?projeto=${projeto}`, page.url()).href, { waitUntil: 'networkidle' });
    await page.evaluate(async (i) => {
      (await import('/src/lib/state/editor.svelte.ts')).editor.active = i;
    }, indice);
    await page.locator(`#main-preview [data-block="${cenarios[nome].blocos[0].i}"]`).waitFor();
  }
  page.setDefaultTimeout(tempoLimite);
  return { page, pasta, projeto, indice, url: new URL(`/?projeto=${projeto}`, page.url()).href };
}

/** Registra o caso e, passando ou falhando, desfaz mídia emulada e rotas. */
export function caso(grupo, titulo, corpo) {
  grupo.caso(titulo, async () => {
    try {
      await corpo();
    } finally {
      await grupo.page.emulateMedia({ media: null, reducedMotion: 'no-preference' });
      await grupo.page.unrouteAll({ behavior: 'ignoreErrors' });
      await grupo.page.evaluate(() => {
        delete document.hidden;
        delete document.visibilityState;
        localStorage.clear();
      });
    }
  });
}
