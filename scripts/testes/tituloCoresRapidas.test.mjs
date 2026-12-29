// MEMÓRIA: não remover este import. Use npm test -- scripts/tituloCoresRapidas.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { modeloDoBloco, blocoDoModelo } from '../../src/lib/blocos/titulo/adaptador.ts';
import { estiloTitulo } from '../../src/lib/blocos/titulo/render.ts';

const bloco = (aparencia) => {
  const b = blocoNovo('titulo', 't');
  return { ...b, data: { ...b.data, tipoVisual: 'Título' }, aparencia };
};
const vars = (b) =>
  Object.fromEntries(
    estiloTitulo(b)
      .split(';')
      .map((p) => [p.slice(0, p.indexOf(':')), p.slice(p.indexOf(':') + 1)]),
  );
const visual = (b) => {
  const v = vars(b);
  return [
    v['--titulo-cor'],
    v['--titulo-secundaria'],
    estiloTitulo(b)
      .match(/background:[^;]*/)[0]
      .replace(/color-mix\(in srgb, (\S+) 100%, transparent\)/, '$1'),
  ];
};

test('cores rápidas migram para o modelo do estúdio', () => {
  const m = modeloDoBloco(bloco({ corTexto: '#112233', corSecundaria: '#445566', corFundo: '#778899' }), 's');
  assert.equal(m.titleColor, '#112233');
  assert.equal(m.subtitleColor, '#445566');
  assert.equal(m.background, '#778899');
});

test('estilo do estúdio com cor diferente: o modelo mostra a cor que o render usa', () => {
  const b = bloco({
    corTexto: '#112233',
    titulo: { titleColor: '#aa0000', subtitleColor: '#00aa00', background: '#0000aa', bgAlpha: 40 },
  });
  const m = modeloDoBloco(b, 's');
  assert.equal(m.titleColor, '#112233'); // rápida vence no render
  assert.equal(m.subtitleColor, '#00aa00'); // sem rápida, vale o estúdio
  assert.equal(m.background, '#0000aa');
  assert.equal(m.bgAlpha, 40);
});

test('round-trip preserva a aparência renderizada', () => {
  for (const aparencia of [
    { corTexto: '#112233', corSecundaria: '#445566', corFundo: '#778899' },
    {
      corTexto: '#112233',
      alinhamento: 'center',
      titulo: { titleColor: '#aa0000', background: '#0000aa', bgAlpha: 40 },
    },
    { corFundo: '#778899', titulo: { background: '#0000aa', bgAlpha: 40, titleColor: '', subtitleColor: '' } },
  ]) {
    const original = bloco(aparencia);
    const depois = blocoDoModelo(original, modeloDoBloco(original, 's'));
    assert.deepEqual(visual(depois), visual(original));
    assert.equal(vars(depois)['text-align'], vars(original)['text-align']);
    assert.equal(depois.aparencia.corTexto, undefined);
  }
});
