// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-carga.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { DISCIPLINAS } from '../../src/lib/cenas3d/tipos.ts';

// Orçamento de carga das cenas 3D: o pacote inicial do site não pode puxar o Three.js, o motor nem o catálogo.
// O build é o do site inteiro (mesma configuração, pasta temporária), porque o que importa é o grafo real de chunks.
const PESADOS = [
  ['three', '/node_modules/three/'],
  ['motor', '/src/lib/cenas3d/motor/'],
  ['catálogo', '/src/lib/cenas3d/catalog/'],
  ['montagem', '/src/lib/cenas3d/montagem.ts'],
];
const LEVES = ['/src/lib/blocos/cena3d/modelo.ts', '/src/lib/cenas3d/indice.ts'];
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const gzip = (codigo) => gzipSync(codigo).length;

/** Chunks carregados já na abertura: as entradas e tudo o que elas importam estaticamente. */
function pacoteInicial(chunks) {
  const porArquivo = new Map(chunks.map((c) => [c.fileName, c]));
  const vistos = new Set();
  const visitar = (c) => {
    if (vistos.has(c.fileName)) return;
    vistos.add(c.fileName);
    for (const nome of c.imports) visitar(porArquivo.get(nome));
  };
  chunks.filter((c) => c.isEntry).forEach(visitar);
  return [...vistos].map((nome) => porArquivo.get(nome));
}

test('o pacote inicial não importa Three.js, motor nem catálogo, e cada disciplina é um chunk próprio', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'nuwell-carga-'));
  try {
    const resultado = await build({
      logLevel: 'error',
      cacheDir: join(pasta, '.vite'),
      build: { outDir: join(pasta, 'dist'), emptyOutDir: true, write: false, reportCompressedSize: false },
    });
    const chunks = [resultado]
      .flat()
      .flatMap((r) => r.output)
      .filter((o) => o.type === 'chunk');
    const inicial = pacoteInicial(chunks);
    const modulosDe = (c) => Object.keys(c.modules).map((m) => m.replaceAll('\\', '/'));

    for (const c of inicial) {
      for (const [nome, trecho] of PESADOS) {
        const achado = modulosDe(c).find((m) => m.includes(trecho));
        assert.equal(achado, undefined, `${c.fileName} (pacote inicial) importa ${nome}: ${achado}`);
      }
    }

    const tamanhos = [['inicial (soma)', inicial.reduce((n, c) => n + gzip(c.code), 0)]];
    for (const id of DISCIPLINAS) {
      const donos = chunks.filter((c) => modulosDe(c).some((m) => m.endsWith(`/src/lib/cenas3d/catalog/${id}.js`)));
      assert.equal(donos.length, 1, `a disciplina ${id} precisa estar em um chunk só`);
      const [dono] = donos;
      assert.ok(!inicial.includes(dono), `${id} não pode estar no pacote inicial`);
      const outras = DISCIPLINAS.filter((d) => d !== id && modulosDe(dono).some((m) => m.endsWith(`/catalog/${d}.js`)));
      assert.deepEqual(outras, [], `o chunk de ${id} não pode conter outras disciplinas`);
      tamanhos.push([`disciplina ${id}`, gzip(dono.code)]);
    }
    const motor = chunks.filter((c) => modulosDe(c).some((m) => m.includes('/src/lib/cenas3d/motor/')));
    const three = chunks.filter(
      (c) => modulosDe(c).some((m) => m.includes('/node_modules/three/')) && !inicial.includes(c),
    );
    tamanhos.push(['motor (chunks com cenas3d/motor)', motor.reduce((n, c) => n + gzip(c.code), 0)]);
    tamanhos.push(['chunks com three fora do inicial (soma)', three.reduce((n, c) => n + gzip(c.code), 0)]);
    console.log('Tamanhos gzip:');
    for (const [nome, bytes] of tamanhos) console.log(`  ${nome}: ${kb(bytes)}`);

    for (const caminho of LEVES) {
      const bytes = inicial.reduce(
        (n, c) =>
          n +
          (Object.entries(c.modules).find(([m]) => m.replaceAll('\\', '/').endsWith(caminho))?.[1].renderedLength ?? 0),
        0,
      );
      console.log(`  ${caminho.split('/').pop()} no pacote inicial: ${bytes} bytes (minificado, sem gzip)`);
    }
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});
