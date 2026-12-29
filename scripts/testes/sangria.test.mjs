// MEMÓRIA: não remover este import. Use npm test -- scripts/sangria.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAPACIDADE_SANGRIA } from '../../src/lib/deck/catalogo.ts';
import { sangriaDoSlide } from '../../src/lib/deck/sangria.ts';
import { criarDadosVazado } from '../../src/lib/blocos/vazado/modelo.ts';

const bloco = (type, sangria, id = 'b1') => ({ id, type, data: sangria === undefined ? {} : { sangria } });

test('catálogo declara capacidade automática e opcional, inclusive tipos em preparação', () => {
  assert.deepEqual(CAPACIDADE_SANGRIA, {
    vazado: 'automatica',
    dinamico: 'automatica',
    figura: 'opcional',
    dispositivo: 'opcional',
  });
});

test('bloco automático ocupa por padrão e pode optar pela grade', () => {
  assert.deepEqual(sangriaDoSlide({ blocks: [bloco('vazado')] }), { id: 'b1', rotulos: false });
  assert.deepEqual(sangriaDoSlide({ blocks: [bloco('dinamico')] }), { id: 'b1', rotulos: false });
  assert.equal(sangriaDoSlide({ blocks: [bloco('vazado', false)] }), null);
});

test('bloco opcional ocupa apenas quando a escolha está ligada', () => {
  assert.equal(sangriaDoSlide({ blocks: [bloco('figura')] }), null);
  assert.equal(sangriaDoSlide({ blocks: [bloco('figura', false)] }), null);
  assert.deepEqual(sangriaDoSlide({ blocks: [bloco('figura', true)] }), { id: 'b1', rotulos: false });
});

test('dois blocos e slides vazios ficam na grade', () => {
  assert.equal(sangriaDoSlide({ blocks: [] }), null);
  assert.equal(sangriaDoSlide({ blocks: [bloco('vazado'), bloco('texto', undefined, 'b2')] }), null);
});

test('vagas vazias não contam e rolagem não altera a decisão', () => {
  const slideComVagaVazia = { blocks: [bloco('vazado')], grid: { vagas: ['vaga-1', 'vaga-2'], rolagem: true } };
  assert.deepEqual(sangriaDoSlide(slideComVagaVazia), { id: 'b1', rotulos: false });
  const opcionalComRolagem = { blocks: [bloco('figura', true)], grid: { rolagem: true } };
  assert.deepEqual(sangriaDoSlide(opcionalComRolagem), { id: 'b1', rotulos: false });
});

test('tipo sem capacidade permanece na grade mesmo se receber sinalizador', () => {
  assert.equal(sangriaDoSlide({ blocks: [bloco('texto', true)] }), null);
});

test('opção de grade desliga sangria automática; figura TikZ não pode ocupar tela', () => {
  assert.equal(sangriaDoSlide({ blocks: [{ ...bloco('dinamico'), data: { tela: { modo: 'grade' } } }] }), null);
  assert.equal(
    sangriaDoSlide({ blocks: [{ ...bloco('figura', true), data: { sangria: true, tikz: '\\draw;' } }] }),
    null,
  );
  assert.equal(
    sangriaDoSlide({
      blocks: [
        { ...bloco('figura', true), data: { sangria: true, figuraModelo: {}, edicaoFigura: { pixels: 'final.png' } } },
      ],
    })?.id,
    'b1',
  );
});

test('vazado com dados reais: sangria sem rótulos, grade, rótulos, dois blocos, vagas e rolagem', () => {
  const vazado = (ajuste, id = 'b1') => {
    const data = criarDadosVazado();
    ajuste?.(data);
    return { id, type: 'vazado', data };
  };
  assert.deepEqual(sangriaDoSlide({ blocks: [vazado()] }), { id: 'b1', rotulos: false });
  assert.equal(
    sangriaDoSlide({
      blocks: [
        vazado((d) => {
          d.tela.modo = 'grade';
        }),
      ],
    }),
    null,
  );
  assert.deepEqual(
    sangriaDoSlide({
      blocks: [
        vazado((d) => {
          d.tela.rotulos = true;
        }),
      ],
    }),
    { id: 'b1', rotulos: true },
  );
  assert.equal(sangriaDoSlide({ blocks: [vazado(), vazado(undefined, 'b2')] }), null);
  const comVagas = { blocks: [vazado()], grid: { vagas: ['vaga-1'], rolagem: true } };
  assert.deepEqual(sangriaDoSlide(comVagas), { id: 'b1', rotulos: false });
});

test('sangriaDoSlide não muta slide nem dados do vazado', () => {
  const slide = {
    blocks: [{ id: 'b1', type: 'vazado', data: criarDadosVazado() }],
    grid: { vagas: ['vaga-1'], rolagem: true },
  };
  const copia = structuredClone(slide);
  sangriaDoSlide(slide);
  assert.deepEqual(slide, copia);
  slide.blocks[0].data.tela.modo = 'grade';
  const copiaGrade = structuredClone(slide);
  sangriaDoSlide(slide);
  assert.deepEqual(slide, copiaGrade);
});

test('retorna a opção de rótulos para figura e fundo dinâmico', () => {
  assert.deepEqual(
    sangriaDoSlide({ blocks: [{ ...bloco('figura', true), data: { sangria: true, rotulosSangria: true } }] }),
    { id: 'b1', rotulos: true },
  );
  assert.deepEqual(sangriaDoSlide({ blocks: [{ ...bloco('dinamico'), data: { tela: { rotulos: true } } }] }), {
    id: 'b1',
    rotulos: true,
  });
});
