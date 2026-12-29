// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-identidade.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  corDoPapelFigura,
  identidadeFiguraDoContainer,
  resolverIdentidadeFigura,
} from '../../src/lib/tikz/proprio/identidade.ts';

test('identidade deriva só do contexto ativo e respeita override de cor do modelo', () => {
  const identidade = resolverIdentidadeFigura({
    tinta: '#112233',
    texto: '#223344',
    secundaria: '#445566',
    acento: '#778899',
    familiaTexto: 'Heros, sans-serif',
    tamanhoTextoPx: 18,
  });
  assert.equal(identidade.tinta, '#112233');
  assert.equal(corDoPapelFigura('cinza', identidade), '#445566');
  assert.equal(corDoPapelFigura('azul', identidade), identidade.coresPorPapel.azul);
  assert.equal(corDoPapelFigura('azul', identidade, '#abcdef'), '#abcdef');
});

test('papéis mantêm variações derivadas do acento e escala acompanha o tamanho do deck', () => {
  const identidade = resolverIdentidadeFigura({
    tinta: '#112233',
    texto: '#223344',
    secundaria: '#445566',
    acento: '#778899',
    familiaTexto: 'Heros',
    tamanhoTextoPx: 32,
  });
  assert.notEqual(corDoPapelFigura('azul', identidade), corDoPapelFigura('vermelho', identidade));
  assert.equal(identidade.pesosTraco[0], 2);
  assert.equal(identidade.tamanhosPonto[0], 4.4);
  const sobreposta = resolverIdentidadeFigura({
    tinta: '#000',
    texto: '#111',
    secundaria: '#222',
    acento: '#333',
    familiaTexto: 'Heros',
    tamanhoTextoPx: 16,
    coresPorPapel: { vermelho: '#f00', azul: '#00f' },
  });
  assert.equal(corDoPapelFigura('vermelho', sobreposta), '#f00');
  assert.equal(corDoPapelFigura('azul', sobreposta), '#00f');
});

test('adaptador lê custom properties do container sem depender de root/document', () => {
  const container = {};
  const identidade = identidadeFiguraDoContainer(container, () => ({
    color: 'rgb(1, 2, 3)',
    fontFamily: 'Heros',
    fontSize: '20px',
    fontWeight: '600',
    getPropertyValue: (nome) =>
      ({ '--deck-ink': '#101010', '--deck-text': '#202020', '--deck-muted': '#404040', '--accent': '#ababab' })[nome] ??
      '',
  }));
  assert.equal(identidade.tinta, '#101010');
  assert.equal(identidade.familiaTexto, 'Heros');
  assert.equal(identidade.tamanhoTextoPx, 20);
});
