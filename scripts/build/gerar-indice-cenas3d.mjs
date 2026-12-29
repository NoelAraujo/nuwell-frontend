// Gera src/lib/cenas3d/indice.ts a partir do catálogo. Rode depois de criar cenas ou mudar nomes de etapas.
//   node scripts/gerar-indice-cenas3d.mjs           grava
//   node scripts/gerar-indice-cenas3d.mjs --check   só confere (usado em scripts/cena3d.test.mjs)
import { readFile, writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
import { carregarCatalogo } from '../../mockups/formas-3d/empacotar.mjs';

const destino = new URL('../../src/lib/cenas3d/indice.ts', import.meta.url);

export async function gerarIndice() {
  const { sceneData, subjects } = await carregarCatalogo();
  const disciplinas = subjects.map(({ id, name, icon }) => ({ id, nome: name, icone: icon }));
  const cenas = subjects.flatMap((s) =>
    s.scenes.map((c) => ({
      id: c.id,
      nome: c.name,
      dica: c.hint ?? '',
      disciplina: s.id,
      etapas: sceneData(c).steps.frames.map((f) => f.name),
    })),
  );
  const texto = `// Gerado por scripts/gerar-indice-cenas3d.mjs. Não edite à mão.
import type { IdDisciplina, ResumoCena } from './tipos.ts';

export const NOMES_DAS_DISCIPLINAS: readonly { id: IdDisciplina; nome: string; icone: string }[] = ${JSON.stringify(disciplinas)};

export const CENAS: readonly ResumoCena[] = ${JSON.stringify(cenas)};
`;
  return format(texto, { ...(await resolveConfig(destino)), parser: 'typescript' });
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const novo = await gerarIndice();
  if (!process.argv.includes('--check')) await writeFile(destino, novo);
  else if (novo !== (await readFile(destino, 'utf8'))) {
    console.error('src/lib/cenas3d/indice.ts está desatualizado: rode node scripts/gerar-indice-cenas3d.mjs');
    process.exitCode = 1;
  }
}
