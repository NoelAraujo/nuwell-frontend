// MEMÓRIA: não remover este import. Use npm test -- scripts/beamer-dividir.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { planejarDivisao, prepararAplicacaoDivisao, validarPreviaDivisao } from '../../src/lib/deck/dividir.ts';

function slideLista(data, id = 30) {
  const blocks = [
    { id: 'title', type: 'titulo', data: { titulo: 'Sequência de etapas', subtitulo: '' } },
    { id: 'steps', type: 'lista', data },
  ];
  return {
    id,
    layout: 'stack',
    square: false,
    category: 'Método',
    number: String(id),
    footer: 'Fonte',
    blocks,
    grid: { colunas: [1], linhas: [1, 2], areas: [['title'], ['steps']], rolagem: true },
  };
}

const nestedItems = [
  {
    texto: 'Preparar os dados',
    ordenadaFilhos: true,
    filhos: [{ texto: 'Conferir origem', filhos: [{ texto: 'Registrar versão' }] }, { texto: 'Normalizar campos' }],
  },
  { texto: 'Treinar o modelo', filhos: [{ texto: 'Separar validação' }] },
  { texto: 'Medir resultado', rotulo: '3.', ordenadaFilhos: false, filhos: [{ texto: 'Comparar grupos' }] },
  { texto: 'Publicar conclusão' },
  { texto: 'Arquivar evidências' },
];

test('divide lista estruturada por itens de primeiro nível e conserva grupos aninhados íntegros', () => {
  const source = slideLista({
    titulo: 'Etapas',
    itens: nestedItems.map((item) => item.texto),
    estrutura: nestedItems,
  });
  const before = structuredClone(source);
  const result = planejarDivisao(source, { maxItensPorSlide: 2 });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  const lists = result.slides.map((slide) => slide.blocks.find((block) => block.type === 'lista'));
  assert.ok(
    lists.every((block) => block.data.itens.length <= 2),
    'maximum applies to top-level groups',
  );
  assert.deepEqual(
    lists.flatMap((block) => block.data.itens),
    nestedItems.map((item) => item.texto),
  );
  assert.deepEqual(
    lists.flatMap((block) => block.data.estrutura),
    nestedItems,
  );
  assert.equal(validarPreviaDivisao(source, result.slides), true);
  assert.deepEqual(source, before, 'planner must leave original hierarchy untouched');

  const applied = prepararAplicacaoDivisao([source], source.id, source, result.slides);
  assert.equal(applied.ok, true);
  if (applied.ok) {
    assert.deepEqual(
      applied.slides
        .slice(0, 3)
        .flatMap((slide) => slide.blocks.find((block) => block.type === 'lista').data.estrutura),
      nestedItems,
    );
  }
});

test('validator rejects structure duplicated, missing, reordered, or detached from top-level item text', () => {
  const source = slideLista({ titulo: 'Etapas', itens: nestedItems.map((item) => item.texto), estrutura: nestedItems });
  const planned = planejarDivisao(source, { maxItensPorSlide: 2 });
  assert.equal(planned.ok, true);
  if (!planned.ok) return;
  const corruptions = [
    (slides) => {
      slides[1].blocks.find((block) => block.type === 'lista').data.estrutura = structuredClone(nestedItems);
    },
    (slides) => {
      slides[1].blocks.find((block) => block.type === 'lista').data.estrutura.pop();
    },
    (slides) => {
      slides[1].blocks.find((block) => block.type === 'lista').data.estrutura[0].filhos.pop();
    },
    (slides) => {
      slides[1].blocks.find((block) => block.type === 'lista').data.estrutura.reverse();
    },
    (slides) => {
      slides[1].blocks.find((block) => block.type === 'lista').data.itens[0] = 'Conteúdo trocado';
    },
  ];
  for (const [index, corrupt] of corruptions.entries()) {
    const preview = structuredClone(planned.slides);
    corrupt(preview);
    assert.equal(validarPreviaDivisao(source, preview), false, `corruption ${index}`);
    const applied = prepararAplicacaoDivisao([source], source.id, source, preview);
    assert.equal(applied.ok, false, `application rejects corruption ${index}`);
  }
});

test('não divide uma origem cuja representação plana diverge da estrutura recursiva', () => {
  const source = slideLista({
    titulo: 'Etapas',
    itens: ['Preparar dados', 'Treinar modelo', 'Publicar resultado'],
    estrutura: [{ texto: 'Texto divergente' }, { texto: 'Treinar modelo' }, { texto: 'Publicar resultado' }],
  });
  const result = planejarDivisao(source, { maxItensPorSlide: 1 });
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.reason, /estrutura hierárquica.*não corresponde/i);
});

test('listas legadas sem estrutura recursiva continuam dividindo normalmente', () => {
  const source = slideLista({ titulo: 'Etapas', itens: ['A', 'B', 'C'] });
  const result = planejarDivisao(source, { maxItensPorSlide: 2 });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(
    result.slides.map((slide) => slide.blocks.find((block) => block.type === 'lista').data.itens),
    [['A', 'B'], ['C']],
  );
  assert.ok(
    result.slides.every((slide) => slide.blocks.find((block) => block.type === 'lista').data.estrutura === undefined),
  );
  assert.equal(validarPreviaDivisao(source, result.slides), true);
});
