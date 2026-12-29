/** Integração do ZIP Taylor real; grava apenas em uma pasta temporária. */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarImportador } from '../../vite/importacao.ts';
import { abrir } from '../../src/lib/deck/ndjson.ts';

// Corpus externo opcional: BEAMER_TAYLOR_ZIP aponta o ZIP; sem ele usa a fixture mínima do repositório.
const zipPath = process.env.BEAMER_TAYLOR_ZIP || 'test-fixtures/beamer/composto-zips.zip';
const zip = await readFile(zipPath).catch(() => {
  throw new Error(
    `Fixture Taylor não encontrada: ${zipPath}. Defina BEAMER_TAYLOR_ZIP ou restaure test-fixtures/beamer/composto-zips.zip.`,
  );
});
const root = await mkdtemp(join(tmpdir(), 'nuwell-taylor-e2e-'));
try {
  const importer = criarImportador(root);
  const preview = await importer.preparar({ arquivos: [{ nome: 'taylor.zip', base64: zip.toString('base64') }] });
  const saved = await importer.gravar(preview.token);
  const result = abrir(saved.texto);
  assert.equal(result.ok, true, result.ok ? '' : result.erro);
  const deck = result.deck;
  assert.equal(deck.slides.length, 12);
  const expectedFigures = new Map([
    [4, 4],
    [5, 2],
    [6, 2],
  ]);
  for (const [number, count] of expectedFigures) {
    assert.equal(
      deck.slides[number - 1].blocks.filter((block) => block.type === 'figura' && block.data.tikz === undefined).length,
      count,
      `slide ${number}`,
    );
  }
  const figures = deck.slides.flatMap((slide) =>
    slide.blocks.filter((block) => block.type === 'figura' && block.data.tikz === undefined),
  );
  const media = [...new Set(figures.map((block) => decodeURIComponent(block.data.imagem.split('/').at(-1))))];
  assert.equal(figures.length, 8);
  assert.match(deck.slides[8].blocks.find((block) => block.type === 'figura').data.tikz, /\\begin\{tikzpicture\}/);
  assert.equal(media.length, 4);
  const imageDir = join(root, 'projetos', preview.nome, 'imagens');
  const mediaBytes = await Promise.all(media.map(async (name) => (await stat(join(imageDir, name))).size));
  assert.ok(mediaBytes.every((size) => size > 0));
  const table = deck.slides[6].blocks.find((block) => block.type === 'tabela');
  assert.ok(table, 'slide 7 precisa ter uma tabela nativa');
  assert.deepEqual(table.data.cabecalhos, ['Ano', 'Marco', 'Observação']);
  assert.equal(table.data.linhas.length, 4);
  assert.deepEqual(
    table.data.linhas.map((row) => row[0]),
    ['2006', '2014', '2020', '2023+'],
  );
  assert.equal(deck.slides[3].grid.colunas.length, 2);
  assert.equal(deck.slides[4].grid.colunas.length, 2);
  assert.equal(deck.slides[5].grid.colunas.length, 2);
  assert.equal(
    preview.diagnosticos.some((item) => /Imagem ausente|ambígua|Formato de imagem/.test(item.mensagem)),
    false,
  );
  assert.equal(
    preview.diagnosticos.some((item) => item.mensagem.includes('Equação sem fechamento')),
    false,
  );
  const reopened = abrir(await readFile(join(root, 'projetos', preview.nome, 'deck.ndjson'), 'utf8'));
  assert.equal(reopened.ok, true);
  assert.equal(
    reopened.deck.slides
      .flatMap((slide) => slide.blocks)
      .filter((block) => block.type === 'figura' && block.data.tikz === undefined).length,
    8,
  );
  console.log(
    JSON.stringify(
      {
        resultado: 'PASS',
        slides: 12,
        figuras: 8,
        arquivosDeImagem: 4,
        bytesDasImagens: mediaBytes,
        tabela: '3 colunas × 4 linhas',
        reabertura: 'PASS',
        avisos: preview.diagnosticos.map((item) => item.mensagem),
      },
      null,
      2,
    ),
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
