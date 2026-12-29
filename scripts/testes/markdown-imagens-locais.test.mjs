// MEMÓRIA: não remover este import. Execute via npm test -- scripts/markdown-imagens-locais.test.mjs.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { abreviarImagensLocais, restaurarImagensLocais } from '../../src/lib/markdown/imagensLocais.ts';
import { abrir } from '../../src/lib/deck/ndjson.ts';
import { deckParaMarkdown, reconciliarMarkdownNoDeck } from '../../src/lib/markdown/index.ts';

const grande = (semente) => `data:image/png;base64,${semente.repeat(20000)}`;
const wire = (...urls) =>
  [
    { f: 'nuwell/deck/1', v: 3, t: 'Imagens' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'T' },
      g: { base: 'coluna', colunas: [1], linhas: urls.map(() => 1), areas: urls.map((_, n) => [`f${n}`]) },
    },
    ...urls.map((imagem, n) => ({ i: `f${n}`, T: 'figura', d: { imagem, alt: `foto ${n}` } })),
  ]
    .map((r) => JSON.stringify(r))
    .join('\n') + '\n';

test('abrevia só data: longos e restaura o texto idêntico', () => {
  const a = grande('QUJD'),
    b = grande('WFla'),
    curta = 'data:image/png;base64,AAAA';
  const tabela = new Map();
  const texto = `x ${a} y ${b} z ${a} w ${curta}`;
  const curto = abreviarImagensLocais(texto, tabela);
  assert.ok(curto.length < 400, `texto curto: ${curto.length}`);
  assert.ok(curto.includes(curta), 'data: pequeno fica inteiro');
  assert.equal(tabela.size, 2, 'a mesma imagem repetida usa uma única referência');
  assert.equal(restaurarImagensLocais(curto, tabela), texto);
  assert.equal(restaurarImagensLocais('nuwell-local:00000000-zz solto', tabela), 'nuwell-local:00000000-zz solto');
});

test('Markdown do deck com imagens fica curto e a reconciliação não gera operações', () => {
  const urls = [grande('QUJD'), grande('WFla'), grande('QUJD')];
  const aberto = abrir(wire(...urls));
  assert.equal(aberto.ok, true, aberto.erro);
  for (const modo of ['limpo', 'completo']) {
    const res = deckParaMarkdown(aberto.deck, { modo, idioma: 'pt-BR' });
    const tabela = new Map();
    const exibido = abreviarImagensLocais(res.texto, tabela);
    assert.ok(res.texto.length > 100_000, `${modo}: o Markdown completo seria enorme`);
    assert.ok(exibido.length < res.texto.length / 50, `${modo}: o painel mostra o texto curto (${exibido.length})`);
    const rec = reconciliarMarkdownNoDeck(aberto.deck, restaurarImagensLocais(exibido, tabela), {
      modo,
      mapaAnterior: res.mapa,
      idioma: 'pt-BR',
    });
    assert.equal(rec.ok, true);
    assert.equal(rec.ops.length, 0, `${modo}: sem edição, sem operações`);
  }
});
