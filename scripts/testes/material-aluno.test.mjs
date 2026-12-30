// MEMÓRIA: não remover este import. Execute via npm test -- scripts/testes/material-aluno.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/guias/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { apagarBloco } from '../../src/lib/deck/editar.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { abrir, idDeSlide, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { transacao } from '../../src/lib/deck/operacoes.ts';
import { deckParaMarkdown, reconciliarMarkdownNoDeck } from '../../src/lib/markdown/index.ts';
import { prepararReparticao } from '../../src/lib/blocos/timeline/repartir.ts';

const nota = (id, blockId, texto = `texto de ${id}`) => ({ id, ...(blockId && { blockId }), cat: 'explicacao', texto });

function slide(id, textos, material) {
  const blocks = textos.map((texto, i) => {
    const bloco = blocoNovo('texto', `txt${id}${i}`);
    bloco.data.texto = texto;
    return bloco;
  });
  return {
    id,
    number: `0${id}`,
    category: `Parte ${id}`,
    footer: '',
    credit: '',
    square: false,
    layout: 'coluna',
    grid: { colunas: [1], linhas: blocks.map(() => 1), areas: blocks.map((b) => [b.id]) },
    blocks,
    ...(material && { material }),
  };
}

const textoDoDeck = () =>
  paraNDJSON({
    titulo: 'Aula',
    slides: [
      slide(1, ['Primeiro texto', 'Segundo texto'], [nota('m1', 'txt10'), nota('m2', 'txt11'), nota('m3')]),
      slide(2, ['Outro slide'], [nota('m4', 'txt20')]),
    ],
  });

function deck() {
  const aberto = abrir(textoDoDeck());
  assert.equal(aberto.ok, true, aberto.erro);
  return aberto.deck;
}

for (const modo of ['limpo', 'completo']) {
  test(`Markdown ${modo}: editar um texto mantém os comentários de todos os slides`, () => {
    const antes = deck();
    const { texto } = deckParaMarkdown(antes, { modo });
    const volta = reconciliarMarkdownNoDeck(antes, texto.replace('Primeiro texto', 'Texto novo'), { modo });
    assert.equal(volta.ok, true, JSON.stringify(volta.diagnosticos));
    assert.equal(volta.deck.slides[0].blocks[0].data.texto, 'Texto novo');
    assert.deepEqual(
      volta.deck.slides.map((s) => s.material),
      antes.slides.map((s) => s.material),
    );
  });

  test(`Markdown ${modo}: apagar um bloco deixa a nota dele como texto livre`, () => {
    const antes = deck();
    const { texto } = deckParaMarkdown(antes, { modo });
    const semBloco =
      modo === 'completo'
        ? texto
            .replace(/:::texto #txt10[\s\S]*?\n:::\n/, '')
            .replace('  txt10\n', '')
            .replace('linhas: 1, 1', 'linhas: 1')
        : texto.replace('Primeiro texto\n', '');
    assert.notEqual(semBloco, texto, 'o bloco precisa sair do Markdown');
    const volta = reconciliarMarkdownNoDeck(antes, semBloco, { modo });
    assert.equal(volta.ok, true, JSON.stringify(volta.diagnosticos));
    const [primeiro] = volta.deck.slides;
    const ids = new Set(primeiro.blocks.map((b) => b.id));
    assert.equal(ids.size, 1);
    assert.deepEqual(
      primeiro.material.map((m) => m.id),
      ['m1', 'm2', 'm3'],
    );
    for (const m of primeiro.material) assert.ok(!m.blockId || ids.has(m.blockId), `${m.id} aponta para bloco apagado`);
  });
}

test('apagar o bloco pelo editor ou por operação solta a nota sem perdê-la', () => {
  const esperado = [nota('m1'), nota('m2', 'txt11'), nota('m3')];
  const antes = deck();
  assert.deepEqual(apagarBloco(antes.slides[0], 'txt10').slide.material, esperado);
  const r = transacao(antes, [{ op: 'remove', s: idDeSlide(1), i: 'txt10' }]);
  assert.equal(r.ok, true, r.erro);
  assert.deepEqual(r.deck.slides[0].material, esperado);
  assert.equal('material' in apagarBloco(slide(3, ['a', 'b']), 'txt30').slide, false);
});

test('repartir a linha do tempo não copia as notas para os slides novos', () => {
  const base = slide(1, ['x']);
  const linha = blocoNovo('timeline', 'tempo');
  linha.data.eventos = [1, 2, 3, 4].map((n) => ({ quando: String(n), titulo: `E${n}`, texto: '' }));
  Object.assign(base, {
    blocks: [linha],
    grid: { colunas: [1], linhas: [1], areas: [['tempo']] },
    material: [nota('m1', 'tempo')],
  });
  const plano = prepararReparticao([base], base.id, linha, { slides: 2 });
  assert.equal(plano.novos.length, 1);
  assert.equal(plano.novos[0].material, undefined);
});

test('nuwell.py aceita os comentários e recusa os malformados', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'nuwell-material-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await copyFile(new URL('../../vite/templates/nuwell.py', import.meta.url), join(dir, 'nuwell.py'));
  await writeFile(join(dir, 'deck.schema.json'), JSON.stringify(ESQUEMA_REGISTROS));
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
  delete env.NUWELL_URL;
  const conferir = async (texto) => {
    await writeFile(join(dir, 'deck.ndjson'), texto);
    return spawnSync('python3', [join(dir, 'nuwell.py'), 'conferir'], { cwd: dir, env, encoding: 'utf8' });
  };
  const bom = await conferir(textoDoDeck());
  assert.equal(bom.status, 0, bom.stdout + bom.stderr);
  const ruim = textoDoDeck().replace('"cat":"explicacao"', '"cat":"outra"');
  assert.equal((await conferir(ruim)).status, 1);
  assert.equal(abrir(ruim).ok, false, 'o codec do editor recusa o mesmo arquivo');
});

test('digitar numa nota é um passo de desfazer; trocar de nota abre outro', async (t) => {
  const server = await createServer({
    configFile: false,
    root: process.cwd(),
    plugins: [svelte()],
    resolve: { alias: { $lib: `${process.cwd()}/src/lib` } },
    server: { host: '127.0.0.1', port: 0, hmr: false },
    logLevel: 'error',
  });
  t.after(() => server.close());
  const { editor } = await server.ssrLoadModule('/src/lib/state/editor.svelte.ts');
  assert.equal(editor.abrirNDJSON(textoDoDeck()).ok, true);
  const texto = (id) => editor.slides[0].material.find((m) => m.id === id).texto;
  const passos = editor.passos;
  for (const v of ['a', 'ab', 'abc']) editor.atualizarComentarioMaterial(1, 'm1', { texto: v });
  assert.equal(editor.passos, passos + 1);
  for (const v of ['x', 'xy']) editor.atualizarComentarioMaterial(1, 'm2', { texto: v });
  assert.equal(editor.passos, passos + 2);
  editor.desfazer();
  assert.equal(texto('m2'), 'texto de m2');
  assert.equal(texto('m1'), 'abc');
  editor.desfazer();
  assert.equal(texto('m1'), 'texto de m1');
  editor.refazer();
  assert.equal(texto('m1'), 'abc');
  // Depois de desfazer/refazer, voltar a digitar não pode reaproveitar o passo antigo.
  const depois = editor.passos;
  editor.atualizarComentarioMaterial(1, 'm1', { texto: 'abcd' });
  assert.equal(editor.passos, depois + 1);
});
