// MEMÓRIA: não remover este import. Use npm test -- scripts/beamer-validacao.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sincronizarDadosEstruturados, validarEstruturaBeamer } from '../../src/lib/importacao/beamer-validacao.ts';

test('validates nested labels, ordered child lists, and mixed box content', () => {
  assert.deepEqual(
    validarEstruturaBeamer('lista', {
      estrutura: [{ texto: 'Raiz', rotulo: 'A', ordenadaFilhos: true, filhos: [{ texto: 'Filho', rotulo: '1.' }] }],
    }),
    [],
  );
  assert.deepEqual(
    validarEstruturaBeamer('caixa', {
      conteudo: [
        { tipo: 'texto', texto: 'Contexto' },
        { tipo: 'equacao', latex: String.raw`x^2` },
        { tipo: 'lista', ordenada: true, estrutura: [{ texto: 'Passo' }] },
      ],
    }),
    [],
  );
});

test('rejects malformed list and box parts before saving', () => {
  assert.match(
    validarEstruturaBeamer('lista', { estrutura: [{ texto: 42, filhos: 'x' }] }).join(' '),
    /estrutura\[0\]\.texto.*estrutura\[0\]\.filhos/,
  );
  assert.match(
    validarEstruturaBeamer('caixa', { conteudo: [{ tipo: 'equacao', latex: {} }] }).join(' '),
    /conteudo\[0\]\.latex/,
  );
});

test('validates TikZ source and library list types', () => {
  assert.deepEqual(
    validarEstruturaBeamer('figura', { tikz: ' \\draw (0,0)--(1,1); ', tikzBibliotecas: ['arrows.meta'] }),
    [],
  );
  assert.deepEqual(validarEstruturaBeamer('figura', { tikz: {}, tikzBibliotecas: 'arrows.meta' }), [
    'tikz deve ser texto.',
    'tikzBibliotecas deve ser uma lista de textos.',
  ]);
});

test('synchronizes legacy list and box text fields after structured edits', () => {
  const list = sincronizarDadosEstruturados('lista', {
    itens: ['stale'],
    estrutura: [{ texto: 'Novo', rotulo: 'A', filhos: [{ texto: 'Filho' }] }],
  });
  assert.deepEqual(list.itens, ['Novo']);
  const box = sincronizarDadosEstruturados('caixa', {
    texto: 'stale',
    conteudo: [
      { tipo: 'texto', texto: 'Contexto atualizado' },
      { tipo: 'equacao', latex: 'x^2' },
      { tipo: 'lista', ordenada: false, estrutura: [{ texto: 'Etapa', rotulo: '1.' }] },
    ],
  });
  assert.equal(box.texto, 'Contexto atualizado\n$$x^2$$\n1. Etapa');
  const figure = sincronizarDadosEstruturados('figura', { imagem: 'old.png', tikz: '\\draw (0,0)--(1,1);' });
  assert.equal(figure.imagem, '');
});
