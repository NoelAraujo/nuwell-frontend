// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-preview.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { comPreviaDeMarca } from '../../src/lib/math/annotations/preview.ts';
import { analisarEstruturaEquacao } from '../../src/lib/math/annotations/structure.ts';
import { validarDocumentoAnotacoes } from '../../src/lib/math/annotations/document.ts';

const latex = 'x+\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}';
const estrutura = analisarEstruturaEquacao(latex);
const matriz = estrutura.matrizes[0];
const base = () => ({
  estilo: 'proximos',
  alvos: [{ id: 'x', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'x' } }],
  comentarios: [{ id: 'nota', alvo: 'x', titulo: 'Variável' }],
  marcas: [{ id: 'm1', alvo: 'x', tipo: 'cor', cor: '#ff0000' }],
});
const trecho = { tipo: 'trecho', inicio: 0, fim: 1, latex: 'x' };
const opts = (o) => ({ tipo: 'seta', cor: '#0000ff', prefixo: 'preview:1', ...o });

test('tipo nulo devolve o documento original', () => {
  const d = base();
  assert.equal(comPreviaDeMarca(d, estrutura, opts({ tipo: null, seletor: trecho })), d);
});

test('nova marca adiciona alvo e marca visuais sem mutar entradas', () => {
  const d = base(),
    s = { ...trecho },
    antes = JSON.stringify([d, s]);
  const r = comPreviaDeMarca(d, estrutura, opts({ seletor: s }));
  assert.notEqual(r, d);
  assert.equal(JSON.stringify([d, s]), antes);
  assert.deepEqual(r.alvos.at(-1), { id: 'preview:1-alvo', seletor: trecho });
  assert.deepEqual(r.marcas.at(-1), { id: 'preview:1-marca', alvo: 'preview:1-alvo', tipo: 'seta', cor: '#0000ff' });
  assert.equal(r.marcas.length, 2);
  assert.notEqual(validarDocumentoAnotacoes(r, latex), null, 'ids de prévia não são canônicos');
});

test('rótulo usa padrão quando vazio e é omitido nos outros tipos', () => {
  const r = comPreviaDeMarca(base(), estrutura, opts({ tipo: 'rotulo', rotulo: '  ', seletor: trecho }));
  assert.equal(r.marcas.at(-1).rotulo, 'Rótulo');
  const r2 = comPreviaDeMarca(base(), estrutura, opts({ tipo: 'rotulo', rotulo: 'Olá', seletor: trecho }));
  assert.equal(r2.marcas.at(-1).rotulo, 'Olá');
  const r3 = comPreviaDeMarca(base(), estrutura, opts({ tipo: 'chave', rotulo: 'Olá', seletor: trecho }));
  assert.equal('rotulo' in r3.marcas.at(-1), false);
});

test('edição troca só tipo/cor/rotulo mantendo ids, alvos e outras marcas', () => {
  const d = base();
  d.marcas.push({ id: 'm2', alvo: 'x', tipo: 'rotulo', cor: '#111111', rotulo: 'velho' });
  const antes = JSON.stringify(d);
  const r = comPreviaDeMarca(d, estrutura, opts({ tipo: 'chave', marcaEditando: 'm2', seletor: null }));
  assert.equal(JSON.stringify(d), antes);
  assert.deepEqual(r.alvos, d.alvos);
  assert.deepEqual(r.marcas[0], d.marcas[0]);
  assert.deepEqual(r.marcas[1], { id: 'm2', alvo: 'x', tipo: 'chave', cor: '#0000ff' });
  assert.equal(r.marcas.length, 2);
  assert.equal(r.alvos.length, d.alvos.length, 'nada novo para coletar');
  assert.equal(validarDocumentoAnotacoes(r, latex), null);
});

test('edição de marca inexistente devolve o original', () => {
  const d = base();
  assert.equal(comPreviaDeMarca(d, estrutura, opts({ marcaEditando: 'nope' })), d);
});

