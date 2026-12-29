// MEMÓRIA: não remover este import. Use npm test -- scripts/beamer-composto.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';
import { criarImportador } from '../../vite/importacao.ts';
import { abrir } from '../../src/lib/deck/ndjson.ts';

test('ZIP composto original importa todos os recursos editáveis e reabre com a mesma semântica', async () => {
  const zip = await readFile(new URL('../../test-fixtures/beamer/composto-zips.zip', import.meta.url));
  const root = await mkdtemp(join(tmpdir(), 'beamer-composto-'));
  try {
    const importer = criarImportador(root);
    const preview = await importer.preparar({
      arquivos: [{ nome: 'composto-zips.zip', base64: zip.toString('base64') }],
    });
    const saved = await importer.gravar(preview.token);
    const opened = abrir(await readFile(join(root, 'projetos', saved.nome, 'deck.ndjson'), 'utf8'));
    assert.equal(opened.ok, true, opened.erro);
    const slides = opened.deck.slides;
    assert.equal(slides.length, 12);
    assert.equal(
      slides.flatMap((s) => s.blocks).filter((b) => b.type === 'fonte').length,
      0,
      'nenhum recurso exigido deve ser substituído por fonte',
    );
    const capa = slides[0].blocks.find((b) => b.type === 'titulo');
    assert.equal(capa.data.titulo, 'Taylor Swift: Demo Beamer Modular');
    assert.match(capa.data.subtitulo, /Arquivo principal com \\input para validar compatibilidade/);
    assert.ok(!capa.data.subtitulo.includes('\\today'), '\\today não vaza literal na capa');
    const list = slides[1].blocks.find((b) => b.type === 'lista');
    assert.equal(list.data.itens.length, 4);
    assert.match(list.data.itens[1], /\\input/);
    assert.match(list.data.itens[3], /\\citep/);
    assert.equal(slides[1].referencias?.length ?? 0, 0, 'exemplo literal de citep não cria referência');
    assert.equal(slides[10].blocks.find((b) => b.type === 'lista').data.itens.length, 3);
    assert.equal(slides[10].referencias.length, 3);
    assert.equal(slides[6].referencias.length, 2);
    const boxes = slides[7].blocks.filter((b) => b.type === 'caixa');
    assert.equal(boxes.length, 2);
    assert.equal(boxes[1].data.estilo, 'exemplo');
    assert.ok(boxes.every((b) => b.data.conteudo.some((p) => p.tipo === 'equacao')));
    const tikz = slides[8].blocks.find((b) => b.type === 'figura');
    assert.match(tikz.data.tikz, /\\begin\{tikzpicture\}/);
    assert.match(tikz.data.tikz, /\\node/);
    assert.equal(tikz.data.imagem, '');
    assert.equal(
      preview.diagnosticos.some((d) => /Imagem ausente/.test(d.mensagem)),
      false,
      'TikZ não é tratado como arquivo de imagem',
    );
    const code = slides[9].blocks.find((b) => b.type === 'codigo');
    assert.equal(code.data.linguagem, 'Python');
    assert.match(code.data.codigo, /avg_year/);
    assert.equal(
      slides[11].blocks.filter((b) => b.type === 'citacao').length,
      3,
      'bibliographystyle não duplica a lista de referências',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test('TikZ mantém bibliotecas do preâmbulo e não expande macros dentro de código literal', () => {
  const result = converterBeamer(
    String.raw`\usetikzlibrary{arrows.meta,positioning}\begin{frame}{Diagrama}\begin{tikzpicture}\node{A};\end{tikzpicture}\end{frame}`,
  );
  assert.match(
    result.deck.slides[0].blocks.find((b) => b.type === 'figura').data.tikz,
    /\\usetikzlibrary\{arrows.meta,positioning\}/,
  );
});
