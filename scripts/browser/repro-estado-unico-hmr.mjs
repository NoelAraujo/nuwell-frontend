// Regressão de "Configurar bloco não abre o estúdio" (2026-11-12): gravar um
// `deck.ndjson` não pode carimbar a cadeia `slides.ts` → `editor.svelte.ts` com
// timestamp de HMR. Com o carimbo, todo pedaço baixado DEPOIS (a barra do bloco,
// o estúdio — ambos sob demanda) importa `editor.svelte.ts?t=…`: nasce um segundo
// `editor`, com o deck inicial, e o estúdio procura o bloco no deck errado.
// Não usa navegador: pergunta ao servidor o que ele entrega.
// Rodar: node scripts/repro-estado-unico-hmr.mjs
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const projeto = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const temporario = await mkdtemp(join(tmpdir(), 'nuwell-estado-unico-'));
const deck = (titulo) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: titulo },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'TESTE', rodape: '' },
      g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['titulo']], rolagem: true },
    },
    { i: 'titulo', T: 'titulo', d: { titulo, subtitulo: '' } },
  ]
    .map((linha) => JSON.stringify(linha))
    .join('\n') + '\n';
const PEDACOS = ['/src/lib/components/BlockQuickPill.svelte', '/src/lib/block-studio/BlockStudioDialog.svelte'];

let servidor;
try {
  await Promise.all(
    ['src', 'vite', 'vite.config.ts', 'svelte.config.js', 'index.html', 'package.json', 'tsconfig.json'].map(
      (arquivo) => cp(join(projeto, arquivo), join(temporario, arquivo), { recursive: true }),
    ),
  );
  await symlink(join(projeto, 'node_modules'), join(temporario, 'node_modules'), 'dir');
  await symlink(join(projeto, 'mockups'), join(temporario, 'mockups'), 'dir');
  await mkdir(join(temporario, 'projetos', 'um'), { recursive: true });
  await writeFile(join(temporario, 'projetos', 'um', 'deck.ndjson'), deck('Um'));
  servidor = await createServer({
    root: temporario,
    configFile: join(temporario, 'vite.config.ts'),
    cacheDir: join(temporario, '.vite-cache'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  });
  await servidor.listen();
  const base = `http://127.0.0.1:${servidor.httpServer.address().port}`;
  const baixar = async (caminho) => await (await fetch(base + caminho)).text();
  const importaEditorCarimbado = (codigo) => /editor\.svelte\.ts\?t=\d+/.test(codigo);

  // A página carrega o estado e o primeiro pedaço…
  await baixar('/src/lib/state/editor.svelte.ts');
  assert.ok(!importaEditorCarimbado(await baixar(PEDACOS[0])), 'antes de gravar não há carimbo');

  // …o autosave grava o deck, e um projeto novo é importado (muda o glob).
  const grafo = servidor.environments.client.moduleGraph;
  const esperarWatcher = () => new Promise((pronto) => setTimeout(pronto, 600));
  await writeFile(join(temporario, 'projetos', 'um', 'deck.ndjson'), deck('Um, editado'));
  await esperarWatcher();
  await mkdir(join(temporario, 'projetos', 'dois'), { recursive: true });
  await writeFile(join(temporario, 'projetos', 'dois', 'deck.ndjson'), deck('Dois'));
  await esperarWatcher();

  const editor = await grafo.getModuleByUrl('/src/lib/state/editor.svelte.ts');
  assert.equal(editor?.lastHMRTimestamp, 0, 'gravar o deck não carimba o módulo de estado');
  for (const pedaco of PEDACOS) {
    assert.ok(
      !importaEditorCarimbado(await baixar(pedaco)),
      `${pedaco} importa o MESMO editor da página depois de gravar`,
    );
  }
  // O que a correção antiga garantia continua valendo: a próxima abertura vê o disco.
  const slides = await baixar('/src/lib/data/slides.ts');
  assert.ok(slides.includes('/projetos/dois/deck.ndjson'), 'o glob passa a incluir o projeto criado');
  const cru = await baixar('/projetos/um/deck.ndjson?raw');
  assert.ok(cru.includes('Um, editado'), 'o deck em cache é o do disco');
  console.log('ok: gravar/criar deck não duplica o estado do editor; cache do deck atualizado.');
} finally {
  await servidor?.close();
  await rm(temporario, { recursive: true, force: true });
}