test('região de matriz com id transitório adiciona matriz de prévia', () => {
  const d = base(),
    antes = JSON.stringify(d);
  const sel = { tipo: 'regiaoMatriz', matriz: matriz.id, linhas: [0, 1], colunas: [0, 2] };
  const r = comPreviaDeMarca(d, estrutura, opts({ seletor: sel }));
  assert.equal(JSON.stringify(d), antes);
  assert.equal(sel.matriz, matriz.id);
  assert.deepEqual(r.alvos.at(-2), {
    id: 'preview:1-matriz',
    seletor: { tipo: 'matriz', inicio: matriz.inicio, fim: matriz.fim, latex: matriz.latex },
  });
  assert.deepEqual(r.alvos.at(-1).seletor, { ...sel, matriz: 'preview:1-matriz' });
});

test('região com id transitório reaproveita matriz persistente de intervalo exato', () => {
  const d = base();
  d.alvos.push({ id: 'mat', seletor: { tipo: 'matriz', inicio: matriz.inicio, fim: matriz.fim, latex: matriz.latex } });
  const sel = { tipo: 'regiaoMatriz', matriz: matriz.id, linhas: [0, 2], colunas: [1, 2] };
  const r = comPreviaDeMarca(d, estrutura, opts({ seletor: sel }));
  assert.equal(r.alvos.length, d.alvos.length + 1);
  assert.equal(r.alvos.at(-1).seletor.matriz, 'mat');
});

test('região com id persistente é usada direto', () => {
  const d = base();
  d.alvos.push({ id: 'mat', seletor: { tipo: 'matriz', inicio: matriz.inicio, fim: matriz.fim, latex: matriz.latex } });
  const r = comPreviaDeMarca(
    d,
    estrutura,
    opts({ seletor: { tipo: 'regiaoMatriz', matriz: 'mat', linhas: [0, 1], colunas: [0, 1] } }),
  );
  assert.equal(r.alvos.length, d.alvos.length + 1);
  assert.equal(r.alvos.at(-1).seletor.matriz, 'mat');
});

test('não adivinha: faixa sem nó, matriz desconhecida, região fora dos limites', () => {
  const d = base();
  const nenhum = [
    { tipo: 'trecho', inicio: 0, fim: 2, latex: 'x+' },
    { tipo: 'trecho', inicio: 0, fim: 1, latex: 'y' },
    { tipo: 'matriz', inicio: 2, fim: 5, latex: 'xx' },
    { tipo: 'regiaoMatriz', matriz: 'inexistente', linhas: [0, 1], colunas: [0, 1] },
    { tipo: 'regiaoMatriz', matriz: matriz.id, linhas: [0, 9], colunas: [0, 1] },
  ];
  for (const sel of nenhum)
    assert.equal(comPreviaDeMarca(d, estrutura, opts({ seletor: sel })), d, JSON.stringify(sel));
});

test('seletor pendente ou ausente não gera prévia opaca', () => {
  const d = base();
  const pend = { tipo: 'pendente', motivo: 'x', anterior: trecho };
  assert.equal(comPreviaDeMarca(d, estrutura, opts({ seletor: pend })), d);
  assert.equal(comPreviaDeMarca(d, estrutura, opts({ seletor: null })), d);
  assert.equal(comPreviaDeMarca(d, estrutura, opts({})), d);
});

test('não chama callbacks nem lê getters inesperados de proxies', () => {
  const lidos = new Set();
  const d = new Proxy(base(), {
    get(t, k, r) {
      lidos.add(String(k));
      return Reflect.get(t, k, r);
    },
  });
  const r = comPreviaDeMarca(d, estrutura, opts({ seletor: trecho }));
  assert.equal(r.marcas.length, 2);
  assert.ok(
    [...lidos].every((k) => ['alvos', 'comentarios', 'marcas', 'estilo'].includes(k)),
    [...lidos].join(),
  );
});
